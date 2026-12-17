const $ = id => document.getElementById(id)
const pick=$('pick'),play=$('play'),seek=$('seek'),duration=$('duration'),vol=$('vol'),wet=$('wet'),tone=$('tone'),tvol=$('tvol'),tempo=$('tempo')
const RAIN='Nur Regen', VOICE_DELAY=3
const tracks=new Map()                 // Name -> Blob-URL einer eigenen Aufnahme
const kurs=()=>kurse.find(k=>k.name===pick.value)
const geladen=new Map()
async function blobUrl(f){              // Kursdatei erst beim Start laden, danach im Speicher behalten
 if(!geladen.has(f)){const a=await fetch(f);if(!a.ok)throw Error(f);geladen.set(f,URL.createObjectURL(await a.blob()))}
 return geladen.get(f)
}
async function voiceUrl(){const k=kurs();return k?blobUrl(k.datei):tracks.get(pick.value)||null}
let ctx,bus,rainGain,rainEq,toneGain,toneSoft,voiceGain,meter,rainNode
let active=false,version=0,offset=0,start=0,dragging=false
let bed=null,media=null,speaking=false,lineIndex=0,nextLineAt=0,utter=null,nextTone=0,side=-1,duck=0
const total=()=>+duration.value
const now=()=>Math.max(0,offset+(active?ctx.currentTime-start:0))
const curve=el=>(el.value/100)**2     // Regler fühlt sich so gleichmäßig an
const fmt=x=>[Math.floor(x/60),Math.floor(x%60)].map(n=>String(n).padStart(2,'0')).join(':')

