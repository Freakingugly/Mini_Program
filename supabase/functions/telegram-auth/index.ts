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

function hex(bytes: ArrayBuffer) {
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return buffer;
}

async function importHmacKey(keyBytes: Uint8Array) {
  return crypto.subtle.importKey(
    "raw", toArrayBuffer(keyBytes), { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
}

async function hmac(keyBytes: Uint8Array, message: string) {
  const key = await importHmacKey(keyBytes);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message)));
}

function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function verifyTelegramInitData(initData: string, botToken: string) {
  const params = new URLSearchParams(initData);
  const receivedHash = params.get("hash");
  if (!receivedHash || !/^[a-f0-9]{64}$/i.test(receivedHash)) throw new Error("Invalid Telegram signature");

  params.delete("hash");
  const entries = [...params.entries()].sort(([a], [b]) => a.localeCompare(b));
  const dataCheckString = entries.map(([key, value]) => `${key}=${value}`).join("\n");
  const secretKey = await hmac(new TextEncoder().encode("WebAppData"), botToken);
  const calculatedHash = hex(await crypto.subtle.sign(
    "HMAC",
    await importHmacKey(secretKey),
    new TextEncoder().encode(dataCheckString),
  ));
  if (!safeEqual(calculatedHash, receivedHash.toLowerCase())) throw new Error("Invalid Telegram signature");

  const authDate = Number(params.get("auth_date"));
  const now = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(authDate) || authDate > now + 60 || now - authDate > 300) {
    throw new Error("Telegram login data expired. Reopen the Mini App and try again.");
  }
  const rawUser = params.get("user");
  if (!rawUser) throw new Error("Telegram user data is missing");
  const user = JSON.parse(rawUser);
  if (!user?.id || !Number.isSafeInteger(Number(user.id))) throw new Error("Invalid Telegram user");
  return user as {
    id: number;
    first_name?: string;
    last_name?: string;
    username?: string;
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
    return json(500, { error: "Server configuration is incomplete" });
  }

  let initData = "";
  try {
    const body = await req.json();
    initData = typeof body?.initData === "string" ? body.initData : "";
  } catch {
    return json(400, { error: "Invalid JSON body" });
  }
  if (!initData || initData.length > 8192) return json(400, { error: "Telegram initData is required" });

  let telegramUser;
  try {
    telegramUser = await verifyTelegramInitData(initData, botToken);
  } catch (error) {
    return json(401, { error: error instanceof Error ? error.message : "Telegram verification failed" });
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const publicClient = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: identity, error: lookupError } = await admin
    .from("telegram_identities")
    .select("auth_user_id")
    .eq("telegram_id", telegramUser.id)
    .maybeSingle();
  if (lookupError) return json(500, { error: "Could not load Telegram account mapping" });

  // Do not issue or refresh a session for a suspended or incomplete account.
  if (identity?.auth_user_id) {
    const { data: profile, error: profileError } = await admin
      .from("profiles")
      .select("status")
      .eq("id", identity.auth_user_id)
      .maybeSingle();
    if (profileError) return json(500, { error: "Could not verify account status" });
    if (!profile || profile.status !== "active") {
      return json(403, { error: "Account is not active. Contact an administrator." });
    }
  }

  const email = `telegram-${telegramUser.id}@telegram.local`;
  const passwordBytes = crypto.getRandomValues(new Uint8Array(32));
  const password = btoa(String.fromCharCode(...passwordBytes)) + "aA1!";
  const displayName = [telegramUser.first_name, telegramUser.last_name].filter(Boolean).join(" ").slice(0, 120);

  let authUserId = identity?.auth_user_id as string | undefined;
  if (!authUserId) {
    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: {
        display_name: displayName,
        telegram_id: String(telegramUser.id),
        telegram_username: telegramUser.username ?? null,
      },
      app_metadata: { provider: "telegram", providers: ["telegram"] },
    });
    if (createError || !created.user) {
      return json(500, { error: "Could not create the account. Please retry." });
    }
    authUserId = created.user.id;
    const { error: mapError } = await admin.from("telegram_identities").insert({
      telegram_id: telegramUser.id,
      auth_user_id: authUserId,
      telegram_username: telegramUser.username ?? null,
      first_name: telegramUser.first_name ?? "",
      last_name: telegramUser.last_name ?? "",
    });
    if (mapError) {
      await admin.auth.admin.deleteUser(authUserId);
      return json(500, { error: "Could not save Telegram account mapping" });
    }
  } else {
    const { error: updateError } = await admin.auth.admin.updateUserById(authUserId, {
      password,
      user_metadata: {
        display_name: displayName,
        telegram_id: String(telegramUser.id),
        telegram_username: telegramUser.username ?? null,
      },
    });
    if (updateError) return json(500, { error: "Could not refresh the account session" });
    await admin.from("telegram_identities").update({
      telegram_username: telegramUser.username ?? null,
      first_name: telegramUser.first_name ?? "",
      last_name: telegramUser.last_name ?? "",
      updated_at: new Date().toISOString(),
    }).eq("telegram_id", telegramUser.id);
  }

  // If this Telegram account previously shared its own contact, atomically claim a matching pending role.
  const { error: claimError } = await admin.rpc("claim_preassigned_role", {
    p_telegram_id: telegramUser.id,
    p_auth_user_id: authUserId,
  });
  if (claimError) {
    console.error("Preassigned role claim failed:", claimError.message);
    return json(500, { error: "Could not apply preassigned role" });
  }

  const { data: sessionData, error: signInError } = await publicClient.auth.signInWithPassword({
    email,
    password,
  });
  if (signInError || !sessionData.session) {
    return json(500, { error: "Could not create a Supabase session. Please retry." });
  }

  return json(200, {
    user: {
      id: sessionData.user.id,
      telegram_id: telegramUser.id,
      display_name: displayName,
      username: telegramUser.username ?? null,
    },
    session: sessionData.session,
  });
});
