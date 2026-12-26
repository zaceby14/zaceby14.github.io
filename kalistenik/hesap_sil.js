/* ===== HESAP SİL (Faz 6, puan_loca_spec.md E.1, E.4, E.8) =====
   Kendi başına modül. index.html'e dokunmaz; yalnız window.HesapSil verir.
   Firestore REST + Firebase Auth REST (loca.js ile aynı yol, aynı anahtarlar: kal-auth, kal-karakter).

   Kullanım:
     const r = await HesapSil.sil({uid});              // gerçek silme
     const p = await HesapSil.sil({uid, kuru:true});   // dry-run: yalnız okur, yazma/silme planını döner
   Seçenekler: uid (zorunlu değil; yoksa kal-karakter / kal-auth), idToken, kuru, yerel ('karakter' | 'hepsi' | false),
               fetch, storage, idb (test için), projectId, apiKey, ilerleme(fn).
   Dönüş: {ok, kuru, uid, adimlar:[{op, path, durum}], uyarilar:[], hata}

   Sıra (kurallar yüzünden önemli):
     1. kullanicilar/{uid} okunur (localar, eski).
     2. Her loca: kurucuysa ve başka üye varsa kuruculuk en eski üyeye (E.8);
        tek üyeyse engel/*, davetler/{aktifKod}, kendi satırı, en son localar/{l} silinir.
        Kurucu değilse yalnız localar/{l}/uyeler/{uid}.
     3. kullanicilar/{uid}/veri/* (durum, arsiv-…), gocler/{eski} (uid eşleşirse), kullanicilar/{uid}.
     4. Bulut adımlarında hata yoksa accounts:delete (anonim / bağlı hesap).
     5. Yerel veri (kal-karakter, kal-auth, kal-loca-*, karakterin state'i…).
   Bulutta bir adım düşerse hesap SİLİNMEZ (veriler sahipsiz kalmasın); tekrar denenebilir. */
