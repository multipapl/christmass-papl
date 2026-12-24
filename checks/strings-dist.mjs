// The built page as Cloudflare would serve it, opened as a phone and as a PC, before it is published.
import {chromium} from './browser.mjs'
import {createServer} from 'node:http'
import {readFileSync} from 'node:fs'
const T={html:'text/html',js:'text/javascript',json:'application/json',jpg:'image/jpeg',woff2:'font/woff2',txt:'text/plain'}
const srv=createServer((q,r)=>{let f=new URL(q.url,'http://x').pathname;if(f==='/')f='/index.html';try{const b=readFileSync('strings/publish/dist'+f);r.writeHead(200,{'content-type':T[f.split('.').pop()]||'application/octet-stream'}).end(b)}catch{r.writeHead(404).end()}})
await new Promise(d=>srv.listen(0,'127.0.0.1',d))
const b=await chromium.launch({executablePath:'C:/Users/papl/AppData/Local/ms-playwright/chromium-1234/chrome-win64/chrome.exe',args:['--use-angle=d3d11','--enable-gpu','--ignore-gpu-blocklist']});let bad=0
await Promise.all([['phone','',{viewport:{width:375,height:635},deviceScaleFactor:3,isMobile:true,hasTouch:true}],['cold','?cold',{viewport:{width:375,height:635},deviceScaleFactor:3,isMobile:true,hasTouch:true}],['pc','?to=x',{viewport:{width:1280,height:800}}]].map(async([n,q,o])=>{const c=await b.newContext(o),p=await c.newPage(),e=[];p.on('pageerror',x=>e.push(x.message));p.on('response',r=>{if(r.status()>=400&&!/favicon/.test(r.url()))e.push(r.status()+' '+r.url())});await p.route('**/to/x.txt',r=>r.fulfill({body:'Zoë\n',contentType:'text/plain'}));await p.goto(`http://127.0.0.1:${srv.address().port}/`+q);const ok=await p.waitForFunction(()=>window.__strings?.ready,null,{timeout:40000}).then(()=>1,()=>0);const name=await p.textContent('#to');if(name!==(q==='?to=x'?'Zoë':''))e.push('greets '+name);if(!ok||e.length)bad++;console.log(n,ok?'opens':'DEAD',e.slice(0,3).join(' | '))}))
await b.close();process.exit(bad?1:0)
