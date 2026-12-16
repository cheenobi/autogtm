import json,base64,os,html,shutil,sys,hashlib,zipfile,re
from pathlib import Path
d=Path.cwd()
src=Path(sys.argv[1])
def read(f): return json.loads(f.read_text())
def enc(s):return html.escape(str(s))
def inline(f):return 'data:image/jpeg;base64,'+base64.b64encode(f.read_bytes()).decode()
ev=src/'evidence'
proof=src/'validated'
search={x['id']:x for x in read(ev/'sites.json')}
missions=read(proof/'missions.json')
man=read(d/'manifest.json')['entries']
assert len(man)==42
assert len(missions)==len(search)==17
assert all(m['passed'] and m['persisted'] and m['reset'] and search[m['id']]['passed'] and search[m['id']]['reset'] for m in missions)
assert sum(bool(m.get('provider')) for m in missions)==4
assert len(set(m['id'] for m in missions))==17
page='''<!doctype html><html lang=en><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>AutoGTM • Shared website review</title>
<style>
*{box-sizing:border-box}body{font:17px/1.5 system-ui,sans-serif;color:#1b1a21;background:#f8f8fa;margin:0}header{background:#19191f;color:white;padding:36px 0 60px}header p{color:#cbcad6;max-width:705px;font-size:19px}main,header>div{max-width:1210px;margin:auto;padding:0 4%}nav,.spread{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px}nav{margin-bottom:50px}a{color:#4735c4;text-underline-offset:4px}header a{color:#dedaff}h1,h2,h3,p{margin:0 0 14px;letter-spacing:-.019em}h1,h2{font-weight:570;line-height:1.1;letter-spacing:-.05em}h1{font-size:clamp(46px,6vw,86px);max-width:940px}h1 i{color:#bab6ff;font-weight:450}h2{font-size:clamp(30px,4vw,50px)}h3{font-size:23px;line-height:1.2}small,.mini{font:12px/1.5 ui-monospace,monospace;letter-spacing:.05em;text-transform:uppercase}.mini{margin-bottom:14px;color:#5749c4}header .mini{color:#ffca34}section{padding:47px 0;border-bottom:1px solid #d6d6db}.stats,.grid{display:grid;gap:18px;grid-template-columns:repeat(3,1fr);margin-top:24px}.stats div{border-top:1px solid #53525e;color:#c5c4ce;padding-top:10px}.stats b{font-size:44px;font-weight:520;display:block;color:white}p.ex{max-width:785px;color:#555563}.grid{grid-template-columns:1fr 1fr}article,.note{border:1px solid #dedde6;border-radius:12px;padding:20px;background:white;min-width:0}.note{background:#f0effe;padding:22px 26px;margin-top:24px;color:#373568}.ok{color:#126a4f;font-weight:620}.warn{color:#985100}table{border-collapse:collapse;text-align:left;width:100%;font-size:15px}th,td{border-bottom:1px solid #dddde5;padding:12px 12px 12px 0;vertical-align:top}td:first-child{font-weight:590}td:last-child{padding-right:0}th{font-size:13px;color:#535062}tr:last-child td{border:0}.scroll{overflow:auto}code{font-size:.88em;overflow-wrap:anywhere}img{width:100%;display:block;border:1px solid #e3e3ec;border-radius:6px}figure{margin:15px 0 10px}figcaption{color:#585769;font-size:14px;margin-top:5px}.steps{font-size:14px;color:#4d4b60}.result{font-weight:580}.tag{font-size:13px;font-weight:540;color:#15634f}summary,button,select,input{font:inherit;cursor:pointer}summary{font-size:15px;color:#4934c6;font-weight:570}button,select,input{background:white;color:inherit;border:1px solid #c8c7d1;border-radius:7px;padding:8px 13px;font-size:15px;max-width:100%}.shot{display:block;padding:0;background:transparent;border:0;cursor:zoom-in;width:100%}button:hover,select:hover{border-color:#4934c6}button:focus-visible,input:focus-visible,select:focus-visible,summary:focus-visible{outline:3px solid #5c4ef0}dialog{padding:14px;border:0;border-radius:14px;max-width:min(1450px,97vw);width:94vw}dialog::backdrop{background:#12121ce6}dialog img{max-height:82vh;object-fit:contain}dialog .spread{margin-bottom:10px}details{margin-top:12px}footer{padding:30px 0 50px;color:#575665;font-size:15px}.grid p{font-size:16px}strong{font-weight:650}a.go{font-size:14px}#find{width:260px}article:target{outline:3px solid #7d74d7}header a,nav strong{font-size:16px}#cards{align-items:start}.readback{font-size:14px;background:#edf8f3;padding:9px 11px;border-radius:5px;margin:12px 0;color:#155c44}#links a{display:inline-block;margin:3px 16px 3px 0}#links{margin:15px 0}article .spread{margin-bottom:9px}article h3{margin:0}@media(max-width:760px){.grid,.stats{grid-template-columns:1fr}.stats b{display:inline;margin-right:10px;font-size:27px}article{padding:15px}section{padding:33px 0}}@media print{.grid{display:block}article{break-inside:avoid}.shot{max-width:63%}header{color:black;background:white}header *{color:#30303b!important}select,input{display:none}}
</style>
<header><div><nav><strong>AutoGTM &nbsp; / &nbsp; Fixture audit</strong><a href="#websites">17 website tasks</a><a href="#manifest">42 service entries</a><a href="#run">Run locally</a></nav>
<div class="mini">December 14, 2026 &nbsp; / &nbsp; Local browser evidence</div><h1>Which actions reached <i>the shared sites?</i></h1>
<p>Chromium completed the assigned task on every website in the pinned Vibestack bundle. AutoGTM can still report success through its own campaign lab, so these results cover the shared sites directly.</p>
<div class=stats><div><b>17 / 17</b>Website tasks passed after reload</div><div><b>4</b>Changes checked through a separate API</div><div><b>3 / 42</b>Service entries with a verified public response</div></div></header><main>
<section><div class=mini>01 &nbsp; Findings</div><h2>Two routes through QA</h2>
<p class=ex>We checked what runs behind each command and where its evidence comes from. All 49 assets in the exported GTM archive matched the shared repository byte for byte. Their source alone cannot establish that a test exercised a website.</p>
<div class=scroll><table><thead><tr><th>Route</th><th>What runs</th><th>What the result establishes</th></tr></thead><tbody>
<tr><td>Direct site checks</td><td>Shared <code>startTwins</code> server, Chromium and the upstream task definitions.</td><td class=ok>All 17 tasks completed. Every run returned to guest state after reset. Craigslist stayed read-only.</td></tr>
<tr><td><code>qa:full</code></td><td>AutoGTM consumes the shared website archive and exercises a subset through its own browser driver.</td><td>Search, reset and handoff across the catalog. Deeper checks cover Instagram, X, YouTube, Gmail, TikTok and read-only Craigslist. This is a source review of that path.</td></tr>
<tr><td><code>qa:sites</code> and <code>qa:pack</code></td><td>AutoGTM’s campaign lab on the reviewed main revision. Its generic action forms include a response selector.</td><td class=warn>The 1,314 historical views describe campaign states. They do not establish interaction with the upstream websites.</td></tr>
<tr><td>Traffic replay</td><td>149 shared baseline cases, 68 shared failures and 33 first-party assistant or analytics cases.</td><td>250 controlled exchanges. Several service names share one endpoint. This cannot establish parity with 250 live behaviors.</td></tr>
</tbody></table></div>
<div class=note><strong>What still needs changing</strong><br>Require a receipt that can be retrieved from the shared service before counting a like, save or RSVP. Verify conversions outside the campaign ledger. Send ad tests to the provider-specific emulators and compare the resulting state. Today, the generic browser can calculate clicks from a fixed rate.</div>
<details><summary>Inspect the implementation findings</summary><div class=scroll><table><tr><th>Code on the reviewed revision</th><th>Finding</th></tr>'''
repo='https://github.com/eliza-research/autogtm/blob/672d199117f4f15adbef8e26edf827f263ba065a/'
for file,line,desc in [('lab.ts','171-L174','RSVP, Like and Save can return a local fixture receipt before a service call.'),('lab-launch.ts','113-L121','The rehearsal generates outcome evidence and repeats attribution to test deduplication.'),('lab-services.ts','167-L174','Ad actions route to a generic browser. The shared repo has dedicated Google, Meta, Reddit, TikTok and X ad services.'),('browser.ts','166','The rehearsal uses a response picker and generic action forms.'),('delivery.ts','227','Delivery can open the campaign rehearsal browser.')]:
 page+='<tr><td><a href="'+repo+'packages/engine/src/'+file+'#L'+line+'">'+file+' · '+line.replace('-L','–')+'</a></td><td>'+desc+'</td></tr>'
