import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const cors={ "Access-Control-Allow-Origin":"*", "Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods":"POST, OPTIONS" };
const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json"}});
const escapeHtml=(v:unknown)=>String(v??"").replace(/[&<>"\']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","\'":"&#39;"}[c]));
const clean=(s:string,max=4000)=>String(s??"").trim().slice(0,max);
Deno.serve(async(req)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return reply({error:"Method not allowed"},405);
 const url=Deno.env.get("SUPABASE_URL"),anon=Deno.env.get("SUPABASE_ANON_KEY"),service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(!url||!anon||!service)return reply({error:"Communications service is not configured."},503);
 const body=await req.json().catch(()=>null);if(!body)return reply({error:"Invalid JSON"},400);
 const admin=createClient(url,service);
 // Scheduled welcome dispatcher is protected by a separate secret and never exposed to browsers.
 if(body.action==="dispatch_welcome"){
  const secret=Deno.env.get("COMMUNICATIONS_CRON_SECRET");
  if(!secret||req.headers.get("x-communications-cron")!==secret)return reply({error:"Unauthorized"},401);
  const {data:queue,error}=await admin.from("lms_welcome_queue").select("*").eq("status","PENDING").order("created_at").limit(30);
  if(error)return reply({error:error.message},500);
  const results=[];
  for(const item of queue||[]){
   const html=`<div style="font-family:Arial,sans-serif;color:#222;max-width:620px;margin:auto;padding:24px;background:#fff"><h1>Welcome to Mboineki LMS, ${escapeHtml(item.recipient_name||"Learner")}!</h1><p>Thank you for creating your account and joining our learning community.</p><p>Your registration has been received. ${item.school_name?("Your selected institution: <strong>"+escapeHtml(item.school_name)+"</strong>."):""} Your school may need to approve your account before you can access learning materials.</p><p>We wish you an inspiring, successful learning journey.</p><p><a href="${Deno.env.get("LMS_PUBLIC_URL")||url}" style="color:#333">Open Mboineki LMS</a></p><p style="color:#777">Mboineki LMS · Learning without boundaries</p></div>`;
   try{
    const key=Deno.env.get("RESEND_API_KEY"),from=Deno.env.get("EMAIL_FROM");
    if(!key||!from)throw new Error("Email provider configuration is missing.");
    const res=await fetch("https://api.resend.com/emails",{method:"POST",headers:{Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify({from,to:[item.recipient_email],subject:"Welcome to Mboineki LMS",html})});
    const data=await res.json();if(!res.ok)throw new Error(data.message||"Email provider rejected request");
    await admin.from("lms_welcome_queue").update({status:"SENT",sent_at:new Date().toISOString(),attempts:item.attempts+1,last_error:null}).eq("id",item.id);
    results.push({id:item.id,status:"SENT"});
   }catch(e){
    const msg=clean(e?.message||"Delivery failed",500);
    await admin.from("lms_welcome_queue").update({status:"FAILED",attempts:item.attempts+1,last_error:msg}).eq("id",item.id);
    results.push({id:item.id,status:"FAILED",error:msg});
   }
  }
  return reply({processed:results.length,results});
 }
 const auth=req.headers.get("Authorization");if(!auth)return reply({error:"Sign in required"},401);
 const caller=createClient(url,anon,{global:{headers:{Authorization:auth}}});
 const {data:userData,error:userError}=await caller.auth.getUser();if(userError||!userData.user)return reply({error:"Session not valid"},401);
 const {data:profile,error:profileError}=await admin.from("profiles").select("id,platform_role,status").eq("id",userData.user.id).single();
 if(profileError||profile?.platform_role!=="MASTER_SUPER_ADMIN"||String(profile.status||"ACTIVE").toUpperCase()!=="ACTIVE")return reply({error:"Only the active Master Super Admin can use this service."},403);
 if(body.action==="list_recipients"){
  const {data,error}=await admin.from("profiles").select("id,name,email,phone,role,platform_role,school_id,status,schools(name)").eq("status","ACTIVE").order("name").limit(2000);
  if(error)return reply({error:error.message},500);
  return reply({recipients:(data||[]).map(p=>({id:p.id,name:p.name||"User",email:p.email||"",phone:p.phone||"",role:p.role||p.platform_role||"Member",school:p.schools?.name||""}))});
 }
 if(body.action!=="send")return reply({error:"Unsupported action"},400);
 const channel=String(body.channel||"").toUpperCase();if(!["EMAIL","SMS"].includes(channel))return reply({error:"Choose EMAIL or SMS"},400);
 const ids=Array.isArray(body.recipient_ids)?[...new Set(body.recipient_ids.map(String))].slice(0,100):[];
 if(!ids.length)return reply({error:"Select at least one recipient"},400);\n if(Array.isArray(body.recipient_ids)&&body.recipient_ids.length>100)return reply({error:"Send to no more than 100 recipients at once."},400);
 const subject=clean(body.subject,180),message=clean(body.message,4000);
 if(!message||channel==="EMAIL"&&!subject)return reply({error:"Subject and message are required for email"},400);
 const {data:people,error:peopleError}=await admin.from("profiles").select("id,name,email,phone").in("id",ids);
 if(peopleError)return reply({error:peopleError.message},500);
 const results=[];
 for(const person of people||[]){
  const target=channel==="EMAIL"?person.email:person.phone;
  let status="FAILED",providerId=null,errorText=null;
  try{
   if(!target)throw new Error(channel==="EMAIL"?"Recipient has no registered email":"Recipient has no registered phone number");\n   if(channel==="SMS"&&!/^\\+[1-9]\\d{7,14}$/.test(String(target)))throw new Error("Phone number must use international E.164 format.");
   if(channel==="EMAIL"){
    const key=Deno.env.get("RESEND_API_KEY"),from=Deno.env.get("EMAIL_FROM");
    if(!key||!from)throw new Error("Email delivery is not configured");
    const res=await fetch("https://api.resend.com/emails",{method:"POST",headers:{Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify({from,to:[target],subject,html:      `<div style="font-family:Arial,sans-serif;color:#202020;max-width:640px;margin:auto;padding:24px;background:#fff"><h2>${subject.replace(/[<>&]/g,"")}</h2><p style="white-space:pre-line">${message.replace(/[<>&]/g,c=>({"<":"&lt;",">":"&gt;","&":"&amp;"}[c]))}</p><p style="color:#777;font-size:12px">Mboineki LMS</p></div>`,text:message})});
    const data=await res.json();if(!res.ok)throw new Error(data.message||"Email delivery failed");providerId=data.id||null;status="SENT";
   }else{
    const sid=Deno.env.get("TWILIO_ACCOUNT_SID"),token=Deno.env.get("TWILIO_AUTH_TOKEN"),from=Deno.env.get("TWILIO_FROM_NUMBER");
    if(!sid||!token||!from)throw new Error("SMS delivery is not configured");
    const form=new URLSearchParams({To:target,From:from,Body:message});
    const res=await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`,{method:"POST",headers:{Authorization:"Basic "+btoa(sid+":"+token),"Content-Type":"application/x-www-form-urlencoded"},body:form});
    const data=await res.json();if(!res.ok)throw new Error(data.message||"SMS delivery failed");providerId=data.sid||null;status="SENT";
   }
  }catch(e){errorText=clean(e?.message||"Delivery failed",500);}
  await admin.from("lms_communication_log").insert({actor_id:userData.user.id,recipient_id:person.id,recipient_email:person.email,recipient_phone:person.phone,channel,subject:channel==="EMAIL"?subject:null,message,status,provider_message_id:providerId,error_message:errorText,sent_at:status==="SENT"?new Date().toISOString():null});
  results.push({recipient_id:person.id,status,error:errorText});
 }
 return reply({results,sent:results.filter(x=>x.status==="SENT").length,failed:results.filter(x=>x.status==="FAILED").length});
});
