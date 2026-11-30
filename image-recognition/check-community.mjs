// Real HTTP and isolated state; all provider calls are intercepted. No real email or AI.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { config } from './src/config.ts';
import { readState, transaction } from './src/state.ts';
import { processMail } from './src/community.ts';
const original = {...config}, oldFetch = globalThis.fetch;
const dir = await mkdtemp(join(tmpdir(), 'foundyou-community-'));
Object.assign(config, {turnstileSiteKey:"",turnstileSecret:"",stripeKey:"",stripeWebhook:"",oidcIssuer:"",oidcClientId:"",oidcSecret:"",localMode:false,emailMode:"resend",sensitiveRouting:false,safetyEnabled:false,retentionEnabled:false,dailyAICalls:10000,dailyAIDollars:1000,port:0,dataDir:dir,gcsBucket:'',serviceToken:'community-test-token-at-least-32-chars',publicOrigin:'http://localhost:5174',openrouterKey:'',resendKey:'',emailFrom:'',campusDomains:['emory.edu']});
let server,base,mailFails=false,dropAccepted=false;
const mail=[],accepted=new Map();
globalThis.fetch=async(input,init)=>{
 const url=typeof input==='string'?input:input.url;
 if(url==='https://api.resend.com/emails'){
  const payload=JSON.parse(init.body),id=init.headers['Idempotency-Key'];mail.push({payload,id});
  if(mailFails)return Response.json({error:'fake outage'},{status:503});
  assert.equal(init.headers.Authorization,'Bearer fake-mail-key');
  if(accepted.has(id))assert.deepEqual(payload,accepted.get(id));else accepted.set(id,payload);
  if(dropAccepted){dropAccepted=false;throw Error('Simulated lost provider response after acceptance');}
  return Response.json({id});
 }
 if(base&&url.startsWith(base+'/'))return oldFetch(input,init);
 throw new Error('Unexpected external request in selfcheck.');
};
const request=(path,{auth,method='GET',json,body,headers={}}={})=>fetch(base+path,{method,headers:{Origin:config.publicOrigin,...(auth?{Cookie:auth.cookie,'X-CSRF-Token':auth.csrf}:{}),...(json?{'Content-Type':'application/json'}:{}),...headers},...(json?{body:JSON.stringify(json)}:body?{body}:{})});
const post=(path,auth,json)=>request(path,{auth,method:'POST',json});
async function check(p,expected){const r=await p;assert.equal(r.status,expected,await r.clone().text());return r.json();}
async function register(username){const r=await post('/api/account/auth/register',null,{username,password:'test-password-long-enough'});assert.equal(r.status,201);return {...await r.json(),cookie:r.headers.get('set-cookie').split(';')[0]};}
const photo=await sharp({create:{width:640,height:400,channels:3,background:'white'}}).composite([{input:Buffer.from('<svg width="640" height="400"><rect x="50" y="40" width="220" height="100" fill="red"/><text x="55" y="100" font-size="40">PRIVATE ID</text></svg>')}]).jpeg().toBuffer();
async function upload(auth,share=true){const f=new FormData();f.append('photo',new Blob([photo],{type:'image/jpeg'}),'test.jpg');f.append('report',JSON.stringify({item_type:'backpack',colors:['black'],color_description:'',found_at:'2026-09-20',location:'Woodruff Library',details:'Private identifying mark',share_preview:share}));return check(request('/api/items',{auth,method:'POST',body:f,headers:{'Idempotency-Key':randomUUID()}}),201);}
async function claim(auth,itemId){return(await check(post('/api/account/claims',auth,{itemId,evidence:'My private identifying detail.'}),201)).claim;}
async function flush(){for(let i=0;i<10;i++){await new Promise(r=>setTimeout(r,10));await processMail();}}
try{
 ({server}=await import('./src/index.ts'));if(!server.listening)await once(server,'listening');base=`http://127.0.0.1:${server.address().port}`;
 const finder=await register('finder'),owner=await register('claimant'),stranger=await register('stranger'),staff=await register('staff');config.staffIds=[staff.user.id];
 await check(request('/api/account/settings'),401);
 await check(post('/api/account/email/request',owner,{email:'owner@emory.edu'}),503);
 config.resendKey='fake-mail-key';config.emailFrom='FoundYou <test@example.invalid>';
 await check(post('/api/account/email/request',owner,{email:'owner@emory.edu.evil.test'}),400);
 await check(post('/api/account/email/request',owner,{email:'owner@emory.edu',verified:true}),400);
 await check(request('/api/account/email/request',{auth:owner,method:'POST',json:{email:'owner@emory.edu'},headers:{Origin:'https://evil.test'}}),403);
 await check(post('/api/account/email/request',owner,{email:'owner@emory.edu'}),200);
 const code=mail.at(-1).payload.text.match(/\b\d{6}\b/)[0];assert.doesNotMatch(JSON.stringify((await readState()).users),new RegExp(code));
 await check(post('/api/account/email/verify',stranger,{code}),400);
 await check(post('/api/account/email/verify',owner,{code:code==='111111'?'222222':'111111'}),400);
 await check(post('/api/account/email/verify',owner,{code}),200);
 await check(post('/api/account/email/verify',owner,{code}),400);
 await check(request('/api/account/settings',{auth:owner,method:'PATCH',json:{messages:true,claims:true}}),200);
 assert.equal((await check(request('/api/account/settings',{auth:owner}),200)).email,'owner@emory.edu');
 await check(request('/api/account/settings',{auth:finder,method:'PATCH',json:{messages:true,claims:false}}),409);
 await check(post('/api/account/email/request',finder,{email:'owner@emory.edu'}),200);
 const duplicateCode=mail.at(-1).payload.text.match(/\b\d{6}\b/)[0];await check(post('/api/account/email/verify',finder,{code:duplicateCode}),400);
 mailFails=true;await check(post('/api/account/email/request',stranger,{email:'stranger@emory.edu'}),503);assert.equal((await readState()).users.find(u=>u.id===stranger.user.id).emailChallenge,undefined);mailFails=false;
 await check(post('/api/account/email/request',stranger,{email:'stranger@emory.edu'}),200);
 let challengeCode=mail.at(-1).payload.text.match(/\b\d{6}\b/)[0];
 await transaction(s=>{s.users.find(u=>u.id===stranger.user.id).emailChallenge.expires=Date.now()-1;});
 await check(post('/api/account/email/verify',stranger,{code:challengeCode}),400);
 await check(post('/api/account/email/request',stranger,{email:'stranger@emory.edu'}),200);
 challengeCode=mail.at(-1).payload.text.match(/\b\d{6}\b/)[0];
 for(let i=0;i<5;i++)await check(post('/api/account/email/verify',stranger,{code:challengeCode==='111111'?'222222':'111111'}),400);
 await check(post('/api/account/email/verify',stranger,{code:challengeCode}),400);
 await check(post('/api/account/email/request',stranger,{email:'stranger@emory.edu'}),429);
 const item=await upload(finder,false),id=item.id,itemPath=`/api/items/${id}`,previewPath=itemPath+'/preview';
 const originalBytes=Buffer.from(await(await request(`/images/${id}.jpg`,{auth:finder})).arrayBuffer());
 const rawPreview=Buffer.from(await(await request(previewPath,{auth:finder})).arrayBuffer());
 await check(request(previewPath,{auth:stranger}),403);assert.equal((await check(request(itemPath,{auth:stranger}),200)).preview_url,'');
 const editPath=`/api/account/items/${id}/preview`,edit={crop:{x:0,y:0,width:.8,height:1},blur:[{x:.05,y:.05,width:.4,height:.4}]};
 await check(request(editPath,{auth:stranger,method:'PUT',json:{revision:1,edit,visible:true}}),404);
 await check(request(editPath,{auth:finder,method:'PUT',json:{revision:1,edit:{...edit,crop:{...edit.crop,x:.9}},visible:true}}),400);
 await check(request(editPath,{auth:finder,method:'PUT',json:{revision:1,edit,visible:true},headers:{'X-CSRF-Token':'wrong'}}),403);
 await check(request(editPath,{auth:finder,method:'PUT',json:{revision:1,edit,visible:true}}),200);
 await check(request(editPath,{auth:finder,method:'PUT',json:{revision:1,edit,visible:true}}),409);
 const redacted=Buffer.from(await(await request(previewPath,{auth:stranger})).arrayBuffer());assert.notDeepEqual(redacted,rawPreview);
 const meta=await sharp(redacted).metadata();assert(meta.width<=320&&meta.height<=240);assert.equal(meta.exif,undefined);
 const pixel=await sharp(redacted).extract({left:40,top:40,width:1,height:1}).raw().toBuffer();assert(pixel[0]<80&&pixel[1]<80&&pixel[2]<80,'Sensitive region is opaquely covered');
 assert.deepEqual(Buffer.from(await(await request(`/images/${id}.jpg`,{auth:finder})).arrayBuffer()),originalBytes);await check(request(`/images/${id}.jpg`,{auth:stranger}),403);
 const c=await claim(owner,id),cp=`/api/account/claims/${c.id}`;
 let thread=await check(request(cp+'/messages',{auth:finder}),200);assert.equal(thread.peerVerified,true);assert.doesNotMatch(JSON.stringify(thread),/owner@emory.edu/);
 await check(post(cp+'/typing',stranger,{typing:true}),404);await check(post(cp+'/typing',owner,{typing:true,senderId:finder.user.id}),400);await check(post(cp+'/typing',owner,{typing:true}),200);
 thread=await check(request(cp+'/messages',{auth:finder}),200);assert.equal(thread.peerTyping,true);assert(thread.peerTypingUntil>Date.now());
 await transaction(s=>{s.typing[`${c.id}:${owner.user.id}`]=Date.now()-1;});assert.equal((await check(request(cp+'/messages',{auth:finder}),200)).peerTyping,false);
 const clientId=randomUUID();await check(post(cp+'/messages',finder,{text:'Private chat text should never be emailed',clientId}),201);await flush();
 const notification=mail.find(m=>m.id.startsWith('message/'));assert(notification);assert.doesNotMatch(notification.payload.text,/Private chat|identifying|handoff code/i);
 const notifications=mail.filter(m=>m.id.startsWith('message/')).length;await check(post(cp+'/messages',finder,{text:'Private chat text should never be emailed',clientId}),200);await flush();assert.equal(mail.filter(m=>m.id.startsWith('message/')).length,notifications);
 await check(post(cp+'/messages/read',owner,{through:1}),200);thread=await check(request(cp+'/messages',{auth:finder}),200);assert.equal(thread.peerReadThrough,1);assert(thread.peerReadAt);
 const readAt=thread.peerReadAt;await check(post(cp+'/messages/read',owner,{through:0}),200);assert.equal((await check(request(cp+'/messages',{auth:finder}),200)).peerReadAt,readAt);
 await check(post(cp+'/contact',owner,{action:'mute'}),200);const beforeMute=mail.length;await check(post(cp+'/messages',finder,{text:'Muted reply',clientId:randomUUID()}),201);await flush();assert.equal(mail.length,beforeMute);
 await check(post(cp+'/contact',owner,{action:'block'}),200);thread=await check(request(cp+'/messages',{auth:finder}),200);assert.equal(thread.canReply,false);assert.equal(thread.contactRestricted,true);assert.equal(thread.peerReadThrough,0);assert.equal(thread.peerTyping,false);
 for(const a of [finder,owner])await check(post(cp+'/messages',a,{text:'Blocked',clientId:randomUUID()}),409);
 await check(post(cp+'/typing',owner,{typing:true}),409);await check(request(cp,{auth:finder,method:'PATCH',json:{action:'approve'}}),409);assert.equal((await readState()).claims.find(x=>x.id===c.id).status,'pending');
 await check(post(cp+'/contact',finder,{action:'unblock'}),200);assert.equal((await check(request(cp+'/messages',{auth:finder}),200)).canReply,false,'Only blocker can remove their own block');
 const report=await check(post(cp+'/report',owner,{reason:'harassment',details:'Unwanted contact in this conversation'}),201);await check(post(cp+'/report',owner,{reason:'spam',details:'Duplicate report'}),409);await check(post(cp+'/report',stranger,{reason:'spam',details:'Not my conversation'}),404);
 await check(request('/api/account/staff/safety',{auth:owner}),403);assert.equal((await check(request('/api/account/staff/safety',{auth:staff}),200)).reports[0].id,report.id);
 await check(request(`/api/account/staff/safety/${report.id}`,{auth:staff,method:'PATCH',json:{status:'reviewed'}}),200);
 await check(post(cp+'/contact',owner,{action:'unblock'}),200);await check(post(cp+'/contact',owner,{action:'unmute'}),200);
 await check(request(cp,{auth:finder,method:'PATCH',json:{action:'approve'}}),200);await flush();assert(mail.some(m=>m.id.startsWith('claim/')));
 const proposal={action:'propose',revision:0,at:new Date(Date.now()+86400000).toISOString(),location:'Woodruff Library front desk',note:'Ask for the staff desk'};
 await check(post(cp+'/pickup',stranger,proposal),404);await check(post(cp+'/pickup',finder,{...proposal,at:'2020-01-01T00:00:00Z'}),400);await check(post(cp+'/pickup',finder,proposal),200);
 await check(post(cp+'/pickup',finder,{action:'accept',revision:1}),409);await check(post(cp+'/pickup',owner,{action:'accept',revision:0}),400);const accepts=await Promise.all([post(cp+'/pickup',owner,{action:'accept',revision:1}),post(cp+'/pickup',owner,{action:'accept',revision:1})]);assert.deepEqual(accepts.map(r=>r.status).sort(),[200,409]);await check(post(cp+'/pickup',owner,{action:'accept',revision:1}),409);
 for(const a of [finder,stranger])await check(post(cp+'/handoff/code',a,{rotate:false}),404);
 const first=await check(post(cp+'/handoff/code',owner,{rotate:false}),200);assert.equal(first.code.length,8);assert.equal((await check(post(cp+'/handoff/code',owner,{rotate:false}),200)).code,first.code);
 const replacement=await check(post(cp+'/handoff/code',owner,{rotate:true}),200);assert.notEqual(replacement.code,first.code);
 const dash=await check(request('/api/account/dashboard',{auth:finder}),200);assert.equal(dash.claims[0].handoff,undefined);assert.doesNotMatch(JSON.stringify(dash),new RegExp(`${replacement.code}|${first.code}`));assert.doesNotMatch(await readFile(join(dir,'state-v2.json'),'utf8'),new RegExp(`${replacement.code}|${first.code}`));
 for(const a of [owner,stranger])await check(post(cp+'/handoff/verify',a,{code:replacement.code}),404);
 await check(post(cp+'/handoff/verify',finder,{code:first.code}),400);const handoffs=await Promise.all([post(cp+'/handoff/verify',finder,{code:replacement.code}),post(cp+'/handoff/verify',finder,{code:replacement.code})]);assert.deepEqual(handoffs.map(r=>r.status).sort(),[200,409]);await check(post(cp+'/handoff/verify',finder,{code:replacement.code}),409);
 const returned=(await readState()).claims.find(x=>x.id===c.id);assert.equal(returned.status,'returned');assert(returned.handoffVerifiedAt);assert.equal((await readState()).users.find(u=>u.id===finder.user.id).returnPoints,10,'Only one concurrent code verification credits the finder');assert.equal(returned.pickup.status,'completed');assert.equal((await readState()).items.find(i=>i.id===id).system.status,'resolved');
 await check(post(cp+'/messages',owner,{text:'Thank you after pickup',clientId:randomUUID()}),201);
 const item2=await upload(finder),c2=await claim(owner,item2.id),cp2=`/api/account/claims/${c2.id}`;await check(request(cp2,{auth:finder,method:'PATCH',json:{action:'approve'}}),200);
 const code2=await check(post(cp2+'/handoff/code',owner,{rotate:false}),200);
 for(let i=0;i<5;i++)await check(post(cp2+'/handoff/verify',finder,{code:replacement.code}),400);await check(post(cp2+'/handoff/verify',finder,{code:code2.code}),429);
 await transaction(s=>{delete s.limits[`code-verify:${c2.id}`];s.claims.find(c=>c.id===c2.id).handoff.expires=Date.now()-1;});await check(post(cp2+'/handoff/verify',finder,{code:code2.code}),400);
 mailFails=true;await check(post(cp2+'/messages',finder,{text:'Will retry privately',clientId:randomUUID()}),201);await flush();
 const failed=(await readState()).mailJobs.find(j=>j.kind==='messages'&&!j.done&&j.claimId===c2.id);assert(failed);const attempted=mail.find(m=>m.id===failed.id);assert(attempted);
 mailFails=false;await transaction(s=>{s.mailJobs.find(j=>j.id===failed.id).retryAt=0;});await flush();assert((await readState()).mailJobs.find(j=>j.id===failed.id).done);assert.deepEqual(mail.filter(m=>m.id===failed.id).at(-1).payload,attempted.payload);

 // Provider may accept the email while its HTTP response gets lost. Retry must use the same key/payload.
 dropAccepted=true;
 await check(post(cp2+'/messages',finder,{text:'Lost provider response',clientId:randomUUID()}),201);await flush();
 const lost=(await readState()).mailJobs.find(j=>j.claimId===c2.id&&j.kind==='messages'&&!j.done);assert(lost);assert(accepted.has(lost.id));
 const acceptedCount=accepted.size;
 await transaction(s=>{s.mailJobs.find(j=>j.id===lost.id).retryAt=0;});await flush();
 assert.equal(accepted.size,acceptedCount);assert.equal((await readState()).mailJobs.find(j=>j.id===lost.id).done,true);
 // A newer queued reply is suppressed once the recipient actually reads it, even after a provider outage.
 mailFails=true;await check(post(cp2+'/messages',finder,{text:'Read before retry',clientId:randomUUID()}),201);await flush();
 const unread=(await readState()).mailJobs.find(j=>j.claimId===c2.id&&j.kind==='messages'&&!j.done);assert(unread);
 await check(post(cp2+'/messages/read',owner,{through:unread.sequence}),200);
 const deliveryCount=mail.length;mailFails=false;await transaction(s=>{s.mailJobs.find(j=>j.id===unread.id).retryAt=0;});await flush();assert.equal(mail.length,deliveryCount);
 await check(request('/api/internal/notifications/process',{method:'POST',json:{}}),404);await check(request('/api/internal/notifications/process',{method:'POST',json:{},headers:{Authorization:`Bearer ${config.serviceToken}`}}),200);
 await check(request('/api/account/email',{auth:owner,method:'DELETE'}),200);assert.equal((await check(request(cp+'/messages',{auth:finder}),200)).peerVerified,false);assert.equal((await check(request('/api/account/settings',{auth:owner}),200)).preferences.messages,false);
 console.log('PASS: campus verification; optional email with durable retries/deduplication; crop/privacy covers and hidden previews; block/mute/report and staff review; read/typing activity; pickup agreement and single-use claim-bound handoff codes. Fake email only; no paid AI.');
}finally{await flush().catch(()=>{});if(server)await new Promise(r=>server.close(r));Object.assign(config,original);globalThis.fetch=oldFetch;await rm(dir,{recursive:true,force:true});}