(function(root){
  'use strict';
  const PROJE='kalistenik-kayit',ANAHTAR='AIzaSyClXgjeUd0p9_DcN41TMIRvKZlmCjKEwnI';

  /* Firestore değer çevirisi (yalnız okuma için gerekenler) */
  const fx=v=>!v?null:'stringValue' in v?v.stringValue:'integerValue' in v?+v.integerValue:'doubleValue' in v?+v.doubleValue
    :'booleanValue' in v?v.booleanValue:'nullValue' in v?null:'arrayValue' in v?(v.arrayValue.values||[]).map(fx)
    :'mapValue' in v?fo(v.mapValue.fields||{}):'timestampValue' in v?Date.parse(v.timestampValue):null;
  const fo=f=>{const o={};for(const k in f)o[k]=fx(f[k]);return o;};
  const doc=j=>Object.assign(fo(j.fields||{}),{_id:j.name.split('/').pop()});

  function jget(st,k){try{return JSON.parse(st.getItem(k)||'null');}catch(e){return null;}}

  async function tokenAl(o){
    if(o.idToken)return {idToken:o.idToken,uid:o.uid};
    const st=o.storage,f=o.fetch;let a=st?jget(st,'kal-auth'):null;
    if(a&&a.idToken&&(a.exp||0)>Date.now()+60e3)return a;
    if(a&&a.refreshToken){
      const r=await f('https://securetoken.googleapis.com/v1/token?key='+o.apiKey,{method:'POST',
        headers:{'Content-Type':'application/x-www-form-urlencoded'},body:'grant_type=refresh_token&refresh_token='+encodeURIComponent(a.refreshToken)});
      if(!r.ok)throw new Error('Oturum yenilenemedi ('+r.status+')');
      const j=await r.json();a={uid:j.user_id,idToken:j.id_token,refreshToken:j.refresh_token,exp:Date.now()+(+j.expires_in||3600)*1e3};
      try{st.setItem('kal-auth',JSON.stringify(a));}catch(e){}
      return a;}
    throw new Error('Bu cihazda oturum yok');
  }

  async function sil(opt){
    const o=Object.assign({kuru:false,yerel:'karakter',projectId:PROJE,apiKey:ANAHTAR},opt||{});
    o.fetch=o.fetch||(typeof fetch!=='undefined'?fetch.bind(root):null);
    o.storage=o.storage||(()=>{try{return root.localStorage;}catch(e){return null;}})();
    o.idb=o.idb||(()=>{try{return root.indexedDB;}catch(e){return null;}})();
    const PR='projects/'+o.projectId+'/databases/(default)/documents/',FS='https://firestore.googleapis.com/v1/'+PR;
    const out={ok:false,kuru:!!o.kuru,uid:null,adimlar:[],uyarilar:[],hata:null};
    const adim=(op,path,durum)=>{out.adimlar.push({op,path,durum});if(o.ilerleme)try{o.ilerleme(op,path,durum);}catch(e){}};
    let tok;
    try{
      const kar=o.storage?jget(o.storage,'kal-karakter'):null;
      tok=await tokenAl(o);
      const uid=o.uid||(kar&&kar.uid)||tok.uid;
      if(!uid)throw new Error('uid yok');
      if(tok.uid&&tok.uid!==uid)throw new Error('Oturum bu karaktere ait değil');
      out.uid=uid;

      const req=async(method,path,body,q)=>{let r;
        try{r=await o.fetch(FS+path+'?key='+o.apiKey+(q||''),{method,headers:{'Content-Type':'application/json',Authorization:'Bearer '+tok.idToken},body:body?JSON.stringify(body):undefined});}
        catch(e){const x=new Error('Çevrimdışı');x.st=0;throw x;}
        return r;};
      const get=async p=>{const r=await req('GET',p);if(r.status===404)return null;if(!r.ok){const x=new Error('okuma '+r.status);x.st=r.status;throw x;}return doc(await r.json());};
      const list=async p=>{const all=[];let t='';
        for(let i=0;i<50;i++){const r=await req('GET',p,null,'&pageSize=100'+(t?'&pageToken='+encodeURIComponent(t):''));
          if(r.status===404)break;if(!r.ok){const x=new Error('liste '+r.status);x.st=r.status;throw x;}
          const j=await r.json();(j.documents||[]).forEach(d=>all.push(doc(d)));if(!j.nextPageToken)break;t=j.nextPageToken;}
        return all;};
      let bulutHata=0;
      const yaz=async(op,p,fn)=>{if(o.kuru){adim(op,p,'plan');return true;}
        try{const r=await fn();if(r.ok||(op==='sil'&&r.status===404)){adim(op,p,'tamam');return true;}
          adim(op,p,'hata '+r.status);bulutHata++;return false;}
        catch(e){adim(op,p,'hata '+(e.st??e.message));bulutHata++;return false;}};
      const del=p=>yaz('sil',p,()=>req('DELETE',p));
      const patch=(p,fields,mask)=>yaz('güncelle',p,()=>req('PATCH',p,{fields},mask.map(m=>'&updateMask.fieldPaths='+encodeURIComponent(m)).join('')));

      /* 1. kullanıcı belgesi */
      const ku=await get('kullanicilar/'+uid);
      const localar=[...new Set([...(ku&&ku.localar||[]),...(kar&&kar.uid===uid&&kar.localar||[])])].filter(Boolean);
      const eski=(ku&&ku.eski)||(kar&&kar.uid===uid&&kar.eski)||null;

      /* 2. localar */
      for(const l of localar){
        let L=null;try{L=await get('localar/'+l);}catch(e){out.uyarilar.push('localar/'+l+' okunamadı ('+(e.st??e.message)+')');}
        if(L&&L.kurucu===uid){
          let uy=[];try{uy=await list('localar/'+l+'/uyeler');}catch(e){out.uyarilar.push('üyeler okunamadı: '+l);}
          const diger=uy.filter(u=>u._id!==uid).sort((a,b)=>(a.katilim||0)-(b.katilim||0));
          if(diger.length){
            await patch('localar/'+l,{kurucu:{stringValue:diger[0]._id}},['kurucu']);
            await del('localar/'+l+'/uyeler/'+uid);
          }else{
            let en=[];try{en=await list('localar/'+l+'/engel');}catch(e){out.uyarilar.push('engel okunamadı: '+l);}
            for(const e of en)await del('localar/'+l+'/engel/'+e._id);
            if(L.aktifKod)await del('davetler/'+L.aktifKod);
            await del('localar/'+l+'/uyeler/'+uid);
            await del('localar/'+l);   /* en son: davet/engel kuralları kurucu(l) için bu belgeye bakar */
          }
        }else{
          await del('localar/'+l+'/uyeler/'+uid);
        }
      }

      /* 3. kişisel belgeler */
      let veri=[];try{veri=await list('kullanicilar/'+uid+'/veri');}catch(e){out.uyarilar.push('veri listesi okunamadı');}
      const vIds=new Set(['durum',...veri.map(d=>d._id)]);
      for(const id of vIds)await del('kullanicilar/'+uid+'/veri/'+id);
      if(eski){let g=null;try{g=await get('gocler/'+eski);}catch(e){out.uyarilar.push('gocler/'+eski+' okunamadı');}
        if(g&&g.uid===uid){const n0=bulutHata;await del('gocler/'+eski);
          if(bulutHata>n0){bulutHata=n0;out.uyarilar.push('gocler/'+eski+' silinemedi: kural izni gerekli (ENTEGRASYON.md)');}}}
      /* kullanıcı belgesi loca listesini tutar: önceki adımlar düştüyse tekrar deneme için kalır */
      if(!bulutHata&&(ku||!o.kuru))await del('kullanicilar/'+uid);

      /* 4. kimlik */
      if(bulutHata){out.hata='Bazı bulut verileri silinemedi; hesap silinmedi. Tekrar dene.';return out;}
      if(o.kuru)adim('hesap','accounts:delete','plan');
      else{const r=await o.fetch('https://identitytoolkit.googleapis.com/v1/accounts:delete?key='+o.apiKey,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({idToken:tok.idToken})});
        if(!r.ok){let m='';try{m=((await r.json()).error||{}).message||'';}catch(e){}
          adim('hesap','accounts:delete','hata '+r.status+(m?' '+m:''));
          out.hata=/CREDENTIAL_TOO_OLD|TOKEN_EXPIRED/.test(m)?'Güvenlik için yeniden giriş yap, sonra tekrar sil.':'Hesap silinemedi ('+r.status+').';return out;}
        adim('hesap','accounts:delete','tamam');}

      /* 5. yerel */
      if(o.yerel)await yerelTemizle({storage:o.storage,idb:o.idb,mod:o.yerel,kuru:o.kuru,kar,adim});
      out.ok=true;return out;
    }catch(e){const m=String(e&&e.message||e);out.hata=/fetch|network|load failed|Çevrimdışı/i.test(m)?'İnternet yok. Bağlanınca yeniden dene.':/^(okuma|liste) /.test(m)?'Olmadı. Biraz sonra yeniden dene.':m;return out;}
  }

  /* 'karakter': yalnız bu karakterin anahtarları (aynı cihazdaki eski profiller kalır).
     'hepsi': kal-* ile başlayan her anahtar + IndexedDB 'kal-ses' (kendi ses kayıtları). */
  async function yerelTemizle({storage,idb,mod,kuru,kar,adim}){
    adim=adim||(()=>{});if(!storage)return [];
    const keys=[];for(let i=0;i<storage.length;i++){const k=storage.key(i);if(k)keys.push(k);}
    let sil;
    if(mod==='hepsi')sil=keys.filter(k=>k.startsWith('kal-'));
    else{const p=kar&&kar.eski?kar.eski:'kar';
      const tam=new Set(['kal-karakter','kal-auth','kal-loca-sec','kal-loca-onbellek','kal-loca-ozet','kal-loca-bilgi','kal-loca-davet','kal-loca-haber','kal-loca-bek','kal-oturum-kapali','kal-state-v4-'+p,/*LOCA-2512*/'kal-run-'+p,'kal-wz-'+p,'kal-ayak-'+p,'kal-taban-'+p,'kal-yedek-'+p,'kal-bozuk-'+p,'kal-lb-sec-'+p,'kal-koc-son-'+p]);
      sil=keys.filter(k=>tam.has(k));
      const prof=storage.getItem('kal-profil');if(prof===p)sil.push('kal-profil');}
    for(const k of sil){if(!kuru)try{storage.removeItem(k);}catch(e){}adim('yerel',k,kuru?'plan':'tamam');}
    if(mod==='hepsi'&&idb){if(!kuru)try{idb.deleteDatabase('kal-ses');}catch(e){}adim('yerel','indexedDB:kal-ses',kuru?'plan':'tamam');}
    return sil;
  }

  root.HesapSil={sil,yerelTemizle,_surum:1};
})(typeof window!=='undefined'?window:globalThis);
/*VERI-2512*/
