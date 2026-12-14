import fs from 'node:fs'
const base='https://www.chiark.greenend.org.uk/~sgtatham/puzzles/'
async function get(path){
for(let i=0;i<3;i++)try{
const r=await fetch(base+path,{signal:AbortSignal.timeout(19000),redirect:'follow'})
if(r.ok)return r; console.log(r.status,r.url)
}catch(e){console.log(e.message,e.cause?.code)}
throw Error(path)}
let html=await (await get('')).text()
if(!html.includes('MIT licence'))throw Error('Check licence')
fs.mkdirSync('public/covers',{recursive:true})
let queue=[],games=[],seen=new Set()
let rows=html.split('<span class="puzzle">').slice(1)
async function worker(){
while(rows.length){
let row=rows.shift(),id=row.match(/href="js\/(\w+).html"/)?.[1],name=row.match(/<th[^>]*>([^<]+)/)?.[1],desc=row.match(/<\/code><\/td><\/tr><tr><td align="center">(.+?)<\/td>/)?.[1]?.replaceAll(/<[^>]*>/g,'').replaceAll('&rsquo;',"'")
if(!id||seen.has(id)||!name||!desc){queue.push([id,name,'metadata']);continue}
seen.add(id)
try{
let r=await get('js/'+id+'.html'),body=await r.text()
if(!body.includes('canvas')||r.headers.has('x-frame-options'))throw Error('unsupported')
let buf=Buffer.from(await (await get(id+'-web.png')).arrayBuffer())
if(buf.toString('ascii',1,4)!=='PNG')throw Error('cover')
fs.writeFileSync('public/covers/'+id+'.png',buf)
games.push({id,name,desc,url:base+'js/'+id+'.html'})
}catch(e){queue.push([id,name,e.message])}
}}
await Promise.all(Array.from({length:5},worker))
console.log(games.length,queue)
fs.writeFileSync('review.json',JSON.stringify(queue,null,2))
if(games.length<30)throw Error('Review source')
fs.writeFileSync('public/catalog.json',JSON.stringify(games.sort((a,b)=>a.name.localeCompare(b.name)),null,2))
