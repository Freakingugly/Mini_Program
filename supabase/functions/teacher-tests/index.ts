import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
const reply=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json"}});
Deno.serve(async(req:Request)=>{ try {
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
  if(limit!==null&&(!Number.isInteger(limit)||limit<1||limit>86400))return reply(400,{error:"Time limit must be 60–86400 seconds"});
  const {data,error}=await db.from("custom_tests").insert({owner_id:uid,title,description,questions,is_published:body.is_published===true,allow_guest:body.allow_guest!==false,allow_account:body.allow_account!==false,time_limit_seconds:limit}).select("id,title,description,share_token,is_published,created_at").single();
  if(error)return reply(500,{error:"Could not create test"});
  return reply(201,{test:data});
 }
 if(action==="list"||action==="history"){
  const archivedOnly=action==="history";
  let query=db.from("custom_tests").select("id,title,description,share_token,is_published,allow_guest,allow_account,time_limit_seconds,questions,created_at,updated_at").eq("owner_id",uid);
  query=archivedOnly?query.like("title","[Скинуто] %"):query.not("title","like","[Скинуто] %");
  const {data,error}=await query.order(archivedOnly?"updated_at":"created_at",{ascending:false});
  if(error)return reply(500,{error:"Could not load tests"});
  return reply(200,{tests:data||[]});
 }
 if(action==="update"){
  const id=String(body.test_id||"");
  const title=String(body.title||"").trim();
  const description=String(body.description||"").trim();
  const questions=body.questions;
  if(!/^[0-9a-f-]{36}$/i.test(id))return reply(400,{error:"A valid test_id is required"});
  if(title.length<1||title.length>160)return reply(400,{error:"Title must be 1–160 characters"});
  if(description.length>2000||!Array.isArray(questions)||questions.length<1||questions.length>100)return reply(400,{error:"Description or question count is invalid"});
  for(const [i,q] of questions.entries()){
   if(typeof q?.prompt!=="string"||!q.prompt.trim()||q.prompt.length>2000||!Array.isArray(q.options)||q.options.length<2||q.options.length>8||!Number.isInteger(q.correct_index)||q.correct_index<0||q.correct_index>=q.options.length||q.options.some((x:any)=>typeof x!=="string"||!x.trim()||x.length>500))return reply(400,{error:"Invalid question format at question "+(i+1)});
  }
  const limit=body.time_limit_seconds==null?null:Number(body.time_limit_seconds);
  if(limit!==null&&(!Number.isInteger(limit)||limit<1||limit>86400))return reply(400,{error:"Time limit must be 60–86400 seconds"});
  const userDb=createClient(url,anon,{global:{headers:{Authorization:"Bearer "+jwt}},auth:{persistSession:false,autoRefreshToken:false}});
  const {data,error}=await userDb.rpc("update_teacher_custom_test",{
   p_test_id:id,p_title:title,p_description:description,p_questions:questions,
   p_time_limit_seconds:limit,p_allow_guest:body.allow_guest!==false,p_allow_account:body.allow_account!==false
  });
  if(error){
   console.error("update_teacher_custom_test failed:",error.message,error.code);
   const status=error.code==="P0002"?404:error.code==="42501"?403:error.code==="22023"?400:500;
   return reply(status,{error:error.message||"Could not update test"});
  }
  const test=Array.isArray(data)?data[0]:data;
  if(!test)return reply(404,{error:"Test not found or unavailable"});
  return reply(200,{test});
 }
 if(action==="publish"){
  const id=String(body.test_id||"");
  if(!/^[0-9a-f-]{36}$/i.test(id))return reply(400,{error:"A valid test_id is required"});
  if(typeof body.is_published!=="boolean")return reply(400,{error:"is_published must be boolean"});
  const {data:publishTarget,error:publishLookupError}=await db.from("custom_tests")
   .select("moderation_status").eq("id",id).eq("owner_id",uid).maybeSingle();
  if(publishLookupError)return reply(500,{error:"Could not verify test moderation status"});
  if(!publishTarget)return reply(404,{error:"Test not found"});
  if(body.is_published&&publishTarget.moderation_status!=="active")
   return reply(403,{error:"This test is restricted by moderation and cannot be published"});
  const userDb=createClient(url,anon,{global:{headers:{Authorization:"Bearer "+jwt}},auth:{persistSession:false,autoRefreshToken:false}});
  const {data,error}=await userDb.rpc("publish_custom_test",{p_test_id:id,p_is_published:body.is_published});
  if(error){
   console.error("publish_custom_test failed:",error.message,error.code);
   const status=error.code==="P0002"?404:error.code==="42501"?403:500;
   return reply(status,{error:error.message||"Could not update publication"});
  }
  const test=Array.isArray(data)?data[0]:data;
  if(!test)return reply(404,{error:"Test not found"});
  return reply(200,{test});
 }
 if(action==="delete"){
  const id=String(body.test_id||"");
  if(!/^[0-9a-f-]{36}$/i.test(id))return reply(400,{error:"A valid test_id is required"});
  const {data:test,error:findError}=await db.from("custom_tests").select("id,title,is_published").eq("id",id).eq("owner_id",uid).maybeSingle();
  if(findError){console.error("delete test lookup failed:",findError.message);return reply(500,{error:"Could not find test"});}
  if(!test)return reply(404,{error:"Test not found"});
  if(String(test.title||"").startsWith("[Скинуто] "))return reply(200,{archived:true,already_archived:true});
  const archivedTitle=("[Скинуто] "+String(test.title||"Тест")).slice(0,160);
  const {data:updated,error:updateError}=await db.from("custom_tests")
   .update({title:archivedTitle,is_published:false,updated_at:new Date().toISOString()})
   .eq("id",id).eq("owner_id",uid)
   .select("id,title,is_published").maybeSingle();
  if(updateError||!updated){
   console.error("delete test archive failed:",updateError?.message||"No row updated");
   return reply(500,{error:"Could not remove test from active list"});
  }
  const {data:archivedRows,error:historyError}=await db.from("custom_tests").select("id,updated_at")
   .eq("owner_id",uid).like("title","[Скинуто] %").order("updated_at",{ascending:false});
  if(historyError){console.error("archive retention lookup failed:",historyError.message);return reply(500,{error:"Test archived, but history cleanup failed"});}
  const excess=(archivedRows||[]).slice(5),ids=excess.map((x:any)=>x.id);
  let pruned=0;
  if(ids.length){
   const {error:purgeError}=await db.from("custom_tests").delete().eq("owner_id",uid).in("id",ids);
   if(purgeError){console.error("archive retention cleanup failed:",purgeError.message);return reply(500,{error:"Test archived, but history cleanup failed"});}
   pruned=ids.length;
  }
  return reply(200,{archived:true,test:updated,pruned,history_limit:5});
 }

 if(action==="bank_list"){
  const {data,error}=await db.from("teacher_question_bank").select("id,prompt,options,correct_index,subject,topic,difficulty,created_at,updated_at").eq("owner_id",uid).order("updated_at",{ascending:false}).limit(500);
  if(error){console.error("question bank list:",error.message);return reply(500,{error:"Не вдалося завантажити банк запитань"});}
  return reply(200,{questions:data||[]});
 }
 if(action==="bank_save"){
  const q=body.question||{},prompt=String(q.prompt||"").trim(),options=q.options,correct=Number(q.correct_index);
  if(!prompt||prompt.length>2000||!Array.isArray(options)||options.length<2||options.length>8||options.some((x:any)=>typeof x!=="string"||!x.trim()||x.length>500)||!Number.isInteger(correct)||correct<0||correct>=options.length)return reply(400,{error:"Перевір текст запитання та варіанти відповідей"});
  const id=String(q.id||"");
  const difficulty=["easy","medium","hard"].includes(String(q.difficulty||"medium"))?String(q.difficulty||"medium"):"medium";
  const payload={owner_id:uid,prompt,options,correct_index:correct,subject:String(q.subject||"").trim().slice(0,120),topic:String(q.topic||"").trim().slice(0,120),difficulty,updated_at:new Date().toISOString()};
  let query;
  if(id){
   if(!/^[0-9a-f-]{36}$/i.test(id))return reply(400,{error:"Некоректний ID запитання"});
   query=db.from("teacher_question_bank").update(payload).eq("id",id).eq("owner_id",uid);
  }else query=db.from("teacher_question_bank").insert(payload);
  const {data,error}=await query.select("id,prompt,options,correct_index,subject,topic,difficulty,created_at,updated_at").single();
  if(error){console.error("question bank save:",error.message);return reply(500,{error:"Не вдалося зберегти запитання"});}
  return reply(200,{question:data});
 }
 if(action==="bank_delete"){
  const id=String(body.question_id||"");if(!/^[0-9a-f-]{36}$/i.test(id))return reply(400,{error:"Некоректний ID запитання"});
  const {data,error}=await db.from("teacher_question_bank").delete().eq("id",id).eq("owner_id",uid).select("id").maybeSingle();
  if(error)return reply(500,{error:"Не вдалося видалити запитання"});
  if(!data)return reply(404,{error:"Запитання не знайдено"});
  return reply(200,{deleted:true});
 }
 if(action==="results"){
  const id=String(body.test_id||"");if(!id)return reply(400,{error:"test_id is required"});
  const {data:test,error:testErr}=await db.from("custom_tests").select("id,title,questions").eq("id",id).eq("owner_id",uid).maybeSingle();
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
  const questionStats=(Array.isArray(test.questions)?test.questions:[]).map((q:any,index:number)=>{
   let answered=0,correct=0;
   for(const a of rows){const ans=Array.isArray(a.answers)?a.answers.find((x:any)=>Number(x.question_index)===index):null;if(ans&&Number.isInteger(Number(ans.selected_index))){answered++;if(Number(ans.selected_index)===Number(q.correct_index))correct++;}}
   return {question_index:index,prompt:String(q.prompt||("Запитання "+(index+1))),attempts:answered,correct,wrong:answered-correct,error_rate:answered?Number((((answered-correct)/answered)*100).toFixed(1)):0};
  }).sort((a:any,b:any)=>b.error_rate-a.error_rate);
  const averageScore=rows.length?Number((rows.reduce((sum:number,a:any)=>sum+Number(a.score_percent||0),0)/rows.length).toFixed(1)):0;
  const averageCorrect=rows.length?Number((rows.reduce((sum:number,a:any)=>sum+(Number(a.total_count)>0?Number(a.correct_count)/Number(a.total_count)*100:0),0)/rows.length).toFixed(1)):0;
  const averageTime=rows.length?Math.round(rows.reduce((sum:number,a:any)=>sum+Number(a.elapsed_seconds||0),0)/rows.length):0;
  const dailyMap=new Map<string,number>();
  for(const a of rows){const day=String(a.submitted_at||"").slice(0,10);if(day)dailyMap.set(day,(dailyMap.get(day)||0)+1);}
  const daily=[...dailyMap.entries()].sort((a,b)=>a[0].localeCompare(b[0])).slice(-14).map(([date,count])=>({date,count}));
  return reply(200,{test,attempts_count:rows.length,participants,statistics:{average_score_percent:averageScore,average_correct_percent:averageCorrect,average_elapsed_seconds:averageTime,hardest_questions:questionStats.slice(0,5),daily}});

 }
 return reply(400,{error:"Unknown action"});
 } catch(error) { console.error("teacher-tests unhandled error:", error); return reply(500,{error:error instanceof Error ? error.message : String(error)}); }
});
