import {randomUUID} from "node:crypto";
import {config} from "./config.js";
import {transaction,type State} from "./state.js";
export function operationsAlert(s:State,kind:string,message:string){
 const day=new Date().toISOString().slice(0,10);
 if(s.operations.alerts.some(a=>a.kind===kind&&a.at.startsWith(day)))return;
 const id=randomUUID();s.operations.alerts.push({id,kind,message,at:new Date().toISOString(),read:false});s.operations.alerts=s.operations.alerts.slice(-200);
 for(const u of s.users.filter(u=>config.staffIds.includes(u.id)&&u.campusEmail&&u.preferences?.operations))s.mailJobs.push({id:`operations/${id}/${u.id}`,userId:u.id,claimId:"",kind:"operations",created:Date.now(),retryAt:Date.now(),attempts:0});
}
export async function reserveAI(kind:"vision"|"moderation"|"agent"){
 const day=new Date().toISOString().slice(0,10),id=randomUUID();
 const allowed=await transaction(s=>{
  const d=s.operations.days[day]??={requests:0,knownCost:0,unknownCost:0,failures:0};
  if(d.requests>=config.dailyAICalls||d.knownCost>=config.dailyAIDollars){operationsAlert(s,"ai_limit","The configured AI request or known-cost limit was reached. New AI calls are paused.");return false;}
  d.requests++;s.operations.tickets.push({id,day,kind,created:Date.now()});s.operations.tickets=s.operations.tickets.slice(-5000);
  const oldest=new Date(Date.now()-31*86400000).toISOString().slice(0,10);for(const key of Object.keys(s.operations.days))if(key<oldest)delete s.operations.days[key];
  return true;
 });
 if(!allowed)throw new Error("The daily AI limit was reached. Enter details manually or request a staff review.");
 return id;
}
export async function finishAI(id:string,cost:number|null,failed=false){
 await transaction(s=>{
  const t=s.operations.tickets.find(t=>t.id===id&&!t.done);if(!t)return;t.done=true;
  const d=s.operations.days[t.day];if(!d)return;
  if(cost!==null&&Number.isFinite(cost)&&cost>=0)d.knownCost+=cost;else d.unknownCost++;
  if(failed){d.failures++;if(d.failures>=3)operationsAlert(s,"provider_failures","Several AI requests failed today. Check provider configuration, balance and service availability.");}
  if(d.knownCost>=config.dailyAIDollars)operationsAlert(s,"ai_limit","Known AI spending reached the configured limit. Further calls are paused.");
 });
}
export async function reportServerError(){await transaction(s=>operationsAlert(s,"server_error","The application returned a server error. Check service health and the private server logs."));}