page+='''</table></div><p>Four research suites substitute DNS and HTTPS responses. Eight other test files create local HTTP servers. Move provider responses into the shared service and retain first-party refusal and leakage checks. Four website tests can skip when the archive is missing outside full QA.</p>
<p>A separate checkout on <code>codex/autogtm-shared-sites</code> is moving the bundle and lab assets upstream and adding <code>qa:twins</code>. Its unmerged changes are excluded from these results. Moving the lab code alone leaves the generic action path in place.</p></details></section>
<section id=websites><div class=mini>02 &nbsp; Browser evidence</div><h2>Inside each simulation</h2>
<p class=ex>The first pass searched every site and checked the result. The second pass used the visible sign-in, challenge and task controls, then checked the shared task status and stored state after a reload. Both passes used fresh sessions. Browser requests outside the simulator were blocked.</p><p class=ex>All people, payments, posts and records shown here are simulated. These checks run the upstream sites directly, independent of the AutoGTM campaign runner. No action reached a live provider.</p>
<div class=spread><label>Show &nbsp;<select id=filter><option value=all>All websites</option><option value=read>With API readback</option><option value=receipt>With receipt</option><option value=research>Read-only research</option></select></label><span id=total class=steps aria-live=polite>17 websites</span></div><div id=links>'''
for m in missions: page+='<a href="#site-'+m['id']+'">'+enc(m['title'])+'</a>'
page+='</div><div class=grid id=cards>'
def picture(file,label):
 return '<figure><button type=button class=shot aria-label="Enlarge '+enc(label)+'"><img loading=lazy width=1280 height=720 style="height:auto" alt="'+enc(label)+'" src="'+inline(file)+'"></button><figcaption>'+enc(label)+'</figcaption></figure>'
