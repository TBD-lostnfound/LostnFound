import {config} from "./config.js";
import {transaction,type User} from "./state.js";
export function localDelivery(){try{return config.localMode&&config.emailMode==="local"&&!config.gcsBucket&&config.host==="127.0.0.1"&&["localhost","127.0.0.1","[::1]"].includes(new URL(config.publicOrigin).hostname);}catch{return false;}}
export const campusVerified=(u:User)=>Boolean(u.campusEmail&&u.verificationMethod!=="local_test");
export async function captureMail(payload:{to:string[];subject:string;text:string},id:string){
 if(!localDelivery())throw new Error("Local email capture is disabled outside the loopback test environment.");
 await transaction(s=>{if(s.localMail.some(m=>m.id===id))return;s.localMail.push({id,to:payload.to[0],subject:payload.subject,text:payload.text,createdAt:new Date().toISOString()});s.localMail=s.localMail.slice(-200);});
}
