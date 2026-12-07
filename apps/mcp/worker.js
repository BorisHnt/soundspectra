import { DurableObject } from "cloudflare:workers";

const NAME="SoundSpectraMCP", VERSION="0.6.0", ORIGIN="https://borishnt.github.io";
const TTL=20*60*1000, REMEMBER_TTL=30*24*60*60*1000, ACCESS_TTL=15*60*1000, MAX_BODY=16384, MAX_RESULT=65536;
const PROTOCOLS=["2025-11-25","2025-06-18","2025-03-26"];
const base={"Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer"};
const cors={"Access-Control-Allow-Origin":ORIGIN,"Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Allow-Headers":"Authorization, Content-Type, MCP-Protocol-Version","Vary":"Origin"};
function json(data,status=200,extra={}){return Response.json(data,{status,headers:{...base,...extra}})}
const SCOPE="spectra:read";
const emptySchema={type:"object",properties:{},additionalProperties:false};
const tool=(name,description,inputSchema=emptySchema)=>({name,description,inputSchema,securitySchemes:[{type:"oauth2",scopes:[SCOPE]}],annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:false},_meta:{securitySchemes:[{type:"oauth2",scopes:[SCOPE]}]}});
const tools=[
 tool("get_session_info","Read the explicitly paired SoundSpectra browser session and its current capabilities."),
 tool("get_audio_info","Read decoded audio metadata, not audio bytes. Filenames are not shared."),
 tool("list_annotations","Read up to 100 local time markers and mask geometry bounds; no free-text or audio content."),
 tool("inspect_spectral_region","Compute a bounded sampled channel-1 FFT for a requested time/frequency region. Results are not full-resolution measurements.",{type:"object",properties:{start_s:{type:"number",minimum:0},end_s:{type:"number",exclusiveMinimum:0},frequency_min_hz:{type:"number",minimum:0},frequency_max_hz:{type:"number",exclusiveMinimum:0}},required:["start_s","end_s","frequency_min_hz","frequency_max_hz"],additionalProperties:false}),
 tool("inspect_selection","Compute a bounded sampled channel-1 FFT summary inside the current composite ADD/SUB/AND time-frequency mask, without changing it."),
 tool("get_runtime_metrics","Read measured local FFT status and cache bytes; unavailable CPU/GPU usage is null.")
];
const caps={stage:"paired-read-only",audio:"local-browser",sessionBridge:true,authentication:"temporary-bearer-or-oauth-pkce",oauth:true,tools:tools.map(t=>t.name)};
function randomHex(n){return Array.from(crypto.getRandomValues(new Uint8Array(n)),x=>x.toString(16).padStart(2,"0")).join("")}
async function hash(s){return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s))),x=>x.toString(16).padStart(2,"0")).join("")}
function equal(a,b){if(typeof a!=="string"||typeof b!=="string"||a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0}
function tokenParts(s){const m=/^([a-f0-9]{32})\.([a-f0-9]{64})$/.exec(s||"");return m?{id:m[1],secret:m[2]}:null}
function bearer(req){return tokenParts(/^Bearer (.+)$/i.exec(req.headers.get("Authorization")||"")?.[1])}
async function body(req){if(!req.headers.get("Content-Type")?.includes("application/json")||!req.body)throw Error("JSON required");const reader=req.body.getReader(),dec=new TextDecoder();let n=0,s="";while(true){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>MAX_BODY){await reader.cancel();throw Error("Body too large")}s+=dec.decode(value,{stream:true})}return JSON.parse(s+dec.decode())}
function argsValid(name,a){if(!a||typeof a!=="object"||Array.isArray(a))return false;if(name!=="inspect_spectral_region")return Object.keys(a).length===0;const keys=["start_s","end_s","frequency_min_hz","frequency_max_hz"];return Object.keys(a).length===4&&keys.every(k=>Number.isFinite(a[k]))&&a.start_s>=0&&a.end_s>a.start_s&&a.frequency_min_hz>=0&&a.frequency_max_hz>a.frequency_min_hz}

