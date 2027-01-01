/* Kalistenik çevrimdışı (K234, 29.12.2026).
   SAYFA: yeni sürüm ancak bütün betikleri telefona inince gösterilir. Sayfa 4 sn'de gelmezse ya da betikler 6 sn'de inmezse eldeki sürüm açılır; indirme arkada sürer, bitince açık sayfaya haber gider ("Yeni sürüm hazır · Yenile").
   BETİK: <ad>.<10 hane>.js, adı içeriğe bağlı, önce depodan. index.html'de adı geçen HER betik beklenir (bir de olur iki de).
   Değişmeyen dosyalar (ses, foto, küçük resim, kamera modeli, yazı tipi): önce depodan. Sayfada adı geçen yazı tipleri (yazi/*.woff2) sayfayla birlikte iner; inmezse sayfa yine açılır */
const D='kal-v1',S='kal-sabit-v1',KOK='/kalistenik/',AP=/^\/kalistenik\/[a-z][a-z0-9_-]*\.[0-9a-f]{10}\.js$/;
/* iş bitmeden uyutulmasın; olay kapandıysa sessizce sürer */const ek=(e,p)=>{p=p.catch(()=>{});try{e.waitUntil(p);}catch(x){}},gec=ms=>new Promise(z=>setTimeout(z,ms));
const bizim=t=>/<main id="?view/.test(t),betikler=t=>[...new Set(t.match(/\b[a-z][a-z0-9_-]*\.[0-9a-f]{10}\.js\b/g)||[])].map(x=>KOK+x),betikMi=x=>x.ok&&/javascript/.test(x.headers.get('content-type')||'');
/* eldeki sürüm: betikleri depoda tam olan son sayfa ('sayfa': önceki işçinin kaydı) */
async function eldeki(){const c=await caches.open(D),s=await caches.open(S);for(const k of ['tamam','sayfa']){const m=await c.match(k);if(!m)continue;const t=await m.clone().text();if(bizim(t)&&(await Promise.all(betikler(t).map(u=>s.match(u)))).every(Boolean))return m;}return null;}
/* betiği indir, sakla. Yarım inerse ya da betik değilse hata; telefonda yer yoksa false (sayfa yine ağdan açılır). Aynı betik iki kez indirilmez */
const IN=new Map();
function indir(u){let p=IN.get(u);if(p)return p;p=(async()=>{const s=await caches.open(S);if(await s.match(u))return true;let x=await fetch(u);if(!betikMi(x))x=await fetch(u,{cache:'reload'});if(!betikMi(x))throw new Error('betik yok');const b=await x.blob();
  try{await s.put(u,new Response(b,{headers:{'Content-Type':'text/javascript; charset=utf-8'}}));return true;}catch(y){return false;}})();IN.set(u,p);p.catch(()=>{}).then(()=>IN.delete(u));return p;}
/* sayfayı betikleriyle birlikte sakla. Bir önceki sürümün betikleri kalır (açık sekme isteyebilir), daha eskileri silinir */
async function sakla(x){const y=x.clone(),z=x.clone(),t=await x.text();if(!bizim(t))throw new Error('sayfa');YZ=yazilar(t).catch(()=>{});const b=betikler(t),o=await eldeki(),ot=o?await o.text():'',ob=betikler(ot);if((await Promise.all(b.map(indir))).includes(false))return;
  try{const c=await caches.open(D),s=await caches.open(S);/* değişen yoksa yeniden yazma */if(ot===t&&o.headers.get('last-modified')===y.headers.get('last-modified')&&await c.match('tamam'))return;await c.put('tamam',y);await c.put('sayfa',z);if(b.join()!==ob.join())for(const k of await s.keys()){const p=new URL(k.url).pathname;if(AP.test(p)&&!b.includes(p)&&!ob.includes(p))await s.delete(k);}}catch(e){}}
