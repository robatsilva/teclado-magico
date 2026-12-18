// Mede estrategias de deteccao nas cenas. Uso: node mede.cjs [limite]
const { chromium } = require('playwright-core'); const fs=require('fs'),http=require('http'),path=require('path');
const APP=path.join(__dirname,'../..');
const srv=http.createServer((q,r)=>{const u=decodeURIComponent(q.url.split('?')[0]);let f=null;
  if(/^\/(vendor|models)\/[\w./-]+$/.test(u)&&!u.includes('..'))f=path.join(APP,u); else if(/^\/(cenas|img)\/[\w.-]+$/.test(u))f=path.join(__dirname,u); else if(u==='/')return r.end('<!doctype html><title>m</title>');
  if(!f||!fs.existsSync(f)){r.writeHead(404);return r.end()} r.writeHead(200,{'content-type':u.endsWith('.mjs')||u.endsWith('.js')?'text/javascript':u.endsWith('.wasm')?'application/wasm':'application/octet-stream'});fs.createReadStream(f).pipe(r)}).listen(8011);
(async()=>{
 const meta=JSON.parse(fs.readFileSync(path.join(__dirname,'cenas/meta.json'))).slice(0,+process.argv[2]||1e9);
 const b=await chromium.launch({channel:'chrome',headless:true,args:['--use-angle=d3d11','--enable-gpu','--ignore-gpu-blocklist']});
 const p=await b.newPage(); p.on('pageerror',e=>console.log('ERRO',e.message)); await p.goto('http://localhost:8011/');
 await p.evaluate(async()=>{
  const {FilesetResolver,HandLandmarker}=await import('/vendor/mediapipe/vision_bundle.mjs'); const v=await FilesetResolver.forVisionTasks('/vendor/mediapipe/wasm');
  const mk=(c,n=2)=>HandLandmarker.createFromOptions(v,{baseOptions:{modelAssetPath:'/models/hand_landmarker.task',delegate:'GPU'},runningMode:'IMAGE',numHands:n,minHandDetectionConfidence:c,minHandPresenceConfidence:c,minTrackingConfidence:c});
  const L={.5:await mk(.5),.3:await mk(.3),.15:await mk(.15)};
  const carrega=async u=>{const i=new Image();i.src=u;await i.decode();return i};
  const cv=document.createElement('canvas'),g=cv.getContext('2d',{willReadFrequently:true});
  // detecta num recorte [x,y,w,h] (px da cena), opcionalmente girado 180; devolve maos em px da cena
  const det=(img,[x,y,w,h],conf,rot=0,lado=0)=>{const s=lado?lado/Math.max(w,h):1;cv.width=Math.round(w*s);cv.height=Math.round(h*s);g.save();if(rot){g.translate(cv.width,cv.height);g.rotate(Math.PI)}g.drawImage(img,x,y,w,h,0,0,cv.width,cv.height);g.restore();
    return L[conf].detect(cv).landmarks.map(l=>l.map(q=>{const px=rot?1-q.x:q.x,py=rot?1-q.y:q.y;return [x+px*w,y+py*h]}))};
  const junta=ms=>{const o=[];for(const m of ms){const e=Math.hypot(m[9][0]-m[0][0],m[9][1]-m[0][1])||1;if(!o.some(n=>Math.hypot(n[9][0]-m[9][0],n[9][1]-m[9][1])<.6*e))o.push(m)}return o};
  const W=1280,H=720;
  const tiles=(fr,n)=>Array.from({length:n},(_,i)=>[Math.round(i*(1-fr)/(n-1)*W),0,Math.round(fr*W),H]);
  const quad=(lado)=>{const o=[];const nx=Math.ceil((W-lado)/(lado*.5))+1,ny=Math.max(1,Math.ceil((H-lado)/(lado*.5))+1);for(let j=0;j<ny;j++)for(let i=0;i<nx;i++)o.push([Math.round(i*(W-lado)/Math.max(1,nx-1)),ny>1?Math.round(j*(H-lado)/(ny-1)):0,lado,Math.min(lado,H)]);return o};
  const E={
   'inteira .5':i=>det(i,[0,0,W,H],.5), 'inteira .3':i=>det(i,[0,0,W,H],.3), 'inteira .15':i=>det(i,[0,0,W,H],.15), 'inteira girada .5':i=>det(i,[0,0,W,H],.5,1),
   'metades .5':i=>junta(tiles(.62,2).flatMap(t=>det(i,t,.5))), 'metades .3':i=>junta(tiles(.62,2).flatMap(t=>det(i,t,.3))), 'metades .15':i=>junta(tiles(.62,2).flatMap(t=>det(i,t,.15))),
   'metades giradas .5':i=>junta(tiles(.62,2).flatMap(t=>det(i,t,.5,1))),
   'tercos .5':i=>junta(tiles(.45,3).flatMap(t=>det(i,t,.5))),
   'quadrados 480 .5':i=>junta(quad(480).flatMap(t=>det(i,t,.5))), 'quadrados 360 .5':i=>junta(quad(360).flatMap(t=>det(i,t,.5))), 'quadrados 360 .3':i=>junta(quad(360).flatMap(t=>det(i,t,.3))),
   'quadrados 360 girados .5':i=>junta(quad(360).flatMap(t=>det(i,t,.5,1))),
  };
  const ap=(Hm,[u,v])=>{const w=Hm[2][0]*u+Hm[2][1]*v+Hm[2][2];return [(Hm[0][0]*u+Hm[0][1]*v+Hm[0][2])/w,(Hm[1][0]*u+Hm[1][1]*v+Hm[1][2])/w]};
  const TIPS=[4,8,12,16,20], cacheV={};
  window.mede=async(c)=>{
    if(!(c.foto in cacheV)){const f=await carrega('/img/'+c.foto);cv.width=800;cv.height=600;g.drawImage(f,0,0,800,600);const r=L[.5].detect(cv);cacheV[c.foto]=r.landmarks[0]?r.landmarks[0].map(q=>[q.x*800,q.y*600]):null}
    const base=cacheV[c.foto]; if(!base)return null;
    const verd=c.H.map(Hm=>base.map(q=>ap(Hm,q))); const img=await carrega('/cenas/'+c.nome+'.jpg'); const out={};
    const avalia=(ms)=>{let n=0,errs=[];for(const t of verd){const e=Math.hypot(t[9][0]-t[0][0],t[9][1]-t[0][1]);const m=ms.find(m=>Math.hypot(m[9][0]-t[9][0],m[9][1]-t[9][1])<.7*e&&Math.hypot(m[0][0]-t[0][0],m[0][1]-t[0][1])<1.0*e);if(m){n++;errs.push(...TIPS.map(k=>Math.hypot(m[k][0]-t[k][0],m[k][1]-t[k][1])/e))}}return {n,err:errs.length?errs.sort((a,b)=>a-b)[errs.length>>1]:null,extra:ms.length-n}};
    for(const k in E)out[k]=avalia(E[k](img));
    // oraculo de zoom: recorte quadrado centrado na mao verdadeira, lado = k x comprimento da mao na imagem
    for(const k of [1.5,2,3,4,6]) for(const rot of [0,1]){let ms=[];for(const t of verd){const xs=t.map(q=>q[0]),ys=t.map(q=>q[1]);const cx=(Math.min(...xs)+Math.max(...xs))/2,cy=(Math.min(...ys)+Math.max(...ys))/2,l=k*Math.max(Math.max(...xs)-Math.min(...xs),Math.max(...ys)-Math.min(...ys));ms.push(...det(img,[cx-l/2,cy-l/2,l,l],.5,rot))}out[`zoom ${k}x${rot?' girado':''}`]=avalia(junta(ms))}
    const t=verd[0];out.tam=Math.round(Math.max(...verd.map(t=>Math.max(...t.map(q=>q[0]))-Math.min(...t.map(q=>q[0])))));
    return out};
 });
 const res=[];let i=0;
 for(const c of meta){const r=await p.evaluate(c=>window.mede(c),c);if(r)res.push({nome:c.nome,vista:c.vista,lum:c.lum,mesa:c.mesa,r});if(++i%50===0)console.error(i,'/',meta.length)}
 fs.writeFileSync(path.join(__dirname,'res.json'),JSON.stringify(res)); console.log('cenas medidas',res.length,'de',meta.length);
 await b.close(); srv.close();
})();
