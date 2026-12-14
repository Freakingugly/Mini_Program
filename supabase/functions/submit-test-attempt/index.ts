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

  let payload: {
    share_token?: string;
    submission_id?: string;
    answers?: Array<{ question_index?: number; selected_index?: number | null }>;
    elapsed_seconds?: number;
    guest_name?: string;
    guest_group?: string;
  };
  try {
    payload = await req.json();
  } catch {
    return json(400, { error: "Invalid JSON body" });
  }

  const token = payload.share_token?.trim();
  const submissionId = payload.submission_id?.trim();
  if (!token || token.length > 128 || !Array.isArray(payload.answers)) {
    return json(400, { error: "share_token and answers are required" });
  }
  if (submissionId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(submissionId)) {
    return json(400, { error: "submission_id must be a UUID" });
  }
  if (payload.answers.length > 500) {
    return json(413, { error: "Too many answers in one submission" });
  }
  const elapsed = payload.elapsed_seconds;
  if (!Number.isInteger(elapsed) || elapsed! < 0 || elapsed! > 86400) {
    return json(400, { error: "elapsed_seconds must be an integer from 0 to 86400" });
  }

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
  }

  const { data: test, error: testError } = await admin
    .from("custom_tests")
    .select("id, questions, is_published, moderation_status, allow_guest, allow_account, time_limit_seconds")
    .eq("share_token", token)
    .eq("is_published", true)
    .eq("moderation_status", "active")
    .maybeSingle();

  if (testError) return json(500, { error: "Could not load test" });
  if (!test) return json(404, { error: "Test not found or not published" });
  if (studentUserId && !test.allow_account) return json(403, { error: "Accounts are not allowed for this test" });
  if (!studentUserId && !test.allow_guest) return json(403, { error: "Guest attempts are not allowed for this test" });

  const questions = test.questions;
  if (!Array.isArray(questions) || questions.length === 0 || questions.length > 500) {
    return json(422, { error: "Test has no valid questions or exceeds the question limit" });
  }
  if (test.time_limit_seconds && elapsed! > test.time_limit_seconds + 300) {
    return json(422, { error: "Elapsed time exceeds the test limit" });
  }

  const seen = new Set<number>();
  const normalizedAnswers: Array<{ question_index: number; selected_index: number | null }> = [];
  let correct = 0;

  for (const answer of payload.answers) {
    const qi = answer?.question_index;
    const si = answer?.selected_index;
    if (!Number.isInteger(qi) || qi! < 0 || qi! >= questions.length || seen.has(qi!)) {
      return json(400, { error: "Answers contain an invalid or duplicate question index" });
    }
    const options = questions[qi!]?.options;
    const correctIndex = questions[qi!]?.correct_index;
    if (!Array.isArray(options) || !Number.isInteger(correctIndex) ||
        (si !== null && (!Number.isInteger(si) || si! < 0 || si! >= options.length))) {
      return json(422, { error: "Test question format is invalid" });
    }
    seen.add(qi!);
    normalizedAnswers.push({ question_index: qi!, selected_index: si ?? null });
    if (si !== null && si === correctIndex) correct++;
  }

  // Missing answers are treated as unanswered, never as correct.
  for (let qi = 0; qi < questions.length; qi++) {
    if (!seen.has(qi)) normalizedAnswers.push({ question_index: qi, selected_index: null });
  }

  const total = questions.length;
  const score = Number(((correct / total) * 100).toFixed(2));
  const guestName = payload.guest_name?.trim() ?? "";
  const guestGroup = payload.guest_group?.trim() ?? "";
  if (!studentUserId && (!guestName || guestName.length > 120 || guestGroup.length > 120)) {
    return json(400, { error: "Guest name is required and fields must be 120 characters or fewer" });
  }

  // A retry with the same client UUID returns the original result instead of
  // creating a second teacher-visible attempt.
  if (submissionId) {
    const { data: existingAttempt, error: existingError } = await admin
      .from("test_attempts")
      .select("id, score_percent, correct_count, total_count, elapsed_seconds, submitted_at")
      .eq("test_id", test.id)
      .eq("submission_id", submissionId)
      .maybeSingle();
    if (existingError) return json(500, { error: "Could not verify previous submission" });
    if (existingAttempt) return json(200, { attempt: existingAttempt, duplicate: true });
  }

  const { data: attempt, error: insertError } = await admin
    .from("test_attempts")
    .insert({
      test_id: test.id,
      submission_id: submissionId ?? null,
      student_user_id: studentUserId,
      guest_name: studentUserId ? null : guestName,
      guest_group: studentUserId ? null : (guestGroup || null),
      score_percent: score,
      correct_count: correct,
      total_count: total,
      elapsed_seconds: elapsed,
      answers: normalizedAnswers,
    })
    .select("id, score_percent, correct_count, total_count, elapsed_seconds, submitted_at")
    .single();

  if (insertError?.code === "23505" && submissionId) {
    const { data: existingAttempt, error: retryLookupError } = await admin
      .from("test_attempts")
      .select("id, score_percent, correct_count, total_count, elapsed_seconds, submitted_at")
      .eq("test_id", test.id)
      .eq("submission_id", submissionId)
      .maybeSingle();
    if (!retryLookupError && existingAttempt) return json(200, { attempt: existingAttempt, duplicate: true });
  }
  if (insertError) return json(500, { error: "Could not save test result" });
  return json(201, { attempt, duplicate: false });
});
