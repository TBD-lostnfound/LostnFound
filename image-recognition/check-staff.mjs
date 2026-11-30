// Real authenticated HTTP, isolated storage; no external email, AI or cloud calls.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import sharp from 'sharp';
import {config} from './src/config.ts';
import {readState,transaction} from './src/state.ts';
const original={...config},oldFetch=globalThis.fetch,dir=await mkdtemp(join(tmpdir(),'foundyou-staff-'));
Object.assign(config,{turnstileSiteKey:"",turnstileSecret:"",stripeKey:"",stripeWebhook:"",oidcIssuer:"",oidcClientId:"",oidcSecret:"",localMode:false,emailMode:"resend",sensitiveRouting:false,safetyEnabled:false,retentionEnabled:false,dailyAICalls:10000,dailyAIDollars:1000,port:0,dataDir:dir,gcsBucket:'',serviceToken:'staff-test-token-at-least-32-characters',publicOrigin:'http://localhost:5174',openrouterKey:'',resendKey:'',emailFrom:'',staffIds:[]});
let server,base;
globalThis.fetch=(input,init)=>{const url=typeof input==='string'?input:input.url;if(base&&url.startsWith(base+'/'))return oldFetch(input,init);throw Error('Unexpected external request in staff selfcheck');};
const request=(p,{auth,method='GET',json,body,headers={}}={})=>fetch(base+p,{method,headers:{Origin:config.publicOrigin,...(auth?{Cookie:auth.cookie,'X-CSRF-Token':auth.csrf}:{}),...(json?{'Content-Type':'application/json'}:{}),...headers},...(json?{body:JSON.stringify(json)}:body?{body}:{})});
const post=(p,auth,json)=>request(p,{auth,method:'POST',json});
const patch=(p,auth,json)=>request(p,{auth,method:'PATCH',json});
async function check(p,status){const r=await p;assert.equal(r.status,status,await r.clone().text());return r.json();}
async function register(username,extra={}){const r=await post('/api/account/auth/register',null,{username,password:'long-test-password-123',...extra});assert.equal(r.status,201);return{...await r.json(),cookie:r.headers.get('set-cookie').split(';')[0]};}
const photo=await sharp({create:{width:32,height:32,channels:3,background:'blue'}}).jpeg().toBuffer();
async function upload(auth){const f=new FormData();f.append('photo',new Blob([photo],{type:'image/jpeg'}),'test.jpg');f.append('report',JSON.stringify({item_type:'backpack',colors:['blue'],color_description:'',found_at:'2026-09-20',location:'Woodruff Library',details:'Private finder evidence',share_preview:true}));return check(request('/api/items',{auth,method:'POST',body:f,headers:{'Idempotency-Key':randomUUID()}}),201);}
async function claim(auth,itemId){return(await check(post('/api/account/claims',auth,{itemId,evidence:'PRIVATE-CLAIM-INITIALS-INSIDE'}),201)).claim;}
const dashboard=auth=>check(request('/api/account/dashboard',{auth}),200);
const staffDashboard=auth=>check(request('/api/account/staff/dashboard',{auth}),200);
const revision=async id=>(await readState()).items.find(i=>i.id===id).revision;
const note='Evidence checked with the finder and claimant.';
try{
 ({server}=await import('./src/index.ts'));if(!server.listening)await once(server,'listening');base=`http://127.0.0.1:${server.address().port}`;
 const finder=await register('finder'),owner=await register('claimant'),stranger=await register('stranger'),admin=await register('admin1',{role:'staff',staff:true}),second=await register('reviewer2');
 assert.equal((await check(request('/api/account/session',{auth:admin}),200)).user.staff,false,'A signup payload or admin username cannot grant staff');
 config.staffIds=[admin.user.id,second.user.id];
 const item=await upload(finder),mine=await upload(admin),c=await claim(owner,item.id),cp=`/api/account/claims/${c.id}`;
 for(const p of ['/api/account/staff/dashboard',`/api/account/staff/claims/${c.id}`,'/api/account/staff/safety']){
   await check(request(p),401);await check(request(p,{auth:owner}),403);await check(request(p,{auth:stranger,headers:{'X-Staff-User':admin.user.id,Authorization:`Bearer ${config.serviceToken}`}}),403);
 }
 await transaction(s=>{s.users.find(u=>u.id===owner.user.id).campusEmail='proof@emory.edu';});await check(request('/api/account/staff/dashboard',{auth:owner}),403);
 const personal=await dashboard(admin);assert.deepEqual(personal.items.map(i=>i.id),[mine.id]);assert.equal(personal.claims.length,0);assert.doesNotMatch(JSON.stringify(personal),/PRIVATE-CLAIM/);
 let staff=await staffDashboard(admin);assert(staff.items.some(i=>i.id===item.id));assert(staff.claims.some(x=>x.id===c.id));assert.doesNotMatch(JSON.stringify(staff),/proof@emory.edu|"password"|"recovery"|"sessions"|"handoff"/);
 const evidence=await check(request(`/api/account/staff/claims/${c.id}`,{auth:admin}),200);assert.equal(evidence.claim.evidence,'PRIVATE-CLAIM-INITIALS-INSIDE');
 await check(post(cp+'/dispute',stranger,{reason:'Not a participant in this claim'}),404);await check(post(cp+'/dispute',owner,{reason:'short'}),400);
 await check(request(cp+'/dispute',{auth:owner,method:'POST',json:{reason:'This ownership decision needs a careful review.'},headers:{'X-CSRF-Token':'wrong'}}),403);
 const dispute=await check(post(cp+'/dispute',owner,{reason:'This ownership decision needs a careful review.'}),201);assert.equal(dispute.reviewersConfigured,true);
 await check(post(cp+'/dispute',finder,{reason:'Duplicate review request should not create a second case'}),409);
 assert.equal((await dashboard(owner)).claims.find(x=>x.id===c.id).underReview,true);
 await check(patch(cp,finder,{action:'approve'}),409);
 await check(patch(`/api/account/staff/claims/${c.id}`,admin,{revision:await revision(item.id),action:'approve',note}),409);
 await check(patch(`/api/account/staff/cases/${dispute.id}`,owner,{revision:1,status:'resolved',assignedTo:admin.user.id,note}),403);
 await check(patch(`/api/account/staff/cases/${dispute.id}`,admin,{revision:1,status:'in_review',assignedTo:owner.user.id,note}),400);
 await check(request(`/api/account/staff/cases/${dispute.id}`,{auth:admin,method:'PATCH',json:{revision:1,status:'resolved',assignedTo:admin.user.id,note},headers:{Origin:'https://evil.test'}}),403);
 await check(patch(`/api/account/staff/cases/${dispute.id}`,admin,{revision:1,status:'in_review',assignedTo:admin.user.id,note}),200);
 await check(patch(`/api/account/staff/cases/${dispute.id}`,second,{revision:1,status:'resolved',assignedTo:second.user.id,note}),409);
 config.staffIds.push(owner.user.id);
 await check(patch(`/api/account/staff/cases/${dispute.id}`,owner,{revision:2,status:'resolved',assignedTo:owner.user.id,note}),403);config.staffIds=config.staffIds.filter(id=>id!==owner.user.id);
 await check(patch(`/api/account/staff/cases/${dispute.id}`,second,{revision:2,status:'resolved',assignedTo:second.user.id,note:'Identifying evidence checked; dispute resolved for review.'}),200);
 assert.equal((await readState()).claims.find(x=>x.id===c.id).status,'pending','Closing a case does not itself approve ownership');
 const attempts=await Promise.all([patch(`/api/account/staff/claims/${c.id}`,admin,{revision:1,action:'approve',note}),patch(`/api/account/staff/claims/${c.id}`,second,{revision:1,action:'approve',note})]);assert.deepEqual(attempts.map(r=>r.status).sort(),[200,409]);
 const custodyPath=`/api/account/staff/items/${item.id}/custody`,custody={revision:await revision(item.id),desk:'Woodruff Library front desk',reference:'PRIVATE-SHELF-4',note:'PRIVATE-CUSTODY-NOTE: physically received from finder.',physicallyReceived:true};
 await check(request(custodyPath,{auth:finder,method:'PUT',json:custody}),403);await check(request(custodyPath,{auth:admin,method:'PUT',json:{...custody,physicallyReceived:false}}),400);await check(request(custodyPath,{auth:admin,method:'PUT',json:custody}),200);await check(request(custodyPath,{auth:second,method:'PUT',json:custody}),409);
 const receivedAt=(await readState()).items.find(i=>i.id===item.id).custody.receivedAt;await check(request(custodyPath,{auth:second,method:'PUT',json:{...custody,revision:await revision(item.id)}}),200);assert.equal((await readState()).items.find(i=>i.id===item.id).custody.receivedAt,receivedAt);
 let finderDash=await dashboard(finder);assert.equal(finderDash.claims.find(x=>x.id===c.id).staffManaged,true);assert.equal(finderDash.items.find(i=>i.id===item.id).pickup_location,custody.desk);assert.doesNotMatch(JSON.stringify(finderDash),/PRIVATE-SHELF-4|PRIVATE-CUSTODY-NOTE/);
 assert.doesNotMatch(JSON.stringify(await check(request(`/api/items/${item.id}`,{auth:owner}),200)),/PRIVATE-SHELF-4|PRIVATE-CUSTODY-NOTE/);
 await check(patch(`/api/account/items/${item.id}`,finder,{revision:await revision(item.id),status:'resolved'}),409);await check(patch(`/api/account/items/${item.id}`,finder,{revision:await revision(item.id),status:'withdrawn'}),409);await check(patch(cp,finder,{action:'returned'}),409);
 const stored=(await readState()).items.find(i=>i.id===item.id);
 const edit=await check(patch(`/api/account/items/${item.id}`,finder,{revision:await revision(item.id),report:{...stored.finder_report,pickup_location:'Wrong private apartment'}}),200);assert.equal(edit.item.pickup_location,custody.desk);assert.doesNotMatch(JSON.stringify(edit),/PRIVATE-SHELF-4|PRIVATE-CUSTODY-NOTE/);
 const handoff=await check(post(cp+'/handoff/code',owner,{rotate:false}),200);await check(post(cp+'/handoff/verify',finder,{code:handoff.code}),403);await check(post(cp+'/handoff/verify',admin,{code:handoff.code}),200);await check(post(cp+'/handoff/verify',second,{code:handoff.code}),409);
 staff=await staffDashboard(admin);assert.equal(staff.counts.held,0);assert.equal(staff.counts.returns,1);assert(staff.items.find(i=>i.id===item.id).custody.releasedAt);assert(staff.claims.find(x=>x.id===c.id).handoffVerifiedAt);assert.doesNotMatch(JSON.stringify(staff),new RegExp(handoff.code));
 await check(post(cp+'/messages',owner,{text:'Thanks for the desk pickup!',clientId:randomUUID()}),201);await check(post(cp+'/messages',admin,{text:'Glad it is back with you.',clientId:randomUUID()}),201);assert.equal((await check(request(cp+'/messages',{auth:owner}),200)).messages.at(-1).senderRole,'Staff');
 const report=await check(post(cp+'/report',owner,{reason:'other',details:'Please review the desk conversation record.'}),201);
 config.staffIds.push(owner.user.id);await check(patch(`/api/account/staff/safety/${report.id}`,owner,{revision:1,status:'reviewed',note}),403);config.staffIds=config.staffIds.filter(id=>id!==owner.user.id);
 await check(patch(`/api/account/staff/safety/${report.id}`,admin,{revision:1,status:'reviewed',note}),200);await check(patch(`/api/account/staff/safety/${report.id}`,second,{revision:1,status:'open',note}),409);
 const item2=await upload(finder),c2=await claim(owner,item2.id),cp2=`/api/account/claims/${c2.id}`;
 await check(patch(`/api/account/staff/claims/${c2.id}`,admin,{revision:1,action:'reject',note}),200);await check(patch(`/api/account/staff/claims/${c2.id}`,admin,{revision:2,action:'reopen',note}),200);await check(patch(`/api/account/staff/claims/${c2.id}`,admin,{revision:3,action:'approve',note}),200);await check(patch(`/api/account/staff/claims/${c2.id}`,admin,{revision:4,action:'returned',note:'Manual desk return confirmed by staff without a code.'}),200);
 assert.equal((await readState()).claims.find(x=>x.id===c2.id).handoffVerifiedAt,undefined);
 const other=await upload(finder),ownClaim=await claim(admin,other.id);
 await check(patch(`/api/account/staff/claims/${ownClaim.id}`,admin,{revision:1,action:'approve',note}),403);await check(patch(`/api/account/claims/${ownClaim.id}`,admin,{action:'approve'}),409);
 await check(patch(`/api/account/staff/claims/${ownClaim.id}`,second,{revision:1,action:'approve',note}),200);await check(patch(`/api/account/items/${other.id}`,admin,{revision:2,status:'resolved'}),409);
 assert.deepEqual((await dashboard(admin)).claims.map(x=>x.id),[ownClaim.id]);
 const it=await upload(finder);await transaction(s=>{delete s.items.find(i=>i.id===it.id).owner_id;});await check(post('/api/account/staff/assign',admin,{itemId:it.id,userId:finder.user.id}),200);
 assert((await staffDashboard(admin)).audit.some(x=>x.action==='item.assigned'));
 const opened=await check(post('/api/account/staff/cases',admin,{itemId:it.id,reason:'Inspect this legacy item and verify its custody record.'}),201);
 await check(post('/api/account/staff/cases',second,{itemId:it.id,reason:'A duplicate active item case should not be created.'}),409);
 await check(post('/api/account/staff/cases',admin,{itemId:it.id,claimId:c.id,reason:'A claim belonging to another item must be rejected.'}),404);
 await check(patch(`/api/account/staff/cases/${opened.id}`,second,{revision:1,status:'resolved',assignedTo:second.user.id,note:'Original finder and inventory details were confirmed.'}),200);

 await check(request('/api/account/staff/dashboard',{auth:admin}),200);config.staffIds=[second.user.id];await check(request('/api/account/staff/dashboard',{auth:admin}),403);await check(request(`/api/account/staff/claims/${c.id}`,{auth:admin}),403);await check(patch(`/api/account/staff/safety/${report.id}`,admin,{status:'open'}),403);assert((await dashboard(admin)).items.some(i=>i.id===mine.id));
 // Additive migration keeps old state usable even before staff arrays exist on disk.
 await transaction(s=>{delete s.staffCases;delete s.staffAudit;});const migrated=await readState();assert.deepEqual(migrated.staffCases,[]);assert.deepEqual(migrated.staffAudit,[]);
 console.log('PASS: staff route auth/CSRF/origin and live role revocation; signup/badge spoof resistance; personal/staff data separation; private evidence and safety review; dispute holds/assignment/resolution; stale/concurrent decisions; campus desk custody/privacy; coded/manual returns; self-approval denial; legacy assignment; additive state migration. No paid services.');
}finally{if(server)await new Promise(r=>server.close(r));Object.assign(config,original);globalThis.fetch=oldFetch;await rm(dir,{recursive:true,force:true});}
