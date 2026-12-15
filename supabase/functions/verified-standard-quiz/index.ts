import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const corsHeaders = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const SUBJECT_LABELS: Record<string,string> = { anatomy:"Анатомія",biochemistry:"Біохімія",microbiology:"Мікробіологія",pathology:"Патологія",pharmacology:"Фармакологія",physiology:"Нормальна фізіологія",surgery:"Хірургія",therapy:"Терапія" };
const DIFFICULTY_LABELS: Record<string,string> = { basic:"Базовий",medium:"Середній",clinical:"Клінічний / КРОК",mix:"Мікс / Іспит" };
function json(status:number,body:unknown){return new Response(JSON.stringify(body),{status,headers:{...corsHeaders,"Content-Type":"application/json"}});}
function shuffle<T>(items:T[]):T[]{const out=[...items];for(let i=out.length-1;i>0;i--){const j=crypto.getRandomValues(new Uint32Array(1))[0]%(i+1);[out[i],out[j]]=[out[j],out[i]];}return out;}
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:corsHeaders});
 if(req.method!=="POST")return json(405,{error:"Method not allowed"});
 const url=Deno.env.get("SUPABASE_URL"),anon=Deno.env.get("SUPABASE_ANON_KEY"),service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(!url||!anon||!service)return json(500,{error:"Server configuration is incomplete"});
 let p:any;try{p=await req.json();}catch{return json(400,{error:"Invalid JSON body"});}
 const admin=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
 let userId:string|null=null;
 const auth=req.headers.get("Authorization");
 if(auth){
  const bearer=auth.replace(/^Bearer\s+/i,"");
  const apiKey=req.headers.get("apikey")||"";
  // Supabase JS may use the public API key as its default Authorization header for guests.
  // Only a different bearer token is treated as a user JWT and validated.
  if(bearer!==apiKey){
   const caller=createClient(url,anon,{auth:{persistSession:false,autoRefreshToken:false}});
   const {data,error}=await caller.auth.getUser(bearer);
   if(error||!data.user)return json(401,{error:"Invalid or expired session"});
   userId=data.user.id;
   const {data:profile,error:pe}=await admin.from("profiles").select("status").eq("id",userId).maybeSingle();
   if(pe||profile?.status!=="active")return json(403,{error:"Account is not active"});
  }
 }
 if(p?.action==="start"){
  const subject=String(p.subject_id||""),difficulty=String(p.difficulty_id||"");
  if(!SUBJECT_LABELS[subject]||!DIFFICULTY_LABELS[difficulty])return json(400,{error:"Unknown subject or difficulty"});
  const {data:row,error}=await admin.schema("private").from("quiz_question_banks").select("questions").eq("subject_id",subject).maybeSingle();
  if(error||!row?.questions)return json(500,{error:"Trusted question bank is unavailable"});
  const qs=row.questions[difficulty];if(!Array.isArray(qs)||qs.length<1||qs.length>500)return json(422,{error:"Question set is invalid"});
  const indices=shuffle(Array.from({length:qs.length},(_,i)=>i));
  const {data:session,error:se}=await admin.schema("private").from("quiz_sessions").insert({user_id:userId,subject_id:subject,difficulty_id:difficulty,question_indices:indices}).select("id").single();
  if(se||!session)return json(500,{error:"Could not create quiz session"});
  return json(200,{session_id:session.id,questions:indices.map((bankIndex:number)=>({bankIndex,question:qs[bankIndex].question,options:qs[bankIndex].options}))});
 }
 if(p?.action==="check_answer"){
  const sid=String(p.session_id||""),qi=p.question_index,si=p.selected_index;
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(sid)||!Number.isInteger(qi)||qi<0||!Number.isInteger(si)||si<0||si>3)return json(400,{error:"A valid session, question and selected option are required"});
  const {data:s,error:se}=await admin.schema("private").from("quiz_sessions").select("id,user_id,subject_id,difficulty_id,question_indices,expires_at,completed_at").eq("id",sid).maybeSingle();
  if(se)return json(500,{error:"Could not load quiz session"});
  if(!s)return json(404,{error:"Quiz session not found"});
  if((s.user_id||null)!==userId)return json(403,{error:"Quiz session belongs to another account"});
  if(s.completed_at)return json(409,{error:"Quiz session is already completed"});
  if(Date.parse(s.expires_at)<=Date.now())return json(410,{error:"Quiz session expired; start a new test"});
  if(!(s.question_indices as number[]).includes(qi))return json(400,{error:"Question does not belong to this session"});
  const {data:row,error:be}=await admin.schema("private").from("quiz_question_banks").select("questions").eq("subject_id",s.subject_id).maybeSingle();
  if(be||!row?.questions)return json(500,{error:"Trusted question bank is unavailable"});
  const qs=row.questions[s.difficulty_id],q=Array.isArray(qs)?qs[qi]:null;
  if(!q||!Array.isArray(q.options)||si>=q.options.length||!Number.isInteger(q.correctIndex))return json(500,{error:"Trusted question data is invalid"});
  const isCorrect=si===q.correctIndex;
  const {error:insertError}=await admin.schema("private").from("quiz_session_feedback").insert({session_id:s.id,question_index:qi,selected_index:si,is_correct:isCorrect});
  if(insertError){
   if(insertError.code==="23505"){
    const {data:prior,error:priorError}=await admin.schema("private").from("quiz_session_feedback").select("selected_index,is_correct").eq("session_id",s.id).eq("question_index",qi).maybeSingle();
    if(priorError)return json(500,{error:"Could not load saved answer feedback"});
    if(prior&&prior.selected_index===si)return json(200,{is_correct:prior.is_correct,explanation:q.explanation||"",duplicate:true});
    return json(409,{error:"An answer has already been checked for this question"});
   }
   return json(500,{error:"Could not save answer feedback"});
  }
  return json(200,{is_correct:isCorrect,explanation:q.explanation||""});
 }
 if(p?.action==="submit"){
  const sid=String(p.session_id||"");
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(sid)||!Array.isArray(p.answers)||p.answers.length>500)return json(400,{error:"session_id and a valid answers array are required"});
  const {data:s,error:se}=await admin.schema("private").from("quiz_sessions").select("id,user_id,subject_id,difficulty_id,question_indices,started_at,expires_at,completed_at,result").eq("id",sid).maybeSingle();
  if(se)return json(500,{error:"Could not load quiz session"});if(!s)return json(404,{error:"Quiz session not found"});
  if((s.user_id||null)!==userId)return json(403,{error:"Quiz session belongs to another account"});
  if(s.completed_at&&s.result){
   if(userId){const r=s.result;const {error:retrySave}=await admin.from("verified_quiz_attempts").upsert({session_id:s.id,user_id:userId,subject_id:s.subject_id,subject:SUBJECT_LABELS[s.subject_id],difficulty_id:s.difficulty_id,difficulty:DIFFICULTY_LABELS[s.difficulty_id],score:r.score,points:r.points,correct_count:r.correct_count,total_count:r.total_count,elapsed_seconds:r.elapsed_seconds,mistakes:r.mistakes,completed_at:r.completed_at},{onConflict:"session_id",ignoreDuplicates:true});if(retrySave)return json(500,{error:"Result was graded but could not be saved to learning history"});}
   return json(200,{result:s.result,duplicate:true});
  }
  if(Date.parse(s.expires_at)<=Date.now())return json(410,{error:"Quiz session expired; start a new test"});
  const {data:row,error:be}=await admin.schema("private").from("quiz_question_banks").select("questions").eq("subject_id",s.subject_id).maybeSingle();
  if(be||!row?.questions)return json(500,{error:"Trusted question bank is unavailable"});
  const qs=row.questions[s.difficulty_id];if(!Array.isArray(qs))return json(500,{error:"Trusted question set is unavailable"});
  const expected=new Set<number>(s.question_indices),received=new Map<number,number|null>();
  for(const a of p.answers){const qi=a?.question_index,si=a?.selected_index;if(!Number.isInteger(qi)||!expected.has(qi)||received.has(qi))return json(400,{error:"Answers contain an invalid or duplicate question"});const opts=qs[qi]?.options;if(!Array.isArray(opts)||(si!==null&&(!Number.isInteger(si)||si<0||si>=opts.length)))return json(400,{error:"Selected option is invalid"});received.set(qi,si??null);}
  let correct=0;const mistakes:Array<Record<string,unknown>>=[];
  for(const qi of s.question_indices as number[]){const q=qs[qi],selected=received.has(qi)?received.get(qi):null;if(selected!==null&&selected===q.correctIndex)correct++;else mistakes.push({question:q.question,options:q.options,correctIndex:q.correctIndex,selectedIndex:selected,explanation:q.explanation||""});}
  const total=s.question_indices.length,score=Math.round(correct*100/total),elapsed=Math.max(0,Math.min(10800,Math.round((Date.now()-Date.parse(s.started_at))/1000))),completedAt=new Date().toISOString();
  const result={session_id:s.id,subject_id:s.subject_id,difficulty_id:s.difficulty_id,correct_count:correct,total_count:total,score,points:correct*10,elapsed_seconds:elapsed,mistakes,completed_at:completedAt};
  const {error:ue}=await admin.schema("private").from("quiz_sessions").update({completed_at:completedAt,result}).eq("id",s.id).is("completed_at",null);
  if(ue)return json(500,{error:"Could not finalize quiz session"});
  if(userId){const {error:ie}=await admin.from("verified_quiz_attempts").upsert({session_id:s.id,user_id:userId,subject_id:s.subject_id,subject:SUBJECT_LABELS[s.subject_id],difficulty_id:s.difficulty_id,difficulty:DIFFICULTY_LABELS[s.difficulty_id],score,points:correct*10,correct_count:correct,total_count:total,elapsed_seconds:elapsed,mistakes,completed_at:completedAt},{onConflict:"session_id",ignoreDuplicates:true});if(ie)return json(500,{error:"Result was graded but could not be saved to learning history"});}
  return json(200,{result,duplicate:false});
 }
 return json(400,{error:"Unknown action"});
});
