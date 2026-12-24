// The only way a script here may open a browser. Headless Chromium obeys pointer lock for real and clips the owner's own cursor,
// so every page gets an imitation that lives in the page alone, and no window opens and nothing sounds.
// node checks/browser.mjs : proves the imitation and looks for scripts that go round this file.
import {chromium as real,webkit as safari} from 'file:///C:/Users/papl/AppData/Local/npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs'
import {pathToFileURL} from 'node:url'
function fakeLock(){
 let held=null
 const tell=n=>document.dispatchEvent(new Event(n)),set=e=>{if(held===e)return;held=e;setTimeout(()=>tell('pointerlockchange'))}
 const put=(o,k,d)=>Object.defineProperty(o,k,{configurable:true,enumerable:true,...d})
 put(Element.prototype,'requestPointerLock',{writable:true,value:function(){
  // As the real one: only after a gesture, only in the page.
  if(!this.isConnected||!navigator.userActivation.isActive){setTimeout(()=>tell('pointerlockerror'));return Promise.reject(new DOMException('no gesture','NotAllowedError'))}
  set(this);return Promise.resolve()
 }})
 put(Document.prototype,'exitPointerLock',{writable:true,value:()=>set(null)})
 put(Document.prototype,'pointerLockElement',{get:()=>held?.isConnected?held:null})
 put(ShadowRoot.prototype,'pointerLockElement',{get:()=>null})
 addEventListener('keydown',e=>{if(e.code==='Escape')set(null)},true)
}
const quiet=(o={})=>({...o,headless:true,args:[...(o.args||[]),'--mute-audio']})
const guard=async c=>{await c.addInitScript(fakeLock);return c}
export const webkit={launch:async(o={})=>{const b=await safari.launch({...o,headless:true}),open=b.newContext.bind(b);b.newContext=async o=>guard(await open(o));return b}} // Safari's engine, for what only it does
export const chromium={
 async launch(o){
  const b=await real.launch(quiet(o)),open=b.newContext.bind(b)
  b.newContext=async o=>guard(await open(o))
  b.newPage=async o=>{const c=await b.newContext(o),p=await c.newPage();p.once('close',()=>c.close().catch(()=>{}));return p}
  return b
 },
 launchPersistentContext:async(dir,o)=>guard(await real.launchPersistentContext(dir,quiet(o)))
}
if(import.meta.url===pathToFileURL(process.argv[1]||'').href){
 const assert=(await import('node:assert/strict')).default,{readdirSync,readFileSync,existsSync}=await import('node:fs')
 const stray=['checks','.coord','strings'].filter(d=>existsSync(d)).flatMap(d=>readdirSync(d,{recursive:true}).map(f=>d+'/'+f.replaceAll('\\','/')))
  .filter(f=>/\.[cm]?js$/.test(f)&&f!=='checks/browser.mjs'&&/playwright\/index|playwright-core|from ['"]playwright/.test(readFileSync(f,'utf8')))
 assert.deepEqual(stray,[],'scripts that open a browser past checks/browser.mjs')
 const b=await chromium.launch({headless:false,executablePath:'C:/Users/papl/AppData/Local/ms-playwright/chromium-1234/chrome-win64/chrome.exe'})
 try{for(const p of [await b.newPage(),await (await b.newContext()).newPage()]){
  await p.goto('data:text/html,<canvas id=c width=400 height=300></canvas>')
  assert.ok(!/native/.test(await p.evaluate(()=>Element.prototype.requestPointerLock+document.exitPointerLock)),'the real API is out of reach')
  await p.evaluate(()=>{window.n=0;document.addEventListener('pointerlockchange',()=>n++);c.onclick=()=>c.requestPointerLock()});await p.mouse.click(50,50)
  await p.waitForFunction(()=>document.pointerLockElement===c&&n===1);await p.keyboard.press('Escape');await p.waitForFunction(()=>!document.pointerLockElement&&n===2)
 }}finally{await b.close()}
 console.log('ok')
}
