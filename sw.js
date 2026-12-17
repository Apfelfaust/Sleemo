// Immer zuerst die neueste Version holen, ohne Verbindung die gespeicherte nehmen.
const CACHE='sleemo',FILES=['./','index.html','app.js','sounds.js','hypnose.js','kurse.js','raum.jpg','wald.mp3','loslassen.mp3','manifest.json','icon.png','forest.jpg','rain.mp3','felix.mp3','audio/sleemo.mp3','zug.jpg','fensterplatz.mp3','zug.mp3']
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>Promise.all(FILES.map(f=>c.add(new Request(f,{cache:'no-cache'})).catch(()=>{})))).then(()=>self.skipWaiting())))
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()))
self.addEventListener('fetch',e=>{
 const q=e.request
 if(q.method!=='GET'||new URL(q.url).origin!==location.origin)return
 e.respondWith((async()=>{
  const c=await caches.open(CACHE)
  try{
   const r=await fetch(q.url,{cache:'no-cache'})
   if(r.status===200)e.waitUntil(c.put(q.url,r.clone()).catch(()=>{}))
   return r.status>=500?(await c.match(q.url))||r:r
  }catch(err){const m=await c.match(q.url,{ignoreSearch:true});if(m)return m;throw err}
 })())
})
