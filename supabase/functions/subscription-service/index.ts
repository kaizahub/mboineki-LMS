import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { PesaJet } from "npm:@pesajet/sdk@1.0.3";
const allowedOrigins=()=>String(Deno.env.get("SUBSCRIPTION_ALLOWED_ORIGINS")||"").split(",").map(x=>x.trim()).filter(Boolean);
const corsFor=(req:Request)=>{const origin=req.headers.get("Origin")||"";const headers:Record<string,string>={"Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type, x-supabase-api-version","Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Max-Age":"86400","Vary":"Origin"};if(origin&&allowedOrigins().includes(origin))headers["Access-Control-Allow-Origin"]=origin;return headers;};
const fields="id,plan_key,plan_name,plan_type,plan_audience,billing_cycle,currency,price,included_seats,extra_seat_price,learner_limit,staff_limit,feature_keys,description,is_published,created_at,updated_at";
const currency=(v:string)=>String(v||"").trim().toUpperCase();
const ACCESS_CODE_FEATURE_KEYS=new Set<string>(["learner_dashboard","institution_dashboard","curriculum_browser","course_content_explorer","lesson_library","premium_lessons","lesson_creation","lesson_management","curriculum_management","subject_hierarchy","learning_experience","learner_progress_tracking","learner_management","staff_management","class_management","subject_management","school_account_management","role_permissions","attendance_management","institution_profile","institution_website_cms","institution_public_pages","school_dashboard_customisation","institutional_audit_activity","academic_centre","academic_calendar","academic_weeks","weekly_learning_content","academic_checklist_studio","checklist_templates","checklist_scoring","checklist_class_analysis","checklist_reports_printing","academic_subject_registration","assignment_management","assessment_management","online_assessment_delivery","question_authoring","marks_management","assessment_rubrics","assessment_grading","grade_scales","academic_analytics","learner_reports","institutional_reports","results_export","academic_documents","report_signatures","assessment_resource_uploads","live_studio","classroom_camera","classroom_microphone","classroom_audio_controls","screen_sharing","classroom_chat","interactive_whiteboard","whiteboard_graphing","whiteboard_document_editor","classroom_resource_sharing","classroom_map_sharing","classroom_participant_management","learning_resources","digital_library","school_learning_hubs","global_learning_spaces","local_learning_spaces","digital_laboratories","department_spaces","learning_resource_uploads","learning_resource_links","resource_review_moderation","media_uploads","academic_studio","graphing_tools","geometry_tools","activity_pages","activity_files_links","activity_video_audio","learning_assignments","learning_quizzes","learning_discussions","learning_peer_review","learning_calendar_events","learning_completion_tracking","learning_rubrics_feedback","learning_glossary_choices","learning_database_wiki_workshop","learning_scorm_external_tools","in_app_notifications","notification_composer","profile_settings","password_management","platform_sharing"]);
const hashAccessCode=async(code:string)=>{const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(code));return Array.from(new Uint8Array(digest)).map(x=>x.toString(16).padStart(2,"0")).join("");};
const newAccessCode=()=>{const bytes=new Uint8Array(24);crypto.getRandomValues(bytes);return "MBL-"+Array.from(bytes).map(x=>x.toString(16).padStart(2,"0")).join("").toUpperCase();};

