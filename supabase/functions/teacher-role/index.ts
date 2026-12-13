import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const cors = { "Access-Control-Allow-Origin":"*", "Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods":"POST, OPTIONS" };
const reply = (status:number, body:unknown) => new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json"}});
Deno.serve(async (req:Request) => {
  if(req.method==="OPTIONS") return new Response("ok",{headers:cors});
  if(req.method!=="POST") return reply(405,{error:"Method not allowed"});
  const url=Deno.env.get("SUPABASE_URL"), anon=Deno.env.get("SUPABASE_ANON_KEY"), service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if(!url||!anon||!service) return reply(500,{error:"Server configuration is incomplete"});
  const auth=req.headers.get("Authorization")||"";
  const jwt=auth.replace(/^Bearer\s+/i,"").trim();
  if(!jwt) return reply(401,{error:"Authentication required"});
  const caller=createClient(url,anon,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data:authData,error:authError}=await caller.auth.getUser(jwt);
  if(authError||!authData.user) return reply(401,{error:"Invalid session"});
  const userId=authData.user.id;
  const admin=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data:profile,error:profileError}=await admin.from("profiles").select("status").eq("id",userId).maybeSingle();
  if(profileError) return reply(500,{error:"Could not verify account status"});
  if(profile?.status!=="active") return reply(403,{error:"Account is not active"});
  const {data:roles,error:rolesError}=await admin.from("user_roles").select("role").eq("user_id",userId);
  if(rolesError) return reply(500,{error:"Could not verify permissions"});
  const roleList=(roles||[]).map((r:any)=>r.role);
  const isAdmin=roleList.includes("admin");
  let body:any;try{body=await req.json();}catch{return reply(400,{error:"Invalid JSON"});}
  const action=body?.action;
  if(action==="apply"){
    if(roleList.includes("teacher")) return reply(200,{status:"approved",already_teacher:true});
    const message=String(body.message||"").trim();
    if(message.length>1000) return reply(400,{error:"Application message is too long"});
    const {data:existing,error:findError}=await admin.from("teacher_role_requests").select("id,status,requested_at,review_note").eq("user_id",userId).order("requested_at",{ascending:false}).limit(1).maybeSingle();
    if(findError) return reply(500,{error:"Could not check existing application"});
    if(existing?.status==="pending") return reply(200,{request:existing});
    const {data,error}=await admin.from("teacher_role_requests").insert({user_id:userId,message,status:"pending"}).select("id,status,requested_at").single();
    if(error) return reply(500,{error:"Could not submit application"});
    return reply(201,{request:data});
  }
  if(action==="my_status"){
    const {data,error}=await admin.from("teacher_role_requests").select("id,status,message,requested_at,reviewed_at,review_note").eq("user_id",userId).order("requested_at",{ascending:false}).limit(1).maybeSingle();
    if(error) return reply(500,{error:"Could not load application status"});
    return reply(200,{is_teacher:roleList.includes("teacher"),request:data||null});
  }
  if(action==="list_pending"){
    if(!isAdmin) return reply(403,{error:"Administrator permission required"});
    const {data,error}=await admin.from("teacher_role_requests").select("id,user_id,message,status,requested_at").eq("status","pending").order("requested_at",{ascending:true});
    if(error) return reply(500,{error:"Could not load applications"});
    const ids=(data||[]).map((x:any)=>x.user_id);
    const {data:profiles}=ids.length?await admin.from("profiles").select("id,display_name").in("id",ids):{data:[]};
    const names=new Map((profiles||[]).map((p:any)=>[p.id,p.display_name]));
    return reply(200,{requests:(data||[]).map((x:any)=>({...x,display_name:names.get(x.user_id)||"Користувач"}))});
  }
  if(action==="review"){
    if(!isAdmin) return reply(403,{error:"Administrator permission required"});
    const id=String(body.request_id||""), decision=body.decision;
    if(!id||!["approved","rejected"].includes(decision)) return reply(400,{error:"request_id and approved/rejected decision are required"});
    const {data:request,error:requestError}=await admin.from("teacher_role_requests").select("id,user_id,status").eq("id",id).maybeSingle();
    if(requestError||!request) return reply(404,{error:"Application not found"});
    if(request.status!=="pending") return reply(409,{error:"Application has already been reviewed"});
    if(decision==="approved"){
      const {error:grantError}=await admin.from("user_roles").upsert({user_id:request.user_id,role:"teacher",granted_by:userId},{onConflict:"user_id,role"});
      if(grantError) return reply(500,{error:"Could not grant teacher role"});
    }
    const note=String(body.review_note||"").trim().slice(0,1000);
    const {data,error:updateError}=await admin.from("teacher_role_requests").update({status:decision,reviewed_by:userId,reviewed_at:new Date().toISOString(),review_note:note}).eq("id",id).eq("status","pending").select("id,status,reviewed_at").single();
    if(updateError) return reply(500,{error:"Could not record application review"});
    await admin.from("moderation_audit").insert({actor_id:userId,action:decision==="approved"?"teacher_role.approved":"teacher_role.rejected",target_user_id:request.user_id,details:{request_id:id,review_note:note}});
    return reply(200,{request:data});
  }
  return reply(400,{error:"Unknown action"});
});
