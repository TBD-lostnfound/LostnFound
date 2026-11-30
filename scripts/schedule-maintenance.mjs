// Prints a reviewable plan by default. Only --apply changes Google Cloud resources.
import {spawnSync} from 'node:child_process';
const args=process.argv.slice(2),value=k=>args[args.indexOf(k)+1];
const project=value('--project'),url=value('--service-url'),region=args.includes('--region')?value('--region'):'us-east1';
if(!args.includes('--project')||!args.includes('--service-url')||!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(project??''))throw Error('Usage: npm run schedule:plan -- --project YOUR_PROJECT --service-url https://YOUR-IMAGE-SERVICE.a.run.app [--region us-east1] [--apply]');
const target=new URL(url);if(target.protocol!=='https:'||!target.hostname.endsWith('.run.app')||target.pathname!=='/'||target.username||target.password||target.port||target.search||target.hash||!/^[-a-z0-9.]+\.run\.app$/.test(target.hostname))throw Error('Use the HTTPS Cloud Run image-service origin without a path.');
if(!/^[a-z0-9-]+$/.test(region))throw Error('Invalid region.');
const service='foundyou-images',account=`foundyou-maintenance@${project}.iam.gserviceaccount.com`,origin=target.origin;
const plan=[['services','enable','cloudscheduler.googleapis.com',`--project=${project}`],['iam','service-accounts','create','foundyou-maintenance',`--project=${project}`],['run','services','add-iam-policy-binding',service,`--region=${region}`,`--project=${project}`,`--member=serviceAccount:${account}`,'--role=roles/run.invoker'],['run','services','update',service,`--region=${region}`,`--project=${project}`,`--update-env-vars=^~^SCHEDULER_ACCOUNT=${account}~SCHEDULER_AUDIENCE=${origin}`],['scheduler','jobs','create','http','foundyou-maintenance',`--project=${project}`,`--location=${region}`,'--schedule=*/1 * * * *','--time-zone=Etc/UTC',`--uri=${origin}/api/internal/maintenance`,'--http-method=POST',`--oidc-service-account-email=${account}`,`--oidc-token-audience=${origin}`,'--attempt-deadline=180s','--max-retry-attempts=3','--max-backoff=300s']];
const quote=x=>"'"+x.replaceAll("'","'\"'\"'")+"'";
for(const command of plan)console.log('gcloud '+command.map(quote).join(' '));
if(!args.includes('--apply')){console.log('\nPlan only. Review it and add --apply only when ready. No shared service token is copied into the job.');process.exit(0);}
for(let i=0;i<plan.length;i++){
 const command=[...plan[i]];
 if(i===1){const exists=spawnSync('gcloud',['iam','service-accounts','describe',account,`--project=${project}`,'--format=value(email)'],{stdio:'pipe'});if(exists.status===0)continue;}
 if(i===4){const exists=spawnSync('gcloud',['scheduler','jobs','describe','foundyou-maintenance',`--project=${project}`,`--location=${region}`,'--format=value(name)'],{stdio:'pipe'});if(exists.status===0)command[2]='update';}
 const r=spawnSync('gcloud',[...command,'--quiet','--format=value(name)'],{stdio:'pipe'});
 if(r.status!==0)throw Error('Scheduler setup stopped. Check your Google Cloud login, API permissions, service name and service-account impersonation permissions.');
}
console.log('Scheduler configured. Verify its execution history and a fresh maintenance timestamp in the staff workspace.');
