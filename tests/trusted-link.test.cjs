const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const {webcrypto}=require("node:crypto");
const origin="https://borishnt.github.io",base="https://soundspectramcp.boris-hanicotte.workers.dev";
function harness(){
 const code=fs.readFileSync("apps/mcp/worker.js","utf8").replace('import { DurableObject } from "cloudflare:workers";','').replace("export class BrowserSession","class BrowserSession").replace("export default {","const worker={");
 const {worker,BrowserSession}=vm.runInNewContext(code+"\n;({worker,BrowserSession})",{DurableObject:class{constructor(ctx,env){this.ctx=ctx;this.env=env}},crypto:webcrypto,Response,Request,URL,URLSearchParams,TextEncoder,TextDecoder,setTimeout,clearTimeout,console});
 const sessions=new Map(),limit={limit:async()=>({success:true})};
 const env={PAIR_LIMIT:limit,MCP_LIMIT:limit,SESSIONS:{getByName(id){if(!sessions.has(id)){const data=new Map(),storage={get:async k=>structuredClone(data.get(k)),put:async(k,v)=>data.set(k,structuredClone(v)),delete:async k=>data.delete(k),deleteAll:async()=>data.clear(),setAlarm:async()=>{},deleteAlarm:async()=>{},transaction:async f=>f(storage)};sessions.set(id,new BrowserSession({storage,getWebSockets:()=>[]},env))}return sessions.get(id)}}};
 const post=(path,b,headers={})=>worker.fetch(new Request(path.startsWith("http")?path:base+path,{method:"POST",headers:{"Content-Type":"application/json",...headers},body:JSON.stringify(b)}),env);
 const pair=(consent,ownerOrigin=origin)=>post("/pair",{consent},{Origin:ownerOrigin});
 const rpc=(url,name,args={})=>post(url,{jsonrpc:"2.0",id:1,method:"tools/call",params:{name,arguments:args}});
 const owner=(p,action,token=p.owner_token)=>post("/trusted/owner",{action},{Origin:origin,Authorization:"Bearer "+token});
 const revoke=(p,token=p.owner_token)=>post("/revoke",{},{Origin:origin,Authorization:"Bearer "+token});
 return {pair,rpc,owner,revoke,post};
}
async function status(h,p){const r=await h.rpc(p.mcp_url,"pairing_status");assert.equal(r.status,200);return JSON.parse((await r.json()).result.content[0].text)}
test("direct AI AUTO consent is explicit, persistent, private and independently revocable",async()=>{
 const h=harness();assert.equal((await h.pair("trusted-auto-direct-v1","https://evil.example")).status,403);assert.equal((await h.pair("")).status,400);
 const r=await h.pair("trusted-auto-direct-v1");assert.equal(r.status,201);const p=await r.json();assert.equal(p.mode,"auto");assert.equal(p.persistent,true);assert.equal((await status(h,p)).approved,true);assert.equal((await status(h,p)).online,false);
 assert.equal((await h.owner(p,"activate",p.client_token)).status,401);assert.equal((await h.revoke(p,p.client_token)).status,401);
 const offline=await h.rpc(p.mcp_url,"get_audio_info");assert.equal((await offline.json()).result.isError,true);assert.equal((await status(h,p)).approved,true);
 const publicRoute=await h.post("/mcp",{jsonrpc:"2.0",id:1,method:"tools/list"},{Authorization:"Bearer "+p.client_token});assert.equal(publicRoute.status,401);
 assert.equal((await h.revoke(p)).status,200);assert.equal((await h.rpc(p.mcp_url,"pairing_status")).status,404);assert.equal((await h.revoke(p)).status,200);
});
test("legacy unapproved links require owner action; read-only links cannot elevate",async()=>{
 const h=harness();const p=await (await h.pair("trusted-auto-v1")).json();assert.equal((await status(h,p)).approved,false);assert.equal((await h.owner(p,"activate",p.client_token)).status,401);assert.equal((await status(h,p)).approved,false);
 assert.equal((await h.owner(p,"activate")).status,200);assert.equal((await status(h,p)).approved,true);
 const read=await (await h.pair("trusted-assist-v1")).json();assert.equal((await h.owner(read,"activate")).status,409);assert.equal((await status(h,read)).approved,false);
});
