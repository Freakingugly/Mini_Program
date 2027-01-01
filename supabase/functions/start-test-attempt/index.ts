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

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json(405, { error: "Method not allowed" });

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return json(500, { error: "Server configuration is incomplete" });
  }

  let payload: { share_token?: string; guest_name?: string; guest_group?: string };
  try {
    payload = await req.json();
  } catch {
    return json(400, { error: "Invalid JSON body" });
  }

  const token = payload.share_token?.trim();
  const guestName = payload.guest_name?.trim() ?? "";
  const guestGroup = payload.guest_group?.trim() ?? "";
  if (!token || token.length > 128) return json(400, { error: "share_token is required" });

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  let studentUserId: string | null = null;
  const authHeader = req.headers.get("Authorization");
  if (authHeader) {
    const jwt = authHeader.replace(/^Bearer\s+/i, "");
    const caller = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data, error } = await caller.auth.getUser(jwt);
    if (error || !data.user) return json(401, { error: "Invalid or expired session" });
    studentUserId = data.user.id;

    const { data: profile, error: profileError } = await admin
      .from("profiles").select("status").eq("id", studentUserId).maybeSingle();
    if (profileError || profile?.status !== "active") {
      return json(403, { error: "Account is not active" });
    }
  } else if (!guestName || guestName.length > 120 || guestGroup.length > 120) {
    return json(400, { error: "Guest name is required and fields must be 120 characters or fewer" });
  }

  const { data: test, error: testError } = await admin
    .from("custom_tests")
    .select("id, time_limit_seconds, is_published, moderation_status, allow_guest, allow_account")
    .eq("share_token", token)
    .eq("is_published", true)
    .eq("moderation_status", "active")
    .maybeSingle();

  if (testError) return json(500, { error: "Could not load test" });
  if (!test) return json(404, { error: "Test not found or not published" });
  if (studentUserId && !test.allow_account) return json(403, { error: "Accounts are not allowed for this test" });
  if (!studentUserId && !test.allow_guest) return json(403, { error: "Guest attempts are not allowed for this test" });

  const { data: session, error: insertError } = await admin
    .from("test_attempt_sessions")
    .insert({
      test_id: test.id,
      student_user_id: studentUserId,
      guest_name: studentUserId ? null : guestName,
      guest_group: studentUserId ? null : (guestGroup || null),
    })
    .select("id, started_at, expires_at")
    .single();

  if (insertError || !session) {
    console.error("start test session failed:", insertError?.message);
    return json(500, { error: "Could not start test session" });
  }

  return json(201, {
    session: { id: session.id, started_at: session.started_at, expires_at: session.expires_at },
    time_limit_seconds: test.time_limit_seconds,
  });
});
