const CORS={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type, x-webhook-signature","Access-Control-Allow-Methods":"POST, OPTIONS"};
const respond=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...CORS,"Content-Type":"application/json"}});
async function verifyHmac(payload:string,signature:string,secret:string){try{const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);const expected=new Uint8Array(await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(payload)));const expectedHex=Array.from(expected).map(b=>b.toString(16).padStart(2,"0")).join("");const actualHex=signature.trim().toLowerCase();if(!/^[a-f0-9]{64}$/.test(actualHex)||expectedHex.length!==actualHex.length)return false;const actual=new TextEncoder().encode(actualHex),expectedBytes=new TextEncoder().encode(expectedHex);let diff=0;for(let i=0;i<expectedBytes.length;i++)diff|=expectedBytes[i]^actual[i];return diff===0}catch{return false}}
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:CORS});
 if(req.method!=="POST")return respond({error:"POST only"},405);
 const secret=Deno.env.get("PESAJET_WEBHOOK_SECRET")||"";if(!secret)return respond({error:"Webhook secret missing"},503);
 const raw=await req.text();if(raw.length>102400)return respond({error:"Payload too large"},413);
 let body:any;try{body=JSON.parse(raw)}catch{return respond({error:"Invalid JSON"},400)}
 const sig=req.headers.get("x-webhook-signature")||body.signature||"";
 const clean={...body};delete clean.signature;
 const valid=await verifyHmac(JSON.stringify(clean),sig,secret);if(!valid)return respond({error:"Invalid webhook signature"},401);
 const event=String(body.event||"unknown"),status=String(body.status||"").toUpperCase(),ref=String(body.reference||"");
 if(!ref)return respond({error:"Reference missing"},400);
 const url=Deno.env.get("SUPABASE_URL")||"",key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"";
 if(!url||!key)return respond({error:"Supabase configuration missing"},503);
 const sb=(await import("https://esm.sh/@supabase/supabase-js@2")).createClient(url,key,{auth:{persistSession:false}});
 const {data:payment,error}=await sb.from("subscription_payments").select("id,reference,status").eq("reference",ref).maybeSingle();
 if(error)return respond({error:"Database lookup failed"},500);
 if(!payment)return respond({received:true,ignored:true});
 await sb.from("subscription_payment_events").upsert({payment_id:payment.id,provider_event_id:String(body.transactionId||ref),event_type:event,payload:body},{onConflict:"provider_event_id,event_type",ignoreDuplicates:true});
 if(event==="payment.completed"||status==="COMPLETED"||status==="SUCCESS"){
   const {data:done,error:rpcError}=await sb.rpc("complete_pesajet_subscription_payment",{p_reference:ref,p_transaction_id:String(body.transactionId||""),p_payload:body});
   if(rpcError)return respond({error:"Settlement processing failed"},500);
   if(!done?.ok)return respond({error:"Payment settlement validation failed",reason:done?.reason||"invalid"},400);
   return respond({received:true,settled:true});
 }
 if(["payment.failed","payment.expired"].includes(event)||["FAILED","EXPIRED","CANCELLED"].includes(status)){
   const paymentStatus=status==="EXPIRED"||event==="payment.expired"?"expired":"failed";
   await sb.from("subscription_payments").update({status:paymentStatus,provider_response:body,updated_at:new Date().toISOString()}).eq("id",payment.id).neq("status","completed");
   const {data:pay}=await sb.from("subscription_payments").select("subscription_id").eq("id",payment.id).single();
   if(pay?.subscription_id)await sb.from("user_subscriptions").update({status:"cancelled",updated_at:new Date().toISOString()}).eq("id",pay.subscription_id).eq("status","pending");
 }
 return respond({received:true});
});
