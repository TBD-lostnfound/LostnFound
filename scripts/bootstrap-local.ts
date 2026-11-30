import {randomBytes,randomUUID} from "node:crypto";
import {writeFile,readFile} from "node:fs/promises";
import {resolve} from "node:path";
import {config} from "../image-recognition/src/config.js";
import {readState,transaction} from "../image-recognition/src/state.js";
import {passwordHash,digest} from "../image-recognition/src/auth.js";
const root=resolve(import.meta.dirname,"..");
if(!config.localMode||config.gcsBucket||config.host!=="127.0.0.1"||!['localhost','127.0.0.1'].includes(new URL(config.publicOrigin).hostname))throw new Error("Local account bootstrap requires an isolated loopback-only environment.");
const s=await readState();
if(s.users.length){console.log("Existing local accounts preserved. Use their account IDs in STAFF_USER_IDS if needed.");process.exit(0);}
const password=randomBytes(24).toString('base64url'),recovery=randomBytes(32).toString('base64url'),id=randomUUID();
const user={id,username:'local-admin',password:await passwordHash(password),recovery:digest(recovery),createdAt:new Date().toISOString()};
await transaction(s=>{if(s.users.length)throw new Error("Accounts changed during setup. Retry setup.");s.users.push(user);});
const env=resolve(root,'.env');let lines=(await readFile(env,'utf8')).split(/\r?\n/).filter(l=>!/^\s*STAFF_USER_IDS\s*=/.test(l));lines.push(`STAFF_USER_IDS=${id}`);await writeFile(env,lines.filter((l,i,a)=>l||i<a.length-1).join('\n')+'\n',{mode:0o600});
await writeFile(resolve(root,'.local-credentials.json'),JSON.stringify({username:user.username,password,recovery,accountId:id},null,2)+'\n',{mode:0o600});
console.log('Created a private local staff account. Open .local-credentials.json in your editor to sign in.');
