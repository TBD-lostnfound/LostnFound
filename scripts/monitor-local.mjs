import {resolve} from 'node:path';import {appendFile,mkdir} from 'node:fs/promises';
const root=resolve(import.meta.dirname,'..');try{process.loadEnvFile(resolve(root,'.env'));}catch{}
const once=process.argv.includes('--once');let stopped=false;process.on('SIGINT',()=>{stopped=true});
async function check(name,url,headers){try{const r=await fetch(url,{headers,signal:AbortSignal.timeout(5000)});if(!r.ok)return{name,ok:false,status:r.status};if(name!=='website'){const b=await r.json();if(!b.ok)return{name,ok:false,status:r.status};}else if(!/<title>\s*FoundYou\b/i.test(await r.text()))return{name,ok:false,status:'unexpected app'};return{name,ok:true};}catch{return{name,ok:false,status:'unreachable'};}}
while(!stopped){const results=await Promise.all([check('image service',(process.env.IMAGE_BACKEND_URL??'http://127.0.0.1:8790')+'/api/internal/readiness',{Authorization:`Bearer ${process.env.IMAGE_SERVICE_TOKEN??''}`}),check('agent','http://127.0.0.1:8787/api/health'),check('website','http://localhost:5174/')]);
 const record={at:new Date().toISOString(),results};console.log(record.at,results.map(r=>`${r.name}: ${r.ok?'UP':`DOWN (${r.status})`}`).join(' · '));
 if(results.some(r=>!r.ok)){await mkdir(resolve(root,'.local-logs'),{recursive:true});await appendFile(resolve(root,'.local-logs/monitor.jsonl'),JSON.stringify(record)+'\n',{mode:0o600});if(once)process.exitCode=1;}
 if(once)break;await new Promise(r=>setTimeout(r,10000));
}
