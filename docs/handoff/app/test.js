const { embedImage, verifyImage, psnr } = require('./core.js');
const w = 800, h = 600;
function rng(seed){let a=seed;return()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
function gauss(r){return Math.sqrt(-2*Math.log(r()+1e-9))*Math.cos(2*Math.PI*r())}
function makeImg(noise){
  const r=rng(7), d=new Uint8ClampedArray(w*h*4);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const j=(y*w+x)*4;
    let R=90+80*y/h+30*Math.sin(x/45)*Math.cos(y/60), G=120+60*y/h+25*Math.sin(x/30+y/70), B=170-60*y/h+20*Math.cos(x/55);
    if(Math.hypot(x-250,y-380)<90){R=60;G=110;B=50;}
    if(Math.hypot(x-600,y-150)<60){R=240;G=230;B=170;}
    if(y>430){const t=(Math.sin(x/3)+Math.sin(y/2.3+x/9))*8;R+=t;G+=t;B+=t;}  // 草っぽい質感
    const n=gauss(r)*noise; d[j]=R+n;d[j+1]=G+n*0.9;d[j+2]=B+n*1.1;d[j+3]=255;
  }
  return d;
}
function clone(d){return new Uint8ClampedArray(d)}
function colorAdj(d,br,ct,sat){const o=clone(d);for(let i=0;i<o.length;i+=4){const l=0.299*o[i]+0.587*o[i+1]+0.114*o[i+2];for(let c=0;c<3;c++){let v=l+(o[i+c]-l)*sat;v=(v-128)*ct+128+br;o[i+c]=v;}}return o}
function fillRect(d,x0,y0,x1,y1,col){const o=clone(d);for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){const j=(y*w+x)*4;o[j]=col[0];o[j+1]=col[1];o[j+2]=col[2];}return o}
function blurRect(d,x0,y0,x1,y1,R){const o=clone(d);for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){const j=(y*w+x)*4;for(let c=0;c<3;c++){let s=0,n=0;for(let dy=-R;dy<=R;dy++)for(let dx=-R;dx<=R;dx++){const yy=Math.min(h-1,Math.max(0,y+dy)),xx=Math.min(w-1,Math.max(0,x+dx));s+=d[(yy*w+xx)*4+c];n++;}o[j+c]=s/n;}}return o}
function cloneRect(d,x0,y0,x1,y1,sx,sy){const o=clone(d);for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){const j=(y*w+x)*4,k=((y-y0+sy)*w+(x-x0+sx))*4;o[j]=d[k];o[j+1]=d[k+1];o[j+2]=d[k+2];}return o}
function report(name,d,B,cell,thr,rect){
  const v=verifyImage(d,w,h,'secret',B,cell,1.5);
  let flagged=0,total=0,inside=0,insideTot=0,outsideFlag=0,outsideTot=0,na=0;
  for(let by=0;by<v.nby;by++)for(let bx=0;bx<v.nbx;bx++){
    const i=by*v.nbx+bx; if(v.na[i]){na++;continue;}
    const f=v.score[i]>thr; total++; if(f)flagged++;
    if(rect){const x0=bx*B,y0=by*B,x1=x0+B,y1=y0+B;const ov=!(x1<=rect[0]||x0>=rect[2]||y1<=rect[1]||y0>=rect[3]);
      if(ov){insideTot++;if(f)inside++;}else{outsideTot++;if(f)outsideFlag++;}}
  }
  let mean=0,mx=0;for(let i=0;i<v.score.length;i++){mean+=v.score[i];mx=Math.max(mx,v.score[i]);}
  console.log(name.padEnd(28),`flag ${flagged}/${total}`,rect?`| 改変域 ${inside}/${insideTot}, 域外誤検出 ${outsideFlag}/${outsideTot}`:'',`| 平均score ${(mean/v.score.length).toFixed(3)} max ${mx.toFixed(2)} na ${na}`);
}
const orig=makeImg(2.0);
for(const [B,cell,alpha] of [[32,1,0.7],[32,2,1.0],[16,1,0.8],[64,1,0.7]]){
  console.log(`\n== B=${B} cell=${cell} alpha=${alpha}`);
  const enc=embedImage(orig,w,h,'secret',B,alpha,cell);
  console.log('PSNR',psnr(orig,enc).toFixed(1),'dB');
  report('無改変',enc,B,cell,0.3,null);
  report('元画像(未埋め込み)',orig,B,cell,0.3,null);
  {const v=verifyImage(enc,w,h,'wrong',B,cell,1.5);let m=0;for(const s of v.score)m+=s;console.log('誤キー 平均score',(m/v.score.length).toFixed(3));}
  report('明るさ+20',colorAdj(enc,20,1,1),B,cell,0.3,null);
  report('コントラスト1.2',colorAdj(enc,0,1.2,1),B,cell,0.3,null);
  report('彩度1.4',colorAdj(enc,0,1,1.4),B,cell,0.3,null);
  const r1=[320,200,480,300];
  report('塗りつぶし160x100',fillRect(enc,...r1,[120,130,140]),B,cell,0.3,r1);
  report('ぼかし160x100',blurRect(enc,...r1,4),B,cell,0.3,r1);
  report('コピー貼付160x100',cloneRect(enc,...r1,40,300),B,cell,0.3,r1);
  const r2=[400,300,440,330];
  report('塗りつぶし40x30(小)',fillRect(enc,...r2,[120,130,140]),B,cell,0.3,r2);
  report('コピー貼付40x30(小)',cloneRect(enc,...r2,100,100),B,cell,0.3,r2);
}
