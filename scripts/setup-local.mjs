import {existsSync,readFileSync,writeFileSync,chmodSync} from 'node:fs';
import {resolve} from 'node:path';
import {randomBytes} from 'node:crypto';
import {createRequire} from 'node:module';
import {parseEnv} from 'node:util';
import {spawnSync} from 'node:child_process';
const root=resolve(import.meta.dirname,'..'),envPath=resolve(root,'.env');
if(Number(process.versions.node.split('.')[0])<24)throw Error('Install Node.js 24 or newer before running setup.');
const fresh=!existsSync(envPath);
let text=existsSync(envPath)?readFileSync(envPath,'utf8'):readFileSync(resolve(root,'.env.example'),'utf8');
const values=parseEnv(text);
if(process.env.GCS_BUCKET||values.GCS_BUCKET)throw Error('This setup is for a separate local workspace, not a cloud data bucket.');
if(values.PUBLIC_ORIGIN&&!['localhost','127.0.0.1'].includes(new URL(values.PUBLIC_ORIGIN).hostname))throw Error('Use a separate local folder. Existing non-local origin settings were preserved.');
const defaults={LOCAL_TEST_MODE:'true',IMAGE_SERVICE_HOST:'127.0.0.1',SERVER_HOST:'127.0.0.1',PUBLIC_ORIGIN:'http://localhost:5174',IMAGE_BACKEND_URL:'http://127.0.0.1:8790',EMAIL_DELIVERY_MODE:'local',PHOTO_SAFETY_ENABLED:'true',RETENTION_ENABLED:'false',RETENTION_DAYS:'180',MOCK_MODE:'true',AI_DAILY_REQUEST_LIMIT:'300',AI_DAILY_KNOWN_COST_LIMIT:'5'};
function set(key,value){text=text.split(/\r?\n/).filter(l=>!new RegExp('^\\s*(?:export\\s+)?'+key+'\\s*=').test(l)).join('\n').trimEnd()+`\n${key}=${value}\n`;}
for(const[k,v]of Object.entries(defaults))if(fresh||!values[k])set(k,v);
for(const[k,v]of Object.entries({LOCAL_TEST_MODE:'true',IMAGE_SERVICE_HOST:'127.0.0.1',SERVER_HOST:'127.0.0.1',PUBLIC_ORIGIN:'http://localhost:5174',IMAGE_BACKEND_URL:'http://127.0.0.1:8790',SERVER_PORT:'8787',IMAGE_RECOGNITION_PORT:'8790'}))set(k,v);
if(!values.IMAGE_SERVICE_TOKEN||values.IMAGE_SERVICE_TOKEN.length<32)set('IMAGE_SERVICE_TOKEN',randomBytes(32).toString('hex'));
if(values.OPENROUTER_API_KEY==='your-key-here')set('OPENROUTER_API_KEY','');
writeFileSync(envPath,text.trimEnd()+'\n',{mode:0o600});chmodSync(envPath,0o600);
const npm=process.platform==='win32'?'npm.cmd':'npm';
for(const name of ['image-recognition','server','ui']){const r=spawnSync(npm,['--prefix',name,'ci'],{cwd:root,stdio:'inherit',shell:process.platform==='win32'});if(r.status!==0)process.exit(r.status??1);}
const req=createRequire(resolve(root,'image-recognition/package.json'));
const seeded=spawnSync(process.execPath,['--import',req.resolve('tsx'),'scripts/bootstrap-local.ts'],{cwd:root,stdio:'inherit'});if(seeded.status!==0)process.exit(seeded.status??1);
console.log('\nSetup complete. Run npm run dev, then open http://localhost:5174. Fresh installations use simulated email and mock search. Existing custom provider settings are preserved.');
