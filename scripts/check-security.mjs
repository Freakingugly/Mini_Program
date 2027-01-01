import fs from "node:fs";
import path from "node:path";

const read = (p) => fs.readFileSync(path.join(process.cwd(), p), "utf8");
const checks = [];
const check = (condition, message) => checks.push({ condition, message });
const submit = read("supabase/functions/submit-test-attempt/index.ts");
const teacher = read("supabase/functions/teacher-tests/index.ts");
const html = read("index.html");
const deploy = read(".github/workflows/deploy-telegram-auth.yml");
const config = read("supabase/config.toml");
const indexes = read("supabase/migrations/20261214080738_index_foreign_key_columns.sql");
const roleLockdown = read("supabase/migrations/20261214081300_lock_down_role_and_moderation_writes.sql");
const ownerMigration = read("supabase/migrations/20261214081644_immutable_root_owner.sql");
const moderation = read("supabase/functions/moderation-admin/index.ts");
const learningMigration = read("supabase/migrations/20261214082131_learning_stats_integrity.sql");
const verifiedMigration = read("supabase/migrations/20261214083654_verified_quiz_tables.sql");
const verifiedFunction = read("supabase/functions/verified-standard-quiz/index.ts");
const publicBank = JSON.parse(read("data/tests.json"));
const difficultyMigration = read("supabase/migrations/20261214122129_add_question_bank_difficulty.sql");
const anonBankMigration = read("supabase/migrations/20261215085447_revoke_anon_teacher_question_bank.sql");
const teacherBankHardening = read("supabase/migrations/20270101184126_secure_teacher_question_bank.sql");
const timingMigration = read("supabase/migrations/20270101184153_server_authoritative_test_timing.sql");
const timingOptimization = read("supabase/migrations/20270101184406_optimize_verified_quiz_and_session_indexes.sql");
const sessionExpiryMigration = read("supabase/migrations/20270101184811_extend_test_session_expiry_for_max_duration.sql");
const baseSchema = read("supabase/schema.sql");
const startAttempt = read("supabase/functions/start-test-attempt/index.ts");
const migrationFiles = fs.readdirSync(path.join(process.cwd(), "supabase/migrations")).filter(name => name.endsWith(".sql"));
const migrationVersions = migrationFiles.map(name => name.split("_")[0]);
const krokMigration = read("supabase/migrations/20270101191353_create_independent_krok_question_banks.sql");
const krokAttemptsMigration = read("supabase/migrations/20270101191426_add_krok_attempt_session_support.sql");
const krokFavoritesMigration = read("supabase/migrations/20270101191539_add_krok_user_favorites.sql");
const krokKeysMigration = read("supabase/migrations/20270101191643_restrict_krok_answer_key_access.sql");
const krokGrantsMigration = read("supabase/migrations/20270101192015_tighten_krok_table_grants.sql");
const krokExposureMigration = read("supabase/migrations/20270101192523_hide_krok_explanations_from_public_api.sql");
const krokAtomicMigration = read("supabase/migrations/20270101192939_add_atomic_krok_question_update.sql");
const krokFunction = read("supabase/functions/krok-engine/index.ts");
const redesignJs = read("redesign.js");


