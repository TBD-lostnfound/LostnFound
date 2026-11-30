import {OAuth2Client} from "google-auth-library";
import type {Hono,Context} from "hono";
import {z} from "zod";
import {config} from "./config.js";
import {identity,internal} from "./auth.js";
import {readState,transaction,takeLimit} from "./state.js";
import {getImage} from "./store.js";
import {inspectPhoto} from "./photo-safety.js";
import {retentionCandidates,queueExpired,runMaintenance,processOneSafety} from "./maintenance.js";
import {reserveAI,finishAI} from "./operations.js";
import {notify} from "./pipeline/ingest.js";
import {audit} from "./staff-policy.js";
import {localDelivery} from "./local-mail.js";
const note=z.string().trim().min(10).max(1500);
export async function readiness(){
 const s=await readState();return{ok:true,mailConfigured:localDelivery()||Boolean(config.resendKey&&config.emailFrom),mailMode:localDelivery()?"local_test":config.emailMode,visionConfigured:Boolean(config.openrouterKey&&config.openrouterKey!=="your-key-here"),storage:config.gcsBucket?"gcs":"local",queues:{mail:s.mailJobs.filter(j=>!j.done).length,analysis:s.items.filter(i=>i.analysis_status==="pending").length,screening:s.items.filter(i=>!i.photo_safety||["pending","review"].includes(i.photo_safety.status)).length,deletions:s.deletions.length},lastMaintenance:s.operations.lastMaintenance??null};
}
export function registerOperations(accounts:Hono){
 accounts.get("/staff/operations",async c=>{const s=await readState();return c.json({readiness:await readiness(),operations:s.operations,limits:{dailyRequests:config.dailyAICalls,knownDailyCost:config.dailyAIDollars},retention:{enabled:config.retentionEnabled,days:config.retentionDays,candidates:retentionCandidates(s).map(i=>({id:i.id,type:i.item_type,closedAt:i.system.closed_at})),pending:s.deletions.length},photos:s.items.filter(i=>!i.deletion_pending&&i.system.status==="available"&&i.photo_safety?.status!=="approved").map(i=>({id:i.id,type:i.item_type,status:i.photo_safety?.status??"pending",reason:i.photo_safety?.reason??"Legacy photo awaits screening.",revision:i.revision??1,regions:i.photo_safety?.regions.length??0,edit:i.preview_edit,hidden:i.preview_hidden})),localInboxAvailable:localDelivery()});});
 accounts.post("/staff/operations/run",async c=>{
  const auth=(await identity(c))!;if(!(await takeLimit(`maintenance:${auth.user.id}`,10,3600000)))return c.json({error:"Please wait before running background tasks again."},429);
  return c.json(await runMaintenance());
 });
 accounts.post("/staff/operations/alerts/read",async c=>{await transaction(s=>{for(const a of s.operations.alerts)a.read=true;});return c.json({ok:true});});
 accounts.get("/staff/local-inbox",async c=>localDelivery()?c.json({messages:(await readState()).localMail.slice().reverse(),simulated:true}):c.json({error:"Local email capture is not enabled."},404));
 accounts.delete("/staff/local-inbox",async c=>{if(!localDelivery())return c.json({error:"Local email capture is not enabled."},404);await transaction(s=>{s.localMail=[];});return c.json({ok:true});});
 accounts.post("/staff/retention/run",async c=>{
  const input=z.object({confirm:z.literal("delete expired reports")}).strict().safeParse(await c.req.json().catch(()=>null));
  if(!input.success)return c.json({error:"Preview the retention candidates and confirm deletion first."},400);
  if(!config.retentionEnabled)return c.json({error:"Retention is disabled. Enable it in the runtime configuration before queueing deletion."},409);
  return c.json({queued:await queueExpired()});
 });
 accounts.post("/staff/items/:id/screen",async c=>{
  const auth=(await identity(c))!;if(!(await takeLimit(`screen:${auth.user.id}`,15,3600000)))return c.json({error:"Screening limit reached. Please try later."},429);
  if(!await processOneSafety(c.req.param("id"),true))return c.json({error:"Screening is already in progress, disabled, or the item is unavailable."},409);
  const item=(await readState()).items.find(i=>i.id===c.req.param("id"));return c.json({ok:true,status:item?.photo_safety?.status??"review"});
 });
 accounts.patch("/staff/items/:id/screen",async c=>{
  const auth=(await identity(c))!;
  const input=z.object({revision:z.number().int().positive(),decision:z.enum(["approved","rejected"]),privacyChecked:z.literal(true),note}).strict().safeParse(await c.req.json().catch(()=>null));
  if(!input.success)return c.json({error:"Review the original and edited preview, confirm the privacy check, and record a note."},400);
  const status=await transaction(s=>{const i=s.items.find(i=>i.id===c.req.param("id")&&!i.deletion_pending);if(!i)return 404;if((i.revision??1)!==input.data.revision)return 409;i.photo_safety={...i.photo_safety,status:input.data.decision,lease:undefined,leaseUntil:0,regions:i.photo_safety?.regions??[],textRegions:i.photo_safety?.textRegions??0,reason:"Staff reviewed the photo and preview.",checkedAt:new Date().toISOString(),reviewedBy:auth.user.id};i.revision=(i.revision??1)+1;audit(s,auth.user.id,`photo.${input.data.decision}`,input.data.note,{itemId:i.id});notify(s);return 200;});
  return status===200?c.json({ok:true}):c.json({error:"Item changed or was not found."},status as 404|409);
 });
}
const schedulerClient=new OAuth2Client();
export async function scheduledMaintenanceAllowed(c:Context){
 if(internal(c))return true;
 const token=c.req.header("Authorization")?.replace(/^Bearer /,"")??"";
 if(!config.schedulerAccount||!config.schedulerAudience||token.split(".").length!==3)return false;
 let timer:ReturnType<typeof setTimeout>|undefined;
 try{
  const ticket=await Promise.race([schedulerClient.verifyIdToken({idToken:token,audience:config.schedulerAudience}),new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new Error("Identity verification timed out.")),10000);})]);
  const p=ticket.getPayload();return Boolean(p&&p.email===config.schedulerAccount&&p.email_verified&&["https://accounts.google.com","accounts.google.com"].includes(p.iss));
 }catch{return false;}finally{if(timer)clearTimeout(timer);}
}
export function registerInternalOperations(app:Hono){
 const allowed=(c:Context)=>internal(c);
 app.get("/api/internal/readiness",async c=>allowed(c)?c.json(await readiness()):c.json({error:"Not found."},404));
 app.post("/api/internal/maintenance",async c=>await scheduledMaintenanceAllowed(c)?c.json(await runMaintenance()):c.json({error:"Not found."},404));
 app.post("/api/internal/ai/reserve",async c=>{
  if(!allowed(c))return c.json({error:"Not found."},404);
  const p=z.object({kind:z.enum(["vision","agent","moderation"])}).strict().safeParse(await c.req.json().catch(()=>null));if(!p.success)return c.json({error:"Invalid AI operation."},400);
  try{return c.json({id:await reserveAI(p.data.kind)});}catch{return c.json({error:"The configured AI limit has been reached."},429);}
 });
 app.post("/api/internal/ai/finish",async c=>{
  if(!allowed(c))return c.json({error:"Not found."},404);
  const p=z.object({id:z.uuid(),cost:z.number().min(0).max(1000).nullable(),failed:z.boolean()}).strict().safeParse(await c.req.json().catch(()=>null));if(!p.success)return c.json({error:"Invalid AI receipt."},400);
  await finishAI(p.data.id,p.data.cost,p.data.failed);return c.json({ok:true});
 });
}
