import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const allowedRoles = ["student", "teacher", "moderator", "admin"] as const;
const ROOT_OWNER_ID = "9d995594-9afa-4cb7-966b-660b5a15f6e9";
type Role = typeof allowedRoles[number];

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
  const { data: authData, error: authError } = await caller.auth.getUser(jwt);
  if (authError || !authData.user) return reply(401, { error: "Invalid session" });

  const db = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
  const actorId = authData.user.id;
  const isRootOwner = actorId === ROOT_OWNER_ID;
  const { data: actorProfile, error: actorProfileError } = await db
    .from("profiles").select("status").eq("id", actorId).maybeSingle();
  if (actorProfileError) return reply(500, { error: "Could not verify account status" });
  if (actorProfile?.status !== "active") return reply(403, { error: "Account is not active" });

  const { data: actorRoleRows, error: actorRolesError } = await db
    .from("user_roles").select("role").eq("user_id", actorId);
  if (actorRolesError) return reply(500, { error: "Could not verify permissions" });
  const actorRoles = (actorRoleRows || []).map((row: { role: string }) => row.role);
  const isAdmin = actorRoles.includes("admin");
  const isModerator = isAdmin || actorRoles.includes("moderator");

  let body: any;
  try { body = await req.json(); } catch { return reply(400, { error: "Invalid JSON" }); }
  const action = String(body?.action || "");

  const audit = async (event: string, targetUserId: string | null, targetTestId: string | null, details: Record<string, unknown> = {}) => {
    const { error } = await db.from("moderation_audit").insert({
      actor_id: actorId, action: event, target_user_id: targetUserId, target_test_id: targetTestId, details,
    });
    if (error) console.error("Moderation audit write failed:", error.message);
    return !error;
  };
  const staffRequired = () => isModerator
    ? null
    : reply(403, { error: "Moderator or administrator permission required" });
  const adminRequired = () => (isAdmin || isRootOwner)
    ? null
    : reply(403, { error: "Administrator permission required" });

  if (action === "report") {
    const targetType = body.target_type;
    const targetId = String(body.target_id || "");
    const reason = String(body.reason || "").trim();
    const details = String(body.details || "").trim();
    if (!["user", "test"].includes(targetType) || !/^[0-9a-f-]{36}$/i.test(targetId) ||
        reason.length < 3 || reason.length > 120 || details.length > 2000) {
      return reply(400, { error: "Invalid report details" });
    }
    const table = targetType === "user" ? "profiles" : "custom_tests";
    const { data: target, error: targetError } = await db.from(table).select("id").eq("id", targetId).maybeSingle();
    if (targetError) return reply(500, { error: "Could not verify report target" });
    if (!target) return reply(404, { error: "Report target not found" });
    const { data, error } = await db.from("moderation_cases").insert({
      reporter_id: actorId, target_type: targetType, target_id: targetId, reason, details,
    }).select("id,status,created_at").single();
    if (error) return reply(500, { error: "Could not submit report" });
    await audit("moderation_case.submitted", targetType === "user" ? targetId : null, targetType === "test" ? targetId : null, { report_id: data.id, reason });
    return reply(201, { report: data });
  }

  if (action === "list_users") {
    const denied = adminRequired(); if (denied) return denied;
    const page = Math.max(1, Math.min(1000, Number(body.page) || 1));
    const perPage = Math.max(1, Math.min(100, Number(body.per_page) || 50));
    const { data: authList, error: authListError } = await db.auth.admin.listUsers({ page, perPage });
    if (authListError) return reply(500, { error: "Could not load user accounts" });
    const users = authList.users || [];
    const ids = users.map((user: any) => user.id);
    const [{ data: profiles, error: profilesError }, { data: roles, error: rolesError }] = await Promise.all([
      ids.length ? db.from("profiles").select("id,display_name,status,created_at,updated_at").in("id", ids) : Promise.resolve({ data: [], error: null }),
      ids.length ? db.from("user_roles").select("user_id,role,granted_by,created_at").in("user_id", ids) : Promise.resolve({ data: [], error: null }),
    ]);
    if (profilesError || rolesError) return reply(500, { error: "Could not load user profiles or roles" });
    const profileMap = new Map((profiles || []).map((p: any) => [p.id, p]));
    const roleMap = new Map<string, any[]>();
    for (const row of roles || []) roleMap.set(row.user_id, [...(roleMap.get(row.user_id) || []), row]);
    let result = users.map((user: any) => {
      const profile: any = profileMap.get(user.id) || {};
      return {
        id: user.id, email: user.email || "", display_name: profile.display_name || user.user_metadata?.display_name || "",
        status: profile.status || "unknown", roles: (roleMap.get(user.id) || []).map((r: any) => r.role),
        created_at: user.created_at, last_sign_in_at: user.last_sign_in_at || null,
      };
    });
    const search = String(body.search || "").trim().toLocaleLowerCase();
    const status = String(body.status || "");
    const role = String(body.role || "");
    if (search) result = result.filter((u: any) => u.email.toLocaleLowerCase().includes(search) || u.display_name.toLocaleLowerCase().includes(search));
    if (status) result = result.filter((u: any) => u.status === status);
    if (role) result = result.filter((u: any) => u.roles.includes(role));
    return reply(200, { users: result, page, per_page: perPage, has_more: users.length === perPage });
  }

  if (action === "set_role") {
    const denied = adminRequired(); if (denied) return denied;
    const userId = String(body.user_id || "");
    const role = String(body.role || "") as Role;
    const enabled = body.enabled;
    if (!/^[0-9a-f-]{36}$/i.test(userId) || !allowedRoles.includes(role) || typeof enabled !== "boolean") {
      return reply(400, { error: "user_id, valid role and boolean enabled are required" });
    }
    if (userId === actorId) return reply(409, { error: "You cannot change your own roles from this panel" });
    if (userId === ROOT_OWNER_ID && !isRootOwner) {
      return reply(403, { error: "Only the root owner can manage the root owner account" });
    }
    if (role === "admin" && !isRootOwner) {
      return reply(403, { error: "Only the root owner can grant or revoke administrator roles" });
    }
    if (role === "student" && !enabled) return reply(400, { error: "The base student role cannot be removed" });
    const { data: targetUser, error: targetError } = await db.auth.admin.getUserById(userId);
    if (targetError || !targetUser.user) return reply(404, { error: "User not found" });
    if (!enabled && role === "admin") {
      const { data: admins, error: adminsError } = await db.from("user_roles").select("user_id").eq("role", "admin");
      if (adminsError) return reply(500, { error: "Could not verify administrator count" });
      const adminIds = (admins || []).map((row: any) => row.user_id);
      const { data: activeAdmins, error: activeError } = adminIds.length
        ? await db.from("profiles").select("id").in("id", adminIds).eq("status", "active")
        : { data: [] as any[], error: null };
      if (activeError) return reply(500, { error: "Could not verify active administrators" });
      if ((activeAdmins || []).length <= 1 && adminIds.includes(userId)) {
        return reply(409, { error: "The last active administrator role cannot be removed" });
      }
    }
    const change = enabled
      ? await db.from("user_roles").upsert({ user_id: userId, role, granted_by: actorId }, { onConflict: "user_id,role" })
      : await db.from("user_roles").delete().eq("user_id", userId).eq("role", role);
    if (change.error) return reply(500, { error: "Could not update user role" });
    const audited = await audit(enabled ? "user.role.granted" : "user.role.revoked", userId, null, { role });
    return reply(200, { success: true, audit_recorded: audited });
  }

  if (action === "set_status") {
    const denied = staffRequired(); if (denied) return denied;
    const userId = String(body.user_id || "");
    const status = String(body.status || "");
    const reason = String(body.reason || "").trim().slice(0, 1000);
    if (!/^[0-9a-f-]{36}$/i.test(userId) || !["active", "suspended"].includes(status)) {
      return reply(400, { error: "user_id and valid status are required" });
    }
    if (userId === actorId) return reply(409, { error: "You cannot change your own account status" });
    if (userId === ROOT_OWNER_ID && !isRootOwner) {
      return reply(403, { error: "Only the root owner can manage the root owner account" });
    }
    const { data: targetProfile, error: targetProfileError } = await db.from("profiles").select("id,status").eq("id", userId).maybeSingle();
    if (targetProfileError) return reply(500, { error: "Could not load target account" });
    if (!targetProfile) return reply(404, { error: "User not found" });
    const { data: targetRoles, error: targetRolesError } = await db.from("user_roles").select("role").eq("user_id", userId);
    if (targetRolesError) return reply(500, { error: "Could not verify target permissions" });
    const targetRoleList = (targetRoles || []).map((r: any) => r.role);
    if (targetRoleList.includes("admin") && !isRootOwner && status !== targetProfile.status) {
      return reply(403, { error: "Only the root owner can change an administrator account status" });
    }
    if (!isAdmin && targetRoleList.some((r: string) => r === "admin" || r === "moderator")) {
      return reply(403, { error: "Moderators cannot suspend administrators or moderators" });
    }
    if (status === "suspended" && targetRoleList.includes("admin")) {
      const { data: admins, error: adminsError } = await db.from("user_roles").select("user_id").eq("role", "admin");
      if (adminsError) return reply(500, { error: "Could not verify administrator accounts" });
      const adminIds = (admins || []).map((r: any) => r.user_id);
      const { data: activeProfiles, error: activeError } = await db.from("profiles").select("id").in("id", adminIds).eq("status", "active");
      if (activeError) return reply(500, { error: "Could not verify active administrators" });
      if ((activeProfiles || []).length <= 1) return reply(409, { error: "The last active administrator cannot be suspended" });
    }
    const { error } = await db.from("profiles").update({ status, updated_at: new Date().toISOString() }).eq("id", userId);
    if (error) return reply(500, { error: "Could not update account status" });
    const audited = await audit(status === "suspended" ? "user.suspended" : "user.reactivated", userId, null, { reason });
    return reply(200, { success: true, audit_recorded: audited });
  }

  if (action === "create_preassigned_role") {
    const denied = adminRequired(); if (denied) return denied;
    const rawPhone = String(body.phone || "").trim();
    const phone = rawPhone.replace(/[\s().-]/g, "");
    const role = String(body.role || "");
    if (role === "admin" && !isRootOwner) {
      return reply(403, { error: "Only the root owner can preassign administrator roles" });
    }
    if (!/^\+[1-9][0-9]{7,14}$/.test(phone) || !["admin", "moderator"].includes(role)) {
      return reply(400, { error: "Вкажіть номер у міжнародному форматі +380… та роль адміністратора або модератора." });
    }
    const { data, error } = await db.from("preassigned_roles").insert({
      phone_e164: phone, role, created_by: actorId,
    }).select("id,phone_e164,role,status,created_at").single();
    if (error) {
      if (error.code === "23505") return reply(409, { error: "Для цього номера вже є попереднє призначення." });
      return reply(500, { error: "Не вдалося створити попереднє призначення." });
    }
    await db.from("preassigned_role_audit").insert({
      actor_id: actorId, assignment_id: data.id, action: "role.preassigned",
      details: { phone_e164: phone, role },
    });
    return reply(201, { assignment: data });
  }

  if (action === "list_preassigned_roles") {
    const denied = adminRequired(); if (denied) return denied;
    const { data, error } = await db.from("preassigned_roles")
      .select("id,phone_e164,role,status,created_at,claimed_at,claimed_telegram_id")
      .order("created_at", { ascending: false }).limit(100);
    if (error) return reply(500, { error: "Не вдалося завантажити попередні призначення." });
    return reply(200, { assignments: data || [] });
  }

  if (action === "revoke_preassigned_role") {
    const denied = adminRequired(); if (denied) return denied;
    const id = String(body.assignment_id || "");
    if (!/^[0-9a-f-]{36}$/i.test(id)) return reply(400, { error: "Некоректний ідентифікатор призначення." });
    const { data: existingAssignment, error: existingError } = await db.from("preassigned_roles")
      .select("id,role,status").eq("id", id).maybeSingle();
    if (existingError) return reply(500, { error: "Не вдалося перевірити попереднє призначення." });
    if (!existingAssignment || existingAssignment.status !== "pending") return reply(409, { error: "Призначення вже використане або скасоване." });
    if (existingAssignment.role === "admin" && !isRootOwner) {
      return reply(403, { error: "Only the root owner can revoke administrator preassignments" });
    }
    const { data, error } = await db.from("preassigned_roles").update({
      status: "revoked", revoked_by: actorId, revoked_at: new Date().toISOString(),
    }).eq("id", id).eq("status", "pending")
      .select("id,phone_e164,role,status").maybeSingle();
    if (error) return reply(500, { error: "Не вдалося скасувати призначення." });
    if (!data) return reply(409, { error: "Призначення вже використане або скасоване." });
    await db.from("preassigned_role_audit").insert({
      actor_id: actorId, assignment_id: id, action: "role.preassignment_revoked",
      details: { phone_e164: data.phone_e164, role: data.role },
    });
    return reply(200, { assignment: data });
  }

  if (action === "list_tests") {
    const denied = staffRequired(); if (denied) return denied;
    const { data: tests, error } = await db.from("custom_tests")
      .select("id,title,description,owner_id,is_published,moderation_status,moderation_reason,created_at,updated_at,moderated_at,moderated_by")
      .order("updated_at", { ascending: false }).limit(100);
    if (error) return reply(500, { error: "Could not load tests for moderation" });
    const ownerIds = [...new Set((tests || []).map((t: any) => t.owner_id))];
    const { data: owners } = ownerIds.length
      ? await db.from("profiles").select("id,display_name").in("id", ownerIds)
      : { data: [] as any[] };
    const ownerMap = new Map((owners || []).map((p: any) => [p.id, p.display_name]));
    return reply(200, { tests: (tests || []).map((t: any) => ({ ...t, owner_name: ownerMap.get(t.owner_id) || "Користувач" })) });
  }

  if (action === "moderate_test") {
    const denied = staffRequired(); if (denied) return denied;
    const testId = String(body.test_id || "");
    const status = String(body.status || "");
    const reason = String(body.reason || "").trim().slice(0, 1000);
    if (!/^[0-9a-f-]{36}$/i.test(testId) || !["active", "hidden", "removed"].includes(status)) {
      return reply(400, { error: "test_id and valid moderation status are required" });
    }
    const update: Record<string, unknown> = {
      moderation_status: status, moderation_reason: reason, moderated_by: actorId, moderated_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    if (status !== "active") update.is_published = false;
    const { data, error } = await db.from("custom_tests").update(update).eq("id", testId)
      .select("id,title,is_published,moderation_status,moderation_reason").maybeSingle();
    if (error) return reply(500, { error: "Could not update test moderation status" });
    if (!data) return reply(404, { error: "Test not found" });
    const audited = await audit("test.moderated", null, testId, { status, reason });
    return reply(200, { test: data, audit_recorded: audited });
  }

  if (action === "list_cases") {
    const denied = staffRequired(); if (denied) return denied;
    const status = String(body.status || "");
    let query = db.from("moderation_cases").select("*").order("created_at", { ascending: false }).limit(100);
    if (["pending", "reviewing", "resolved", "dismissed"].includes(status)) query = query.eq("status", status);
    const { data: cases, error } = await query;
    if (error) return reply(500, { error: "Could not load moderation reports" });
    const userIds = [...new Set((cases || []).filter((c: any) => c.target_type === "user").map((c: any) => c.target_id))];
    const reporterIds = [...new Set((cases || []).map((c: any) => c.reporter_id).filter(Boolean))];
    const testIds = [...new Set((cases || []).filter((c: any) => c.target_type === "test").map((c: any) => c.target_id))];
    const allProfileIds = [...new Set([...userIds, ...reporterIds])];
    const [{ data: profiles }, { data: tests }] = await Promise.all([
      allProfileIds.length ? db.from("profiles").select("id,display_name").in("id", allProfileIds) : Promise.resolve({ data: [] as any[] }),
      testIds.length ? db.from("custom_tests").select("id,title").in("id", testIds) : Promise.resolve({ data: [] as any[] }),
    ]);
    const profileMap = new Map((profiles || []).map((p: any) => [p.id, p.display_name]));
    const testMap = new Map((tests || []).map((t: any) => [t.id, t.title]));
    return reply(200, { cases: (cases || []).map((c: any) => ({
      ...c, reporter_name: profileMap.get(c.reporter_id) || "Користувач",
      target_name: c.target_type === "user" ? (profileMap.get(c.target_id) || "Користувач") : (testMap.get(c.target_id) || "Тест видалено"),
    })) });
  }

  if (action === "update_case") {
    const denied = staffRequired(); if (denied) return denied;
    const caseId = String(body.case_id || "");
    const status = String(body.status || "");
    const note = String(body.resolution_note || "").trim().slice(0, 2000);
    if (!/^[0-9a-f-]{36}$/i.test(caseId) || !["reviewing", "resolved", "dismissed"].includes(status)) {
      return reply(400, { error: "case_id and valid status are required" });
    }
    const { data, error } = await db.from("moderation_cases").update({
      status, reviewed_by: actorId, reviewed_at: new Date().toISOString(),
      resolution_note: note, updated_at: new Date().toISOString(),
    }).eq("id", caseId).select("id,status,reviewed_at").maybeSingle();
    if (error) return reply(500, { error: "Could not update moderation report" });
    if (!data) return reply(404, { error: "Report not found" });
    const audited = await audit("moderation_case.updated", null, null, { case_id: caseId, status, resolution_note: note });
    return reply(200, { report: data, audit_recorded: audited });
  }

  if (action === "list_audit") {
    const denied = staffRequired(); if (denied) return denied;
    const eventsResult = await db.from("moderation_audit").select("*")
      .order("created_at", { ascending: false }).limit(100);
    if (eventsResult.error) return reply(500, { error: "Could not load audit log" });
    let roleEvents: any[] = [];
    if (isAdmin) {
      const roleResult = await db.from("preassigned_role_audit").select("*")
        .order("created_at", { ascending: false }).limit(100);
      if (roleResult.error) return reply(500, { error: "Could not load audit log" });
      roleEvents = roleResult.data || [];
    }
    const combined = [
      ...(eventsResult.data || []),
      ...roleEvents.map((event: any) => ({
        ...event, actor_id: event.actor_id, action: event.action,
        details: { ...(event.details || {}), assignment_id: event.assignment_id, target_user_id: event.target_user_id },
      })),
    ].sort((a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()).slice(0, 100);
    return reply(200, { events: combined });
  }

  return reply(400, { error: "Unknown action" });
});
