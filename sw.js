const C='player-v42',F=['./','index.html','manifest.webmanifest','icon.png','spell.js','arca-ai.js'];
const L=['pdf.worker.min.js','pdf.min.js'].map(f=>'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/'+f);
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(C).then(async c=>{await c.addAll(F.map(u=>new Request(u,{cache:'reload'})));await c.addAll(L).catch(()=>{})}))});
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n.startsWith('player-')&&n!==C).map(n=>caches.delete(n)))).then(()=>self.clients.claim())));
/* the page gets the ARCA AI script added here, so index.html does not have to be uploaded again */
async function page(r){
 const h=await r.text();
 return new Response(h.includes('arca-ai.js')?h:h+'<script src="./arca-ai.js" defer></script>',{headers:{'Content-Type':'text/html; charset=utf-8'}});
}
self.addEventListener('fetch',e=>e.respondWith(caches.match(e.request,{ignoreSearch:true,ignoreVary:true}).then(r=>r||fetch(e.request).then(n=>{if(n.ok&&L.includes(e.request.url)){const k=n.clone();caches.open(C).then(c=>c.put(e.request,k))}return n})).then(r=>r.ok&&e.request.mode==='navigate'?page(r):r)));