check(submit.includes('.eq("moderation_status", "active")'), "Submission endpoint must reject hidden/removed tests.");
check(submit.includes('.eq("is_published", true)'), "Submission endpoint must require published tests.");
check(teacher.includes('if(action==="update")'), "Teacher API must support updating own tests.");
check(teacher.includes('if(action==="bank_list")') && teacher.includes('if(action==="bank_save")') && teacher.includes('if(action==="bank_delete")'), "Teacher API must preserve question-bank management actions.");
check(teacher.includes('userDb.rpc("update_teacher_custom_test"'), "Teacher updates must delegate to the protected database RPC.");
check(teacher.includes('is_published:false'), "Editing a test must unpublish it until re-reviewed.");
check(teacher.includes('time_limit_seconds,questions,created_at,updated_at'), "Teacher list must include question data for editing.");
check(html.includes("data-edit=") && html.includes("Редагувати"), "Teacher UI must expose edit action.");
check(html.includes('<span>Середній результат</span>') && html.includes("sum + (Number(a.score) || 0)"), "Profile summary must average percentage scores, not XP points.");
check(html.includes('action:editingTestId?"update":"create"'), "Teacher UI must route save to create/update.");
check(config.includes('[functions.account-data-reset]\nverify_jwt = true'), "Account reset must require platform JWT verification.");
check((indexes.match(/create index if not exists/g) || []).length === 13, "All 13 Supabase-reported unindexed foreign keys receive covering indexes.");
check(new Set(migrationVersions).size === migrationVersions.length, "Every migration filename has a unique version prefix.");
check(difficultyMigration.includes("teacher_question_bank_difficulty_check") && difficultyMigration.includes("DEFAULT 'medium'"), "Question-bank difficulty schema change is reproducible.");
check(anonBankMigration.includes("REVOKE ALL PRIVILEGES ON TABLE public.teacher_question_bank FROM anon"), "Anonymous clients cannot access the teacher question bank.");
check(roleLockdown.includes("revoke insert, update, delete on table public.user_roles from public, anon, authenticated"), "Direct browser role mutations must be revoked.");
check(roleLockdown.includes('drop policy if exists "admin inserts roles"') && roleLockdown.includes('drop policy if exists "admin updates roles"') && roleLockdown.includes('drop policy if exists "admin deletes roles"'), "Direct role mutation policies must be removed.");
check(roleLockdown.includes("new.moderation_status is distinct from old.moderation_status") && roleLockdown.includes("new.is_published is distinct from old.is_published"), "Moderation and publication state must be guarded at database level.");
check(ownerMigration.includes("9d995594-9afa-4cb7-966b-660b5a15f6e9"), "Confirmed owner UUID must be pinned in the private root-owner registry.");
check(ownerMigration.includes("private.guard_root_owner_roles") && ownerMigration.includes("private.guard_root_owner_profile") && ownerMigration.includes("private.guard_root_owner_auth_delete"), "Root owner roles, profile and Auth account must be protected in the database.");
check(moderation.includes('const ROOT_OWNER_ID = "9d995594-9afa-4cb7-966b-660b5a15f6e9"'), "Admin API must recognize the confirmed root owner.");
check(moderation.includes("Only the root owner can grant or revoke administrator roles"), "Only the root owner may grant or revoke admin roles.");
check(moderation.includes("Only the root owner can change an administrator account status"), "Only the root owner may change administrator account status.");
check(moderation.includes("Only the root owner can preassign administrator roles"), "Only the root owner may preassign admin roles.");



check(learningMigration.includes("quiz_attempts_total_count_limit_check") && learningMigration.includes("quiz_attempts_mistakes_limit_check"), "Quiz history must enforce bounded question counts and mistake payloads.");
check(learningMigration.includes("revoke update, delete on table public.quiz_attempts from anon, authenticated"), "Users must not rewrite or delete submitted quiz history.");
check(learningMigration.includes("validate_quiz_progress_snapshot") && learningMigration.includes("statement_timestamp()"), "Resume snapshots must be structurally validated and use server timestamps.");
check(learningMigration.includes("validate_quiz_attempt_timestamp"), "Quiz attempt completion timestamps must reject future values.");
check(learningMigration.includes("self-reported learning history"), "Quiz history must be documented as self-reported rather than verified.");
check(deploy.includes('supabase functions deploy account-data-reset --project-ref ispgwamqnlkqlnjpxtuo --yes') && !deploy.includes('supabase functions deploy account-data-reset --project-ref ispgwamqnlkqlnjpxtuo --no-verify-jwt'), "Deployment workflow must preserve JWT verification for account reset.");


check(Object.values(publicBank).every(levels => Object.values(levels).every(questions => questions.every(q => !Object.prototype.hasOwnProperty.call(q, "correctIndex") && !Object.prototype.hasOwnProperty.call(q, "explanation")))), "Public question catalog must not expose answer keys or explanations.");
check(html.includes('let TEST_BANK = {};') && html.includes('functions.invoke("verified-standard-quiz"'), "Standard quizzes must use the server grading endpoint without an embedded answer bank.");
check(verifiedMigration.includes("private.quiz_question_banks") && verifiedMigration.includes("public.verified_quiz_attempts"), "Trusted answer bank and verified attempt storage must be server-side.");
check(verifiedFunction.includes("correctIndex") && verifiedFunction.includes('p?.action==="submit"') && verifiedFunction.includes('p?.action==="start"') && verifiedFunction.includes('p?.action==="check_answer"'), "Server endpoint must grade submitted answers and immediate feedback against the private bank.");
check(verifiedMigration.includes("revoke all on table public.verified_quiz_attempts from public, anon, authenticated") && verifiedMigration.includes("grant select on table public.verified_quiz_attempts to authenticated"), "Browser users may read their verified history but cannot create or edit scores.");
check(timingOptimization.includes("test_attempt_sessions_student_started_idx") &&
  timingOptimization.includes("(select auth.uid())") &&
  timingOptimization.includes("(select public.is_active_user())"),
  "Test-session foreign keys and verified-quiz RLS helper calls must be indexed/optimized.");
check(sessionExpiryMigration.includes("interval '25 hours'") && baseSchema.includes("interval '25 hours'"),
  "The longest allowed 24-hour test must have enough session lifetime for submission grace.");
