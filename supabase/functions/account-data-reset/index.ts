import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply(405, { error: "Method not allowed" });

  const url = Deno.env.get("SUPABASE_URL");
  const anon = Deno.env.get("SUPABASE_ANON_KEY");
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anon || !service) return reply(500, { error: "Server configuration is incomplete" });

  const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!jwt) return reply(401, { error: "Authentication required" });
  const caller = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: auth, error: authError } = await caller.auth.getUser(jwt);
  if (authError || !auth.user) return reply(401, { error: "Invalid session" });

  const db = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
  const uid = auth.user.id;
  const { data: profile, error: profileError } = await db.from("profiles").select("status").eq("id", uid).maybeSingle();
  if (profileError || profile?.status !== "active") return reply(403, { error: "Account is not active" });

  let body: any;
  try { body = await req.json(); } catch { return reply(400, { error: "Invalid JSON" }); }

  if (body?.action === "reset_all") {
    const { error: attemptsError } = await db.from("quiz_attempts").delete().eq("user_id", uid);
    if (attemptsError) return reply(500, { error: "Could not reset learning history" });
    const { error: progressError } = await db.from("quiz_progress").delete().eq("user_id", uid);
    if (progressError) return reply(500, { error: "History was cleared but saved progress could not be removed" });

    // Personal reset intentionally leaves teacher-created tests and their attempts untouched.

    return reply(200, { success: true, action: "reset_all", statistics_cleared: true, created_tests_preserved: true });
  }

  return reply(400, { error: "Unknown action" });
});
