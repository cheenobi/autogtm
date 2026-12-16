import {chromium} from 'playwright'
import fs from 'node:fs'
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
const dir=process.argv[2],save='autogtm-film-tmp/'
const browser=await chromium.launch({args:['--no-sandbox']})
const p=await browser.newPage({viewport:{width:1440,height:810},deviceScaleFactor:4/3,reducedMotion:'reduce'})
await p.goto(pathToFileURL(resolve("docs/autogtm-engine.html")).href)
await p.evaluate(()=>document.fonts.ready)
fs.writeFileSync(dir+'/daybreak.mp4', Buffer.from(await p.evaluate(()=>data.film),'base64'))
await p.addStyleTag({content:'*{animation:none!important;transition:none!important}header .right,.hero .buttons,footer .right button{display:none!important}body{font-family:Lato,Arial,sans-serif}'})
let details=[]
for(let n=0;n<23;n++){
 details.push(await p.evaluate(i=>{show(i,false);const s=pages[i];return [s.id,book.clientHeight,book.scrollHeight,s.getBoundingClientRect().height,s.dataset.name,s.innerText,[...s.querySelectorAll("input,button,select")].map(b=>[b.id||b.parentNode.id,b.dataset.i,b.innerText.slice(0,20)])]},n))
 await p.screenshot({path:dir+'/test/'+String(n).padStart(2,'0')+'.png'})
}
fs.writeFileSync(save+'inspect.json',JSON.stringify(details))
await browser.close()
