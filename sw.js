/* Cache only files in this app directory. Never intercept the phone camera or radio streams. */
const base=self.registration.scope;
const prefix='nc-audio:'+base+':', cacheName=prefix+'1.3.1';
const files=['./','index.html','manifest.webmanifest','style.css','app.js','core.js','library.js','peaks.js','icons.js','peerjs.min.js','nc-wire.js','jsqr.js','nc-scanner.js',
  'assets/logo.png','assets/icon-180.png','assets/icon-192.png','assets/icon-512.png','assets/covers.webp',
  'assets/DMSans_400Regular.ttf','assets/DMSans_700Bold.ttf','assets/oil-blood-concrete.mp3','assets/no-clearance-dead-asphalt.mp3','assets/dead-pulse-no-clearance.mp3'];
const urls=files.map(x=>new URL(/\.(js|css)$/.test(x)||/^assets\/icon-/.test(x)?x+'?v=1.3.1':x,base).href);
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(cacheName);
  await cache.addAll(urls.map(url=>new Request(url,{cache:'reload'})));
  await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const key of await caches.keys())if(key.startsWith(prefix)&&key!==cacheName)await caches.delete(key);
  await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
  const req=event.request;
  if(req.method!=='GET'||!urls.includes(req.url))return;
  event.respondWith((async()=>{
    const cache=await caches.open(cacheName);
    const cached=await cache.match(req.url);
    if(!cached)return fetch(req);
    const range=req.headers.get('range');
    if(!range)return cached;
    const match=/^bytes=(\d*)-(\d*)$/.exec(range);
    if(!match||(!match[1]&&!match[2]))return fetch(req);
    const data=await cached.arrayBuffer(),n=data.byteLength;
    const from=match[1]?Number(match[1]):Math.max(0,n-Number(match[2]));
    const to=match[1]&&match[2]?Math.min(n-1,Number(match[2])):n-1;
    if(from>=n||to<from)return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+n}});
    return new Response(data.slice(from,to+1),{status:206,headers:{'Content-Range':'bytes '+from+'-'+to+'/'+n,
      'Accept-Ranges':'bytes','Content-Type':cached.headers.get('Content-Type')||'audio/mpeg','Content-Length':String(to-from+1)}});
  })());
});

