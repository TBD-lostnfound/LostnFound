import {resolve} from 'node:path';import {createRequire} from 'node:module';import {spawn} from 'node:child_process';import {createConnection} from 'node:net';
const root=resolve(import.meta.dirname,'..');try{process.loadEnvFile(resolve(root,'.env'));}catch{throw Error('Run npm run setup first.');}
if(process.env.LOCAL_TEST_MODE!=='true'||process.env.IMAGE_SERVICE_HOST!=='127.0.0.1'||process.env.SERVER_HOST!=='127.0.0.1'||process.env.GCS_BUCKET)throw Error('This launcher only runs the isolated local configuration.');
async function occupied(port){return new Promise(resolve=>{const s=createConnection({port,host:'127.0.0.1'});s.once('connect',()=>{s.destroy();resolve(true)});s.once('error',()=>resolve(false));s.setTimeout(1000,()=>{s.destroy();resolve(false)});});}
for(const p of [5174,8787,8790])if(await occupied(p))throw Error(`Port ${p} is in use. Stop the old FoundYou terminals before starting this separate build.`);
const children=[],npm=process.platform==='win32'?'npm.cmd':'npm';let stopping=false;
function stop(code=0){if(stopping)return;stopping=true;for(const c of children){try{process.platform==='win32'?c.kill('SIGTERM'):process.kill(-c.pid,'SIGTERM');}catch{}}
 setTimeout(()=>{for(const c of children)try{process.platform==='win32'?c.kill('SIGKILL'):process.kill(-c.pid,'SIGKILL');}catch{}process.exit(code);},3000).unref();process.exitCode=code;}
const service=name=>[process.execPath,['--watch','--import',createRequire(resolve(root,name,'package.json')).resolve('tsx'),resolve(root,name,'src/index.ts')]];
for(const[name,[command,args]]of [['image',service('image-recognition')],['agent',service('server')],['ui',[npm,['--prefix','ui','run','dev','--','--host','127.0.0.1','--port','5174','--strictPort']]]]){
 const env={...process.env};delete env.__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS;
 const c=spawn(command,args,{cwd:root,env,detached:process.platform!=='win32',stdio:['ignore','pipe','pipe'],shell:process.platform==='win32'&&command===npm});children.push(c);
 for(const stream of[c.stdout,c.stderr])stream.on('data',chunk=>process.stdout.write(`[${name}] ${chunk}`));
 c.on('error',()=>{console.error(`${name} could not start.`);stop(1)});c.on('exit',code=>{if(!stopping){console.error(`${name} stopped. Closing the other local services.`);stop(code??1)}});
}
process.on('SIGINT',()=>stop());process.on('SIGTERM',()=>stop());
console.log('Local test app: http://localhost:5174 · Staff: http://localhost:5174/staff · Ctrl+C stops these three services.');
