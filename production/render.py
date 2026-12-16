from pathlib import Path
import json,re,subprocess as sp,sys,math,os,hashlib,textwrap
import numpy as np
import soundfile as sf
t=Path(sys.argv[1])
d=Path(__file__).parent
out=t/'segments'
out.mkdir(exist_ok=True)
sr=24000
fps=30
spf=sr//fps
rows=json.loads((d/'frames.json').read_text())
def stamp(sm):
 ms=round(sm*1000/sr); s,ms=divmod(ms,1000); m,s=divmod(s,60);h,m=divmod(m,60)
 return f'{h:02}:{m:02}:{s:02},{ms:03}'
def captionParts(line):
 words=line.split()
 parts=[]
 i=0
 while i<len(words):
  end=i+1
  while end<len(words) and len(' '.join(words[i:end+1]))<76:end+=1
  if end<len(words):
   opts=[]
   for j in range(i+1,end+1):
    part=' '.join(words[i:j])
    score=abs(len(part)-60)+(30 if len(' '.join(words[j:]))<15 else 0)
    if part[-1] in '.?!':score-=40
    if part[-1]==',':score-=15
    if words[j] in ('and','then','while','when','until','before','but','to','that','from','after','for','with','or','even','on','as','and','where','out'):score-=10
    opts.append((score,j))
   end=min(opts)[1]
  parts.append(' '.join(words[i:end]))
  i=end
 return parts
