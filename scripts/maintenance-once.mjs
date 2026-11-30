import {resolve} from 'node:path';try{process.loadEnvFile(resolve(import.meta.dirname,'../.env'));}catch{}
const base=process.env.IMAGE_BACKEND_URL??'http://127.0.0.1:8790',token=process.env.IMAGE_SERVICE_TOKEN??'';
const r=await fetch(`${base.replace(/\/$/,'')}/api/internal/maintenance`,{method:'POST',headers:{Authorization:`Bearer ${token}`},signal:AbortSignal.timeout(150000)});
if(!r.ok){console.error('Maintenance failed:',r.status);process.exitCode=1;}else console.log('Maintenance completed:',await r.json());
