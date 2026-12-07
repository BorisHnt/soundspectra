// SoundSpectraMCP — public capability discovery only. No session or audio access.
const name="SoundSpectraMCP", version="0.1.0", protocols=["2025-11-25","2025-06-18","2025-03-26"];
const capabilities={stage:"discovery-only",audio:"local-browser",sessionBridge:false,authentication:false,tools:["get_capabilities"],warning:"No access to user recordings or browser sessions."};
const headers={"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"};
const response=(body,status=200)=>Response.json(body,{status,headers});
export default {async fetch(req){
 const u=new URL(req.url);
 if(u.pathname==="/health"&&req.method==="GET")return response({ok:true,name,version,...capabilities});
 if(u.pathname!=="/mcp")return response({error:"Not found"},404);
 if(req.headers.has("Origin")&&!["https://borishnt.github.io"].includes(req.headers.get("Origin")))return response({error:"Origin denied"},403);
 if(req.method!=="POST")return new Response(null,{status:405,headers:{...headers,Allow:"POST"}});
 if(!req.headers.get("content-type")?.includes("application/json"))return response({error:"Expected application/json"},415);
 let raw;try{const reader=req.body.getReader();const dec=new TextDecoder();let total=0;raw="";while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>16384){await reader.cancel();return response({error:"Request too large"},413)}raw+=dec.decode(value,{stream:true})}raw+=dec.decode()}catch{return response({error:"Invalid request body"},400)}
 let q;try{q=JSON.parse(raw)}catch{return response({jsonrpc:"2.0",id:null,error:{code:-32700,message:"Parse error"}},400)}
 if(!q||Array.isArray(q)||q.jsonrpc!=="2.0"||typeof q.method!=="string")return response({jsonrpc:"2.0",id:null,error:{code:-32600,message:"Invalid Request"}},400);
 if(!("id" in q))return new Response(null,{status:202,headers});
 const ok=result=>response({jsonrpc:"2.0",id:q.id,result}), err=(code,message)=>response({jsonrpc:"2.0",id:q.id,error:{code,message}});
 if(q.method==="initialize")return ok({protocolVersion:protocols.includes(q.params?.protocolVersion)?q.params.protocolVersion:protocols[0],capabilities:{tools:{}},serverInfo:{name,version},instructions:"Public discovery only. Session pairing and authenticated browser bridge are not yet implemented."});
 if(q.method==="ping")return ok({});
 if(q.method==="tools/list")return ok({tools:[{name:"get_capabilities",description:"Read public SoundSpectra prototype capabilities. No user data.",inputSchema:{type:"object",properties:{},additionalProperties:false},annotations:{readOnlyHint:true,openWorldHint:false}}]});
 if(q.method==="tools/call"&&q.params?.name==="get_capabilities")return ok({content:[{type:"text",text:JSON.stringify(capabilities)}]});
 if(q.method==="tools/call")return err(-32602,"Tool unavailable. Authenticated pairing not implemented.");
 return err(-32601,"Method not found");
}};