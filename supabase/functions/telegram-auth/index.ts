import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

async function hmac(keyBytes: Uint8Array, message: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    "raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message)));
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function validateTelegramInitData(initData: string, botToken: string) {
  if (!initData || initData.length > 16_384) throw new Error("Missing or oversized Telegram initData");
  const params = new URLSearchParams(initData);
  const receivedHash = params.get("hash");
  const authDateRaw = params.get("auth_date");
  const userRaw = params.get("user");
  if (!receivedHash || !authDateRaw || !userRaw) throw new Error("Incomplete Telegram initData");

  params.delete("hash");
  const dataCheckString = Array.from(params.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");

  // Telegram Mini Apps validation: HMAC_SHA256("WebAppData", bot_token), then sign data_check_string.
  const secretKey = await hmac(new TextEncoder().encode(botToken), "WebAppData");
  const calculatedHash = hex(await hmac(secretKey, dataCheckString));
  if (!constantTimeEqual(calculatedHash, receivedHash.toLowerCase())) {
    throw new Error("Telegram signature is invalid");
  }

  const authDate = Number(authDateRaw);
  const now = Math.floor(Date.now() / 1000);
  if (!Number.isInteger(authDate) || authDate > now + 30 || now - authDate > 600) {
    throw new Error("Telegram authentication data has expired; reopen the Mini App");
  }

  let user: Record<string, unknown>;
  try { user = JSON.parse(userRaw); } catch { throw new Error("Telegram user data is invalid"); }
  const id = user.id;
  if (!(typeof id === "number" || (typeof id === "string" && /^\d+$/.test(id)))) {
    throw new Error("Telegram user ID is invalid");
  }
  return {
    telegramUserId: String(id),
    username: typeof user.username === "string" ? user.username.slice(0, 64) : null,
    firstName: typeof user.first_name === "string" ? user.first_name.slice(0, 128) : "",
    lastName: typeof user.last_name === "string" ? user.last_name.slice(0, 128) : "",
    photoUrl: typeof user.photo_url === "string" ? user.photo_url.slice(0, 2048) : null,
    authDate,
  };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json(405, { error: "Method not allowed" });

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const botToken = Deno.env.get("TELEGRAM_BOT_TOKEN");
  if (!supabaseUrl || !anonKey || !serviceRoleKey || !botToken) {
    return json(500, { error: "Server secrets are not configured" });
  }

  let body: { initData?: string };
  try { body = await req.json(); } catch { return json(400, { error: "Invalid JSON body" }); }

  let telegram;
  try {
    telegram = await validateTelegramInitData(body.initData ?? "", botToken);
  } catch (error) {
    return json(401, { error: error instanceof Error ? error.message : "Telegram validation failed" });
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const publicClient = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: mapping, error: mappingError } = await admin
    .from("telegram_accounts")
    .select("user_id")
    .eq("telegram_user_id", telegram.telegramUserId)
    .maybeSingle();
  if (mappingError) return json(500, { error: "Could not load Telegram account" });

  let userId = mapping?.user_id as string | undefined;
  if (!userId) {
    const syntheticEmail = `tg-${telegram.telegramUserId}@telegram-login.invalid`;
    const randomPassword = `${crypto.randomUUID()}A9!${crypto.randomUUID()}`;
    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email: syntheticEmail,
      password: randomPassword,
      email_confirm: true,
      user_metadata: {
        auth_provider: "telegram",
        telegram_id: telegram.telegramUserId,
        display_name: [telegram.firstName, telegram.lastName].filter(Boolean).join(" "),
      },
    });

    if (createError || !created.user) {
      return json(500, { error: "Could not create the Supabase user" });
    }
    userId = created.user.id;

    const { error: linkError } = await admin.from("telegram_accounts").insert({
      telegram_user_id: telegram.telegramUserId,
      user_id: userId,
      username: telegram.username,
      first_name: telegram.firstName,
      last_name: telegram.lastName,
      photo_url: telegram.photoUrl,
      telegram_auth_date: new Date(telegram.authDate * 1000).toISOString(),
    });
    if (linkError) {
      await admin.auth.admin.deleteUser(userId);
      return json(500, { error: "Could not link the Telegram account" });
    }
  } else {
    const { error: updateError } = await admin.from("telegram_accounts").update({
      username: telegram.username,
      first_name: telegram.firstName,
      last_name: telegram.lastName,
      photo_url: telegram.photoUrl,
      telegram_auth_date: new Date(telegram.authDate * 1000).toISOString(),
      updated_at: new Date().toISOString(),
    }).eq("telegram_user_id", telegram.telegramUserId);
    if (updateError) return json(500, { error: "Could not update Telegram profile" });
  }

  const { data: authUser, error: authUserError } = await admin.auth.admin.getUserById(userId);
  if (authUserError || !authUser.user) return json(500, { error: "Supabase user was not found" });
  if (authUser.user.banned_until && new Date(authUser.user.banned_until) > new Date()) {
    return json(403, { error: "This account is blocked" });
  }

  const { data: profile, error: profileError } = await admin
    .from("profiles").select("status, display_name").eq("id", userId).maybeSingle();
  if (profileError || !profile || profile.status !== "active") {
    return json(403, { error: "This account is not active" });
  }

  // Create a one-time magic link server-side and exchange its hash immediately; no email is sent.
  const { data: link, error: linkError } = await admin.auth.admin.generateLink({
    type: "magiclink",
    email: authUser.user.email!,
  });
  const tokenHash = link?.properties?.hashed_token;
  if (linkError || !tokenHash) return json(500, { error: "Could not create a login session" });

  const { data: sessionData, error: sessionError } = await publicClient.auth.verifyOtp({
    token_hash: tokenHash,
    type: "magiclink",
  });
  if (sessionError || !sessionData.session) {
    return json(500, { error: "Could not establish a login session" });
  }

  return json(200, {
    access_token: sessionData.session.access_token,
    refresh_token: sessionData.session.refresh_token,
    expires_at: sessionData.session.expires_at,
    user: {
      id: userId,
      display_name: profile.display_name || [telegram.firstName, telegram.lastName].filter(Boolean).join(" "),
      telegram_id: telegram.telegramUserId,
      username: telegram.username,
    },
  });
});
