import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
const reply=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json"}});
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return reply(405,{error:"Method not allowed"});
 const url=Deno.env.get("SUPABASE_URL"),anon=Deno.env.get("SUPABASE_ANON_KEY"),service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(!url||!anon||!service)return reply(500,{error:"Server configuration is incomplete"});
 const jwt=(req.headers.get("Authorization")||"").replace(/^Bearer\s+/i,"").trim();if(!jwt)return reply(401,{error:"Authentication required"});
 const caller=createClient(url,anon,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data:auth,error:authErr}=await caller.auth.getUser(jwt);if(authErr||!auth.user)return reply(401,{error:"Invalid session"});
 const db=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}}),uid=auth.user.id;
 const {data:profile}=await db.from("profiles").select("status").eq("id",uid).maybeSingle();
 if(profile?.status!=="active")return reply(403,{error:"Account is not active"});
 const {data:roles,error:roleErr}=await db.from("user_roles").select("role").eq("user_id",uid);
 if(roleErr)return reply(500,{error:"Could not verify role"});
 const roleList=(roles||[]).map((x:any)=>x.role);
 if(!roleList.includes("teacher")&&!roleList.includes("admin"))return reply(403,{error:"Teacher role is required"});
 let body:any;try{body=await req.json();}catch{return reply(400,{error:"Invalid JSON"});}
 const action=body?.action;
 if(action==="create"){
  const title=String(body.title||"").trim(),description=String(body.description||"").trim(),questions=body.questions;
  if(title.length<1||title.length>160)return reply(400,{error:"Title must be 1–160 characters"});
  if(description.length>2000||!Array.isArray(questions)||questions.length<1||questions.length>100)return reply(400,{error:"Description or question count is invalid"});
  for(const [i,q] of questions.entries()){
   if(typeof q?.prompt!=="string"||!q.prompt.trim()||q.prompt.length>2000||!Array.isArray(q.options)||q.options.length<2||q.options.length>8||!Number.isInteger(q.correct_index)||q.correct_index<0||q.correct_index>=q.options.length||q.options.some((x:any)=>typeof x!=="string"||!x.trim()||x.length>500))return reply(400,{error:"Invalid question format at question "+(i+1)});
  }
  const limit=body.time_limit_seconds==null?null:Number(body.time_limit_seconds);
  if(limit!==null&&(!Number.isInteger(limit)||limit<60||limit>86400))return reply(400,{error:"Time limit must be 60–86400 seconds"});
  const {data,error}=await db.from("custom_tests").insert({owner_id:uid,title,description,questions,is_published:body.is_published===true,allow_guest:body.allow_guest!==false,allow_account:body.allow_account!==false,time_limit_seconds:limit}).select("id,title,description,share_token,is_published,created_at").single();
  if(error)return reply(500,{error:"Could not create test"});
  return reply(201,{test:data});
 }
 if(action==="list"){
  const {data,error}=await db.from("custom_tests").select("id,title,description,share_token,is_published,allow_guest,allow_account,time_limit_seconds,questions,created_at,updated_at").eq("owner_id",uid).order("created_at",{ascending:false});
  if(error)return reply(500,{error:"Could not load tests"});
  return reply(200,{tests:data||[]});
 }
 if(action==="update"){
  const id=String(body.test_id||"");
  const title=String(body.title||"").trim(),description=String(body.description||"").trim(),questions=body.questions;
  if(!/^[0-9a-f-]{36}$/i.test(id))return reply(400,{error:"A valid test_id is required"});
  if(title.length<1||title.length>160)return reply(400,{error:"Title must be 1–160 characters"});
  if(description.length>2000||!Array.isArray(questions)||questions.length<1||questions.length>100)return reply(400,{error:"Description or question count is invalid"});
  for(const [i,q] of questions.entries()){
   if(typeof q?.prompt!=="string"||!q.prompt.trim()||q.prompt.length>2000||!Array.isArray(q.options)||q.options.length<2||q.options.length>8||!Number.isInteger(q.correct_index)||q.correct_index<0||q.correct_index>=q.options.length||q.options.some((x:any)=>typeof x!=="string"||!x.trim()||x.length>500))return reply(400,{error:"Invalid question format at question "+(i+1)});
  }
  const limit=body.time_limit_seconds==null?null:Number(body.time_limit_seconds);
  if(limit!==null&&(!Number.isInteger(limit)||limit<60||limit>86400))return reply(400,{error:"Time limit must be 60–86400 seconds"});
  const {data,error}=await db.from("custom_tests").update({
   title,description,questions,time_limit_seconds:limit,
   allow_guest:body.allow_guest!==false,allow_account:body.allow_account!==false,
   is_published:false,updated_at:new Date().toISOString()
  }).eq("id",id).eq("owner_id",uid).neq("moderation_status","removed")
    .select("id,title,description,share_token,is_published,updated_at").maybeSingle();
  if(error)return reply(500,{error:"Could not update test"});
  if(!data)return reply(404,{error:"Test not found or unavailable"});
  return reply(200,{test:data});
 }
 if(action==="publish"){
  const id=String(body.test_id||"");if(!id)return reply(400,{error:"test_id is required"});
  if(body.is_published===true){
   const {data:moderation,error:moderationError}=await db.from("custom_tests").select("moderation_status").eq("id",id).eq("owner_id",uid).maybeSingle();
   if(moderationError)return reply(500,{error:"Could not verify test moderation status"});
   if(!moderation)return reply(404,{error:"Test not found"});
   if(moderation.moderation_status!=="active")return reply(403,{error:"This test is restricted by moderation and cannot be published."});
  }
  const {data,error}=await db.from("custom_tests").update({is_published:body.is_published===true,updated_at:new Date().toISOString()}).eq("id",id).eq("owner_id",uid).select("id,is_published,share_token").maybeSingle();
  if(error)return reply(500,{error:"Could not update publication"});
  if(!data)return reply(404,{error:"Test not found"});
  return reply(200,{test:data});
 }
 if(action==="results"){
  const id=String(body.test_id||"");if(!id)return reply(400,{error:"test_id is required"});
  const {data:test,error:testErr}=await db.from("custom_tests").select("id,title").eq("id",id).eq("owner_id",uid).maybeSingle();
  if(testErr||!test)return reply(404,{error:"Test not found"});
  const {data:attempts,error}=await db.from("test_attempts").select("id,student_user_id,guest_name,guest_group,score_percent,correct_count,total_count,elapsed_seconds,answers,submitted_at").eq("test_id",id).order("submitted_at",{ascending:false});
  if(error)return reply(500,{error:"Could not load test results"});
  const rows=attempts||[],userIds=[...new Set(rows.map((x:any)=>x.student_user_id).filter(Boolean))];
  const {data:profiles}=userIds.length?await db.from("profiles").select("id,display_name").in("id",userIds):{data:[]};
  const nameMap=new Map((profiles||[]).map((p:any)=>[p.id,p.display_name]));
  const grouped=new Map<string,any>();
  for(const a of rows){
   const participant=a.student_user_id?"user:"+a.student_user_id:"guest:"+String(a.guest_name||"").toLowerCase()+":"+String(a.guest_group||"").toLowerCase();
   const name=a.student_user_id?(nameMap.get(a.student_user_id)||"Студент"):(a.guest_name||"Гість");
   if(!grouped.has(participant))grouped.set(participant,{participant,name,group:a.guest_group||"",attempt_count:0,average_score_percent:0,average_elapsed_seconds:0,average_seconds_per_question:0,attempts:[],_score:0,_time:0,_questions:0});
   const g=grouped.get(participant);g.attempt_count++;g._score+=Number(a.score_percent);g._time+=Number(a.elapsed_seconds);g._questions+=Number(a.total_count);
   g.attempts.push({id:a.id,score_percent:a.score_percent,correct_count:a.correct_count,total_count:a.total_count,elapsed_seconds:a.elapsed_seconds,submitted_at:a.submitted_at,answers:a.answers});
  }
  const participants=[...grouped.values()].map(g=>{g.average_score_percent=Number((g._score/g.attempt_count).toFixed(1));g.average_elapsed_seconds=Math.round(g._time/g.attempt_count);g.average_seconds_per_question=g._questions?Number((g._time/g._questions).toFixed(1)):0;delete g._score;delete g._time;delete g._questions;return g;});
  return reply(200,{test,attempts_count:rows.length,participants});
 }
 return reply(400,{error:"Unknown action"});
});
