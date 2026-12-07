const assert=require("node:assert/strict");const fs=require("node:fs");const {chromium}=require("playwright");
const BASE="https://soundspectramcp.boris-hanicotte.workers.dev",SITE="https://borishnt.github.io/soundspectra/";
(async()=>{let browser,page;try{
 browser=await chromium.launch({headless:true});page=await browser.newPage({viewport:{width:1440,height:900}});const errors=[];page.on("pageerror",e=>errors.push(e.message));
 // Serve the checked-out revision under the actual production origin. Worker traffic is real.
 await page.route(SITE+"**",async route=>{const relative=new URL(route.request().url()).pathname.slice("/soundspectra/".length)||"index.html";if(!["index.html","style.css","app.js","dsp-worker.js","audio-source.js","selection.js"].includes(relative))return route.abort();await route.fulfill({status:200,contentType:relative.endsWith(".js")?"application/javascript":relative.endsWith(".css")?"text/css":"text/html",body:fs.readFileSync(relative)})});
 await page.goto(SITE,{waitUntil:"domcontentloaded"});
 await page.waitForFunction(()=>document.querySelectorAll("#tools button").length===9);
 const sr=44100,n=sr*2,wav=Buffer.alloc(44+n*2);wav.write("RIFF",0);wav.writeUInt32LE(wav.length-8,4);wav.write("WAVEfmt ",8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(sr,24);wav.writeUInt32LE(sr*2,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write("data",36);wav.writeUInt32LE(n*2,40);for(let i=0;i<n;i++)wav.writeInt16LE(Math.round(16383*Math.sin(2*Math.PI*1000*i/sr)),44+2*i);
 await page.locator("#audioFile").setInputFiles({name:"private-test-tone.wav",mimeType:"audio/wav",buffer:wav});await page.waitForFunction(()=>document.querySelector("#operation").textContent==="COMPLETE",{},{timeout:30000});await page.locator("#marker").click();
 await page.locator("#mcpAssist").click();await page.locator("#pairStart").click();await page.waitForFunction(()=>document.querySelector("#mcpStatus").textContent==="PAIRED",{},{timeout:20000});
 const token=await page.locator("#pairToken").inputValue();assert.ok(token.length>64);await page.locator("#pairClose").click();
 const call=async(name,args={})=>{const r=await fetch(BASE+"/mcp",{method:"POST",headers:{"Content-Type":"application/json","Accept":"application/json, text/event-stream",Authorization:"Bearer "+token},body:JSON.stringify({jsonrpc:"2.0",id:1,method:"tools/call",params:{name,arguments:args}}),signal:AbortSignal.timeout(20000)});assert.equal(r.status,200);const j=await r.json();assert.ok(j.result&&!j.result.isError,"Tool rejected: "+name);return JSON.parse(j.result.content[0].text)};
 const meta=await call("get_audio_info");assert.equal(meta.channels,1);assert.ok(Math.abs(meta.duration_s-2)<.01);assert.ok(!JSON.stringify(meta).includes("private-test-tone"));
 const markers=await call("list_annotations");assert.equal(markers.total,1);
 const region=await call("inspect_spectral_region",{start_s:.3,end_s:1.7,frequency_min_hz:900,frequency_max_hz:1100});assert.ok(Math.abs(region.peak.frequency_hz-1000)<region.actual_frequency_spacing_hz*2);assert.ok(Math.abs(region.peak.dbfs+6.02)<2);
 const metrics=await call("get_runtime_metrics");assert.ok(metrics.cache_bytes>0);assert.equal(metrics.cpu_percent,null);
 assert.equal(await page.locator("#mcpIdentity").textContent(),"CLIENT REQUEST RECEIVED");
 await page.locator("#disconnect").click();await page.waitForFunction(()=>document.querySelector("#log").textContent.includes("MCP DISCONNECTED"));await page.waitForFunction(()=>document.querySelector("#mcpStatus").textContent==="OFFLINE");
 // UI closes the socket immediately; revocation follows asynchronously.
 const denied=await fetch(BASE+"/mcp",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify({jsonrpc:"2.0",id:2,method:"tools/call",params:{name:"get_session_info",arguments:{}}})});assert.ok(denied.status===401||(denied.status===200&&(await denied.json()).result.isError));
 assert.equal(errors.length,0,errors.join(";"));console.log("MCP_BROWSER_PASS: actual browser pairing, metadata, marker, 1 kHz spectral peak, telemetry, disconnect");
}finally{if(page){try{if(await page.locator("#disconnect").isEnabled())await page.locator("#disconnect").click()}catch{}}if(browser)await browser.close()}})().catch(e=>{console.error(e.message);process.exitCode=1});
