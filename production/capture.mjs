import {chromium} from 'playwright'
import fs from 'node:fs'
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
const t=process.argv[2],d='autogtm-film-tmp/'
const browser=await chromium.launch({args:['--no-sandbox']})
const p=await browser.newPage({viewport:{width:1440,height:810},deviceScaleFactor:4/3,reducedMotion:'reduce'})
await p.goto(pathToFileURL(resolve(d+"AutoGTM.html")).href)
await p.evaluate(()=>document.fonts.ready)
await p.addStyleTag({content:[
'*{animation:none!important;transition:none!important;outline:none!important}',
'header .right,.hero .buttons,footer .right button,#closeDialog,#downloadTarget{display:none!important}',
'header{justify-content:space-between}header:after{margin-left:auto;content:"GO-TO-MARKET     /     FIELD GUIDE";white-space:pre;font:12px var(--font-mono);letter-spacing:1.3px;opacity:.75}',
'body{--font-sans:Lato,Arial,sans-serif} .page:not(.night){--muted-foreground:#54535e;} .page .night{--muted-foreground:#d3d1dd}',
'footer .label{font-size:15px}#trialTable tr.movieOn td{background:#e7e6ff}#trialTable tr.movieOn td:first-child{box-shadow:inset 4px 0 #5547ec;padding-left:14px}',
'.adapterView{padding-block:10px} .adapterView .stack{gap:7px} .adapterView .check{padding-block:5px} dialog .heading{padding-block:14px}dialog{max-height:96dvh}',
'#weights .movieOn{background:#dfdfff}#overview .copy>h1{font-weight:600}',
'.film{position:fixed;inset:0;z-index:100;display:flex;background:#19191e;color:#f7f7f9;align-items:center;padding-left:114px}',
'.film h2{font:600 94px/1.01 Lato,sans-serif;letter-spacing:-.055em;margin:34px 0} .film em{color:#bcbaff} .film p{font-size:27px;line-height:1.42;color:#ceccd7;max-width:600px} .film small{font:15px var(--font-mono);letter-spacing:2px;color:#ffc737}',
'.film .screen{position:absolute;top:45px;left:885px;width:405px;height:720px;background:#17112e;box-shadow:0 15px 70px #0004}',
'.film .end{display:grid;grid-template-columns:1fr 1fr;width:100%;align-items:center;gap:2rem;padding-right:75px}.film figure{width:100%}.film figure svg{width:100%}.film .end h2{font-size:84px}.film .end p{font-size:25px;max-width:520px}',
'#validation .eyebrow{color:#8b4800}#overview .eyebrow{letter-spacing:1.4px}'
].join('\n')})
let records=[]
for(const [i,[id,...parts]] of JSON.parse(fs.readFileSync(d+'scenes.json')).entries()){
 const name=await p.evaluate(({i,id})=>{
  if(modal.open)modal.close()
  document.querySelector('.film')?.remove()
  show(i,false)
  if(pages[i].id!==id)throw Error(id)
  if(id==='validation')pages[i].querySelector('.eyebrow').textContent='December 14, 2026   /   Offline conversation'
  if(id==='rehearsal')pages[i].querySelector('.lead').textContent='Field Notes is a fictional audio walk looking for a venue partner. These results come from a local run in a separate database.'
  if(id==='audiences')pages[i].querySelector('.lead').textContent='Each audience gets its own hypothesis, channel mix, task queue and outcome. The campaigns share a product and a budget.'
  return pages[i].dataset.name
 },{i,id})
 for(const [action,sub] of parts){
  const n=records.length+1
  await p.evaluate(({action,id})=>{
   let [op,val]=action.split(':')
   if(op==='step')step(+val)
   else if(op==='phase')phase(val)
   else if(op==='channel')channel(val)
   else if(op==='intro'){const b=$('weights').querySelectorAll('input')[4];b.click();b.parentElement.classList.add('movieOn');if($('score').innerText!=='70 / 100')throw Error('score')}
   else if(op==='row')document.querySelectorAll('#trialTable tbody tr').forEach((r,j)=>r.classList.toggle('movieOn',j===+val))
   else if(op==='buy'||op==='proxyCount'){$(op).value=val;$(op).dispatchEvent(new Event('input',{bubbles:true}))}
   else if(op==='uncheck'){$('labContent').querySelector('input').click();if(!$('labResult').innerText.includes('Hold'))throw Error('not holding')}
   else if(op.startsWith('#')){let [sel,k]=op.split('/');document.querySelector(sel+(k?' [data-i="'+k+'"]':'')).click()}
   else if(op==='movie'||op==='outro'){
    let box=document.createElement('aside');box.className='night film'
    if(op==='movie')box.innerHTML='<div><small>FIELD NOTES   /   CREATIVE SAMPLE</small><h2>Daybreak<br><em>Audio walk</em></h2><p>Eight seconds &nbsp; · &nbsp; Portrait &nbsp; · &nbsp; 9 × 16</p></div><div class="screen"></div>'
    else {box.innerHTML='<div class="end"><div><small>AUTOGTM &nbsp; / &nbsp; THE FIRST PILOT</small><h2>What brings<br>them <em>back?</em></h2><p>Follow one team from its first calendar import to its second week of use.</p></div></div>';box.firstChild.append(document.querySelector('#overview figure').cloneNode(true))}
    document.body.append(box)
   }else if(op)throw Error(action)
   if(document.activeElement)document.activeElement.blur()
   book.scrollTop=0
  },{action,id})
  if(['#trialDashboard','#alphaDetail','#openDashboard'].includes(action))await p.frameLocator('iframe').locator('body').waitFor({state:'visible',timeout:6500})
  if(action==='#trialDashboard'||action==='#alphaDetail'){
   const fr=p.frames().find(f=>f.parentFrame())
   await fr.evaluate(sel=>{document.documentElement.style.scrollBehavior='auto';window.scrollTo(0,document.querySelector(sel).getBoundingClientRect().top+scrollY-73)},action==='#trialDashboard'?'#audiences':'#analytics')
  }
  await p.evaluate(n=>{
   const emphasis={23:'#apollo .night',36:'#creative .row:last-child',39:'#publishing tbody tr:nth-child(4),#publishing tbody tr:nth-child(5)',47:'#measurement .panel',48:'#measurement .panel',52:'#growth tbody tr:last-child',54:'#architecture .strip',56:'#validation .note',58:'#gaps tbody tr:last-child',60:'#plan li:nth-child(3)',62:'#pilot .grid>.stack:last-child .row:last-child'}
   const sel=emphasis[n]
   if(sel)for(const el of document.querySelectorAll(sel)){el.style.boxShadow='0 0 0 3px #6655eb';el.style.borderRadius='6px';if(!el.closest('.night'))el.style.backgroundColor='#eceaff'}
  },n)
  await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(null)))))
  const status=await p.evaluate(()=>[book.scrollHeight-book.clientHeight,modal.open?modal.scrollHeight-modal.clientHeight:0,modal.open?modal.innerText.slice(-220):''])
  let frame=t+'/stills/'+String(n).padStart(2,'0')+'.png'
  await p.screenshot({path:frame})
  records.push({name,id,n,action,sub,status})
  process.stdout.write(n+' '+id+' '+action+' '+status.slice(0,2).join('/')+'\n')
 }
}
fs.writeFileSync(d+'frames.json',JSON.stringify(records,null,2))
await browser.close()


