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

    const { data: tests, error: listError } = await db.from("custom_tests").select("id,title").eq("owner_id", uid);
    if (listError) return reply(500, { error: "Could not load created tests" });
    if ((tests || []).length > 0) {
      const { data: roles, error: rolesError } = await db.from("user_roles").select("role").eq("user_id", uid);
      if (rolesError) return reply(500, { error: "Could not verify account role" });
      const roleList = (roles || []).map((row: any) => row.role);
      if (!roleList.includes("teacher") && !roleList.includes("admin")) {
        return reply(403, { error: "Only teachers and administrators can reset their created tests" });
      }
    }

    let resetTests = 0;
    for (const test of tests || []) {
      const { error: testAttemptsError } = await db.from("test_attempts").delete().eq("test_id", test.id);
      if (testAttemptsError) return reply(500, { error: "Could not clear created-test statistics" });
      const title = String(test.title || "Тест");
      const archivedTitle = title.startsWith("[Скинуто] ") ? title : "[Скинуто] " + title;
      const { error: updateError } = await db.from("custom_tests")
        .update({ title: archivedTitle.slice(0, 160), questions: [], is_published: false, updated_at: new Date().toISOString() })
        .eq("id", test.id).eq("owner_id", uid);
      if (updateError) return reply(500, { error: "Could not reset all created tests" });
      resetTests++;
    }
    return reply(200, { success: true, action: "reset_all", tests_reset: resetTests, statistics_cleared: true });
  }

  return reply(400, { error: "Unknown action" });
});
