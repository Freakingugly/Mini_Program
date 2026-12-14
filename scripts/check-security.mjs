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
const indexes = read("supabase/migrations/202612140003_index_foreign_key_columns.sql");

check(submit.includes('.eq("moderation_status", "active")'), "Submission endpoint must reject hidden/removed tests.");
check(submit.includes('.eq("is_published", true)'), "Submission endpoint must require published tests.");
check(teacher.includes('if(action==="update")'), "Teacher API must support updating own tests.");
check(teacher.includes('.eq("owner_id",uid).neq("moderation_status","removed")'), "Teacher updates must be owner-scoped and reject removed tests.");
check(teacher.includes('is_published:false'), "Editing a test must unpublish it until re-reviewed.");
check(teacher.includes('time_limit_seconds,questions,created_at,updated_at'), "Teacher list must include question data for editing.");
check(html.includes("data-edit=") && html.includes("Редагувати"), "Teacher UI must expose edit action.");
check(html.includes('action:editingTestId?"update":"create"'), "Teacher UI must route save to create/update.");
check(config.includes('[functions.account-data-reset]\nverify_jwt = true'), "Account reset must require platform JWT verification.");
check((indexes.match(/create index if not exists/g) || []).length === 13, "All 13 Supabase-reported unindexed foreign keys receive covering indexes.");
check(deploy.includes('supabase functions deploy account-data-reset --project-ref ispgwamqnlkqlnjpxtuo --yes') && !deploy.includes('supabase functions deploy account-data-reset --project-ref ispgwamqnlkqlnjpxtuo --no-verify-jwt'), "Deployment workflow must preserve JWT verification for account reset.");

let failed = false;
for (const item of checks) {
  if (item.condition) console.log("PASS", item.message);
  else { console.error("FAIL", item.message); failed = true; }
}
if (failed) process.exit(1);
console.log("Security regression checks passed:", checks.length);
