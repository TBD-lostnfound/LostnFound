import {randomUUID} from "node:crypto";
import {config} from "./config.js";
import {readState,transaction,type State} from "./state.js";
import {getImage,deleteImage} from "./store.js";
import {inspectPhoto} from "./photo-safety.js";
import {notify,processOneAnalysis} from "./pipeline/ingest.js";
import {processMail} from "./community.js";
import {operationsAlert} from "./operations.js";
export const photoAllowed=(item:State["items"][number])=>!item.deletion_pending&&item.finder_report?.report_mode!=="sighting"&&(!config.safetyEnabled||item.photo_safety?.status==="approved");
export async function processOneSafety(itemId?:string,force=false){
 if(!config.safetyEnabled)return false;
 const lease=randomUUID(),now=Date.now();
 const job=await transaction(s=>{
  const i=s.items.find(i=>!i.deletion_pending&&(!itemId||i.id===itemId)&&i.system.status==="available"&&(force||!i.photo_safety||i.photo_safety.status==="pending")&&(i.photo_safety?.leaseUntil??0)<=now&&(i.photo_safety?.retryAt??0)<=now);
  if(!i)return null;
  i.photo_safety??={status:"pending",regions:[],textRegions:0,reason:"Awaiting automatic screening.",checkedAt:""};
  i.photo_safety.lease=lease;i.photo_safety.leaseUntil=now+90000;i.photo_safety.attempts=(i.photo_safety.attempts??0)+1;return{id:i.id,attempts:i.photo_safety.attempts};
 });
 if(!job)return false;
 let result;
 try{const bytes=await getImage(`${job.id}.jpg`);if(!bytes)throw Error("Missing photo");result=await inspectPhoto(bytes);}
 catch{result={status:"review" as const,regions:[],textRegions:0,reason:"Automatic screening failed. Staff review is required.",checkedAt:new Date().toISOString()};}
 await transaction(s=>{const i=s.items.find(i=>i.id===job.id&&i.photo_safety?.lease===lease&&!i.deletion_pending);if(!i)return;i.photo_safety={...result,attempts:job.attempts};i.revision=(i.revision??1)+1;if(result.status==="review")operationsAlert(s,"photo_review","Some photos require a staff privacy/content review before searchers can see them.");notify(s);});
 return true;
}
export function retentionCandidates(s:State,now=Date.now()){
 const cutoff=now-config.retentionDays*86400000;
 return s.items.filter(i=>!i.deletion_pending&&["resolved","withdrawn"].includes(i.system.status)&&i.system.closed_at&&Date.parse(i.system.closed_at)<cutoff&&!s.staffCases.some(c=>c.itemId===i.id&&c.status!=="resolved")&&!s.safetyReports.some(r=>r.status==="open"&&s.claims.some(c=>c.id===r.claimId&&c.itemId===i.id))&&(i.analysis_lease_until??0)<now&&(i.photo_safety?.leaseUntil??0)<now);
}
export async function queueExpired(){
 if(!config.retentionEnabled)return 0;
 return transaction(s=>{
  // Legacy closures without a known closure time start their grace period now.
  for(const i of s.items)if(["resolved","withdrawn"].includes(i.system.status)&&!i.system.closed_at)i.system.closed_at=new Date().toISOString();
  const expiredPosts=new Set(s.extensions.posts.filter(p=>p.status!=="open"&&Date.parse(p.updatedAt)<Date.now()-config.retentionDays*86400000).map(p=>p.id));s.extensions.posts=s.extensions.posts.filter(p=>!expiredPosts.has(p.id));s.extensions.similar=s.extensions.similar.filter(r=>!expiredPosts.has(r.postId));
  const candidates=retentionCandidates(s).slice(0,50);
  for(const i of candidates){i.deletion_pending=true;i.system.status="withdrawn";i.revision=(i.revision??1)+1;s.deletions.push({itemId:i.id,created:Date.now(),retryAt:0,attempts:0});}
  return candidates.length;
 });
}
export async function processOneDeletion(){
 const lease=randomUUID(),now=Date.now();
 const job=await transaction(s=>{const j=s.deletions.find(j=>j.retryAt<=now&&(j.leaseUntil??0)<=now);if(!j)return null;j.lease=lease;j.leaseUntil=now+60000;j.attempts++;return{...j};});
 if(!job)return false;
 try{
  await deleteImage(job.itemId);
  await transaction(s=>{
   if(!s.deletions.some(j=>j.itemId===job.itemId&&j.lease===lease))return;
   const ids=new Set(s.claims.filter(c=>c.itemId===job.itemId).map(c=>c.id));
   s.extensions.similar=s.extensions.similar.filter(r=>r.itemId!==job.itemId);
   s.items=s.items.filter(i=>i.id!==job.itemId);s.claims=s.claims.filter(c=>!ids.has(c.id));s.messages=s.messages.filter(m=>!ids.has(m.claimId));s.safetyReports=s.safetyReports.filter(r=>!ids.has(r.claimId));s.staffCases=s.staffCases.filter(c=>c.itemId!==job.itemId);s.staffAudit=s.staffAudit.filter(a=>a.itemId!==job.itemId&&!ids.has(a.claimId??""));s.alerts=s.alerts.filter(a=>a.itemId!==job.itemId);s.mailJobs=s.mailJobs.filter(j=>!ids.has(j.claimId)&&j.itemId!==job.itemId);
   for(const record of [s.messageReads,s.messageReadTimes,s.typing])for(const key of Object.keys(record))if([...ids].some(id=>key.startsWith(id+":")))delete record[key];
   for(const u of s.users)u.mutedClaims=u.mutedClaims?.filter(id=>!ids.has(id));
   s.deletions=s.deletions.filter(j=>j.itemId!==job.itemId);
  });
 }catch{await transaction(s=>{const j=s.deletions.find(j=>j.itemId===job.itemId&&j.lease===lease);if(j){j.leaseUntil=0;j.retryAt=Date.now()+60000*Math.min(60,j.attempts);operationsAlert(s,"retention_retry","A photo deletion needs a retry. The report remains hidden while cleanup is pending.");}});}
 return true;
}
let working=false;
export async function runMaintenance(){
 if(working)return{busy:true};working=true;
 try{
  await queueExpired();
  const results=await Promise.allSettled([processMail(),processOneDeletion(),processOneSafety(),config.openrouterKey?processOneAnalysis():Promise.resolve(false)]);
  await transaction(s=>{s.operations.lastMaintenance=new Date().toISOString();s.operations.lastMaintenanceError=results.some(r=>r.status==="rejected")?"A background task needs attention.":undefined;s.extensions.ssoFlows=s.extensions.ssoFlows.filter(f=>f.expires>Date.now());s.analyses=s.analyses.filter(a=>a.expires>Date.now());s.sessions=s.sessions.filter(a=>a.expires>Date.now());for(const [key,l]of Object.entries(s.limits))if(l.until<Date.now())delete s.limits[key];});
  return{busy:false,completed:results.filter(r=>r.status==="fulfilled").length};
 }finally{working=false;}
}
