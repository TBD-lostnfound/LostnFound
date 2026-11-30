import { useEffect, useRef, useState, type FormEvent } from "react";
import { api } from "./api";
type Message = {id: string;sequence: number;text: string;createdAt: string;senderRole: string;isMine: boolean};
type Thread = {messages: Message[];canReply: boolean;closedReason: string | null;hasOlder: boolean;hasNewer: boolean};
export default function StaffConversation({ id }: {id: string}) {
  const [thread,setThread]=useState<Thread|null>(null),[error,setError]=useState(""),[busy,setBusy]=useState(false);
  const [draft,setDraft]=useState(""),[version,setVersion]=useState(0),[olderBusy,setOlderBusy]=useState(false);
  const attempts=useRef<{text: string;clientId: string}|null>(null),cache=useRef<Message[]>([]);
  useEffect(()=>{const controller=new AbortController();let loading=false;
    const load=async()=>{if(loading||document.visibilityState==="hidden")return;loading=true;
      try{const last=cache.current.at(-1)?.sequence;const t:Thread=await api(`/api/account/claims/${id}/messages${last?`?after=${last}`:""}`,{signal:AbortSignal.any([controller.signal,AbortSignal.timeout(15000)])});
        if(controller.signal.aborted)return;
        cache.current=[...new Map([...cache.current,...t.messages].map(m=>[m.id,m])).values()].sort((a,b)=>a.sequence-b.sequence);
        setThread(old=>({...t,messages:cache.current,hasOlder:old?.hasOlder??t.hasOlder}));setError("");
      }catch(e){if(!controller.signal.aborted)setError((e as Error).message);}finally{loading=false;}};
    void load();const timer=window.setInterval(load,3000);document.addEventListener("visibilitychange",load);
    return()=>{controller.abort();clearInterval(timer);document.removeEventListener("visibilitychange",load);};
  },[id,version]);
  async function send(e:FormEvent){e.preventDefault();if(busy||!draft.trim()||!thread?.canReply)return;setBusy(true);setError("");
    const attempt=attempts.current?.text===draft?attempts.current:{text:draft,clientId:crypto.randomUUID()};attempts.current=attempt;
    try{await api(`/api/account/claims/${id}/messages`,{method:"POST",body:JSON.stringify(attempt),signal:AbortSignal.timeout(15000)});setDraft("");attempts.current=null;setVersion(v=>v+1);}
    catch(e){setError((e as Error).message);}finally{setBusy(false);}}
  return <section className="staff-conversation"><h3>Private conversation</h3>
    <p>Messages are visible to the finder, claimant and configured staff. Staff reading does not mark messages seen by either participant.</p>
    {error&&<p role="alert" className="account-error">{error}</p>}
    {!thread?<p>Loading conversation…</p>:<>
      {thread.hasOlder&&<button disabled={olderBusy} onClick={async()=>{setOlderBusy(true);try{const t:Thread=await api(`/api/account/claims/${id}/messages?before=${cache.current[0].sequence}`);cache.current=[...new Map([...t.messages,...cache.current].map(m=>[m.id,m])).values()].sort((a,b)=>a.sequence-b.sequence);setThread(old=>old?{...old,messages:cache.current,hasOlder:t.hasOlder}:null);}catch(e){setError((e as Error).message);}finally{setOlderBusy(false);}}}>Load earlier messages</button>}
      <div className="staff-message-log" role="log" aria-label="Private staff review conversation">{thread.messages.map(m=><article key={m.id}><strong>{m.senderRole}{m.isMine?" (you)":""}</strong><p>{m.text}</p><time dateTime={m.createdAt}>{new Date(m.createdAt).toLocaleString()}</time></article>)}{!thread.messages.length&&<p>No messages yet.</p>}</div>
      {thread.hasNewer&&<p>More messages are loading…</p>}
      {thread.canReply?<form className="account-form" onSubmit={send}><label>Reply in this conversation<textarea required maxLength={2000} value={draft} disabled={busy} onChange={e=>setDraft(e.target.value)}/></label><button disabled={busy||!draft.trim()}>Send reply</button></form>:<p>{thread.closedReason}</p>}
    </>}
  </section>;
}
