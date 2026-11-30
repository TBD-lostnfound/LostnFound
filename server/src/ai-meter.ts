export async function reserveAgentAI(){
 const token=process.env.IMAGE_SERVICE_TOKEN??"";
 // Standalone fact-extraction fixtures have no configured item service. The actual HTTP server requires a token.
 if(token.length<32)return null;
 const base=(process.env.IMAGE_BACKEND_URL??"http://localhost:8790").replace(/\/$/,"");
 const response=await fetch(`${base}/api/internal/ai/reserve`,{method:"POST",headers:{Authorization:`Bearer ${token}`,"Content-Type":"application/json"},body:JSON.stringify({kind:"agent"}),signal:AbortSignal.timeout(10000)});
 if(!response.ok)throw new Error("The AI limit or item-service readiness check prevented this request.");
 const receipt=await response.json();return{id:String(receipt.id),base,token};
}
export async function finishAgentAI(ticket:Awaited<ReturnType<typeof reserveAgentAI>>,cost:number|null,failed=false){
 if(!ticket)return;
 try{await fetch(`${ticket.base}/api/internal/ai/finish`,{method:"POST",headers:{Authorization:`Bearer ${ticket.token}`,"Content-Type":"application/json"},body:JSON.stringify({id:ticket.id,cost,failed}),signal:AbortSignal.timeout(5000)});}catch{/* A lost metric receipt must not cause a second paid request. */}
}
