/* Kalistenik çevrimdışı: sayfa önce ağdan (4 sn içinde gelmezse saklanan sürüm), değişmeyen dosyalar (ses, foto, küçük resim, kamera modeli) önce depodan */
const D='kal-v1',S='kal-sabit-v1';
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil((async()=>{try{const c=await caches.open(D);if(!await c.match('sayfa')){const x=await fetch('./',{cache:'no-cache'});if(x&&x.ok)await c.put('sayfa',x);}}catch(x){}})());});
self.addEventListener('activate',e=>{e.waitUntil((async()=>{for(const k of await caches.keys())if(k!==D&&k!==S)await caches.delete(k);await self.clients.claim();})());});
self.addEventListener('fetch',e=>{const r=e.request,u=new URL(r.url);if(r.method!=='GET')return;
 const ic=u.origin===location.origin&&u.pathname.startsWith('/kalistenik/');
 if(ic&&(r.mode==='navigate'||/\/kalistenik\/(index\.html)?$/.test(u.pathname))){e.respondWith((async()=>{const c=await caches.open(D),kay=c.match('sayfa');/* no-cache: tarayıcının 10 dakikalık kopyası değil, sunucudaki sürüm (değişmediyse 304, inmez) */const ag=fetch(new Request(u.href.split('#')[0],{cache:'no-cache'})).then(async x=>{if(x&&x.ok)c.put('sayfa',x.clone()).catch(()=>{});else if(x&&x.status>=400){const y=await kay;if(y)return y;}return x;});
   const eski=await kay;if(!eski)return ag;return Promise.race([ag.catch(()=>eski),new Promise(z=>setTimeout(()=>z(eski),4000))]);})());return;}
 if(ic&&/\/ses\//.test(u.pathname)){/* iPhone ses dosyasını parça parça ister (Range): saklanan dosyadan 206 verilir */e.respondWith((async()=>{const c=await caches.open(S);let m=await c.match(u.pathname);if(!m){m=await fetch(u.pathname);if(!m.ok)return m;await c.put(u.pathname,m.clone()).catch(()=>{});}
   const g=/bytes=(\d+)-(\d*)/.exec(r.headers.get('range')||'');if(!g)return m;const b=await m.arrayBuffer(),i=+g[1],j=g[2]?Math.min(+g[2],b.byteLength-1):b.byteLength-1;return new Response(b.slice(i,j+1),{status:206,headers:{'Content-Range':'bytes '+i+'-'+j+'/'+b.byteLength,'Content-Length':String(j-i+1),'Content-Type':'audio/mpeg','Accept-Ranges':'bytes'}});})());return;}
 if(ic&&/\/(foto|kucuk|kamera)\//.test(u.pathname)||/fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)){e.respondWith((async()=>{const c=await caches.open(S),m=await c.match(r);if(m)return m;const x=await fetch(r);if(x&&(x.ok||x.type==='opaque'))c.put(r,x.clone()).catch(()=>{});return x;})());}});
/*VERI-2512*/
