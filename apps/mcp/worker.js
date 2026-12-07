import { DurableObject } from "cloudflare:workers";

const NAME="SoundSpectraMCP", VERSION="0.2.0", ORIGIN="https://borishnt.github.io";
const TTL=20*60*1000, MAX_BODY=16384, MAX_RESULT=65536;
const PROTOCOLS=["2025-11-25","2025-06-18","2025-03-26"];
const base={"Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer"};
const cors={"Access-Control-Allow-Origin":ORIGIN,"Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Allow-Headers":"Authorization, Content-Type, MCP-Protocol-Version","Vary":"Origin"};
function json(data,status=200,extra={}){return Response.json(data,{status,headers:{...base,...extra}})}
const emptySchema={type:"object",properties:{},additionalProperties:false};
const tool=(name,description,inputSchema=emptySchema)=>({name,description,inputSchema,annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:false}});
const tools=[
 tool("get_session_info","Read the explicitly paired SoundSpectra browser session and its current capabilities."),
 tool("get_audio_info","Read decoded audio metadata, not audio bytes. Filenames are not shared."),
 tool("list_annotations","Read up to 100 local time markers; no free-text or audio content."),
 tool("inspect_spectral_region","Summarize a bounded time/frequency region of the existing channel-1 FFT preview. Results are not full-resolution measurements.",{type:"object",properties:{start_s:{type:"number",minimum:0},end_s:{type:"number",exclusiveMinimum:0},frequency_min_hz:{type:"number",minimum:0},frequency_max_hz:{type:"number",exclusiveMinimum:0}},required:["start_s","end_s","frequency_min_hz","frequency_max_hz"],additionalProperties:false}),
 tool("get_runtime_metrics","Read measured local FFT status and cache bytes; unavailable CPU/GPU usage is null.")
];
const caps={stage:"paired-read-only",audio:"local-browser",sessionBridge:true,authentication:"temporary-bearer",oauth:false,tools:tools.map(t=>t.name)};
function randomHex(n){return Array.from(crypto.getRandomValues(new Uint8Array(n)),x=>x.toString(16).padStart(2,"0")).join("")}
async function hash(s){return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s))),x=>x.toString(16).padStart(2,"0")).join("")}
function equal(a,b){if(typeof a!=="string"||typeof b!=="string"||a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0}
function tokenParts(s){const m=/^([a-f0-9]{32})\.([a-f0-9]{64})$/.exec(s||"");return m?{id:m[1],secret:m[2]}:null}
function bearer(req){return tokenParts(/^Bearer (.+)$/i.exec(req.headers.get("Authorization")||"")?.[1])}
async function body(req){if(!req.headers.get("Content-Type")?.includes("application/json")||!req.body)throw Error("JSON required");const reader=req.body.getReader(),dec=new TextDecoder();let n=0,s="";while(true){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>MAX_BODY){await reader.cancel();throw Error("Body too large")}s+=dec.decode(value,{stream:true})}return JSON.parse(s+dec.decode())}
function argsValid(name,a){if(!a||typeof a!=="object"||Array.isArray(a))return false;if(name!=="inspect_spectral_region")return Object.keys(a).length===0;const keys=["start_s","end_s","frequency_min_hz","frequency_max_hz"];return Object.keys(a).length===4&&keys.every(k=>Number.isFinite(a[k]))&&a.start_s>=0&&a.end_s>a.start_s&&a.frequency_min_hz>=0&&a.frequency_max_hz>a.frequency_min_hz}
const toolError=message=>({isError:true,content:[{type:"text",text:message}]});

