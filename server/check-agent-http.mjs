// Regression: configuration/upstream failures are not user rate limits. No real AI.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
const expected='selfcheck-service-token-at-least-32-characters';
let limitStatus=200, sessionStatus=200, limitCalls=0;
const image=createServer((req,res)=>{
 const send=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(data));};
 if(req.url==='/api/account/session')return send(sessionStatus,{user:{id:'test-user'},csrf:'test-csrf'});
 if(req.url==='/api/internal/items')return send(200,[]);
 if(req.url==='/api/internal/chat-limit'){
  limitCalls++;
  return send(req.headers.authorization===`Bearer ${expected}`?limitStatus:404,{ok:limitStatus===200});
 }
 send(404,{error:'Not found'});
});
image.listen(0,'127.0.0.1');await once(image,'listening');
const imageBase=`http://127.0.0.1:${image.address().port}`;
let agent;
async function stop(){if(agent&&agent.exitCode===null){const child=agent;const ended=once(child,'exit');child.kill();await ended;}agent=undefined;}
async function start(token){
 await stop();const probe=createServer();probe.listen(0,'127.0.0.1');await once(probe,'listening');const port=probe.address().port;await new Promise(r=>probe.close(r));
 let logs='';agent=spawn(process.execPath,['--import','tsx','src/index.ts'],{cwd:new URL('./',import.meta.url),env:{...process.env,SERVER_PORT:String(port),IMAGE_BACKEND_URL:imageBase,IMAGE_SERVICE_TOKEN:token,PUBLIC_ORIGIN:'http://localhost:5174',MOCK_MODE:'true',TODAY_OVERRIDE:''},stdio:['ignore','pipe','pipe']});
 agent.stderr.on('data',b=>{logs+=String(b);});
 await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Agent startup timeout')),10000);agent.once('error',e=>{clearTimeout(timer);reject(e);});agent.once('exit',code=>{clearTimeout(timer);reject(Error(`Agent exited ${code}: ${logs}`));});agent.stdout.on('data',b=>{if(String(b).includes('FoundYou agent on port')){clearTimeout(timer);resolve();}});});
 return {chat:()=>fetch(`http://127.0.0.1:${port}/api/chat`,{method:'POST',headers:{Origin:'http://localhost:5174','X-CSRF-Token':'test-csrf','Content-Type':'application/json'},body:JSON.stringify({messages:[{role:'user',content:'hello'}]})}),logs:()=>logs};
}
try{
 const absent=await start('');assert.equal((await absent.chat()).status,503);assert.equal(limitCalls,0,'A missing service token must fail before the internal request');assert.match(absent.logs(),/IMAGE_SERVICE_TOKEN/);
 const short=await start('too-short');assert.equal((await short.chat()).status,503);
 const wrong=await start('different-service-token-at-least-32-characters');assert.equal((await wrong.chat()).status,503);
 const valid=await start(expected);assert.equal((await valid.chat()).status,200);
 limitStatus=429;assert.equal((await valid.chat()).status,429,'An actual exhausted quota must remain 429');
 for(const status of [401,403,404,500,503]){limitStatus=status;const response=await valid.chat();assert.equal(response.status,503);assert.doesNotMatch(JSON.stringify(await response.json()),/Search limit reached/);}
 limitStatus=200;sessionStatus=500;assert.equal((await valid.chat()).status,503);
 assert.ok(!valid.logs().includes(expected),'Logs must never disclose the service token');
 console.log('PASS: missing/short/mismatched token and upstream failures return 503; actual quota exhaustion returns 429; valid configuration returns 200; secrets stay out of logs. Fake AI only.');
}finally{await stop();image.closeAllConnections();await new Promise(r=>image.close(r));}