for m in missions:
 id=m['id'];a=search[id];title=enc(m['title'])
 kind='read' if m.get('provider') else 'receipt' if m.get('receipt') else 'research' if id=='craigslist' else 'task'
 page+=f'<article id="site-{id}" data-kind="{kind}"><div class=spread><h3>{title}</h3><span class=tag>✓ Reloaded &amp; reset</span></div><p>{enc(m["action"])}</p>'
 page+=picture(proof/m['image'],m['title']+' · After reload')
 page+='<div class=result>'+enc(m['result'])+'</div>'
 if 'provider' in m:page+='<div class=readback>✓ API readback<br><code>'+enc(m["provider"]["path"])+'</code></div>'
 page+='<details><summary>Inspect the steps and screenshots</summary><p class=steps>'+enc(' → '.join(step['name'] for step in m['steps']))+'</p>'
 page+=picture(ev/a['image'],m['title']+' · Starting view')+picture(ev/a['resultImage'],a['action']+' · '+a['result'])
 for k in ['playingImage','reviewImage']:
  if m.get(k): page+=picture(proof/m[k],m['title']+' · '+('Before confirmation' if k=='reviewImage' else 'Playing'))
 if m.get('provider'):page+='<p class=steps>'+enc(' · '.join(str(v) for k,v in m['provider'].items() if k!='path'))+'</p>'
 page+='<a class=go href="http://localhost:47860/sites/'+id+'/?run=review" rel=noreferrer target=_blank>Open local '+title+' simulation ↗</a></details></article>'
page+='''</div></section>
<section id=manifest><div class=mini>03 &nbsp; Service inventory</div><h2>How much matches a live API?</h2>
<p class=ex>AutoGTM lists 42 entries and 11 start commands. Only the anonymous job board reads for Ashby, Greenhouse and Lever have verified public response shapes. The other 39 need evidence. A passing local browser task says nothing about a live API’s current response.</p>
<p class=ex>26 entries point to <code>MARKETING_BASE_URL</code>. A route can share the same emulator with many others. The table mirrors the source manifest, including its limits.</p><div class=spread><input id=find type=search placeholder="Search services or routes" aria-label="Filter service inventory"><span class=steps id=count>42 entries</span></div>
<div class=scroll><table id=services><thead><tr><th>Entry</th><th>Route</th><th>Public evidence</th><th>Scope in AutoGTM</th></tr></thead><tbody>'''
for it in man:
 verified=it.get('status')=='verified'
 page+='<tr><td>'+enc(it['service'])+'</td><td><code>'+enc(it.get('baseUrlEnv','—'))+'</code></td><td class='+('ok>One GET' if verified else 'warn>Unverified')+'</td><td>'+enc(it.get('notes',''))+'</td></tr>'
