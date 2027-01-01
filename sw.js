const C='player-v49',F=['./','index.html','manifest.webmanifest','icon.png','spell.js','arca-connect.js','arca-connect.css','arca-connect-parser.js','arca-connect-storage.js','arca-connect-transfer.js'];
const L=['pdf.worker.min.js','pdf.min.js'].map(f=>'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/'+f);
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(C).then(async c=>{await c.addAll(F.map(u=>new Request(u,{cache:'reload'})));await c.addAll(L).catch(()=>{})}))});
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n.startsWith('player-')&&n!==C).map(n=>caches.delete(n)))).then(()=>self.clients.claim())));
/* other sites (films, search) go straight to the network */
self.addEventListener('fetch',e=>{if(new URL(e.request.url).origin!==location.origin&&!L.includes(e.request.url))return;e.respondWith(caches.match(e.request,{ignoreSearch:true,ignoreVary:true}).then(r=>r||fetch(e.request).then(n=>{if(n.ok&&L.includes(e.request.url)){const k=n.clone();caches.open(C).then(c=>c.put(e.request,k))}return n})))});
