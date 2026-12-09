// Direct opener-to-VS messaging. No broadcast of private archive results.
export const VS_NAMES=Object.freeze(["vs_get_sessions","vs_list_annotations","vs_list_stops","vs_compare_channels","vs_compare_events","vs_inspect_clip","vs_compare_stations","vs_get_morph","vs_read_morph_segments","vs_read_geo_positions"]);
const allowed=new Set(VS_NAMES);
export async function requestVS(target,name,args){
 if(!allowed.has(name))throw Error("Unknown VS tool");
 if(!target||target.closed)throw Error("Open VS using the main lab VS button, then enable SHARE WITH AI");
 const nonce=crypto.randomUUID();
 return new Promise((resolve,reject)=>{
  const finish=(error,data)=>{clearTimeout(timer);window.removeEventListener("message",receive);error?reject(error):resolve(data)};
  const receive=e=>{const d=e.data;if(e.origin!==location.origin||e.source!==target||d?.kind!=="soundspectra-vs-result"||d.nonce!==nonce)return;d.ok?finish(null,d.data):finish(Error(d.error||"VS error"))};
  const timer=setTimeout(()=>finish(Error("VS response timed out; enable SHARE WITH AI")),38000);
  window.addEventListener("message",receive);try{target.postMessage({kind:"soundspectra-vs-request",nonce,name,args},location.origin)}catch(e){finish(e)}
 })
}
export function serveVS(isShared,run,onState=()=>{},getRevision=()=>0){
 let active=false;const parent=window.opener;
 const receive=async e=>{
  const d=e.data;if(!parent||e.origin!==location.origin||e.source!==parent||d?.kind!=="soundspectra-vs-request"||typeof d.nonce!=="string"||!allowed.has(d.name))return;
  const reply=(ok,data,error)=>parent.postMessage({kind:"soundspectra-vs-result",nonce:d.nonce,ok,data,error},location.origin);
  if(!isShared()){reply(false,null,"Enable SHARE WITH AI in VS");return}
  if(active){reply(false,null,"VS analysis busy");return}
  const revision=getRevision();active=true;onState("COMPUTING");try{const data=await run(d.name,d.args??{});if(!isShared()||getRevision()!==revision){reply(false,null,"VS sharing disabled");return}if(JSON.stringify(data).length>48000)throw Error("VS result too large; request a smaller page");reply(true,data);onState("RESOLVED")}catch(e){reply(false,null,String(e.message).slice(0,200));onState("ERROR")}finally{active=false}
 };window.addEventListener("message",receive);return ()=>window.removeEventListener("message",receive)
}
