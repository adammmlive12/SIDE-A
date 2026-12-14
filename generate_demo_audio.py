import numpy as np, wave, os, subprocess
from pathlib import Path
from scipy.signal import butter, sosfilt

SR=22050
ROOT = Path(__file__).resolve().parents[1]
OUT = str(ROOT / 'public' / 'audio')
os.makedirs(OUT,exist_ok=True)
rng=np.random.default_rng(42)

# Original, procedurally synthesized instrumental loops for the demo catalogue.
TRACKS=[
 ('kite-runner',96,[220,261.63,196,174.61],[0,3,7,10],0.7),
 ('glasshouse',112,[164.81,196,246.94,220],[0,5,7,3],0.5),
 ('last-tram',84,[146.83,174.61,220,196],[0,3,5,7],0.4),
 ('afterimage',72,[130.81,164.81,196,174.61],[0,2,5,3],0.9),
 ('soft-focus',90,[196,233.08,174.61,207.65],[0,3,7,5],0.6),
 ('blue-hour',118,[164.81,207.65,246.94,185],[0,4,7,2],0.35),
]

def env(n, a=0.01, d=0.12, sustain=0.65, r=0.2):
    t=np.arange(n)/SR
    out=np.ones(n)*sustain
    na=min(n,int(a*SR)); nd=min(max(0,n-na),int(d*SR)); nr=min(n,int(r*SR))
    if na: out[:na]=np.linspace(0,1,na,endpoint=False)
    if nd: out[na:na+nd]=np.linspace(1,sustain,nd,endpoint=False)
    if nr: out[-nr:]=np.linspace(sustain,0,nr)
    return out

def note(freq,dur,kind='sine',amp=.1, detune=0):
    n=int(dur*SR); t=np.arange(n)/SR
    if kind=='sine': x=np.sin(2*np.pi*freq*t)
    elif kind=='warm': x=.58*np.sin(2*np.pi*freq*t)+.25*np.sin(2*np.pi*freq*2*t)+.12*np.sin(2*np.pi*freq*3*t)
    elif kind=='pluck': x=.68*np.sin(2*np.pi*freq*t)+.2*np.sin(2*np.pi*freq*2*t)+.1*np.sin(2*np.pi*freq*3*t)
    else: x=np.sin(2*np.pi*freq*t)
    return x*env(n,a=.008,d=.16,sustain=.35,r=min(.35,dur*.45))*amp

def make_track(index, slug, bpm, roots, degrees, mood):
    beat=60/bpm; bars=8; duration=bars*4*beat
    n=int(duration*SR); mix=np.zeros(n,dtype=np.float64)
    # Slow evolving pad chords
    chord_types=[[0,3,7,10],[0,4,7,11],[0,3,7,9],[0,5,7,10]]
    for bar in range(bars):
        root=roots[bar%4]; chord=chord_types[(bar+index)%4]
        start=int(bar*4*beat*SR); dur=4*beat
        for j,semi in enumerate(chord):
            f=root*2**(semi/12)
            pad=note(f,dur,'warm',amp=.055/(1+j*.35))
            pad*=np.linspace(.35,1,len(pad))**.35
            end=min(n,start+len(pad)); mix[start:end]+=pad[:end-start]
    # Bass pulse
    for step in range(bars*4):
        bar=step//4; root=roots[bar%4]/2
        start=int(step*beat*SR); dur=beat*.76
        if start>=n: continue
        bass=note(root,dur,'sine',amp=.18)
        end=min(n,start+len(bass)); mix[start:end]+=bass[:end-start]
    # Soft kick + snare + hats
    for step in range(bars*4):
        start=int(step*beat*SR)
        if start<n:
            dur=min(.22,duration-step*beat)
            m=int(dur*SR); t=np.arange(m)/SR
            kick=np.sin(2*np.pi*(48+35*np.exp(-t*24))*t)*np.exp(-t*17)*.28
            end=min(n,start+m); mix[start:end]+=kick[:end-start]
        if step%4 in (1,3) and index not in (3,):
            st=int((step*beat+beat*.5)*SR)
            if st<n:
                m=min(int(.13*SR),n-st); noise=rng.normal(0,1,m)
                sos=butter(2,4500,fs=SR,btype='highpass',output='sos')
                sn=sosfilt(sos,noise)*np.exp(-np.arange(m)/SR*34)*.055
                mix[st:st+m]+=sn
    # off-beat hats
    for step in range(bars*8):
        st=int((step*beat/2)*SR)
        if st<n:
            m=min(int(.045*SR),n-st); noise=rng.normal(0,1,m)
            sos=butter(1,7000,fs=SR,btype='highpass',output='sos')
            hat=sosfilt(sos,noise)*np.exp(-np.arange(m)/SR*65)*(.018 if step%2==0 else .03)
            mix[st:st+m]+=hat
    # Sparse plucked melody in pentatonic notes
    scale=[0,3,5,7,10,12,15,17]
    for step in range(bars*2):
        if (step+index)%3==1: continue
        st=int((step*beat*2+beat*.18)*SR)
        if st>=n: continue
        sem=scale[(step*2+index*3)%len(scale)]
        f=roots[(step//2)%4]*2**(sem/12)*2
        dur=min(.48, (n-st)/SR)
        pl=note(f,dur,'pluck',amp=.07)
        end=min(n,st+len(pl)); mix[st:end]+=pl[:end-st]
    # light chorus / room movement, gentle fade at edges
    # stereo with subtle decorrelation and echo
    left=mix.copy(); right=mix.copy()
    delay=int(.013*SR)
    right[delay:]+=mix[:-delay]*.12
    echo=int(.19*SR)
    left[echo:]+=mix[:-echo]*.11
    peak=max(np.max(np.abs(left)),np.max(np.abs(right)),1e-9)
    left=left/peak*.72; right=right/peak*.72
    stereo=np.stack([left,right],axis=1)
    fade=int(.25*SR)
    stereo[:fade]*=np.linspace(0,1,fade)[:,None]
    stereo[-fade:]*=np.linspace(1,0,fade)[:,None]
    pcm=(np.clip(stereo,-1,1)*32767).astype('<i2')
    wav=os.path.join(OUT,slug+'.wav')
    with wave.open(wav,'wb') as wf:
        wf.setnchannels(2); wf.setsampwidth(2); wf.setframerate(SR); wf.writeframes(pcm.tobytes())
    mp3=os.path.join(OUT,slug+'.mp3')
    subprocess.run(['ffmpeg','-y','-loglevel','error','-i',wav,'-codec:a','libmp3lame','-b:a','128k',mp3],check=True)
    os.remove(wav)

for i,args in enumerate(TRACKS): make_track(i,*args)
print('Generated',len(TRACKS),'original demo tracks')