/* ---------- Text und Sprechprobe ---------- */
let script=[],scriptLength=0
function buildScript(){
 let t=VOICE_DELAY;script=[]
 for(const part of hypnose)for(const [text,pause,only] of part.zeilen){
  if(only==='ton'&&!tone.value)continue
  const p=script.length/90,rate=.86-.12*p,talk=text.length/(14*rate)
  script.push({text,pause,rate,phase:part.phase,at:t});t+=talk+pause
 }
 scriptLength=t
}
const synth=window.speechSynthesis
const deVoices=()=>{
 const score=v=>(/felix/i.test(v.name)?4:0)+(/premium|enhanced|erweitert/i.test(v.name)?2:0)+(v.localService?1:0)
 return (synth?.getVoices()||[]).filter(v=>/^de/i.test(v.lang)).sort((a,b)=>score(b)-score(a))
}
const isTTS=()=>pick.value.startsWith('tts:')
function fillPick(wanted){
 const old=wanted??pick.value;pick.replaceChildren()
 for(const k of kurse)pick.add(new Option(k.name,k.name))
 for(const k of tracks.keys())pick.add(new Option(k,k))
 for(const v of deVoices())pick.add(new Option('Probe · '+v.name.replace(/\s*\(.*/,s=>/premium|enhanced|erweitert/i.test(s)?s:''),'tts:'+v.voiceURI))
 pick.add(new Option(RAIN,RAIN))
 if([...pick.options].some(o=>o.value===old))pick.value=old
 describe()
}
function speakLine(line){
 const v=version,u=new SpeechSynthesisUtterance(line.text);utter=u
 u.voice=deVoices().find(x=>'tts:'+x.voiceURI===pick.value)||null
 u.lang='de-DE';u.rate=line.rate;u.pitch=.88;u.volume=curve(vol)
 const done=()=>{if(v!==version||utter!==u)return;utter=null;speaking=false;nextLineAt=now()+line.pause;lineIndex++}
 u.onend=done;u.onerror=done;speaking=true;synth.speak(u)
}

/* ---------- Klänge ---------- */
const buffers=new Map()
// Eigene Klangdateien liegen nur in diesem Browser, nicht auf der Webseite
const STORE='sleemo-klaenge',keyOf=f=>new URL(f,location.href).href
const ownSound=f=>f.startsWith('blob:')||!('caches' in window)?Promise.resolve(null):caches.open(STORE).then(c=>c.match(keyOf(f))).catch(()=>null)
const categoryOf=n=>/bowl/i.test(n)?'Sound Bowls':/drum/i.test(n)?'Drums':/new.?classic|classics?.?2/i.test(n)?'New Classics':/classic/i.test(n)?'Classics':null
function decode(url){
 if(!buffers.has(url)){
  const job=ownSound(url).then(o=>o||fetch(url)).then(r=>{if(!r.ok)throw Error(url);return r.arrayBuffer()}).then(b=>ctx.decodeAudioData(b))
  job.catch(()=>buffers.delete(url));buffers.set(url,job)
 }
 return buffers.get(url)
}
async function loadTone(){
 if(!tone.value)return null
 const [cat,name]=tone.value.split('/'),{file,sounds}=soundLibrary[cat],[a,b]=sounds[name],buffer=await decode(file)
 // alle Klänge auf gleiche Lautheit bringen: lautestes 50-ms-Fenster, gemessen nach demselben Tiefpass wie beim Abspielen
 const sr=buffer.sampleRate,from=Math.floor(a/1000*sr),to=Math.min(buffer.length,Math.floor(b/1000*sr)),x=buffer.getChannelData(0),w=Math.floor(sr*.05)
 const k=1-Math.exp(-2*Math.PI*1800/sr);let lp=0,best=1e-6,sum=0
 for(let i=from,n=0;i<to;i++){lp+=k*(x[i]-lp);sum+=lp*lp;if(++n===w){best=Math.max(best,sum/w);sum=n=0}}
 return {key:tone.value,buffer,at:a/1000,len:(b-a)/1000,gain:Math.min(20,.16/Math.sqrt(best))}
}
let toneData=null
function hit(when,pan,out){
 const d=toneData,s=ctx.createBufferSource(),g=ctx.createGain(),p=ctx.createStereoPanner()
 s.buffer=d.buffer;p.pan.value=pan
 g.gain.setValueAtTime(0,when);g.gain.linearRampToValueAtTime(d.gain,when+.006)
 const tail=Math.min(.12,d.len/3);g.gain.setValueAtTime(d.gain,when+d.len-tail);g.gain.linearRampToValueAtTime(0,when+d.len)
 s.connect(g).connect(p).connect(out);s.start(when,d.at,d.len)
 s.onended=()=>{s.disconnect();g.disconnect();p.disconnect()}
}
function filter(type,f,q,gain=0){const n=ctx.createBiquadFilter();n.type=type;n.frequency.value=f;n.Q.value=q;n.gain.value=gain;return n}
async function wake(){ctx??=new AudioContext();await ctx.resume()}

/* ---------- Mischung ---------- */
// Der Wechselton begleitet nur den Einstieg: bis 25 % der Zeit voll, bis 50 % ausgeblendet. Er wird dabei langsamer.
const toneFade=t=>$('tlen').value==='voll'?Math.max(0,Math.min(1,(total()-t)/Math.min(180,total()/4))):Math.max(0,Math.min(1,(total()*.5-t)/(total()*.25)))
const toneGap=t=>+tempo.value*(1+Math.min(1,t/(total()*.5)))
const set=(p,v,tc)=>p.setTargetAtTime(v,ctx.currentTime,tc)
function voiceOn(){
 if(isTTS())return speaking
 if(!media||media.paused||media.ended)return false
 const d=new Float32Array(meter.fftSize);meter.getFloatTimeDomainData(d);return Math.sqrt(d.reduce((s,x)=>s+x*x,0)/d.length)>.006
}
function mix(){
 const t=now(),left=total()-t,end=Math.max(0,Math.min(1,left/Math.min(180,total()/4)))
 const withVoice=pick.value!==RAIN
 duck=voiceOn()?1:Math.max(0,duck-.02)                 // nach dem Sprechen ca. 5 s langsam zurück
 set(rainGain.gain,curve(wet)*end*Math.min(1,t/4+.02)*(1-.35*duck),.4)
 set(rainEq.gain,withVoice?-7:0,.4)
 set(toneGain.gain,curve(tvol)*toneFade(t)*(1-.3*duck),.3)
 set(voiceGain.gain,curve(vol)*Math.min(1,left/4),.1)
}
function tick(){
 if(!active)return
 const t=now()
 if(t>=total())return halt()
 if(toneData&&toneFade(t)>0)while(nextTone<ctx.currentTime+1.4){
  if(nextTone<ctx.currentTime)nextTone=ctx.currentTime+.05
  hit(nextTone,side*.8,toneGain);side*=-1;nextTone+=toneGap(t)
 }
 if(media&&media.paused&&!media.ended&&t>=VOICE_DELAY)media.play().catch(fail)
 if(bed&&bed.paused&&!bed.ended&&t>=VOICE_DELAY)bed.play().catch(fail)
 if(bed&&media&&!media.paused&&!bed.paused&&Math.abs(bed.currentTime-media.currentTime)>.25)bed.currentTime=media.currentTime  // Zug bleibt synchron zur Stimme
 if(media&&kurs())$('phase').textContent=media.ended?kurs().klangName:(kurs().phasen.findLast(p=>t-VOICE_DELAY>=p[0])||kurs().phasen[0])[1]
 if(isTTS()){
  if(!speaking&&lineIndex<script.length&&t>=nextLineAt)speakLine(script[lineIndex])
  if(lineIndex<script.length)$('phase').textContent=script[lineIndex].phase
 }
 mix();display()
}
setInterval(tick,90)

/* ---------- Start, Pause, Ende ---------- */
function display(){if(!dragging)seek.value=now();$('clock').textContent=fmt(dragging?+seek.value:now());$('end').textContent=fmt(total())}
function halt(pos=0){
 version++;active=false;offset=pos
 if(media){media.pause();media=null}
 if(bed){bed.pause();bed=null}
 utter=null;speaking=false;synth?.cancel()
 if(bus){const b=bus,r=rainNode;b.gain.setTargetAtTime(0,ctx.currentTime,.06);setTimeout(()=>{try{r?.stop()}catch{}b.disconnect()},400);bus=null}
 play.textContent=pos?'▶　Weiter':'▶　Starten';if(!pos)$('phase').textContent=kurs()?.art||(pick.value===RAIN?'Klang':'Hypnose');display()
}
function fail(){halt(offset);$('info').textContent='Audio konnte nicht geladen werden. Läuft die Seite über http://localhost oder GitHub Pages?'}
async function run(){
 const v=++version;play.textContent='Lädt …'
 try{
  await wake()
  const b=kurs()?.begleit   // Begleitklang, der zeitgleich zur Stimme läuft (z. B. der Zug)
  const [rain,td,url,burl]=await Promise.all([b?null:decode(kurs()?.klang||'rain.mp3'),loadTone().catch(()=>null),voiceUrl(),b?blobUrl(b):null])
  if(v!==version)return
  toneData=td;if(offset>=total())offset=0
  bus=ctx.createGain();bus.connect(ctx.destination)
  rainEq=filter('peaking',1900,.6);rainGain=ctx.createGain();rainGain.gain.value=0
  rainEq.connect(rainGain).connect(bus);rainNode=null
  if(rain){rainNode=ctx.createBufferSource();rainNode.buffer=rain;rainNode.loop=true;rainNode.connect(rainEq);rainNode.start(0,offset%rain.duration)}
  if(burl){bed=new Audio(burl);ctx.createMediaElementSource(bed).connect(rainEq);if(offset>VOICE_DELAY)bed.currentTime=offset-VOICE_DELAY}
  toneGain=ctx.createGain();toneGain.gain.value=0;toneSoft=filter('lowpass',1800,.5);toneGain.connect(toneSoft).connect(bus)
  voiceGain=ctx.createGain();voiceGain.gain.value=0;voiceGain.connect(bus);meter=ctx.createAnalyser();meter.fftSize=2048
  if(url){                               // wird gestreamt, nicht komplett entpackt
   media=new Audio(url);const s=ctx.createMediaElementSource(media);s.connect(voiceGain);s.connect(meter)
   if(offset>VOICE_DELAY)media.currentTime=offset-VOICE_DELAY
  }
  buildScript();lineIndex=script.findIndex(l=>l.at>=offset-.5);if(lineIndex<0)lineIndex=script.length
  nextLineAt=Math.max(VOICE_DELAY,offset+1);nextTone=ctx.currentTime+1.5;side=-1;duck=0
  start=ctx.currentTime;active=true;play.textContent='Ⅱ　Pause';tick()
 }catch(e){if(v===version)fail()}
}

/* ---------- Bedienung ---------- */
function atLeast(sec){                    // Gesamtdauer so wählen, dass die Stimme nicht abgeschnitten wird
 const o=[...duration.options].find(o=>+o.value>=sec)||duration.options[duration.options.length-1]
 if(total()<+o.value){duration.value=o.value;seek.max=total()}
}
function describe(){
 const k=pick.value,c=kurs();vol.disabled=k===RAIN
 $('title').textContent=c?c.titel:k===RAIN?'Regen am Fenster':isTTS()?'Leiser werden':'Eigene Aufnahme'
 $('wetName').textContent=c?.klangName||'Regen'
 $('phase').textContent=c?.art||(k===RAIN?'Klang':'Hypnose')
 $('bild').style.backgroundImage=`url(${c?.bild||'forest.jpg'})`;$('bild').firstElementChild.style.display=c&&!c.regen?'none':''
 if(c){duration.value=c.dauer;seek.max=total();$('info').textContent=c.info}
 else if(isTTS()){buildScript();atLeast(scriptLength+60)
  $('info').textContent=`Hörprobe von „Leiser werden“ mit einer Stimme deines Macs, etwa ${Math.round(scriptLength/60)} Minuten. Danach bleibt der Regen.`
 }else if(tracks.has(k)){
  $('info').textContent='Die Stimme begleitet dich einmal. Danach bleibt der Regen.'
  const a=new Audio(tracks.get(k));a.preload='metadata';a.onloadedmetadata=()=>{if(pick.value===k&&isFinite(a.duration)){atLeast(a.duration+60);display()}}
 }else $('info').textContent='Leiser Regen, der am Ende langsam ausklingt.'
 display();labels()
}
function labels(){
 for(const el of [vol,wet,tvol])el.nextElementSibling.textContent=el.value+' %'
 tempo.nextElementSibling.textContent=(+tempo.value).toFixed(1).replace('.',',')+' s'
 for(const r of document.querySelectorAll('.tone')){r.classList.toggle('off',!tone.value);r.querySelector('input,select').disabled=!tone.value}
}
const KEEP=[vol,wet,tone,tvol,tempo,$('tlen')]
function save(){try{localStorage.sleemo=JSON.stringify(Object.fromEntries(KEEP.map(e=>[e.id,e.value])))}catch{}}
tone.add(new Option('Aus',''))
function addTones(cat){const {sounds}=soundLibrary[cat],g=document.createElement('optgroup');g.label=cat;for(const n of Object.keys(sounds))g.append(new Option(n,cat+'/'+n));tone.append(g)}
addTones('Sleemo');tone.value='Sleemo/Holz weich'
try{const s=JSON.parse(localStorage.sleemo||'{}');for(const e of KEEP)if(s[e.id]!=null&&(e!==tone||!s.tone||[...tone.options].some(o=>o.value===s.tone)))e.value=s[e.id]}catch{}
const shown=new Set()
async function showOwn(){                 // eigene Klänge in der Auswahl anzeigen und die letzte Wahl wiederherstellen
 for(const cat of Object.keys(soundLibrary).slice(1)){
  if(shown.has(cat))continue
  const f=soundLibrary[cat].file,there=await ownSound(f)||await fetch(f,{method:'HEAD'}).then(r=>r.ok).catch(()=>false)
  if(there&&!shown.has(cat)){shown.add(cat);addTones(cat)}
 }
 let k;try{k=JSON.parse(localStorage.sleemo||'{}').tone}catch{}
 if(k&&!active&&[...tone.options].some(o=>o.value===k)){tone.value=k;labels()}
}
showOwn()
$('sounds').onclick=()=>$('soundFiles').click()
$('soundFiles').onchange=async e=>{
 const files=[...e.target.files];e.target.value='';if(!files.length)return
 const ok=[],bad=[]
 try{
  await wake();const c=await caches.open(STORE)
  for(const f of files){
   const cat=categoryOf(f.name);if(!cat){bad.push(f.name);continue}
   try{await ctx.decodeAudioData(await f.arrayBuffer())}catch{bad.push(f.name);continue}
   const u=soundLibrary[cat].file;await c.put(keyOf(u),new Response(f,{headers:{'Content-Type':'audio/mpeg'}}));buffers.delete(u);ok.push(cat)
  }
  navigator.storage?.persist?.().catch(()=>{});await showOwn()
  if(ok.includes('Drums')&&tone.value.startsWith('Sleemo/')&&!active){tone.value='Drums/Mokugyo 1';labels();save()}
  $('info').textContent=(ok.length?'Klänge geladen: '+ok.join(', ')+'. Sie bleiben nur in diesem Browser gespeichert. ':'')+(bad.length?'Nicht erkannt: '+bad.join(', '):'')
 }catch{$('info').textContent='Die Klänge konnten nicht gespeichert werden.'}
}
$('tlen').onchange=save
for(const e of [vol,wet,tvol,tempo])e.oninput=()=>{labels();save()}
tone.onchange=async()=>{
 const live=active,key=tone.value;labels();save();if(!live&&isTTS())buildScript()
 try{
  await wake();const d=await loadTone();if(key!==tone.value)return
  toneData=d
  if(d&&!active){const g=ctx.createGain();g.gain.value=curve(tvol);const f=filter('lowpass',1800,.5);g.connect(f).connect(ctx.destination);hit(ctx.currentTime+.05,-.8,g);hit(ctx.currentTime+.05+Math.max(.8,d.len),.8,g)}
 }catch{$('info').textContent='Dieser Klang fehlt im Ordner audio.'}
}
play.onclick=()=>active?halt(now()):run()
$('stopBtn').onclick=()=>halt()
pick.onchange=()=>{halt();describe()}
duration.onchange=()=>{halt();seek.max=total();display()}
seek.oninput=()=>{dragging=true;display()}
seek.onchange=()=>{const go=active,p=+seek.value;dragging=false;halt(p);if(go)run()}
$('import').onclick=()=>$('file').click()
$('file').onchange=e=>{const f=e.target.files[0];if(!f)return;halt();tracks.set(f.name,URL.createObjectURL(f));fillPick(f.name);e.target.value=''}
$('dim').onclick=()=>{$('dim').textContent=document.body.classList.toggle('dark')?'Normalmodus':'Nachtmodus'}
document.onkeydown=e=>{if(e.key==='Escape')halt();if(e.key===' '&&!/SELECT|BUTTON/.test(e.target.tagName)){e.preventDefault();play.click()}}

fillPick();if(synth)synth.onvoiceschanged=()=>{if(!active)fillPick()}

/* ---------- Regen im Bild ---------- */
const brush=document.querySelector('canvas').getContext('2d')
const drops=Array.from({length:95},()=>[Math.random()*700,Math.random()*640,1+Math.random()])
function draw(t){
 if(!document.body.classList.contains('dark')){
  brush.clearRect(0,0,600,588);brush.strokeStyle='#edfff52b'
  for(let [x,y,z] of drops){const h=(y+t*z*.14)%640-25;x-=h*.14;brush.beginPath();brush.moveTo(x,h);brush.lineTo(x-2*z,h+14*z);brush.stroke()}
 }
 requestAnimationFrame(draw)
}
if(!matchMedia('(prefers-reduced-motion: reduce)').matches)draw(0)

// Offline-Kopie: startet danach auch ohne Internet
if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{})