export class BrowserSession extends DurableObject {
 constructor(ctx,env){super(ctx,env);this.pending=null}
 async init(ownerHash,clientHash,expires){if(await this.ctx.storage.get("session"))return false;await this.ctx.storage.put("session",{ownerHash,clientHash,expires});await this.ctx.storage.setAlarm(expires);return true}
 async auth(secret,role){const state=await this.ctx.storage.get("session");if(!state||Date.now()>=state.expires)return false;return equal(await hash(secret),state[role==="owner"?"ownerHash":"clientHash"])}
 async fetch(req){
  const u=new URL(req.url);
  if(u.pathname!=="/bridge"||req.headers.get("Upgrade")?.toLowerCase()!=="websocket")return json({error:"Not found"},404);
  const match=(req.headers.get("Sec-WebSocket-Protocol")||"").split(",").map(x=>x.trim()).find(x=>x.startsWith("owner."));
  const p=tokenParts(match?.slice(6));
  if(!p||!await this.auth(p.secret,"owner"))return json({error:"Unauthorized"},401);
  if(this.ctx.getWebSockets("browser").length)return json({error:"Browser already connected"},409);
  const [client,server]=Object.values(new WebSocketPair());this.ctx.acceptWebSocket(server,["browser"]);
  server.send(JSON.stringify({type:"ready"}));
  return new Response(null,{status:101,webSocket:client,headers:{"Sec-WebSocket-Protocol":"soundspectra-v1"}});
 }
 async executeTool(secret,name,args){
  if(!await this.auth(secret,"client"))return {auth:false};
  const socket=this.ctx.getWebSockets("browser").find(s=>s.readyState===1);
  if(!socket)return {auth:true,result:toolError("Paired browser is offline. Reconnect in SoundSpectra.")};
  if(this.pending)return {auth:true,result:toolError("Another tool call is in progress. Retry later.")};
  const id=randomHex(16);
  return new Promise(resolve=>{
   const finish=result=>{if(this.pending?.id!==id)return;clearTimeout(this.pending.timer);this.pending=null;resolve({auth:true,result})};
   const timer=setTimeout(()=>finish(toolError("Browser response timed out.")),12000);
   this.pending={id,socket,finish,timer};
   try{socket.send(JSON.stringify({type:"tool",id,name,args}))}catch{finish(toolError("Browser disconnected."))}
  });
 }
 webSocketMessage(socket,message){
  if(typeof message!=="string"||message.length>MAX_RESULT){this.pending?.finish(toolError("Invalid browser response."));socket.close(1009,"Response too large");return}
  let m;try{m=JSON.parse(message)}catch{return}
  if(m?.type!=="result"||this.pending?.socket!==socket||m.id!==this.pending.id)return;
  if(m.ok===true&&m.data&&typeof m.data==="object")this.pending.finish({content:[{type:"text",text:JSON.stringify(m.data)}]});
  else this.pending.finish(toolError(typeof m.error==="string"?m.error.slice(0,200):"Browser rejected request."));
 }
 webSocketClose(socket){if(this.pending?.socket===socket)this.pending.finish(toolError("Browser disconnected."));try{socket.close(1000,"Closed")}catch{}}
 webSocketError(socket){this.webSocketClose(socket)}
 async revoke(secret){if(!await this.auth(secret,"owner"))return false;await this.expire();return true}
 async expire(){this.pending?.finish(toolError("Session revoked or expired."));for(const s of this.ctx.getWebSockets())try{s.close(1000,"Session ended")}catch{}await this.ctx.storage.deleteAll();await this.ctx.storage.deleteAlarm()}
 async alarm(){await this.expire()}
}