page+='''</tbody></table></div></section>
<section id=run><div class=mini>04 &nbsp; Reproduce</div><h2>Open the shared websites</h2>
<p>Use the <a href="http://localhost:47860/">running local directory</a> or unpack the companion QA archive, then run <code>node serve.mjs</code> with Node 26 and tar. Open the loopback address it prints. This runs the upstream bundle and checks the entire archive digest before extraction. It has no campaign lab fallback.</p>
<p class=ex>The checks in the archive were run from AutoGTM using Playwright and Chromium with the verified archive under <code>.cache/qa-twins/</code>. The included JSON stores the task outcomes, steps and API evidence. The shared simulator has its own site catalog and synthetic data. It does not reproduce every production feature.</p>
<p>Presentation and reviewed routes • <a href="https://github.com/eliza-research/autogtm/tree/672d199117f4f15adbef8e26edf827f263ba065a">AutoGTM 672d199</a><br>Browser runner • <a href="https://github.com/eliza-research/autogtm/tree/f8d14a4">AutoGTM f8d14a4</a> with the same website loader and pin<br>Website source • <a href="https://github.com/lalalune/vibestack-emulators/tree/bebfcd22ecdc03cfbbb797e0c94035407989ef13">vibestack-emulators bebfcd2</a><br>GTM service export • <a href="https://github.com/lalalune/vibestack-emulators/tree/4be68a8d255f97313ff1c818cf19bd43c82f70e7/emulators/gtm">4be68a8</a> · 49 files checked<br>Website archive SHA-256<br><code>84614963fe800de000524a97b4a42fe2797619e8cd14a387afb731913d8b3600</code></p></section>
<footer>AutoGTM • Offline fixture review &nbsp; · &nbsp; <a href="#">Back to top</a></footer></main>
<dialog><div class=spread><strong id=caption></strong><button type=button id=close>Close</button></div><img id=zoom alt=""></dialog>
<script>
const by=id=>document.getElementById(id),dlg=document.querySelector('dialog')
document.querySelectorAll('.shot').forEach(b=>b.onclick=()=>{let i=b.firstChild;by('zoom').src=i.src;by('zoom').alt=i.alt;by('caption').textContent=i.alt;dlg.showModal()})
by('close').onclick=()=>dlg.close()
by('filter').onchange=e=>{let n=0;document.querySelectorAll('article').forEach(a=>{a.hidden=e.target.value!=='all'&&a.dataset.kind!==e.target.value;document.querySelector('a[href="#'+a.id+'"]').hidden=a.hidden;if(!a.hidden)n++});by('total').textContent=n+' website'+(n===1?'':'s')}
by('find').oninput=e=>{let n=0;document.querySelectorAll('#services tbody tr').forEach(r=>{r.hidden=!r.textContent.toLowerCase().includes(e.target.value.trim().toLowerCase());if(!r.hidden)n++});by('count').textContent=n+(n===1?' entry':' entries')}
</script></html>'''
page=page.replace('*{box-sizing:border-box}','*{box-sizing:border-box}[hidden]{display:none!important}')
path=d/'Shared-websites.html'
path.write_text(page)
assert hashlib.sha256((src/'vibestack-websites.tar.gz').read_bytes()).hexdigest()=='84614963fe800de000524a97b4a42fe2797619e8cd14a387afb731913d8b3600'
with zipfile.ZipFile(d/'AutoGTM-shared-QA.zip','w',zipfile.ZIP_DEFLATED) as z:
 for f in [path,src/'serve.mjs',src/'vibestack-websites.tar.gz',src/'check-missions.mjs',src/'check-sites.mjs',proof/'missions.json',ev/'sites.json',d/'manifest.json']:
  z.write(f,'AutoGTM-shared-QA/'+f.name)
print('Wrote',len(page),'bytes;',page.count('data:image/jpeg'),'screenshots')

