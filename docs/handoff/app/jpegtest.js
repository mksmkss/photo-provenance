const fs=require('fs');const { embedImage, verifyImage, psnr } = require('./core.js');
const w=800,h=600;
function rng(seed){let a=seed;return()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
function gauss(r){return Math.sqrt(-2*Math.log(r()+1e-9))*Math.cos(2*Math.PI*r())}
const r=rng(7), d=new Uint8ClampedArray(w*h*4);
for(let y=0;y<h;y++)for(let x=0;x<w;x++){const j=(y*w+x)*4;
 let R=90+80*y/h+30*Math.sin(x/45)*Math.cos(y/60),G=120+60*y/h+25*Math.sin(x/30+y/70),B=170-60*y/h+20*Math.cos(x/55);
 if(Math.hypot(x-250,y-380)<90){R=60;G=110;B=50;} if(Math.hypot(x-600,y-150)<60){R=240;G=230;B=170;}
 if(y>430){const t=(Math.sin(x/3)+Math.sin(y/2.3+x/9))*8;R+=t;G+=t;B+=t;}
 const n=gauss(r)*2;d[j]=R+n;d[j+1]=G+n*.9;d[j+2]=B+n*1.1;d[j+3]=255;}
const cfgs=[[32,1,0.7],[32,1,1.5],[32,2,1.5],[32,2,2.5],[32,4,2.5],[32,4,4]];
const mode=process.argv[2];
if(mode==='gen'){cfgs.forEach(([B,c,a],i)=>fs.writeFileSync(`enc${i}.raw`,Buffer.from(embedImage(d,w,h,'secret',B,a,c))));}
else{
 for(const q of [95,90,80,70]){
  for(let i=0;i<cfgs.length;i++){const [B,c,a]=cfgs[i];
   const raw=new Uint8ClampedArray(fs.readFileSync(`dec${q}_${i}.raw`));
   const enc=new Uint8ClampedArray(fs.readFileSync(`enc${i}.raw`));
   const v=verifyImage(raw,w,h,'secret',B,c,1.5);let m=0,fl=0;for(const s of v.score){m+=s;if(s>0.25)fl++;}
   console.log(`JPEG q${q} B=${B} cell=${c} alpha=${a} PSNR(vs元)=${psnr(d,enc).toFixed(1)}  平均score ${(m/v.score.length).toFixed(3)}  flag ${fl}/${v.score.length}`);}
 }}
