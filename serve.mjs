// Local static server for the show: node serve.mjs → http://localhost:8018/
import {createServer} from 'node:http'
import {createReadStream,statSync} from 'node:fs'
import {extname,join,normalize,sep} from 'node:path'
const root=import.meta.dirname,port=+process.env.PORT||8018
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8',
 '.json':'application/json','.glb':'model/gltf-binary','.gltf':'model/gltf+json','.bin':'application/octet-stream','.hdr':'application/octet-stream','.exr':'application/octet-stream',
 '.jpg':'image/jpeg','.jpeg':'image/jpeg','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.ktx2':'image/ktx2','.wasm':'application/wasm','.woff2':'font/woff2'}
createServer((req,res)=>{
 let path
 try{path=normalize(join(root,decodeURIComponent(new URL(req.url,'http://x').pathname)))}catch{res.writeHead(400).end();return}
 if(path!==root&&!path.startsWith(root+sep)){res.writeHead(403).end();return}
 try{if(statSync(path).isDirectory())path=join(path,'index.html');statSync(path)}
 catch{console.warn('404',req.url);res.writeHead(404,{'content-type':'text/plain'}).end('Not found: '+req.url);return}
 res.writeHead(200,{'content-type':types[extname(path).toLowerCase()]||'application/octet-stream','cache-control':'no-cache'})
 createReadStream(path).pipe(res)
}).listen(port,'127.0.0.1',()=>console.log('http://localhost:'+port+'/'))