check(teacherBankHardening.includes("revoke all privileges on table public.teacher_question_bank from public, anon, authenticated") &&
  teacherBankHardening.includes("grant all privileges on table public.teacher_question_bank to service_role"),
  "Teacher question bank must be accessible only to trusted server-side functions.");
check(timingMigration.includes("create table if not exists public.test_attempt_sessions") &&
  timingMigration.includes("test_attempts_attempt_session_id_uidx") &&
  timingMigration.includes("revoke all privileges on table public.test_attempt_sessions from public, anon, authenticated"),
  "Server-issued attempt sessions must be private and idempotent.");
check(startAttempt.includes("test_attempt_sessions") &&
  startAttempt.includes("auth.getUser(jwt)") &&
  startAttempt.includes("moderation_status"),
  "Starting a custom test must create a server session after participant and test validation.");
check(submit.includes("attempt_session_id") &&
  submit.includes("Date.now() - startedAtMs") &&
  !submit.includes("payload.elapsed_seconds") &&
  !submit.includes("payload.guest_name"),
  "Submission time and guest identity must come from the server-issued session, not browser payload.");
check(html.includes('functions.invoke("start-test-attempt"') &&
  html.includes("attempt_session_id:customTestFlow.sessionId") &&
  !html.includes("elapsed_seconds:elapsed") &&
  html.includes("Час вичерпано. Надсилаємо відповіді…"),
  "Teacher test UI must start a server session and submit without trusting browser elapsed time.");
check(config.includes("[functions.start-test-attempt]\nverify_jwt = false") &&
  deploy.includes("functions deploy start-test-attempt --project-ref ispgwamqnlkqlnjpxtuo --no-verify-jwt --yes"),
  "The guest-compatible start-session function must be configured and deployed.");

check(["krok1","krok2","krok_m","krok_v"].every(id => krokMigration.includes("'" + id + "'")), "KROK question banks are separated into four independent directions.");
check(["krok_directions","krok_questions","krok_question_keys","krok_attempts","krok_attempt_answers"].every(table => krokMigration.includes("alter table public." + table + " enable row level security")), "Every KROK core table enables row-level security.");
check(krokKeysMigration.includes("q.created_by = (select auth.uid())") && krokKeysMigration.includes("has_role('admin'::text)"), "KROK answer keys are limited to their teacher-owner and admins.");
check(krokExposureMigration.includes("revoke select on table public.krok_questions from public, anon, authenticated") &&
  !/grant select\s*\([\s\S]*?explanation/i.test(krokExposureMigration),
  "Public KROK question access excludes explanations and answer keys.");
check(krokGrantsMigration.includes("from public, anon, authenticated") && krokGrantsMigration.includes("to service_role"), "KROK table grants explicitly remove public access and preserve server access.");
check(krokFunction.includes('auth.getUser(bearer)') && ['start','resume','answer','finish','get_question_for_edit','update_question'].every(action => krokFunction.includes('payload.action === "' + action + '"')), "KROK attempts use authenticated server-side start, resume, answer and finish actions.");
check(krokFunction.includes('from("krok_question_keys")') && krokFunction.includes("correct_index") && krokFunction.includes("completed_at"), "KROK grading reads protected answer keys and stores server-calculated results.");
check(krokFunction.includes("question.created_by !== userId") && krokFunction.includes("user_roles"), "KROK question editing is restricted to the owning teacher or an administrator.");
check(krokFunction.includes('admin.rpc("update_krok_question"') && krokAtomicMigration.includes("grant execute on function public.update_krok_question") && krokAtomicMigration.includes("from public, anon, authenticated"), "KROK question edits update the prompt and answer key atomically through a server-only RPC.");
check(config.includes("[functions.krok-engine]\nverify_jwt = true") && deploy.includes("supabase functions deploy krok-engine --project-ref ispgwamqnlkqlnjpxtuo --yes"), "KROK engine JWT verification and deployment are configured.");
check(!redesignJs.includes('from("krok_question_keys").select') && redesignJs.includes('from("krok_question_keys").insert') && redesignJs.includes('functions.invoke("krok-engine"'), "Browser KROK UI submits staff-authored keys through RLS and uses the server engine without reading answer-key rows.");
check(redesignJs.includes("extractPdfText") && redesignJs.includes("mammoth") && redesignJs.includes("XLSX.read"), "KROK manager supports Word, Excel and PDF imports.");
check(redesignJs.includes('String.fromCharCode(65+i)') && redesignJs.includes('for(let i=0;i<5;i++)'), "KROK authoring supports the standard five-option question format.");


let failed = false;
for (const item of checks) {
  if (item.condition) console.log("PASS", item.message);
  else { console.error("FAIL", item.message); failed = true; }
}
if (failed) process.exit(1);

console.log("Security regression checks passed:", checks.length);