/* yazı tipleri: eksik olan iner; sayfanın açılmasını bekletmez (YZ: sürmekte olan iş) */
let YZ=Promise.resolve();
async function yazilar(t){const s=await caches.open(S);await Promise.all([...new Set(t.match(/\byazi\/[a-z0-9_-]+\.woff2\b/g)||[])].map(async a=>{const u=KOK+a;if(await s.match(u))return;const x=await fetch(u);if(x.ok)await s.put(u,x);}).map(p=>p.catch(()=>{})));}
async function haber(x){const lm=x.headers.get('last-modified');for(const c of await self.clients.matchAll({type:'window',includeUncontrolled:true}))c.postMessage({kal:'yeni',lm});}
/* no-cache: tarayıcının 10 dakikalık kopyası değil, sunucudaki sürüm (değişmediyse 304, inmez) */
const agdan=h=>fetch(new Request(h,{cache:'no-cache'}));
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil((async()=>{try{const o=await eldeki();if(o){await sakla(o);return;}const x=await agdan('./');if(x.ok)await sakla(x);}catch(x){}finally{await YZ;}})());});
self.addEventListener('activate',e=>{e.waitUntil((async()=>{for(const k of await caches.keys())if(k!==D&&k!==S)await caches.delete(k);await self.clients.claim();})());});
/* açık sayfa "yenisini hazırla" der, hazır olunca haber alır */
self.addEventListener('message',e=>{if(e.data==='kal-hazirla')ek(e,agdan('./').then(async x=>{if(!x.ok)return;const y=x.clone();await sakla(x);await haber(y);}));});
self.addEventListener('fetch',e=>{const r=e.request,u=new URL(r.url);if(r.method!=='GET')return;
 const ic=u.origin===location.origin&&u.pathname.startsWith(KOK);
 /* yalnız uygulamanın kendisi: gizlilik ve hesap silme sayfaları buraya girmez. ?ham: sayfanın ağdaki hali */
 if(ic&&/^\/kalistenik\/(index\.html)?$/.test(u.pathname)&&!u.searchParams.has('ham')){let geldi=0,eskiye=0;const ag=agdan(u.href.split('#')[0]),hz=ag.then(async x=>{geldi=1;if(!x.ok)throw new Error(x.status);const y=x.clone();await sakla(x.clone());return y;});
   ek(e,hz.then(async y=>{if(eskiye)await haber(y);await YZ;}));ag.catch(()=>{});
   e.respondWith((async()=>{const o=await eldeki().catch(()=>null);if(!o)return ag.then(x=>x.clone());const y=await Promise.race([hz.catch(()=>null),gec(1500).then(()=>geldi?gec(4500):0).then(()=>null)]);if(y)return y;eskiye=1;return o;})());return;}
 if(ic&&AP.test(u.pathname)){e.respondWith((async()=>{const s=await caches.open(S);if(IN.has(u.pathname))await IN.get(u.pathname).catch(()=>{});const m=await s.match(u.pathname);if(m)return m;let x=await fetch(r);if(!x.ok)x=await fetch(u.pathname,{cache:'reload'});if(betikMi(x))ek(e,s.put(u.pathname,x.clone()));return x;})());return;}
 if(ic&&/\/ses\//.test(u.pathname)){/* iPhone ses dosyasını parça parça ister (Range): saklanan dosyadan 206 verilir */e.respondWith((async()=>{const c=await caches.open(S);let m=await c.match(u.pathname);if(!m){m=await fetch(u.pathname);if(!m.ok)return m;await c.put(u.pathname,m.clone()).catch(()=>{});}
   const g=/bytes=(\d+)-(\d*)/.exec(r.headers.get('range')||'');if(!g)return m;const b=await m.arrayBuffer(),i=+g[1],j=g[2]?Math.min(+g[2],b.byteLength-1):b.byteLength-1;return new Response(b.slice(i,j+1),{status:206,headers:{'Content-Range':'bytes '+i+'-'+j+'/'+b.byteLength,'Content-Length':String(j-i+1),'Content-Type':'audio/mpeg','Accept-Ranges':'bytes'}});})());return;}
 if(ic&&/\/(foto|kucuk|kamera|yazi)\//.test(u.pathname)||/fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)){e.respondWith((async()=>{const c=await caches.open(S),m=await c.match(r);if(m)return m;const x=await fetch(r);if(x&&(x.ok||x.type==='opaque'))c.put(r,x.clone()).catch(()=>{});return x;})());}});
/*VERI-2512*/
