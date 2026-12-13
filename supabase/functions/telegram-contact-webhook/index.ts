import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), {
  status, headers: { "Content-Type": "application/json" },
});

function normalizePhone(value: unknown): string | null {
  if (typeof value !== "string") return null;

  const compact = value.trim().replace(/[\s().-]/g, "");
  let digits: string;

  if (compact.startsWith("+")) {
    digits = compact.slice(1);
  } else if (compact.startsWith("00")) {
    digits = compact.slice(2);
  } else {
    digits = compact;
    // Telegram may provide a Ukrainian national-format number (0XXXXXXXXX).
    if (/^0[0-9]{9}$/.test(digits)) digits = `38${digits}`;
  }

  if (!/^[1-9][0-9]{7,14}$/.test(digits)) return null;
  return `+${digits}`;
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json(405, { error: "Method not allowed" });

  const expectedSecret = Deno.env.get("TELEGRAM_CONTACT_WEBHOOK_SECRET");
  const receivedSecret = req.headers.get("X-Telegram-Bot-Api-Secret-Token");
  if (!expectedSecret || !receivedSecret || receivedSecret !== expectedSecret) {
    console.warn("telegram-contact-webhook: rejected request (secret mismatch)");
    return json(401, { error: "Invalid webhook secret" });
  }

  const url = Deno.env.get("SUPABASE_URL");
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !service) {
    console.error("telegram-contact-webhook: missing Supabase configuration");
    return json(500, { error: "Server configuration is incomplete" });
  }

  let update: any;
  try { update = await req.json(); } catch {
    console.warn("telegram-contact-webhook: rejected invalid JSON");
    return json(400, { error: "Invalid JSON" });
  }

  const message = update?.message;
  const senderId = Number(message?.from?.id);
  const contact = message?.contact;
  if (!Number.isSafeInteger(senderId)) {
    console.info("telegram-contact-webhook: ignored update without a valid message sender");
    return json(200, { ok: true, ignored: true, reason: "missing_sender" });
  }
  if (!contact) {
    console.info("telegram-contact-webhook: message received but it contains no contact");
    return json(200, { ok: true, ignored: true, reason: "no_contact" });
  }

  // A shared contact is trusted only when Telegram marks it as the sender's own contact.
  if (Number(contact.user_id) !== senderId) {
    console.info("telegram-contact-webhook: ignored contact that is not owned by sender");
    return json(200, { ok: true, ignored: true, reason: "contact_not_owned_by_sender" });
  }
  const phone = normalizePhone(contact.phone_number);
  if (!phone) {
    console.info("telegram-contact-webhook: ignored owned contact with invalid phone format");
    return json(200, { ok: true, ignored: true, reason: "invalid_phone_format" });
  }

  const db = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error: saveError } = await db.from("telegram_phone_verifications").upsert({
    telegram_id: senderId, phone_e164: phone, verified_at: new Date().toISOString(),
  }, { onConflict: "telegram_id" });
  if (saveError) {
    console.error("telegram-contact-webhook: could not store verified contact:", saveError.message);
    return json(500, { error: "Could not store verified contact" });
  }
  console.info("telegram-contact-webhook: verified contact stored");

  const { data: identity, error: identityError } = await db.from("telegram_identities")
    .select("auth_user_id").eq("telegram_id", senderId).maybeSingle();
  if (identityError) {
    console.error("telegram-contact-webhook: could not load Telegram identity:", identityError.message);
    return json(500, { error: "Could not load Telegram identity" });
  }

  if (identity?.auth_user_id) {
    const { data: claimData, error: claimError } = await db.rpc("claim_preassigned_role", {
      p_telegram_id: senderId, p_auth_user_id: identity.auth_user_id,
    });
    if (claimError) {
      console.error("telegram-contact-webhook: could not claim preassigned role:", claimError.message);
      return json(500, { error: "Could not apply preassigned role" });
    }
    console.info("telegram-contact-webhook: role claim result:", claimData);
  } else {
    console.info("telegram-contact-webhook: contact stored; no Telegram login identity exists yet");
  }

  return json(200, { ok: true });
});