const phoneFmt=(v:string)=>{let x=String(v||"").replace(/[\s-]/g,"");if(x.startsWith("0"))return "+256"+x.slice(1);if(x.startsWith("256"))return "+"+x;return x;};
Deno.serve(async req=>{
 const CORS=corsFor(req);
 const res=(b:unknown,s=200)=>new Response(JSON.stringify(b),{status:s,headers:{...CORS,"Content-Type":"application/json"}});
 if(req.method==="OPTIONS")return new Response(null,{status:200,headers:CORS});
 if(req.method!=="POST")return res({error:"POST only"},405);
 const env=(k:string)=>Deno.env.get(k)||"";
 if(!env("SUPABASE_URL")||!env("SUPABASE_ANON_KEY")||!env("SUPABASE_SERVICE_ROLE_KEY"))return res({error:"Supabase secrets not configured"},500);
 const b=await req.json().catch(()=>null);if(!b?.action)return res({error:"Missing action"},400);
 const admin=createClient(env("SUPABASE_URL"),env("SUPABASE_SERVICE_ROLE_KEY"),{auth:{persistSession:false}});
 const userClient=createClient(env("SUPABASE_URL"),env("SUPABASE_ANON_KEY"),{global:{headers:{Authorization:req.headers.get("Authorization")||""}},auth:{persistSession:false}});
 const {data:{user}}=await userClient.auth.getUser();if(!user)return res({error:"Authentication required"},401);
 const {data:profile}=await admin.from("profiles").select("id,status,platform_role").eq("id",user.id).maybeSingle();
 if(!profile||String(profile.status||"ACTIVE").toUpperCase()!=="ACTIVE")return res({error:"Active account required"},403);
 const master=String(profile.platform_role||"").toUpperCase()==="MASTER_SUPER_ADMIN";
 if(b.action==="list_access_code_users"){
  if(!master)return res({error:"Master Super Admin only"},403);
  const users:any[]=[];let page=1;
  while(page<=20){const {data,error}=await admin.auth.admin.listUsers({page,perPage:1000});if(error)return res({error:"Could not load registered users",details:error.message},400);const batch=data?.users||[];if(!batch.length)break;users.push(...batch);if(batch.length<1000)break;page++;}
  const ids=users.map(x=>x.id);if(!ids.length)return res({users:[]});
  const {data:profiles,error}=await admin.from("profiles").select("id,email,name,status,role,platform_role").in("id",ids).order("name");if(error)return res({error:"Could not load account profiles",details:error.message},400);
  return res({users:(profiles||[]).filter(p=>String(p.status||"ACTIVE").toUpperCase()==="ACTIVE").map(p=>({id:p.id,email:p.email||users.find(u=>u.id===p.id)?.email||"",name:p.name||users.find(u=>u.id===p.id)?.user_metadata?.name||"Unnamed user",role:p.role||"",status:p.status||"ACTIVE"}))});
 }
 if(b.action==="create_access_code"){
  if(!master)return res({error:"Master Super Admin only"},403);
  const features=Array.isArray(b.feature_keys)?[...new Set(b.feature_keys.map((x:string)=>String(x)) )]:[];
  if(!features.length||features.length>100||features.some(k=>!ACCESS_CODE_FEATURE_KEYS.has(k)))return res({error:"Select valid LMS features from the feature catalogue"},400);
  const targetId=String(b.target_user_id||"").trim();if(!targetId)return res({error:"Choose the registered account receiving this code"},400);
  const {data:target,error:targetError}=await admin.from("profiles").select("id,email,name,status").eq("id",targetId).maybeSingle();if(targetError||!target||String(target.status||"ACTIVE").toUpperCase()!=="ACTIVE")return res({error:"Selected recipient account is missing or inactive"},400);
  const paymentMethod=String(b.payment_method||"").trim().toUpperCase();if(!["PESAJET","DIRECT_MASTER_ADMIN"].includes(paymentMethod))return res({error:"Select PesaJet or Direct payment to Master Super Admin"},400);
  const amountPaid=Number(b.amount_paid);if(!Number.isInteger(amountPaid)||amountPaid<1)return res({error:"Enter a valid amount paid in UGX"},400);
  const reason=String(b.reason||"").trim().slice(0,500);if(!reason)return res({error:"Payment reference/note is required"},400);
  const duration=Number(b.access_duration_days||30);if(!Number.isInteger(duration)||duration<1||duration>3650)return res({error:"Access period must be 1–3650 days"},400);
  const redemptionWindow=Number(b.redemption_window_days||30);if(!Number.isInteger(redemptionWindow)||redemptionWindow<1||redemptionWindow>90)return res({error:"Code redemption deadline must be 1–90 days"},400);
  const code=newAccessCode(),hash=await hashAccessCode(code),expires=new Date(Date.now()+redemptionWindow*86400000).toISOString();
  const {data,error}=await admin.from("subscription_access_code_tokens").insert({token_hash:hash,feature_keys:features,reason,created_by:user.id,expires_at:expires,intended_user_id:target.id,access_duration_days:duration,payment_method:paymentMethod,amount_paid:amountPaid}).select("id,feature_keys,expires_at,created_at,intended_user_id,access_duration_days,payment_method,amount_paid,reason").single();
  if(error)return res({error:"Access code issuance failed. Apply the account-binding migration first.",details:error.message},400);
  return res({access_code:code,token:data,target:{id:target.id,email:target.email,name:target.name},notice:"Single-use code created and bound to the selected account. Share it only with that user."});
 }
 if(b.action==="redeem_access_code"){
  const input=String(b.access_code||"").trim().toUpperCase().replace(/\\s/g,"");
  if(!/^MBL-[A-F0-9]{48}$/.test(input))return res({error:"Enter a valid service access code"},400);
  const hash=await hashAccessCode(input);
  const {data,error}=await admin.rpc("redeem_subscription_access_code",{p_token_hash:hash,p_user_id:user.id});
  if(error)return res({error:error.message||"Code could not be redeemed"},400);
  const result=Array.isArray(data)?data[0]:data;
  return res({redeemed:true,grant_id:result?.grant_id,feature_keys:result?.feature_keys,message:"Access code redeemed. Granted services are now linked to your account."});
 }
 if(b.action==="get_direct_pay_settings"){const {data,error}=await admin.from("direct_pay_settings").select("recipient_name,payment_channels,instructions").eq("singleton",true).maybeSingle();if(error)return res({error:error.message},400);return res({settings:data||{}});}
 if(b.action==="save_direct_pay_settings"){if(!master)return res({error:"Master Super Admin only"},403);const row={singleton:true,recipient_name:String(b.recipient_name||"").slice(0,160),payment_channels:String(b.payment_channels||"").slice(0,1000),instructions:String(b.instructions||"").slice(0,5000),updated_by:user.id,updated_at:new Date().toISOString()};const {data,error}=await admin.from("direct_pay_settings").upsert(row,{onConflict:"singleton"}).select().single();if(error)return res({error:error.message},400);return res({settings:data});}
 if(b.action==="submit_direct_pay_proof"){const id=String(b.request_id||""),ref=String(b.payment_reference||"").trim().slice(0,160);if(!id||!ref)return res({error:"Payment reference required"},400);const {data,error}=await admin.from("direct_payment_requests").update({payment_reference:ref,payer_phone:String(b.payer_phone||"").slice(0,40),customer_note:String(b.customer_note||"").slice(0,1000),status:"pending_review",updated_at:new Date().toISOString()}).eq("id",id).eq("user_id",user.id).eq("status","awaiting_payment").select("id,status").maybeSingle();if(error||!data)return res({error:"Request not found or already submitted"},400);return res({request:data,message:"Submitted for Master Super Admin verification."});}
 if(b.action==="admin_list_direct_pay_requests"){if(!master)return res({error:"Master Super Admin only"},403);const {data,error}=await admin.from("direct_payment_requests").select("*,user_subscriptions(total_amount,currency,subscription_plans(plan_name,billing_cycle)),subscription_payments(amount,currency,status)").order("created_at",{ascending:false}).limit(200);if(error)return res({error:error.message},400);const ids=[...new Set((data||[]).map(x=>x.user_id))];const {data:profiles}=ids.length?await admin.from("profiles").select("id,name,email").in("id",ids):{data:[]};return res({requests:(data||[]).map(x=>({...x,customer:(profiles||[]).find(p=>p.id===x.user_id)||null}))});}
 if(b.action==="review_direct_pay_request"){if(!master)return res({error:"Master Super Admin only"},403);if(!b.request_id||typeof b.approve!=="boolean")return res({error:"Request and decision required"},400);const {data,error}=await admin.rpc("review_direct_payment_request",{p_request_id:String(b.request_id),p_admin_id:user.id,p_approve:b.approve,p_admin_note:String(b.admin_note||"").slice(0,1000)});if(error||!data?.ok)return res({error:error?.message||"Review failed"},400);return res({result:data});}
 if(b.action==="list_plans"){
  const {data,error}=await admin.from("subscription_plans").select(fields).eq("is_published",true).order("plan_type").order("price");
  if(error)return res({error:error.message},400);return res({plans:data||[]});
 }
 if(b.action==="admin_list_plans"){
  if(!master)return res({error:"Master Super Admin only"},403);
  const {data,error}=await admin.from("subscription_plans").select(fields).order("plan_type").order("plan_name");
  if(error)return res({error:error.message},400);return res({plans:data||[]});
 }
 if(b.action==="save_plan"){
  if(!master)return res({error:"Master Super Admin only"},403);
  const p=b.plan||{},name=String(p.plan_name||"").trim().slice(0,100),key=String(p.plan_key||"").trim().toLowerCase().replace(/[^a-z0-9_-]/g,"-").slice(0,80),type=p.plan_type,cycle=p.billing_cycle,curr=currency(p.currency),price=Number(p.price),seats=Number(p.included_seats||1),extra=Number(p.extra_seat_price||0);
  const audience=String(p.plan_audience|| (type==="business"?"institution_business":"learner"));if(!name||!key||!["individual","business"].includes(type)||!((type==="individual"&&["learner","teacher_tutor"].includes(audience))||(type==="business"&&audience==="institution_business"))||!["monthly","annual"].includes(cycle)||! /^[A-Z]{3}$/.test(curr)||!Number.isFinite(price)||price<0||!Number.isInteger(seats)||seats<1||!Number.isFinite(extra)||extra<0||(price===0&&type==="business"&&extra>0))return res({error:"Invalid plan details. Use a valid currency, nonnegative prices and seat limits. Zero-priced business plans cannot charge for additional seats."},400);
  const row:Record<string,any>={plan_key:key,plan_name:name,plan_type:type,plan_audience:audience,billing_cycle:cycle,currency:curr,price,included_seats:type==="individual"?1:seats,extra_seat_price:type==="individual"?0:extra,learner_limit:p.learner_limit===""||p.learner_limit==null?null:Number(p.learner_limit),staff_limit:p.staff_limit===""||p.staff_limit==null?null:Number(p.staff_limit),feature_keys:Array.isArray(p.feature_keys)?p.feature_keys.slice(0,100):[],description:String(p.description||"").slice(0,1000),is_published:p.is_published===true,updated_by:user.id,updated_at:new Date().toISOString()};
  if((row.learner_limit!==null&&(!Number.isInteger(row.learner_limit)||row.learner_limit<0))||(row.staff_limit!==null&&(!Number.isInteger(row.staff_limit)||row.staff_limit<0)))return res({error:"Learner/staff limits must be whole nonnegative numbers."},400);
  if(p.id){const {data,error}=await admin.from("subscription_plans").update(row).eq("id",p.id).select(fields).single();if(error)return res({error:error.message},400);return res({plan:data});}
  row.created_by=user.id;const {data,error}=await admin.from("subscription_plans").upsert(row,{onConflict:"plan_type,plan_key,billing_cycle,currency"}).select(fields).single();if(error)return res({error:error.message},400);return res({plan:data});
 }
 if(b.action==="toggle_plan"){
  if(!master)return res({error:"Master Super Admin only"},403);
  const {data,error}=await admin.from("subscription_plans").update({is_published:b.is_published===true,updated_by:user.id,updated_at:new Date().toISOString()}).eq("id",String(b.plan_id||"")).select("id,is_published").single();
  if(error)return res({error:error.message},400);return res({plan:data});
 }
 if(b.action==="delete_plan"){
  if(!master)return res({error:"Master Super Admin only"},403);
  const planId=String(b.plan_id||"").trim();if(!planId)return res({error:"Plan ID required"},400);
  const {count:subscriptionCount,error:subscriptionError}=await admin.from("user_subscriptions").select("id",{count:"exact",head:true}).eq("plan_id",planId);
  if(subscriptionError)return res({error:"Unable to verify plan subscription history."},500);
  const {count:paymentCount,error:paymentError}=await admin.from("subscription_payments").select("id",{count:"exact",head:true}).eq("plan_id",planId);
  if(paymentError)return res({error:"Unable to verify plan payment history."},500);
  if((subscriptionCount||0)>0||(paymentCount||0)>0)return res({error:"This plan has subscription or payment history and cannot be permanently deleted. Unpublish it to stop new purchases while preserving financial records."},409);
  const {data,error}=await admin.from("subscription_plans").delete().eq("id",planId).select("id").maybeSingle();
  if(error)return res({error:"Plan could not be deleted. "+error.message},400);
  if(!data)return res({error:"Plan not found."},404);
  return res({deleted:true,plan_id:data.id});
 }
 if(b.action==="my_subscriptions"){
  const {data:individual,error:ie}=await admin.from("user_subscriptions").select("*,subscription_plans(*)").eq("user_id",user.id).order("created_at",{ascending:false}).limit(10);if(ie)return res({error:ie.message},400);
  const {data:orgs,error:oe}=await admin.from("subscription_organization_members").select("organization_id,member_role,subscription_organizations(id,name,owner_id)").eq("user_id",user.id);if(oe)return res({error:oe.message},400);
  const ids=(orgs||[]).map(x=>x.organization_id);let business=[];
  if(ids.length){const {data,error}=await admin.from("user_subscriptions").select("*,subscription_plans(*)").in("organization_id",ids).order("created_at",{ascending:false}).limit(20);if(error)return res({error:error.message},400);business=data||[];}
  const {data:payments,error:pe}=await admin.from("subscription_payments").select("id,reference,amount,currency,status,created_at,paid_at").eq("user_id",user.id).order("created_at",{ascending:false}).limit(20);if(pe)return res({error:pe.message},400);
  return res({individual:individual||[],organizations:orgs||[],businessSubscriptions:business,payments:payments||[]});
 }
 if(b.action==="checkout"){
  const planId=String(b.plan_id||""),type=b.subscriber_type;if(!planId||!["individual","business"].includes(type))return res({error:"Plan and subscriber type required"},400);
  const {data:plan}=await admin.from("subscription_plans").select(fields).eq("id",planId).eq("is_published",true).maybeSingle();if(!plan||plan.plan_type!==type)return res({error:"Plan unavailable for this subscription type"},404);
  const seats=type==="individual"?1:Number(b.seat_count||plan.included_seats);if(!Number.isInteger(seats)||seats<plan.included_seats||seats>10000)return res({error:"Seat count must be at least included seats and no more than 10,000"},400);
  const extras=Math.max(0,seats-plan.included_seats),amount=Number(plan.price)+extras*Number(plan.extra_seat_price);
  const paymentMethod=String(b.payment_method||"PESAJET").toUpperCase();if(!["PESAJET","DIRECT_MASTER_ADMIN"].includes(paymentMethod))return res({error:"Choose PesaJet or Direct Pay"},400);const gatewayKey=env("PESAJET_API_KEY");if(paymentMethod==="PESAJET"&&amount>0&&!gatewayKey)return res({error:"PesaJet API key is not configured. Add PESAJET_API_KEY to Supabase Edge Function secrets before paid checkout."},503);
  let orgId=null;if(type==="business"){const orgName=String(b.organization_name||"").trim().slice(0,120);if(!orgName)return res({error:"Organization name required"},400);const {data:org,error}=await admin.from("subscription_organizations").insert({name:orgName,owner_id:user.id}).select("id").single();if(error)return res({error:error.message},400);orgId=org.id;const {error:memberError}=await admin.from("subscription_organization_members").insert({organization_id:orgId,user_id:user.id,member_role:"owner"});if(memberError)return res({error:memberError.message},400);}
  if(amount>0&&paymentMethod==="DIRECT_MASTER_ADMIN"){await admin.from("user_subscriptions").update({status:"cancelled",updated_at:new Date().toISOString()}).eq(type==="individual"?"user_id":"organization_id",type==="individual"?user.id:orgId).eq("status","pending");const {data:sub,error:se}=await admin.from("user_subscriptions").insert({subscriber_type:type,user_id:type==="individual"?user.id:null,organization_id:orgId,plan_id:plan.id,currency:plan.currency,base_amount:plan.price,seat_count:seats,extra_seats:extras,extra_seat_amount:plan.extra_seat_price,total_amount:amount,status:"pending"}).select().single();if(se)return res({error:se.message},400);const ref="MBL-DP-"+crypto.randomUUID().replaceAll("-","").slice(0,20).toUpperCase();const {data:pay,error:pe}=await admin.from("subscription_payments").insert({subscription_id:sub.id,user_id:user.id,organization_id:orgId,plan_id:plan.id,provider:"DIRECT_MASTER_ADMIN",reference:ref,amount,currency:plan.currency,status:"pending"}).select().single();if(pe){await admin.from("user_subscriptions").update({status:"cancelled"}).eq("id",sub.id);return res({error:pe.message},400);}const {data:request,error:re}=await admin.from("direct_payment_requests").insert({user_id:user.id,subscription_id:sub.id,payment_id:pay.id,reference:ref}).select("id,reference,status").single();if(re){await admin.from("subscription_payments").update({status:"failed"}).eq("id",pay.id);await admin.from("user_subscriptions").update({status:"cancelled"}).eq("id",sub.id);return res({error:re.message},400);}const {data:settings}=await admin.from("direct_pay_settings").select("recipient_name,payment_channels,instructions").eq("singleton",true).maybeSingle();return res({direct_pay:true,request,payment:{amount,currency:plan.currency,reference:ref},settings:settings||null,message:"Follow Direct Pay instructions, then submit your payment reference."});}if(amount===0){const start=new Date(),end=new Date(start);if(plan.billing_cycle==="annual")end.setFullYear(end.getFullYear()+1);else end.setMonth(end.getMonth()+1);const {data:sub,error}=await admin.from("user_subscriptions").insert({subscriber_type:type,user_id:type==="individual"?user.id:null,organization_id:orgId,plan_id:plan.id,currency:plan.currency,base_amount:plan.price,seat_count:seats,extra_seats:extras,extra_seat_amount:plan.extra_seat_price,total_amount:amount,status:"active",period_start:start.toISOString(),period_end:end.toISOString()}).select().single();if(error)return res({error:error.message},400);return res({subscription:sub,free_activation:true});}
  const phone=phoneFmt(b.phone_number),provider=String(b.mobile_provider||"").toLowerCase();if(!/^\+256\d{9}$/.test(phone)||!["mtn","airtel"].includes(provider))return res({error:"Enter a valid Ugandan mobile number and select MTN or Airtel"},400);
  const key=gatewayKey;
  await admin.from("user_subscriptions").update({status:"cancelled",updated_at:new Date().toISOString()}).eq(type==="individual"?"user_id":"organization_id",type==="individual"?user.id:orgId).eq("status","pending");
  const {data:sub,error:se}=await admin.from("user_subscriptions").insert({subscriber_type:type,user_id:type==="individual"?user.id:null,organization_id:orgId,plan_id:plan.id,currency:plan.currency,base_amount:plan.price,seat_count:seats,extra_seats:extras,extra_seat_amount:plan.extra_seat_price,total_amount:amount,status:"pending"}).select().single();if(se)return res({error:se.message},400);
  const ref="MBL-"+crypto.randomUUID().replaceAll("-","").slice(0,24).toUpperCase();
  const {data:pay,error:pe}=await admin.from("subscription_payments").insert({subscription_id:sub.id,user_id:user.id,organization_id:orgId,plan_id:plan.id,reference:ref,amount,currency:plan.currency,phone_number:phone,mobile_provider:provider,status:"pending"}).select().single();if(pe){await admin.from("user_subscriptions").delete().eq("id",sub.id);return res({error:pe.message},400);}
  try{const pjet=new PesaJet({apiKey:key});const txn=await pjet.payments.create({amount,currency:plan.currency,phoneNumber:phone,provider:provider as "mtn"|"airtel",reference:ref,description:"Mboineki LMS "+plan.plan_name+" subscription",idempotencyKey:ref,metadata:{paymentId:pay.id,subscriptionId:sub.id,userId:user.id,organizationId:orgId,planId:plan.id}});await admin.from("subscription_payments").update({provider_transaction_id:txn.transactionId,status:String(txn.status||"PENDING").toLowerCase(),provider_response:txn,updated_at:new Date().toISOString()}).eq("id",pay.id);return res({payment:{id:pay.id,reference:ref,amount,currency:plan.currency,status:txn.status,transactionId:txn.transactionId},message:"Payment prompt sent. Approve it on your mobile phone."});}
  catch(e){await admin.from("subscription_payments").update({status:"failed",provider_response:{error:String(e)},updated_at:new Date().toISOString()}).eq("id",pay.id);await admin.from("user_subscriptions").update({status:"cancelled",updated_at:new Date().toISOString()}).eq("id",sub.id);return res({error:"PesaJet payment request failed. Please try again.",details:String(e)},502);}
 }
 if(b.action==="poll_payment"){
  const id=String(b.payment_id||""),key=env("PESAJET_API_KEY");if(!id||!key)return res({error:"Payment id or PesaJet API key missing"},400);
  const {data:pay,error}=await admin.from("subscription_payments").select("*").eq("id",id).eq("user_id",user.id).maybeSingle();if(error||!pay)return res({error:"Payment not found"},404);
  if(pay.status==="completed")return res({status:"COMPLETED",already_settled:true});
  if(!pay.provider_transaction_id)return res({status:pay.status,message:"Payment request is still initializing"});
  try{const jet=new PesaJet({apiKey:key});const txn=await jet.payments.get(pay.provider_transaction_id);const state=String(txn.status||"PENDING").toUpperCase();
    if(["COMPLETED","SUCCESS"].includes(state)){const payload={...txn,event:"payment.completed",status:"COMPLETED"};const {data:done,error:rpc}=await admin.rpc("complete_pesajet_subscription_payment",{p_reference:pay.reference,p_transaction_id:String(txn.transactionId||pay.provider_transaction_id),p_payload:payload});if(rpc||!done?.ok)return res({error:"Payment verification/settlement failed"},400);return res({status:"COMPLETED",settled:true});}
    if(["FAILED","EXPIRED","CANCELLED"].includes(state)){const paymentStatus=state==="EXPIRED"?"expired":"failed";await admin.from("subscription_payments").update({status:paymentStatus,provider_response:txn,updated_at:new Date().toISOString()}).eq("id",pay.id).neq("status","completed");await admin.from("user_subscriptions").update({status:"cancelled",updated_at:new Date().toISOString()}).eq("id",pay.subscription_id).eq("status","pending");return res({status:state});}
    await admin.from("subscription_payments").update({status:"processing",provider_response:txn,updated_at:new Date().toISOString()}).eq("id",pay.id).neq("status","completed");return res({status:state,message:"Payment is not complete yet"});
  }catch(e){return res({error:"Could not query PesaJet transaction",details:String(e)},502);}
 }
 return res({error:"Unknown action"},400);
});
