// Same-origin local bridge. Only explicitly opted-in VS tabs answer. No audio bytes.
const CHANNEL="soundspectra-vs-read-v1";
export const VS_NAMES=Object.freeze(["vs_get_sessions","vs_list_annotations","vs_list_stops","vs_compare_channels","vs_compare_events","vs_inspect_clip","vs_compare_stations","vs_get_morph"]);
const allowed=new Set(VS_NAMES);
export async function requestVS(name,args){
 if(!allowed.has(name))throw Error("Unknown VS tool");
 const channel=new BroadcastChannel(CHANNEL),nonce=crypto.randomUUID(),peers=new Set();
 try{
  await new Promise(resolve=>{channel.onmessage=({data:d})=>{if(d?.kind==="offer"&&d.nonce===nonce&&typeof d.peer==="string")peers.add(d.peer)};channel.postMessage({kind:"discover",nonce});setTimeout(resolve,300)});
  if(!peers.size)throw Error("Open VS, import archives and enable SHARE WITH AI");
  if(peers.size!==1)throw Error("Multiple shared VS tabs; keep exactly one shared tab");
  const peer=[...peers][0];
  return await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(Error("VS response timed out")),38000);channel.onmessage=({data:d})=>{if(d?.kind!=="result"||d.nonce!==nonce||d.peer!==peer)return;clearTimeout(timeout);d.ok?resolve(d.data):reject(Error(d.error||"VS error"))};channel.postMessage({kind:"request",nonce,peer,name,args})})
 }finally{channel.close()}
}
export function serveVS(isShared,run,onState=()=>{}){
 const channel=new BroadcastChannel(CHANNEL),peer=crypto.randomUUID();let active=false;
 channel.onmessage=async({data:d})=>{
  if(!isShared()||!d||typeof d.nonce!=="string")return;
  if(d.kind==="discover"){channel.postMessage({kind:"offer",nonce:d.nonce,peer});return}
  if(d.kind!=="request"||d.peer!==peer||!allowed.has(d.name)||active)return;
  active=true;onState("COMPUTING");try{const data=await run(d.name,d.args??{});if(!isShared())return;const serialized=JSON.stringify(data);if(serialized.length>48000)throw Error("VS result too large; request a smaller page");channel.postMessage({kind:"result",nonce:d.nonce,peer,ok:true,data});onState("RESOLVED")}catch(e){if(isShared())channel.postMessage({kind:"result",nonce:d.nonce,peer,ok:false,error:String(e.message).slice(0,200)});onState("ERROR")}finally{active=false}
 };return ()=>channel.close()
}
