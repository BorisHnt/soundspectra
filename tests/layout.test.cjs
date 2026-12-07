const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const root=process.cwd();
const server=http.createServer((req,res)=>{const file=path.resolve(root,"."+new URL(req.url,"http://localhost").pathname.replace(/\/$/,"/index.html"));if(!file.startsWith(root+path.sep)||!fs.existsSync(file)){res.writeHead(404);res.end();return}const ext=path.extname(file);res.setHeader("Content-Type",{".html":"text/html",".css":"text/css",".js":"application/javascript"}[ext]||"text/plain");fs.createReadStream(file).pipe(res)});
(async()=>{let browser;try{
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
browser=await chromium.launch({headless:true});
for(const [width,height] of [[2560,1080],[1920,1080],[1721,864],[1600,1000],[1440,900],[1366,768],[1280,720],[1024,600]]){
 const page=await browser.newPage({viewport:{width,height}});const errors=[];page.on("pageerror",e=>errors.push(e.message));
 await page.goto("http://127.0.0.1:"+server.address().port+"/",{waitUntil:"domcontentloaded"});
 await page.waitForFunction(()=>document.querySelectorAll("#tools button").length===9);
 await page.evaluate(()=>document.fonts.ready);
 const layout=await page.evaluate(()=>{const box=s=>{const el=document.querySelector(s),r=el.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,right:r.right,bottom:r.bottom,scrollHeight:el.scrollHeight,clientHeight:el.clientHeight}};return {docWidth:document.documentElement.scrollWidth,docHeight:document.documentElement.scrollHeight,shell:box("#console-shell"),header:box("header"),main:box("main"),footer:box("footer"),tools:box("main>aside.panel"),plot:box(".plot"),timeline:box(".timeline"),mcp:box(".right>.panel:first-child"),inspector:box(".right>.panel:last-child"),play:box("#play"),cancel:box("#cancel"),marker:box("#marker")};});
 console.log(width+"x"+height,JSON.stringify(layout));
 assert.equal(errors.length,0,errors.join(";"));assert.ok(layout.docWidth<=width+1&&layout.docHeight<=height+1,"Document overflows viewport");
 for(const name of ["header","main","footer","plot","timeline","mcp","inspector","play","cancel","marker"]){const r=layout[name];assert.ok(r.x>=0&&r.y>=0&&r.right<=width+1&&r.bottom<=height+1&&r.w>0&&r.h>0,name+" outside viewport");}
 assert.ok(Math.abs(layout.shell.w/layout.shell.h-1.6)<.02,"Console must retain Penpot aspect ratio");assert.ok(Math.abs(layout.shell.x-(width-layout.shell.w)/2)<2,"Console must be centered horizontally");assert.ok(Math.abs(layout.shell.y-(height-layout.shell.h)/2)<2,"Console must be centered vertically");assert.ok(layout.plot.w>layout.tools.w,"Spectrogram must dominate");assert.ok(layout.plot.h>=100,"Plot too small");assert.ok(layout.play.bottom<=layout.timeline.bottom+1,"Playback controls clipped");assert.ok(layout.cancel.bottom<=layout.mcp.bottom+1,"MCP stop control clipped");assert.ok(layout.marker.bottom<=layout.inspector.bottom+1,"Annotation controls clipped");
 await page.close();
}
}finally{if(browser)await browser.close();server.close()}})().catch(e=>{console.error(e);process.exitCode=1});