export default {async fetch(req,env){
 const u=new URL(req.url),origin=req.headers.get("Origin"),path=u.pathname;
 if(origin&&origin!==ORIGIN)return json({error:"Origin denied"},403);
 if(req.method==="OPTIONS"){if(origin!==ORIGIN)return json({error:"Origin denied"},403);return new Response(null,{status:204,headers:{...base,...cors}})}
 if(path==="/health"&&req.method==="GET")return json({ok:true,name:NAME,version:VERSION,...caps});
 if(path==="/pair"&&req.method==="POST"){
  if(origin!==ORIGIN)return json({error:"Origin denied"},403);
  const rate=await env.PAIR_LIMIT.limit({key:req.headers.get("CF-Connecting-IP")||"unknown"});if(!rate.success)return json({error:"Too many pairing attempts"},429,cors);
  let b;try{b=await body(req)}catch{return json({error:"Invalid request"},400,cors)}
  if(b?.consent!=="read-only-v1")return json({error:"Explicit consent required"},400,cors);
  const id=randomHex(16),owner=randomHex(32),client=randomHex(32),expires=Date.now()+TTL;
  const stub=env.SESSIONS.getByName(id);if(!await stub.init(await hash(owner),await hash(client),expires))return json({error:"Pairing failed"},503,cors);
  return json({session_id:id,owner_token:id+"."+owner,client_token:id+"."+client,expires_at:expires,mcp_url:u.origin+"/mcp"},201,cors);
 }
 if(path==="/bridge"&&req.headers.get("Upgrade")?.toLowerCase()==="websocket"){
  if(origin!==ORIGIN)return json({error:"Origin denied"},403);
  const parts=(req.headers.get("Sec-WebSocket-Protocol")||"").split(",").map(x=>x.trim());
  const p=tokenParts(parts.find(x=>x.startsWith("owner."))?.slice(6));if(!p||!parts.includes("soundspectra-v1"))return json({error:"Unauthorized"},401);
  return env.SESSIONS.getByName(p.id).fetch(req);
 }
 if(path==="/revoke"&&req.method==="POST"){
  if(origin!==ORIGIN)return json({error:"Origin denied"},403);const p=bearer(req);if(!p)return json({error:"Unauthorized"},401,cors);
  const ok=await env.SESSIONS.getByName(p.id).revoke(p.secret);return json({ok},ok?200:401,cors);
 }
 if(path!=="/mcp")return json({error:"Not found"},404);
 if(req.method!=="POST")return new Response(null,{status:405,headers:{...base,Allow:"POST"}});
 const rate=await env.MCP_LIMIT.limit({key:req.headers.get("CF-Connecting-IP")||"unknown"});if(!rate.success)return json({error:"Rate limited"},429);
 const p=bearer(req);if(!p)return json({error:"Temporary pairing token required"},401,{"WWW-Authenticate":"Bearer"});
 const stub=env.SESSIONS.getByName(p.id);if(!await stub.auth(p.secret,"client"))return json({error:"Invalid or expired token"},401,{"WWW-Authenticate":"Bearer"});
 let q;try{q=await body(req)}catch{return json({jsonrpc:"2.0",id:null,error:{code:-32700,message:"Invalid JSON or body limit exceeded"}},400)}
 if(!q||Array.isArray(q)||q.jsonrpc!=="2.0"||typeof q.method!=="string"||("id" in q&&typeof q.id!=="string"&&typeof q.id!=="number"))return json({jsonrpc:"2.0",id:null,error:{code:-32600,message:"Invalid Request"}},400);
 if(!("id" in q))return new Response(null,{status:202,headers:base});
 const ok=result=>json({jsonrpc:"2.0",id:q.id,result}),err=(code,message)=>json({jsonrpc:"2.0",id:q.id,error:{code,message}});
 if(q.method==="initialize")return ok({protocolVersion:PROTOCOLS.includes(q.params?.protocolVersion)?q.params.protocolVersion:PROTOCOLS[0],capabilities:{tools:{}},serverInfo:{name:NAME,version:VERSION},instructions:"Temporary read-only SoundSpectra session. No raw audio, filenames, files or writes. Browser must remain connected."});
 if(q.method==="ping")return ok({});
 if(q.method==="tools/list")return ok({tools});
 if(q.method==="tools/call"){const name=q.params?.name,args=q.params?.arguments??{};if(!tools.some(t=>t.name===name)||!argsValid(name,args))return err(-32602,"Invalid tool or arguments");const r=await stub.executeTool(p.secret,name,args);return r.auth?ok(r.result):json({error:"Expired token"},401)}
 return err(-32601,"Method not found");
}};
