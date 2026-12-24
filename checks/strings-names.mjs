// The names on the winter card: strings/publish/worker.js with a store of its own, no network. node checks/strings-names.mjs
import assert from 'node:assert/strict'
import worker from '../strings/publish/worker.js'
const kept=new Map(),SITE='https://card.test';let calls=0,cap=1e9
const env={NAMES_KEY:'secret',LIMIT:{limit:async()=>({success:++calls<=cap})},NAMES:{
 get:async k=>kept.get(k)?.value??null,getWithMetadata:async k=>kept.get(k)??{value:null,metadata:null},
 put:async(k,value,{metadata})=>void kept.set(k,{value,metadata}),delete:async k=>void kept.delete(k),
 list:async({cursor=0})=>{const all=[...kept],end=cursor+3;return{keys:all.slice(cursor,end).map(([name,{metadata}])=>({name,metadata})),list_complete:end>=all.length,cursor:end}}}} // three a page, so that turning pages is tried
const ask=async(method,path,body,key='secret',e=env)=>{const r=await worker.fetch(new Request(SITE+path,{method,headers:key?{authorization:'Bearer '+key}:{},body:body===undefined?undefined:typeof body==='string'?body:JSON.stringify(body)}),e),t=await r.text();return{s:r.status,b:t.startsWith('{')?JSON.parse(t):t}}
for(const key of ['', 'wrong'])for(const [m,p,b] of [['GET','/names'],['POST','/names',{names:['A']}],['DELETE','/names/123456']])assert.equal((await ask(m,p,b,key)).s,401)
assert.equal((await ask('GET','/names',undefined,'undefined',{...env,NAMES_KEY:undefined})).s,401,'no key set means shut')
const made=await ask('POST','/names',{names:['  Anna   Smith ','Zoë','Tom & Julia','<b>x</b>']});assert.equal(made.s,201)
assert.deepEqual(made.b.cards.map(c=>c.name),['Anna Smith','Zoë','Tom & Julia','<b>x</b>'])
assert.ok(made.b.cards.every(c=>/^https:\/\/card\.test\/\?to=[1-9]\d{5}$/.test(c.link)));assert.equal(new Set(made.b.cards.map(c=>c.link)).size,4)
const code=made.b.cards[0].link.slice(-6),card=c=>ask('GET',`/to/${c}.txt`,undefined,'')
assert.deepEqual(await card(code),{s:200,b:'Anna Smith'});assert.equal((await card('000000')).s,404)
assert.deepEqual((await ask('GET','/names')).b,made.b,'all of them, in the order made')
for(const b of ['nonsense','null',{},{names:[]},{names:'Anna'},{names:['Bob','']},{names:['Bob',7]},{names:['x'.repeat(61)]},{names:['Zo\ufffd']},{names:Array(101).fill('a')}])assert.equal((await ask('POST','/names',b)).s,400)
assert.equal(kept.size,4,'a list with a fault makes nothing')
assert.equal((await ask('PUT','/names/'+code,{name:'Anna Smyth'})).b.link,made.b.cards[0].link);assert.equal((await card(code)).b,'Anna Smyth');assert.equal((await ask('GET','/names')).b.cards[0].name,'Anna Smyth')
assert.equal((await ask('PUT','/names/'+code,{name:' '})).s,400);assert.equal((await ask('PUT','/names/000000',{name:'A'})).s,404)
assert.equal((await ask('DELETE','/names/'+code)).s,200);assert.equal((await card(code)).s,404)
assert.equal((await ask('GET','/namesake')).s,404);cap=calls;assert.equal((await card(code)).s,429);assert.equal((await ask('GET','/names')).s,429)
console.log('ok')
