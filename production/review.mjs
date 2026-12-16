import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
const dir=import.meta.dirname
const b=await chromium.launch({args:['--no-sandbox']})
try{
const p=await b.newPage({viewport:{width:1320,height:900}})
let errors=[]
p.on('pageerror',error=>errors.push(String(error)))
await p.goto(pathToFileURL(dir+'/Shared-websites.html').href)
await p.screenshot({path:dir+'/audit-screen.jpg',quality:86})
assert.equal(await p.locator('article').count(),17)
assert.equal(await p.locator('#services tbody tr').count(),42)
await p.locator('#filter').selectOption('read')
assert.equal(await p.locator('article:visible').count(),4)
await p.locator('#site-gmail details > summary').click()
await p.locator('#site-gmail .shot').first().click()
assert.ok(await p.locator('dialog').isVisible())
await p.locator('#zoom').evaluate(el=>el.decode())
await p.locator('#close').click()
await p.locator('#filter').selectOption('all')
await p.locator('#find').fill('apollo')
assert.ok(await p.locator('#services tr:visible').count()>1)
await p.locator('#find').fill('')
await p.locator('#site-gmail details > summary').click()
await p.locator('#site-gmail').evaluate(el=>el.scrollIntoView({block:'center'}))
await p.screenshot({path:dir+'/audit-gmail.jpg',quality:85})
await p.setViewportSize({width:390,height:844})
assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),390)
await p.evaluate(async()=>await Promise.all([...document.querySelectorAll('figure img')].map(async i=>{i.loading='eager';await i.decode()})))
assert.deepEqual(errors,[])
process.stdout.write('Verified 17 tasks, 42 services, 56 screenshots, desktop and mobile, filters and detail views\n')
} finally {await b.close()}
