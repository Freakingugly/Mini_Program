import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" }
  });
}

function shuffle<T>(items: T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function validUuid(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json(405, { error: "Method not allowed" });

  const url = Deno.env.get("SUPABASE_URL");
  const anon = Deno.env.get("SUPABASE_ANON_KEY");
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anon || !service) return json(500, { error: "Server configuration is incomplete" });

  const authorization = req.headers.get("Authorization") || "";
  const bearer = authorization.replace(/^Bearer\s+/i, "");
  if (!bearer) return json(401, { error: "Sign in to start a KROK attempt" });

  const caller = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: authData, error: authError } = await caller.auth.getUser(bearer);
  if (authError || !authData.user) return json(401, { error: "Invalid or expired session" });
  const userId = authData.user.id;

  const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: profile, error: profileError } = await admin
    .from("profiles").select("status").eq("id", userId).maybeSingle();
  if (profileError || profile?.status !== "active") return json(403, { error: "Account is not active" });

  let payload: Record<string, unknown>;
  try {
    payload = await req.json();
  } catch {
    return json(400, { error: "Invalid JSON body" });
  }

  if (payload.action === "start") {
    const directionId = String(payload.direction_id || "");
    const mode = String(payload.mode || "");
    const count = Number(payload.count ?? (mode === "exam" ? 100 : 20));
    const answerReview = String(payload.answer_review || (mode === "training" ? "after_each" : "after_finish"));
    if (!["krok1", "krok2", "krok_m", "krok_v"].includes(directionId)) return json(400, { error: "Unknown KROK direction" });
    if (!["training", "exam"].includes(mode)) return json(400, { error: "Unknown attempt mode" });
    if (!Number.isInteger(count) || count < 1 || count > 500) return json(400, { error: "Question count must be between 1 and 500" });
    if (!["after_each", "after_finish"].includes(answerReview)) return json(400, { error: "Unknown answer review setting" });

    const { data: direction, error: directionError } = await admin
      .from("krok_directions").select("id,title,is_active").eq("id", directionId).maybeSingle();
    if (directionError || !direction || !direction.is_active) return json(404, { error: "KROK direction is unavailable" });

    const { data: bank, error: bankError } = await admin
      .from("krok_questions")
      .select("id,direction_id,prompt,options,topic,difficulty,explanation,image_url")
      .eq("direction_id", directionId).eq("is_published", true);
    if (bankError) return json(500, { error: "Could not load the KROK question bank" });
    if (!bank || bank.length === 0) return json(409, { error: "This KROK question bank is not filled yet" });
    if (count > bank.length) return json(422, { error: `Only ${bank.length} published questions are available in this direction` });

    const selected = shuffle(bank).slice(0, count);
    const { data: answerKeys, error: keysError } = await admin.from("krok_question_keys")
      .select("question_id,correct_index").in("question_id", selected.map(q => q.id));
    if (keysError || !answerKeys || answerKeys.length !== selected.length) {
      return json(422, { error: "Some published questions do not have a verified correct answer yet" });
    }
    const keyMap = new Map(answerKeys.map(k => [k.question_id, k.correct_index]));
    if (selected.some(q => !Array.isArray(q.options) || !Number.isInteger(keyMap.get(q.id)) || keyMap.get(q.id)! < 0 || keyMap.get(q.id)! >= q.options.length)) {
      return json(422, { error: "The question bank contains an invalid answer key" });
    }
    const timeLimit = mode === "exam" ? Number(payload.time_limit_seconds ?? 180 * 60) : 0;
    if (!Number.isInteger(timeLimit) || timeLimit < 0 || timeLimit > 86400 || (mode === "exam" && timeLimit < 60)) {
      return json(400, { error: "Invalid time limit" });
    }

    const { data: attempt, error: attemptError } = await admin.from("krok_attempts").insert({
      user_id: userId,
      direction_id: directionId,
      mode,
      total_count: selected.length,
      question_ids: selected.map(q => q.id),
      time_limit_seconds: timeLimit,
      answer_review: answerReview,
      status: "in_progress",
      correct_count: 0,
      score: 0,
      elapsed_seconds: 0,
      completed_at: null
    }).select("id,started_at,time_limit_seconds,answer_review").single();

    if (attemptError || !attempt) return json(500, { error: "Could not start KROK attempt" });

    return json(200, {
      attempt_id: attempt.id,
      direction: direction.title,
      mode,
      started_at: attempt.started_at,
      time_limit_seconds: attempt.time_limit_seconds,
      answer_review: attempt.answer_review,
      total_count: selected.length,
      questions: selected.map(q => ({
        id: q.id,
        prompt: q.prompt,
        options: q.options,
        topic: q.topic,
        difficulty: q.difficulty,
        image_url: q.image_url
      }))
    });
  }

  if (payload.action === "get_question_for_edit" || payload.action === "update_question") {
    const questionId = payload.question_id;
    if (!validUuid(questionId)) return json(400, { error: "A valid question_id is required" });
    const { data: roles, error: rolesError } = await admin.from("user_roles").select("role").eq("user_id", userId);
    if (rolesError) return json(500, { error: "Could not verify staff role" });
    const isAdmin = (roles || []).some(r => r.role === "admin");
    const isTeacher = (roles || []).some(r => r.role === "teacher");
    if (!isAdmin && !isTeacher) return json(403, { error: "Teacher or administrator access is required" });

    const { data: question, error: questionError } = await admin.from("krok_questions")
      .select("id,direction_id,prompt,options,topic,difficulty,explanation,image_url,is_published,created_by")
      .eq("id", questionId).maybeSingle();
    if (questionError) return json(500, { error: "Could not load question" });
    if (!question) return json(404, { error: "Question not found" });
    if (!isAdmin && question.created_by !== userId) return json(403, { error: "You can edit only your own questions" });

    const { data: answerKey, error: keyError } = await admin.from("krok_question_keys")
      .select("correct_index").eq("question_id", questionId).maybeSingle();
    if (keyError) return json(500, { error: "Could not load answer key" });

    if (payload.action === "get_question_for_edit") {
      return json(200, {
        question: {
          id: question.id, direction_id: question.direction_id, prompt: question.prompt,
          options: question.options, topic: question.topic, difficulty: question.difficulty,
          explanation: question.explanation, image_url: question.image_url, is_published: question.is_published
        },
        correct_index: answerKey?.correct_index ?? 0
      });
    }

    const prompt = String(payload.prompt || "").trim();
    const options = payload.options;
    const correctIndex = Number(payload.correct_index);
    const difficulty = String(payload.difficulty || "medium");
    const topic = String(payload.topic || "").trim();
    const explanation = String(payload.explanation || "").trim();
    const imageUrl = payload.image_url ? String(payload.image_url).trim() : null;
    const isPublished = payload.is_published === true;
    if (prompt.length < 1 || prompt.length > 5000 || !Array.isArray(options) || options.length < 2 || options.length > 8 ||
        options.some(option => typeof option !== "string" || !option.trim()) ||
        !Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex >= options.length ||
        !["easy","medium","hard"].includes(difficulty)) {
      return json(400, { error: "Question fields or answer options are invalid" });
    }
    if (imageUrl && !/^https?:\/\//i.test(imageUrl)) return json(400, { error: "Image URL must use HTTP or HTTPS" });

    const previousKey = answerKey?.correct_index;
    const { error: saveKeyError } = await admin.from("krok_question_keys").upsert({
      question_id: questionId, correct_index: correctIndex, updated_at: new Date().toISOString()
    }, { onConflict: "question_id" });
    if (saveKeyError) return json(500, { error: "Could not update correct answer" });

    const { error: saveQuestionError } = await admin.from("krok_questions").update({
      prompt, options, topic, difficulty, explanation, image_url: imageUrl,
      is_published: isPublished, updated_at: new Date().toISOString()
    }).eq("id", questionId);
    if (saveQuestionError) {
      if (previousKey === undefined) await admin.from("krok_question_keys").delete().eq("question_id", questionId);
      else await admin.from("krok_question_keys").update({ correct_index: previousKey }).eq("question_id", questionId);
      return json(500, { error: "Could not save question changes" });
    }
    return json(200, { saved: true, question_id: questionId, is_published: isPublished });
  }

  if (payload.action === "resume") {
    const attemptId = payload.attempt_id;
    if (!validUuid(attemptId)) return json(400, { error: "A valid attempt_id is required" });
    const { data: attempt, error: attemptError } = await admin.from("krok_attempts")
      .select("id,user_id,direction_id,mode,total_count,question_ids,started_at,time_limit_seconds,answer_review,status")
      .eq("id", attemptId).maybeSingle();
    if (attemptError) return json(500, { error: "Could not load attempt" });
    if (!attempt) return json(404, { error: "Attempt not found" });
    if (attempt.user_id !== userId) return json(403, { error: "Attempt belongs to another account" });
    if (attempt.status !== "in_progress") return json(409, { error: "This attempt is already closed" });
    if (attempt.time_limit_seconds > 0 && Date.now() > Date.parse(attempt.started_at) + attempt.time_limit_seconds * 1000) {
      return json(410, { error: "Time is over. Finish the exam to see your result." });
    }
    const ids = attempt.question_ids as string[];
    const [{ data: questions, error: questionsError }, { data: savedAnswers, error: answersError }, { data: direction }] = await Promise.all([
      admin.from("krok_questions").select("id,prompt,options,topic,difficulty,image_url,explanation").in("id", ids),
      admin.from("krok_attempt_answers").select("question_id,selected_index").eq("attempt_id", attemptId),
      admin.from("krok_directions").select("title").eq("id", attempt.direction_id).maybeSingle()
    ]);
    if (questionsError || !questions || answersError) return json(500, { error: "Could not restore attempt" });
    const answerMap = new Map((savedAnswers || []).map(a => [a.question_id, a.selected_index]));
    let keyMap = new Map();
    if (attempt.mode === "training" && attempt.answer_review === "after_each" && answerMap.size) {
      const { data: keys, error: keyError } = await admin.from("krok_question_keys")
        .select("question_id,correct_index").in("question_id", [...answerMap.keys()]);
      if (keyError || !keys) return json(500, { error: "Could not restore answer feedback" });
      keyMap = new Map(keys.map(k => [k.question_id, k.correct_index]));
    }
    const answers = [...answerMap.entries()].map(([questionId, selectedIndex]) => {
      const correctIndex = keyMap.get(questionId);
      return {
        question_id: questionId,
        selected_index: selectedIndex,
        feedback: correctIndex === undefined ? null : {
          is_correct: selectedIndex === correctIndex,
          correct_index: correctIndex,
          explanation: questions.find(q => q.id === questionId)?.explanation || ""
        }
      };
    });
    return json(200, {
      attempt_id: attempt.id,
      direction: direction?.title || attempt.direction_id,
      direction_id: attempt.direction_id,
      mode: attempt.mode,
      started_at: attempt.started_at,
      time_limit_seconds: attempt.time_limit_seconds,
      answer_review: attempt.answer_review,
      total_count: attempt.total_count,
      questions: ids.map(id => { const q = questions.find(item => item.id === id); return q ? { id: q.id, prompt: q.prompt, options: q.options, topic: q.topic, difficulty: q.difficulty, image_url: q.image_url } : null; }).filter(q => q !== null),
      answers
    });
  }

  if (payload.action === "answer") {
    const attemptId = payload.attempt_id;
    const questionId = payload.question_id;
    const selectedIndex = payload.selected_index;
    if (!validUuid(attemptId) || !validUuid(questionId) || !Number.isInteger(selectedIndex) || Number(selectedIndex) < 0 || Number(selectedIndex) > 7) {
      return json(400, { error: "A valid attempt, question and selected option are required" });
    }

    const { data: attempt, error: attemptError } = await admin.from("krok_attempts")
      .select("id,user_id,question_ids,status,mode,answer_review,time_limit_seconds,started_at")
      .eq("id", attemptId).maybeSingle();
    if (attemptError) return json(500, { error: "Could not load attempt" });
    if (!attempt) return json(404, { error: "Attempt not found" });
    if (attempt.user_id !== userId) return json(403, { error: "Attempt belongs to another account" });
    if (attempt.status !== "in_progress") return json(409, { error: "Attempt is already closed" });
    if (!(attempt.question_ids as string[]).includes(questionId)) return json(400, { error: "Question does not belong to this attempt" });
    if (attempt.time_limit_seconds > 0 && Date.now() > Date.parse(attempt.started_at) + attempt.time_limit_seconds * 1000) {
      return json(410, { error: "Time is over. Finish the exam to see your result." });
    }

    const { data: question, error: questionError } = await admin.from("krok_questions")
      .select("id,options,explanation").eq("id", questionId).maybeSingle();
    if (questionError || !question || !Array.isArray(question.options) || Number(selectedIndex) >= question.options.length) {
      return json(400, { error: "Question or selected option is invalid" });
    }
    const { data: key, error: keyError } = await admin.from("krok_question_keys")
      .select("correct_index").eq("question_id", questionId).maybeSingle();
    if (keyError || !key) return json(500, { error: "Correct answer is not configured for this question" });

    if (attempt.mode === "training" && attempt.answer_review === "after_each") {
      const { data: prior, error: priorError } = await admin.from("krok_attempt_answers")
        .select("selected_index,is_correct").eq("attempt_id", attemptId).eq("question_id", questionId).maybeSingle();
      if (priorError) return json(500, { error: "Could not verify previous answer" });
      if (prior) return json(409, { error: "This training question has already been answered" });
    }

    const isCorrect = Number(selectedIndex) === key.correct_index;
    const { error: saveError } = await admin.from("krok_attempt_answers").upsert({
      attempt_id: attemptId,
      question_id: questionId,
      selected_index: Number(selectedIndex),
      is_correct: isCorrect
    }, { onConflict: "attempt_id,question_id" });
    if (saveError) return json(500, { error: "Could not save answer" });

    if (attempt.answer_review === "after_each" && attempt.mode === "training") {
      return json(200, {
        saved: true,
        feedback: { is_correct: isCorrect, correct_index: key.correct_index, explanation: question.explanation || "" }
      });
    }
    return json(200, { saved: true, feedback: null });
  }

  if (payload.action === "finish") {
    const attemptId = payload.attempt_id;
    if (!validUuid(attemptId)) return json(400, { error: "A valid attempt_id is required" });

    const { data: attempt, error: attemptError } = await admin.from("krok_attempts")
      .select("id,user_id,direction_id,mode,total_count,question_ids,started_at,time_limit_seconds,status,correct_count,score,elapsed_seconds,completed_at")
      .eq("id", attemptId).maybeSingle();
    if (attemptError) return json(500, { error: "Could not load attempt" });
    if (!attempt) return json(404, { error: "Attempt not found" });
    if (attempt.user_id !== userId) return json(403, { error: "Attempt belongs to another account" });

    if (attempt.status === "in_progress") {
      const ids = attempt.question_ids as string[];
      const { data: questions, error: questionsError } = await admin.from("krok_questions")
        .select("id,prompt,options,topic,explanation,image_url").in("id", ids);
      if (questionsError || !questions) return json(500, { error: "Could not load questions for grading" });
      const { data: keys, error: keysError } = await admin.from("krok_question_keys")
        .select("question_id,correct_index").in("question_id", ids);
      if (keysError || !keys) return json(500, { error: "Could not load answer keys" });
      const { data: answers, error: answersError } = await admin.from("krok_attempt_answers")
        .select("question_id,selected_index").eq("attempt_id", attemptId);
      if (answersError) return json(500, { error: "Could not load saved answers" });

      const questionMap = new Map(questions.map(q => [q.id, q]));
      const keyMap = new Map(keys.map(k => [k.question_id, k.correct_index]));
      const answerMap = new Map((answers || []).map(a => [a.question_id, a.selected_index]));
      const review = ids.map(id => {
        const q = questionMap.get(id);
        const correctIndex = keyMap.get(id);
        if (!q || correctIndex === undefined) return null;
        const selectedIndex = answerMap.has(id) ? answerMap.get(id) : null;
        const isCorrect = selectedIndex !== null && selectedIndex === correctIndex;
        return {
          question_id: id,
          prompt: q.prompt,
          options: q.options,
          topic: q.topic,
          image_url: q.image_url,
          selected_index: selectedIndex,
          correct_index: correctIndex,
          is_correct: isCorrect,
          explanation: q.explanation || ""
        };
      }).filter(q => q !== null);

      const correct = review.filter(q => q.is_correct).length;
      const score = Math.round(correct * 100 / attempt.total_count);
      const elapsed = Math.max(0, Math.min(86400, Math.round((Date.now() - Date.parse(attempt.started_at)) / 1000)));
      const expired = attempt.time_limit_seconds > 0 && elapsed > attempt.time_limit_seconds;
      const completedAt = new Date().toISOString();
      const { error: updateError } = await admin.from("krok_attempts").update({
        correct_count: correct,
        score,
        elapsed_seconds: elapsed,
        status: expired ? "expired" : "completed",
        completed_at: completedAt
      }).eq("id", attemptId).eq("status", "in_progress");
      if (updateError) return json(500, { error: "Could not finalize attempt" });

      return json(200, {
        result: {
          attempt_id: attemptId,
          direction_id: attempt.direction_id,
          mode: attempt.mode,
          total_count: attempt.total_count,
          correct_count: correct,
          score,
          elapsed_seconds: elapsed,
          status: expired ? "expired" : "completed",
          review
        }
      });
    }

    const { data: answers, error: answersError } = await admin.from("krok_attempt_answers")
      .select("question_id,selected_index,is_correct").eq("attempt_id", attemptId);
    if (answersError) return json(500, { error: "Could not load completed attempt answers" });
    const ids = attempt.question_ids as string[];
    const { data: questions, error: questionsError } = await admin.from("krok_questions")
      .select("id,prompt,options,topic,explanation,image_url").in("id", ids);
    if (questionsError || !questions) return json(500, { error: "Could not load completed questions" });
    const { data: keys, error: keysError } = await admin.from("krok_question_keys")
      .select("question_id,correct_index").in("question_id", ids);
    if (keysError || !keys) return json(500, { error: "Could not load answer review" });
    const answerMap = new Map((answers || []).map(a => [a.question_id, a.selected_index]));
    const keyMap = new Map(keys.map(k => [k.question_id, k.correct_index]));
    const questionMap = new Map(questions.map(q => [q.id, q]));
    const review = ids.map(id => {
      const q = questionMap.get(id);
      const correctIndex = keyMap.get(id);
      if (!q || correctIndex === undefined) return null;
      const selectedIndex = answerMap.has(id) ? answerMap.get(id) : null;
      return {
        question_id: id, prompt: q.prompt, options: q.options, topic: q.topic,
        image_url: q.image_url, selected_index: selectedIndex, correct_index: correctIndex,
        is_correct: selectedIndex !== null && selectedIndex === correctIndex,
        explanation: q.explanation || ""
      };
    }).filter(q => q !== null);
    return json(200, { result: {
      attempt_id: attemptId, direction_id: attempt.direction_id, mode: attempt.mode,
      total_count: attempt.total_count, correct_count: attempt.correct_count,
      score: attempt.score, elapsed_seconds: attempt.elapsed_seconds,
      status: attempt.status, review
    }, duplicate: true });
  }

  return json(400, { error: "Unknown action" });
});