// Limited session authorization (public ChatGPT DCR client, PKCE S256).
const ISSUER="https://soundspectramcp.boris-hanicotte.workers.dev", RESOURCE=ISSUER+"/mcp";
const REDIRECT="https://chatgpt.com/connector_platform_oauth_redirect";
const PRM=ISSUER+"/.well-known/oauth-protected-resource/mcp";
const challengeHeader={ "WWW-Authenticate": 'Bearer resource_metadata="'+PRM+'", scope="'+SCOPE+'"' };
const prm={resource:RESOURCE,authorization_servers:[ISSUER],scopes_supported:[SCOPE],bearer_methods_supported:["header"]};
const asm={issuer:ISSUER,authorization_response_iss_parameter_supported:true,authorization_endpoint:ISSUER+"/authorize",token_endpoint:ISSUER+"/token",registration_endpoint:ISSUER+"/register",token_endpoint_auth_methods_supported:["none"],code_challenge_methods_supported:["S256"],response_types_supported:["code"],grant_types_supported:["authorization_code","refresh_token"],scopes_supported:[SCOPE]};
async function sha64(s){return btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s))))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"")}
async function form(req){if(!req.headers.get("Content-Type")?.toLowerCase().startsWith("application/x-www-form-urlencoded")||!req.body)throw Error("Invalid form");const reader=req.body.getReader(),dec=new TextDecoder();let n=0,s="";while(true){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>MAX_BODY){await reader.cancel();throw Error("Form too large")}s+=dec.decode(value,{stream:true})}const p=new URLSearchParams(s+dec.decode());if([...p.keys()].some(k=>p.getAll(k).length!==1))throw Error("Duplicate parameter");return p}
const oauthError=(error,status=400)=>json({error},status);
function callback(state,fields){const url=new URL(REDIRECT);url.searchParams.set("iss",ISSUER);if(state)url.searchParams.set("state",state);for(const [k,v] of Object.entries(fields))url.searchParams.set(k,v);return url.href}
function htmlAuth(id,poll){const nonce=randomHex(16);return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>SoundSpectra authorization</title><style nonce="${nonce}">body{background:#111817;color:#e2e0c8;font:15px monospace;max-width:620px;margin:8vh auto;padding:24px}main{background:#202b29;border:1px solid #394741;border-radius:8px;padding:24px}h1{font-size:21px;color:#b9d49e}p{line-height:1.55}input{width:100%;box-sizing:border-box;padding:12px;background:#101b19;border:1px solid #435d50;color:#b9d49e;font:15px monospace}button,a{color:#b9d49e}button{padding:10px;background:#34413c;border:1px solid #536158;border-radius:4px;cursor:pointer}#status{color:#68c7bb}</style><main><h1>SOUNDSPECTRA / CHATGPT LINK</h1><p>Authorize only a request you initiated in ChatGPT. Open your existing SoundSpectra tab, choose ASSIST and start or reuse a read-only session. Copy this request code into the ChatGPT authorization field and approve it there.</p><input id="code" readonly value="${id}" aria-label="Authorization request code"><p><button id="copy">COPY REQUEST CODE</button> <a href="https://borishnt.github.io/soundspectra/" target="_blank" rel="noopener noreferrer">OPEN SOUNDSPECTRA</a></p><p>Read-only access to the selected recording's metadata, measurements and markers. Raw audio and filenames are not shared. Short-lived access tokens are renewed through rotating refresh tokens. The grant ends when disconnected, the recording changes, or the selected session expires (20 minutes or 30 days for remembered sessions).</p><p id="status" role="status">WAITING FOR APPROVAL…</p><button id="deny">CANCEL</button></main><script nonce="${nonce}">const id="${id}",poll="${poll}",status=document.getElementById("status");let stopped=false;document.getElementById("copy").onclick=async()=>{try{await navigator.clipboard.writeText(id);status.textContent="CODE COPIED / WAITING"}catch{document.getElementById("code").select()}};async function check(deny=false){if(stopped)return;try{const r=await fetch("/oauth/status",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({id,poll,deny})});const j=await r.json();if(j.redirect){stopped=true;location.replace(j.redirect);return}if(!r.ok){stopped=true;status.textContent="REQUEST EXPIRED / RESTART IN CHATGPT";return}}catch{status.textContent="NETWORK ERROR / RETRYING"}if(!deny&&!stopped)setTimeout(check,1800)}document.getElementById("deny").onclick=()=>check(true);check();</script></html>`,{headers:{...base,"Content-Type":"text/html; charset=utf-8","Content-Security-Policy":"default-src 'none'; script-src 'nonce-"+nonce+"'; style-src 'nonce-"+nonce+"'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'","X-Frame-Options":"DENY"}})}
async function oauthRoute(req,env,u,origin){
 const p=u.pathname;
 if(req.method==="GET"&&(p==="/.well-known/oauth-protected-resource"||p==="/.well-known/oauth-protected-resource/mcp"))return json(prm);
 if(req.method==="GET"&&p==="/.well-known/oauth-authorization-server")return json(asm);
 if(p==="/register"&&req.method==="POST"){
  const rate=await env.PAIR_LIMIT.limit({key:"register:"+(req.headers.get("CF-Connecting-IP")||"unknown")});if(!rate.success)return oauthError("temporarily_unavailable",429);
  let b;try{b=await body(req)}catch{return oauthError("invalid_client_metadata")}
  if(!b||!Array.isArray(b.redirect_uris)||b.redirect_uris.length!==1||b.redirect_uris[0]!==REDIRECT||b.token_endpoint_auth_method!=="none"||b.response_types&&!b.response_types.every(v=>v==="code")||b.grant_types&&!b.grant_types.every(v=>v==="authorization_code"||v==="refresh_token")||b.scope&&b.scope!==SCOPE)return oauthError("invalid_client_metadata");
  const client_id="ss_"+randomHex(24),client_id_issued_at=Math.floor(Date.now()/1000);
  const meta={client_id,client_id_issued_at,redirect_uris:[REDIRECT],token_endpoint_auth_method:"none",grant_types:["authorization_code","refresh_token"],response_types:["code"],scope:SCOPE,client_name:"SoundSpectra OAuth client"};
  if(!await env.SESSIONS.getByName("client-"+client_id).registerClient(meta))return oauthError("temporarily_unavailable",503);
  return json(meta,201);
 }
 if(p==="/authorize"&&req.method==="GET"){
  const q=u.searchParams,client=q.get("client_id")||"";if(!/^ss_[a-f0-9]{48}$/.test(client)||q.get("redirect_uri")!==REDIRECT||!await env.SESSIONS.getByName("client-"+client).getClient())return oauthError("invalid_client");
  const state=q.get("state")||"";if(state.length>2048)return oauthError("invalid_request");
  const fail=error=>new Response(null,{status:302,headers:{...base,Location:callback(state,{error})}});
  if([...q.keys()].some(k=>q.getAll(k).length!==1)||q.get("response_type")!=="code"||q.get("code_challenge_method")!=="S256"||!/^[-_A-Za-z0-9]{43}$/.test(q.get("code_challenge")||"")||q.get("resource")!==RESOURCE||q.get("scope")&&q.get("scope")!==SCOPE)return fail("invalid_request");
  const rate=await env.PAIR_LIMIT.limit({key:"oauth:"+ (req.headers.get("CF-Connecting-IP")||"unknown")});if(!rate.success)return fail("temporarily_unavailable");
  const id=randomHex(16),poll=randomHex(32),codeSecret=await hash("oauth-code:"+poll);
  const grant={state,challenge:q.get("code_challenge"),resource:RESOURCE,client,redirect:REDIRECT,scope:SCOPE,pollHash:await hash(poll),codeHash:await hash(codeSecret),expires:Date.now()+5*60000,status:"pending"};
  if(!await env.SESSIONS.getByName("oauth-"+id).initGrant(grant))return fail("temporarily_unavailable");
  return htmlAuth(id,poll);
 }
 if(p==="/oauth/status"&&req.method==="POST"){
  if(origin&&origin!==ISSUER)return oauthError("access_denied",403);
  let b;try{b=await body(req)}catch{return oauthError("invalid_request")}
  if(!/^[a-f0-9]{32}$/.test(b?.id||"")||!/^[a-f0-9]{64}$/.test(b?.poll||""))return oauthError("invalid_request");
  const g=await env.SESSIONS.getByName("oauth-"+b.id).pollGrant(await hash(b.poll),b.deny===true);
  if(!g)return oauthError("expired_request",410);
  if(g.status==="denied")return json({redirect:callback(g.state,{error:"access_denied"})});
  if(g.status==="approved")return json({redirect:callback(g.state,{code:b.id+"."+await hash("oauth-code:"+b.poll)})});
  return json({status:"pending"});
 }
 if(p==="/token"&&req.method==="POST"){
  if(origin&&origin!==ISSUER)return oauthError("invalid_request",403);
  const rate=await env.MCP_LIMIT.limit({key:"oauth-token:"+(req.headers.get("CF-Connecting-IP")||"unknown")});if(!rate.success)return oauthError("temporarily_unavailable",429);
  let f;try{f=await form(req)}catch{return oauthError("invalid_request")}
  if(req.headers.has("Authorization")||f.has("client_secret")||f.has("client_assertion")||!/^ss_[a-f0-9]{48}$/.test(f.get("client_id")||""))return oauthError("invalid_client",401);
  if(f.get("grant_type")==="refresh_token"){
   const p=tokenParts(f.get("refresh_token"));if(!p||(f.has("resource")&&f.get("resource")!==RESOURCE)||(f.has("scope")&&f.get("scope")!==SCOPE))return oauthError("invalid_grant");
   const access=randomHex(32),refresh=randomHex(32);const minted=await env.SESSIONS.getByName(p.id).rotateOAuth(await hash(p.secret),f.get("client_id"),await hash(access),await hash(refresh));
   if(!minted)return oauthError("invalid_grant");
   return json({access_token:p.id+"."+access,refresh_token:p.id+"."+refresh,token_type:"Bearer",expires_in:minted,scope:SCOPE});
  }
  if(f.get("grant_type")!=="authorization_code")return oauthError("unsupported_grant_type");
  const code=tokenParts(f.get("code"));const verifier=f.get("code_verifier")||"";
  if(!code||!/^[-._~A-Za-z0-9]{43,128}$/.test(verifier)||f.get("redirect_uri")!==REDIRECT||f.get("resource")!==RESOURCE)return oauthError("invalid_grant");
  const g=await env.SESSIONS.getByName("oauth-"+code.id).consumeGrant(await hash(code.secret),await sha64(verifier),f.get("client_id"),f.get("redirect_uri"),f.get("resource"));
  if(!g)return oauthError("invalid_grant");
  const token=randomHex(32),refresh=randomHex(32);const minted=await env.SESSIONS.getByName(g.sessionId).mintOAuth(await hash(token),await hash(refresh),g.client);
  if(!minted)return oauthError("invalid_grant");
  return json({access_token:g.sessionId+"."+token,refresh_token:g.sessionId+"."+refresh,token_type:"Bearer",expires_in:minted,scope:SCOPE});
 }
 return null;
}

const toolError=message=>({isError:true,content:[{type:"text",text:message}]});

export class BrowserSession extends DurableObject {
 constructor(ctx,env){super(ctx,env);this.pending=null}
 async init(ownerHash,clientHash,expires){if(await this.ctx.storage.get("session"))return false;await this.ctx.storage.put("session",{ownerHash,clientHash,expires});await this.ctx.storage.setAlarm(expires);return true}
 async auth(secret,role){const state=await this.ctx.storage.get("session");if(!state||Date.now()>=state.expires)return false;const h=await hash(secret);return role==="owner"?equal(h,state.ownerHash):equal(h,state.clientHash)||(equal(h,state.oauthHash)&&(!state.accessExpires||Date.now()<state.accessExpires))}
 async registerClient(meta){return this.ctx.storage.transaction(async tx=>{if(await tx.get("client"))return false;await tx.put("client",meta);return true})}
 async getClient(){return (await this.ctx.storage.get("client"))??null}
 async initGrant(grant){const ok=await this.ctx.storage.transaction(async tx=>{if(await tx.get("grant"))return false;await tx.put("grant",grant);return true});if(ok)await this.ctx.storage.setAlarm(grant.expires);return ok}
 async approveGrant(sessionId){return this.ctx.storage.transaction(async tx=>{const g=await tx.get("grant");if(!g||g.status!=="pending"||g.expires<=Date.now())return false;g.status="approved";g.sessionId=sessionId;await tx.put("grant",g);return true})}
 async pollGrant(pollHash,deny){return this.ctx.storage.transaction(async tx=>{const g=await tx.get("grant");if(!g||g.expires<=Date.now()||!equal(pollHash,g.pollHash)||g.status==="consumed")return null;if(deny&&g.status!=="denied"){g.status="denied";await tx.put("grant",g)}return {status:g.status,state:g.state}})}
 async consumeGrant(codeHash,challenge,client,redirect,resource){return this.ctx.storage.transaction(async tx=>{const g=await tx.get("grant");if(!g||g.status!=="approved"||g.expires<=Date.now()||!equal(codeHash,g.codeHash)||!equal(challenge,g.challenge)||g.client!==client||g.redirect!==redirect||g.resource!==resource)return null;g.status="consumed";await tx.put("grant",g);return {sessionId:g.sessionId,client:g.client}})}
 async mintOAuth(oauthHash,refreshHash,client){if(!this.ctx.getWebSockets("browser").some(s=>s.readyState===1))return null;return this.ctx.storage.transaction(async tx=>{const s=await tx.get("session");if(!s||s.expires<=Date.now())return null;s.oauthHash=oauthHash;s.refreshHash=refreshHash;s.oauthClient=client;s.usedRefresh=[];s.accessExpires=Math.min(s.expires,Date.now()+ACCESS_TTL);await tx.put("session",s);return Math.max(1,Math.floor((s.accessExpires-Date.now())/1000))})}
 async rotateOAuth(oldHash,client,oauthHash,refreshHash){return this.ctx.storage.transaction(async tx=>{const s=await tx.get("session");if(!s||s.expires<=Date.now()||s.oauthClient!==client)return null;if((s.usedRefresh||[]).includes(oldHash)){delete s.oauthHash;delete s.refreshHash;delete s.accessExpires;await tx.put("session",s);return null}if(!equal(oldHash,s.refreshHash))return null;s.usedRefresh=[...(s.usedRefresh||[]),oldHash];if(s.usedRefresh.length>1000){delete s.oauthHash;delete s.refreshHash;await tx.put("session",s);return null}s.oauthHash=oauthHash;s.refreshHash=refreshHash;s.accessExpires=Math.min(s.expires,Date.now()+ACCESS_TTL);await tx.put("session",s);return Math.max(1,Math.floor((s.accessExpires-Date.now())/1000))})}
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
  if(!socket)return {auth:true,result:toolError("Paired browser is offline. Reopen or wait for SoundSpectra to reconnect.")};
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
 const oauth=await oauthRoute(req,env,u,origin);if(oauth)return oauth;
 if(origin&&origin!==ORIGIN)return json({error:"Origin denied"},403);
 if(req.method==="OPTIONS"){if(origin!==ORIGIN)return json({error:"Origin denied"},403);return new Response(null,{status:204,headers:{...base,...cors}})}
 if(path==="/health"&&req.method==="GET")return json({ok:true,name:NAME,version:VERSION,...caps});
 if(path==="/pair"&&req.method==="POST"){
  if(origin!==ORIGIN)return json({error:"Origin denied"},403);
  const rate=await env.PAIR_LIMIT.limit({key:req.headers.get("CF-Connecting-IP")||"unknown"});if(!rate.success)return json({error:"Too many pairing attempts"},429,cors);
  let b;try{b=await body(req)}catch{return json({error:"Invalid request"},400,cors)}
  if(!["read-only-v1","read-only-remember-v1"].includes(b?.consent))return json({error:"Explicit consent required"},400,cors);
  const persistent=b.consent==="read-only-remember-v1",id=randomHex(16),owner=randomHex(32),client=randomHex(32),expires=Date.now()+(persistent?REMEMBER_TTL:TTL);
  const stub=env.SESSIONS.getByName(id);if(!await stub.init(await hash(owner),await hash(client),expires))return json({error:"Pairing failed"},503,cors);
  return json({session_id:id,owner_token:id+"."+owner,client_token:id+"."+client,expires_at:expires,persistent,mcp_url:u.origin+"/mcp"},201,cors);
 }
 if(path==="/bridge"&&req.headers.get("Upgrade")?.toLowerCase()==="websocket"){
  if(origin!==ORIGIN)return json({error:"Origin denied"},403);
  const parts=(req.headers.get("Sec-WebSocket-Protocol")||"").split(",").map(x=>x.trim());
  const p=tokenParts(parts.find(x=>x.startsWith("owner."))?.slice(6));if(!p||!parts.includes("soundspectra-v1"))return json({error:"Unauthorized"},401);
  return env.SESSIONS.getByName(p.id).fetch(req);
 }
 if(path==="/oauth/approve"&&req.method==="POST"){
  if(origin!==ORIGIN)return json({error:"Origin denied"},403);const p=bearer(req);if(!p||!await env.SESSIONS.getByName(p.id).auth(p.secret,"owner"))return json({error:"Unauthorized"},401,cors);
  let b;try{b=await body(req)}catch{return json({error:"Invalid request"},400,cors)}
  if(b?.consent!=="chatgpt-read-only"||!/^[a-f0-9]{32}$/.test(b.id||""))return json({error:"Invalid authorization request"},400,cors);
  const ok=await env.SESSIONS.getByName("oauth-"+b.id).approveGrant(p.id);return json({ok},ok?200:409,cors);
 }
 if(path==="/resume"&&req.method==="POST"){if(origin!==ORIGIN)return json({error:"Origin denied"},403);const p=bearer(req);if(!p||!await env.SESSIONS.getByName(p.id).auth(p.secret,"owner"))return json({error:"Unauthorized"},401,cors);return json({ok:true},200,cors);}
 if(path==="/revoke"&&req.method==="POST"){
  if(origin!==ORIGIN)return json({error:"Origin denied"},403);const p=bearer(req);if(!p)return json({error:"Unauthorized"},401,cors);
  const ok=await env.SESSIONS.getByName(p.id).revoke(p.secret);return json({ok},ok?200:401,cors);
 }
 if(path!=="/mcp")return json({error:"Not found"},404);
 if(req.method==="GET"&&!bearer(req))return json({error:"Authorization required"},401,challengeHeader);
 if(req.method!=="POST")return new Response(null,{status:405,headers:{...base,Allow:"POST"}});
 const rate=await env.MCP_LIMIT.limit({key:req.headers.get("CF-Connecting-IP")||"unknown"});if(!rate.success)return json({error:"Rate limited"},429);
 const p=bearer(req);if(!p)return json({error:"Temporary pairing token required"},401,challengeHeader);
 const stub=env.SESSIONS.getByName(p.id);if(!await stub.auth(p.secret,"client"))return json({error:"Invalid or expired token"},401,{...challengeHeader,"WWW-Authenticate":challengeHeader["WWW-Authenticate"]+", error=\"invalid_token\""});
 let q;try{q=await body(req)}catch{return json({jsonrpc:"2.0",id:null,error:{code:-32700,message:"Invalid JSON or body limit exceeded"}},400)}
 if(!q||Array.isArray(q)||q.jsonrpc!=="2.0"||typeof q.method!=="string"||("id" in q&&typeof q.id!=="string"&&typeof q.id!=="number"))return json({jsonrpc:"2.0",id:null,error:{code:-32600,message:"Invalid Request"}},400);
 if(!("id" in q))return new Response(null,{status:202,headers:base});
 const ok=result=>json({jsonrpc:"2.0",id:q.id,result}),err=(code,message)=>json({jsonrpc:"2.0",id:q.id,error:{code,message}});
 if(q.method==="initialize")return ok({protocolVersion:PROTOCOLS.includes(q.params?.protocolVersion)?q.params.protocolVersion:PROTOCOLS[0],capabilities:{tools:{}},serverInfo:{name:NAME,version:VERSION},instructions:"Revocable read-only SoundSpectra session. No raw audio, filenames, files or writes. Browser must remain connected."});
 if(q.method==="ping")return ok({});
 if(q.method==="tools/list")return ok({tools});
 if(q.method==="tools/call"){const name=q.params?.name,args=q.params?.arguments??{};if(!tools.some(t=>t.name===name)||!argsValid(name,args))return err(-32602,"Invalid tool or arguments");const r=await stub.executeTool(p.secret,name,args);return r.auth?ok(r.result):json({error:"Expired token"},401)}
 return err(-32601,"Method not found");
}};
