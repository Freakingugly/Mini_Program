import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

const root = process.cwd();
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const failures = [];
const pass = (message) => console.log("PASS", message);
const fail = (message) => failures.push(message);

// Parse every inline browser script without executing application code.
const inlineScripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
  .filter(([, attrs, body]) => !/\bsrc\s*=/.test(attrs) && body.trim());
if (!inlineScripts.length) fail("No inline JavaScript was found.");
else {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "mini-program-check-"));
  try {
    inlineScripts.forEach(([, , body], index) => {
      const file = path.join(tempDir, "inline-" + (index + 1) + ".js");
      fs.writeFileSync(file, body);
      const result = spawnSync(process.execPath, ["--check", file], { encoding: "utf8", maxBuffer: 20 * 1024 * 1024 });
      if (result.status !== 0) fail("Inline script " + (index + 1) + " has a syntax error: " + (result.stderr || result.stdout));
    });
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
  if (!failures.length) pass("JavaScript syntax is valid (" + inlineScripts.length + " inline scripts).");
}

// Check actual HTML markup, excluding script/style text that may contain template IDs.
const markup = html
  .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
  .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "");
const ids = [...markup.matchAll(/\bid\s*=\s*["']([^"']+)["']/gi)].map((match) => match[1]);
const duplicateIds = [...new Set(ids.filter((id, index) => ids.indexOf(id) !== index))];
if (duplicateIds.length) fail("Duplicate HTML IDs: " + duplicateIds.join(", "));
else pass("HTML IDs are unique (" + ids.length + " IDs).");

const requiredIds = [
  "screen-registration", "screen-home", "screen-profile", "screen-library",
  "screen-favorites", "screen-teacher", "btn-registration-continue",
  "btn-login-teacher", "btn-continue-guest", "btn-nav-home",
  "btn-nav-profile", "btn-nav-teacher",
];
const missingIds = requiredIds.filter((id) => !ids.includes(id));
if (missingIds.length) fail("Required application elements are missing: " + missingIds.join(", "));
else pass("Required screens and navigation controls exist.");

