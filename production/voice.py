import os,sys,json,hashlib,glob
import numpy as np
from pathlib import Path
import soundfile as sf
from kokoro_onnx import Kokoro
d=Path(__file__).parent
t=Path(sys.argv[1])
v=t/'voice'
v.mkdir(exist_ok=True)
k=Kokoro(str(t/'kokoro-v1.0.onnx'),str(t/'voices-v1.0.bin'))
idx=0
total=0
for item in json.loads((d/'scenes.json').read_text()):
 for action,sub in item[1:]:
  idx+=1
  if not sub: continue
  text=sub.replace('AutoGTM','Auto G T M').replace('EffectCraft','Effect Craft').replace('ID,','I D,').replace('opt-outs','opt outs').replace('TikTok','Tick Tock').replace('Daybreak','Daybreak').replace('’',"'")
  key=hashlib.sha256(text.encode()).hexdigest()[:18]
  name=v/(key+'.wav')
  if not name.exists():
   samples,rate=k.create(text,voice='af_heart',speed=1.015,lang='en-us')
   assert rate==24000
   on=np.where(abs(samples)>.004)[0]
   samples=samples[max(0,on[0]-1600):on[-1]+3100]
   sf.write(name,samples,rate)
  dur=sf.info(name).duration
  total+=dur
  print(idx,item[0],round(dur,2),key,flush=True)
  if idx==1: (d/'sample.wav').write_bytes(name.read_bytes())
  (v/(str(idx)+'.key')).write_text(name.name)
print('Seconds of narration',total)