samples=[]
caps=[]
chapters=[]
transcript=[]
total=0
movieAt=None
sounds=[]
for i,r in enumerate(rows):
 n=r['n']; start=total
 new=i==0 or rows[i-1]['id']!=r['id']
 if new:
  chapters.append((total,r['name']))
  transcript.append('\n'+stamp(total).split(',')[0]+'  '+r['name']+'\n')
 r['new']=new
 if r['action']=='movie':
  movieAt=start
  transcript.append('[Daybreak · Eight-second captioned export]\n')
  size=sr*8
  samples.append(np.zeros(size,dtype=np.float32))
  total+=size
 else:
  src=t/'voice'/(t/'voice'/(str(n)+'.key')).read_text()
  a,rate=sf.read(src,dtype='float32')
  assert rate==sr
  dur=len(a)
  head=round(sr*(.72 if n==1 else .38 if new or r['action']=='outro' else .155))
  tail=round(sr*(1.72 if n==len(rows) else .36 if rows[i+1]['id']!=r['id'] else .205))
  frames=math.ceil((head+len(a)+tail)/spf)
  size=frames*spf
  a=a*np.float32(min(.122/max(.001,np.sqrt((a*a).mean())),.894/max(.001,np.abs(a).max())))
  samples.extend([np.zeros(head,np.float32),a,np.zeros(size-head-len(a),np.float32)])
  chunks=captionParts(r['sub'])
  transcript.append(r['sub']+'\n')
  w=[sum(1.4 if c in ',.?!' else 0.68 if c==' ' else 1 for c in cpt)+1.45*len(cpt.split()) for cpt in chunks]
  limit=start+head
  for j,chunk in enumerate(chunks):
   stop=start+head+round(dur*sum(w[:j+1])/sum(w))
   wrap=textwrap.wrap(chunk,width=40,break_long_words=False,break_on_hyphens=False)
   if len(wrap)>1:
    words=chunk.split()
    choices=[(' '.join(words[:k]),' '.join(words[k:])) for k in range(1,len(words))]
    wrap=min(choices,key=lambda c:abs(len(c[0])-len(c[1]))-(7 if c[0][-1] in ',.!?' else 0))
   caps.append(str(len(caps)+1)+'\n'+stamp(limit)+' --> '+stamp(stop-240)+'\n'+'\n'.join(wrap)+'\n')
   limit=stop
  total+=size
 r.update(start=start//spf,length=size//spf)
assert movieAt is not None and len(chapters)==23
mix=np.concatenate(samples)
def cue(start,length,level):
 offset=round(start)
 music=np.zeros(round(length*sr),np.float32)
 for beat,midi,volume in [(0,45,.46),(0,52,.31),(.09,59,.39),(.28,64,.55),(.88,68,.54),(1.52,71,.55),(2.55,49,.55),(2.58,56,.33),(2.7,64,.42),(3.05,68,.39),(3.7,73,.41),(4.97,42,.52),(4.98,49,.36),(5.01,57,.5),(5.26,64,.42),(5.9,68,.5),(6.4,69,.26),(6.52,73,.31)]:
  i=round(beat*sr)
  if i>=len(music):continue
  ts=np.arange(len(music)-i)/sr
  omega=2*np.pi*440*(2**((midi-69)/12))*ts
  tone=np.sin(omega+.27*np.sin(omega*2.008)*np.exp(-ts*4))+.18*np.sin(omega*2.001)+.082*np.sin(omega*3)
  envel=np.minimum(ts/.03,1)*np.exp(-ts*(.67 if midi<60 else 1.13))
  music[i:]+=(volume*tone*envel).astype(np.float32)
 music*=np.minimum((len(music)-np.arange(len(music)))/(sr*.72),1)
 mix[offset:offset+len(music)]+=music*level
cue(0,7.6,.049)
cue(movieAt,8,.134)
cue(len(mix)-8*sr,8,.052)
assert abs(mix).max()<1
sf.write(t/'track.wav',mix,sr)
(d/'AutoGTM.srt').write_text('\n'.join(caps)+'\n')
(d/'AutoGTM-transcript.txt').write_text('How AutoGTM works\nA narrated field guide · December 14, 2026\n'+''.join(transcript))
meta=';FFMETADATA1\ntitle=How AutoGTM works\nartist=AutoGTM\ncomment=Go-to-market field guide. Local examples, December 14 2026.\n'
for j,(when,title) in enumerate(chapters):
 end=chapters[j+1][0] if j+1<len(chapters) else total
 meta+=f'[CHAPTER]\nTIMEBASE=1/1000\nSTART={round(when/24)}\nEND={round(end/24)}\ntitle={title}\n'
(t/'chapters.txt').write_text(meta)
(d/'timeline.json').write_text(json.dumps(rows,indent=2))
print('runtime',stamp(total),'movie',stamp(movieAt),'captions',len(caps),'chapters',len(chapters),flush=True)
def run(*args):
 sp.run(['ffmpeg','-hide_banner','-loglevel','error','-nostdin','-y','-filter_complex_threads','2',*map(str,args)],check=True)
concat=''
cache=[]
for i,r in enumerate(rows):
 n=r['n']; length=r['length']
 png=t/'stills'/f'{n:02}.png'
 old=t/'stills'/f'{max(n-1,1):02}.png'
 movie=r['action']=='movie'
 hard=n==1 or rows[i-1]['action']=='movie'
 inputs=['-framerate',fps,'-i',png]
 if movie:
  inputs+=['-i',t/'daybreak.mp4']
  filt='[0:v]format=yuv420p,tpad=stop_mode=clone:stop=-1[bg];[1:v]scale=540:960:flags=lanczos,setsar=1[ad];[bg][ad]overlay=1180:60:repeatlast=1:format=yuv420[v]'
 elif hard or png.read_bytes()==old.read_bytes():
  filt='[0:v]format=yuv420p,tpad=stop_mode=clone:stop=-1[v]'
 else:
  inputs+=['-framerate',fps,'-i',old]
  fade=0.366667 if r['new'] or n==len(rows) else .133333
  filt='[1:v]format=yuv444p,tpad=stop_mode=clone:stop=16[prev];[0:v]format=yuv444p,tpad=stop_mode=clone:stop=16[curr];[prev][curr]xfade=transition=fade:duration='+str(fade)+':offset=0,format=yuv420p,tpad=stop_mode=clone:stop=-1[v]'
 key=hashlib.sha256(png.read_bytes()+old.read_bytes()+str(length).encode()+filt.encode()).hexdigest()[:16]
 f=out/(str(n)+'-'+key+'.mp4')
 tmp=out/'exporting.mp4'
 if not f.exists():
  run(*inputs,'-filter_complex',filt,'-map','[v]','-frames:v',length,'-threads','3','-c:v','libx264','-crf',16,'-preset','veryfast','-video_track_timescale',90000,'-pix_fmt','yuv420p','-an',tmp)
  tmp.rename(f)
 frames=int(sp.check_output(['ffprobe','-v','error','-select_streams','v:0','-show_entries','stream=nb_frames','-of','csv=p=0',f]))
 assert frames==length,(n,frames,length)
 concat+="file '"+str(f)+"'\nduration "+str(length/fps)+"\n"
 print('shot',n,length,round(f.stat().st_size/1024),'KB',flush=True)
(t/'list.txt').write_text(concat)
movie=d/'AutoGTM.mp4'
run('-f','concat','-safe','0','-i',t/'list.txt','-i',t/'track.wav','-i',d/'AutoGTM.srt','-f','ffmetadata','-i',t/'chapters.txt','-map','0:v','-map','1:a','-map','2:s','-map_metadata','3','-map_chapters','3','-c:v','copy','-c:a','aac','-b:a','128k','-ar','48000','-c:s','mov_text','-metadata:s:s:0','language=eng','-metadata:s:s:0','title=English','-metadata:s:a:0','language=eng','-movflags','+faststart',movie)
pr=json.loads(sp.check_output(['ffprobe','-v','error','-show_streams','-show_format','-show_chapters','-of','json',movie]))
(d/'probe.json').write_text(json.dumps(pr,indent=2))
assert len(pr['chapters'])==23
for stream in pr['streams']:
 print(stream['codec_name'],stream['duration'],stream.get('nb_frames'))
 if stream['codec_type'] in ['audio','video']:assert abs(float(stream['duration'])-total/sr)<.05
assert int(pr['streams'][0]['nb_frames'])==total/spf
run('-ss',movieAt/sr+3.5,'-i',movie,'-vf','scale=900:-2','-q:v','2','-frames:v',1,d/'export-sample.jpg')
run('-xerror','-threads',3,'-i',movie,'-map','0:v','-map','0:a','-f','null','-')
print('decoded successfully',movie.stat().st_size)