// Guard against regressions in screen navigation and exposed secrets.
const switcher = html.match(/function switchScreen\(screenId\)\s*\{([\s\S]*?)\n    \}/);
if (!switcher || !/style\.removeProperty\(["']display["']\)/.test(switcher[1])) {
  fail("Screen navigation must clear inline display styles before activating a screen.");
} else pass("Screen navigation clears conflicting inline display styles.");

const baseNavStart = html.indexOf(".home-bottom-nav {");
const baseNavEnd = html.indexOf("}", baseNavStart);
const baseNavRule = baseNavStart >= 0 ? html.slice(baseNavStart, baseNavEnd) : "";
const teacherNavStart = html.indexOf(".home-bottom-nav.has-teacher {");
const teacherNavEnd = html.indexOf("}", teacherNavStart);
const teacherNavRule = teacherNavStart >= 0 ? html.slice(teacherNavStart, teacherNavEnd) : "";
if (!baseNavRule.includes("grid-template-columns:repeat(4,")) fail("The standard bottom navigation must have four columns.");
else pass("Standard bottom navigation has four columns.");
if (!teacherNavRule.includes("repeat(5,")) fail("Teacher bottom navigation must have five columns.");
else pass("Teacher bottom navigation has five columns.");

const refreshStart = html.indexOf("async function refresh(){");
const refreshEnd = html.indexOf("\n}", refreshStart);
const teacherRefresh = refreshStart >= 0 && refreshEnd > refreshStart ? html.slice(refreshStart, refreshEnd) : "";
if (!teacherRefresh.includes("const approvedTeacher=authenticated&&") ||
    !teacherRefresh.includes('$("teacher-dashboard").hidden=!approvedTeacher;') ||
    !teacherRefresh.includes("setTeacherNav(approvedTeacher||(authenticated&&teacherMode));")) {
  fail("Teacher applicants must not receive the approved teacher dashboard.");
} else pass("Teacher application and approved dashboard access are separated.");

const guestStart = html.indexOf('getElementById("btn-continue-guest")');
const guestEnd = html.indexOf("\n    });", guestStart);
const guestHandler = guestStart >= 0 && guestEnd > guestStart ? html.slice(guestStart, guestEnd) : "";
const registrationStart = html.indexOf("async function completeRegistration(){");
const registrationEnd = html.indexOf("\n    function switchScreen", registrationStart);
const registrationBlock = registrationStart >= 0 && registrationEnd > registrationStart ? html.slice(registrationStart, registrationEnd) : "";
if (!guestHandler.includes('localStorage.setItem(MANUAL_LOGOUT_KEY,"1")') ||
    !guestHandler.includes('localStorage.setItem("medical_access_mode_v1","guest")')) {
  fail("Guest mode must persist across Mini App reloads.");
} else pass("Guest mode persists across reloads.");
if (!registrationBlock.includes('localStorage.removeItem("medical_access_mode_v1")') ||
    !registrationBlock.includes("window.medicalAccessMode=null")) {
  fail("Telegram login must clear stale guest mode before using the account.");
} else pass("Telegram login clears stale guest mode.");

if (html.includes("SUPABASE_SERVICE_ROLE_KEY") || html.includes("TELEGRAM_BOT_TOKEN")) {
  fail("A server-only secret name appears in the browser application.");
} else pass("No server-only secret names are exposed in index.html.");

// Keep the profile statistics heading readable with every active theme palette.
const profileHeadingRule = html.match(/\.profile-hero h2\\s*\\{([^}]+)\\}/);
if (!profileHeadingRule || !/color\\s*:\\s*var\\(--theme-text\\)/.test(profileHeadingRule[1])) {
  fail("The profile statistics heading must use the active theme text color.");
} else pass("The profile statistics heading follows the active theme text color.");

// Verify theme picker options, explicit CSS palettes, and the default light theme.
const themeMatch = html.match(/const APP_THEMES\s*=\s*\[([^\]]+)\]/);
if (!themeMatch) fail("APP_THEMES list was not found.");
else {
  const themes = [...themeMatch[1].matchAll(/["']([a-z0-9_-]+)["']/g)].map((match) => match[1]);
  const missingThemes = themes.filter((theme) => !html.includes('html[data-app-theme="' + theme + '"]'));
  const pickerThemes = [...html.matchAll(/data-theme-choice="([a-z0-9_-]+)"/g)].map((match) => match[1]);
  const missingChoices = themes.filter((theme) => !pickerThemes.includes(theme));
  const extraChoices = pickerThemes.filter((theme) => !themes.includes(theme));
  if (missingThemes.length) fail("Explicit CSS palettes are missing for: " + missingThemes.join(", "));
  else pass("Every selectable theme has an explicit CSS palette (" + themes.join(", ") + ").");
  if (missingChoices.length || extraChoices.length) fail("Theme picker and APP_THEMES are inconsistent. Missing: " + missingChoices.join(", ") + "; extra: " + extraChoices.join(", "));
  else pass("Theme picker options exactly match APP_THEMES.");
  if (!html.includes('const safeTheme = APP_THEMES.includes(theme) ? theme : "light";') ||
      !html.includes('localStorage.getItem(APP_THEME_KEY) || "light"') ||
      !html.includes('data-theme-choice="light" aria-pressed="true"')) {
    fail("The light theme must be selected by default for new or invalid theme settings.");
  } else pass("The light theme is the default and is selected in the theme picker.");
  if (!themes.includes("pair") || !pickerThemes.includes("pair")) {
    fail("The Red Pair theme must be selectable and have an explicit palette.");
  } else pass("The Red Pair theme is selectable and has an explicit palette.");
  const requiredThemeImages = [
    "cf2f2ba44a3f3d5d4c594167b777ea60.jpg",
    "7be11bff13fb77f608a52506fccd64fd.jpg",
    "fffa91ddebd141174030cbd7c81d2ca5.jpg",
    "fa8bba3e62651a09742c8775912d9a47.jpg",
    "a26cb16a418b08c87bf9d0d175b62a6e.jpg",
  ];
  const imageCommit = "03dd7552f4020e7060f2e3e9fb536bcb90ff83e3";
  const imageBaseUrl = "https://raw.githubusercontent.com/Freakingugly/Mini_Program/" + imageCommit + "/";
  const missingThemeImages = requiredThemeImages.filter((image) => !html.includes(imageBaseUrl + image));
  if (missingThemeImages.length) fail("Theme background images are missing or not pinned to the immutable asset commit: " + missingThemeImages.join(", "));
  else pass("All five photographic theme backgrounds use immutable image URLs.");
  if (html.includes("/feature/theme-styles-backgrounds/")) {
    fail("Theme backgrounds must not depend on a movable feature branch.");
  } else pass("Theme backgrounds do not depend on a movable branch.");
}

if (!html.includes('fetch("./data/tests.json", { cache: "no-cache" })') || html.includes("data/tests.json?v=")) {
  fail("The shared question bank should use browser revalidation instead of forced no-store downloads.");
} else pass("The shared question bank uses cache revalidation.");

const bank = JSON.parse(fs.readFileSync(path.join(root, "data/tests.json"), "utf8"));
const bankSubjects = ["anatomy", "pharmacology", "biochemistry", "physiology", "pathology", "microbiology", "therapy", "surgery"];
const bankLevels = ["basic", "medium", "clinical", "mix"];
let invalidQuestions = 0;
let duplicateQuestions = 0;
let missingExplanations = 0;
for (const subject of bankSubjects) {
  for (const level of bankLevels) {
    const questions = bank?.[subject]?.[level];
    if (!Array.isArray(questions) || questions.length !== 50) {
      invalidQuestions++;
      continue;
    }
    const seen = new Set();
    for (const question of questions) {
      if (typeof question?.question !== "string" || !question.question.trim() ||
          !Array.isArray(question.options) || question.options.length < 2 ||
          question.options.some((option) => typeof option !== "string" || !option.trim()) ||
          !Number.isInteger(question.correctIndex) || question.correctIndex < 0 ||
          question.correctIndex >= question.options.length) invalidQuestions++;
      if (!question?.explanation || !String(question.explanation).trim()) missingExplanations++;
      const normalized = String(question?.question || "").trim().toLocaleLowerCase("uk");
      if (seen.has(normalized)) duplicateQuestions++;
      seen.add(normalized);
    }
  }
}
if (invalidQuestions) fail("The shared question bank contains " + invalidQuestions + " invalid entries or incomplete sets.");
else pass("The shared question bank contains 50 structurally valid questions per subject and level.");
if (duplicateQuestions) fail("The shared question bank contains " + duplicateQuestions + " duplicate question texts.");
else pass("No duplicate question texts were found within test sets.");
if (missingExplanations) fail("The shared question bank contains " + missingExplanations + " questions without explanations.");
else pass("Every question has an explanation.");

let unbalancedAnswerSets = 0;
let latinOnlyCorrectAnswers = 0;
let longCorrectAnswerFlags = 0;
for (const subject of bankSubjects) {
  for (const level of bankLevels) {
    const questions = bank?.[subject]?.[level] || [];
    const positions = [0, 0, 0, 0];
    for (const question of questions) {
      positions[question.correctIndex]++;
      const correct = String(question.options[question.correctIndex] || "");
      const distractors = question.options.filter((_, index) => index !== question.correctIndex).map(String);
      const latinPattern = new RegExp("\\b(?:N\\.|M\\.|A\\.|V\\.|C\\.|S\\.|P\\.|D\\.|T\\.|G\\.|L\\.|R\\.|X\\.|I\\.|II\\.|III\\.|IV\\.|V\\.|VI\\.|VII\\.|VIII\\.|IX\\.|X\\.)\\b|[A-Z][a-z]{3,}");
      if (latinPattern.test(correct) && distractors.every((option) => !latinPattern.test(option))) latinOnlyCorrectAnswers++;
      const maxDistractorLength = Math.max(...distractors.map((option) => option.trim().length));
      if (correct.trim().length > maxDistractorLength * 1.35 && correct.trim().length - maxDistractorLength >= 20) longCorrectAnswerFlags++;
    }
    if (Math.max(...positions) - Math.min(...positions) > 1) unbalancedAnswerSets++;
  }
}
if (unbalancedAnswerSets) fail("Correct answer positions are not evenly distributed in " + unbalancedAnswerSets + " test sets.");
else pass("Correct answer positions are balanced across A/B/C/D in all 32 test sets.");
if (latinOnlyCorrectAnswers) fail("There are " + latinOnlyCorrectAnswers + " correct options distinguished by Latin-only wording.");
else pass("No correct option is distinguished solely by Latin terminology.");
if (longCorrectAnswerFlags) console.warn("REVIEW", longCorrectAnswerFlags + " questions have a correct option substantially longer than every distractor; wording review is still required.");
else pass("No strong correct-answer length cues were detected.");

const supabaseConfig = fs.readFileSync(path.join(root, "supabase/config.toml"), "utf8");
const deployWorkflow = fs.readFileSync(path.join(root, ".github/workflows/deploy-telegram-auth.yml"), "utf8");
if (!supabaseConfig.includes("[functions.submit-test-attempt]\nverify_jwt = false") ||
    !deployWorkflow.includes("functions deploy submit-test-attempt") ||
    !deployWorkflow.includes("functions deploy telegram-auth --project-ref ispgwamqnlkqlnjpxtuo --no-verify-jwt --yes") ||
    !deployWorkflow.includes("--no-verify-jwt")) {
  fail("Guest test submission must be deployed with gateway JWT verification disabled.");
} else pass("Guest test submission deployment settings are present.");

const libraryMigration = fs.readFileSync(path.join(root, "supabase/migrations/202612130002_enforce_active_user_library_access.sql"), "utf8");
const requiredPolicies = [
  "library documents readable by audience",
  "admins add shared or users add personal documents",
  "admins or owners update library documents",
  "admins or owners delete library documents",
  "library files readable by audience",
  "admins upload shared or users upload personal files",
  "admins or owners update library files",
  "admins or owners delete library files",
];
const missingPolicies = requiredPolicies.filter((policy) => !libraryMigration.includes(policy));
const activeChecks = libraryMigration.split("public.is_active_user()").length - 1;
if (missingPolicies.length || activeChecks < 10) {
  fail("The library security migration is missing active-user checks or policies.");
} else pass("Library access policies require an active account.");

for (const file of ["supabase/functions/teacher-role/index.ts", "supabase/functions/teacher-tests/index.ts"]) {
  const source = fs.readFileSync(path.join(root, file), "utf8");
  if (!source.includes('replace(/^Bearer\\s+/i,"").trim()')) {
    fail(file + " does not normalize the Authorization Bearer token correctly.");
  } else pass(file + ": Bearer token parsing is valid.");
}

if (failures.length) {
  for (const failure of failures) console.error("FAIL", failure);
  process.exitCode = 1;
} else {
  console.log("All application smoke checks passed.");
}


const moderationMigration = fs.readFileSync(path.join(root, "supabase/migrations/202612130005_admin_moderation_system.sql"), "utf8");
const moderationFunction = fs.readFileSync(path.join(root, "supabase/functions/moderation-admin/index.ts"), "utf8");
const moderationRequirements = [
  "create table if not exists public.moderation_cases",
  "moderation_status",
  "alter table public.moderation_cases enable row level security",
  "revoke all on public.moderation_cases from anon, authenticated",
  "guard_profile_status",
];
if (moderationRequirements.some((item) => !moderationMigration.includes(item))) {
  fail("Administration/moderation migration is missing required schema or security controls.");
} else pass("Administration/moderation migration includes protected reports and test moderation fields.");
const moderationActions = ["list_users", "set_role", "set_status", "report", "list_cases", "update_case", "list_tests", "moderate_test", "list_audit"];
if (moderationActions.some((action) => !moderationFunction.includes('action === "' + action + '"'))) {
  fail("The moderation Edge Function is missing one or more required actions.");
} else pass("Moderation Edge Function exposes the required server-validated actions.");
if (!moderationFunction.includes('actorRoles.includes("admin")') ||
    !moderationFunction.includes('actorRoles.includes("moderator")') ||
    !moderationFunction.includes("last administrator role cannot be removed") ||
    !moderationFunction.includes("Moderators cannot suspend administrators or moderators")) {
  fail("Role hierarchy or administrator-protection checks are missing.");
} else pass("Role hierarchy and administrator-protection checks are present.");
if (!supabaseConfig.includes("[functions.moderation-admin]\nverify_jwt = false") ||
    !deployWorkflow.includes("supabase functions deploy moderation-admin --project-ref ispgwamqnlkqlnjpxtuo --no-verify-jwt --yes")) {
  fail("The moderation Edge Function is missing from Supabase configuration or deployment.");
} else pass("Moderation Edge Function is configured and included in deployment.");
const teacherTestsFunction = fs.readFileSync(path.join(root, "supabase/functions/teacher-tests/index.ts"), "utf8");
if (!teacherTestsFunction.includes("moderation_status") ||
    !teacherTestsFunction.includes("cannot be published")) {
  fail("Teacher test publishing must respect moderation restrictions.");
} else pass("Teacher publishing cannot bypass test moderation.");
if (!moderationMigration.includes("t.moderation_status = 'active'") ||
    !moderationMigration.includes("create or replace function public.get_published_test")) {
  fail("The public test RPC must reject tests restricted by moderation.");
} else pass("Public test delivery excludes tests restricted by moderation.");
if (!html.includes('id="btn-admin-moderation"') ||
    !html.includes("window.medicalOpenAdminUsers") ||
    !html.includes("window.medicalOpenModeration") ||
    html.includes("Керування користувачами додамо окремим етапом")) {
  fail("The administrator user-management or moderation interface is missing.");
} else pass("Administrator user-management and moderation interfaces replace the placeholder.");

const learningMigration = fs.readFileSync(path.join(root, "supabase/migrations/202612130003_learning_sync.sql"), "utf8");
const learningRequirements = [
  "create table if not exists public.quiz_attempts",
  "create table if not exists public.quiz_progress",
  "alter table public.quiz_attempts enable row level security",
  "alter table public.quiz_progress enable row level security",
  "public.is_active_user()",
  "quiz_attempts_user_client_id_unique",
];
const missingLearningRequirements = learningRequirements.filter((item) => !learningMigration.includes(item));
if (missingLearningRequirements.length) fail("Learning sync migration is missing required tables, RLS, or idempotency constraints.");
else pass("Learning history and progress tables have RLS, active-user policies, and idempotency.");

if (!html.includes('from("quiz_attempts")') || !html.includes('from("quiz_progress")') ||
    !html.includes("learningStorageKey") || !html.includes('addEventListener("medical-auth-ready", syncLearningData)')) {
  fail("The browser app is missing account-scoped Supabase learning synchronization.");
} else pass("The browser app synchronizes account-scoped quiz history and progress.");
