// The street on the first screen, drawn by code: node strings/cover/art.mjs writes evening.webp and portrait.webp beside itself.
import {chromium} from '../../checks/browser.mjs'
import fs from 'node:fs'
const b=await chromium.launch({executablePath:'C:/Users/papl/AppData/Local/ms-playwright/chromium-1234/chrome-win64/chrome.exe'})
const p=await b.newPage()
const urls=await p.evaluate(()=>{
let seed=7579975,R=()=>{let t=seed+=0x6D2B79F5;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296}
const canvas=document.createElement('canvas'),W=2400,H=900,S=2
canvas.width=W*S;canvas.height=H*S
let c=canvas.getContext('2d')
c.scale(S,S);c.translate(W/2,0)
const lit=[] // where warm light comes from, for what stands before it
const add=(f)=>{c.globalCompositeOperation='lighter';f();c.globalCompositeOperation='source-over'}
const soft=(px,f)=>{c.filter=`blur(${px*S}px)`;f();c.filter='none'}
// Clouds and mist: noise laid over itself, coarse to fine.
function noise(w,h,cx,cy,rgb,lo,hi,alpha){
 const o=document.createElement('canvas');o.width=w;o.height=h;const x=o.getContext('2d'),d=x.createImageData(w,h),sum=new Float32Array(w*h)
 let amp=1,all=0
 for(let k=0;k<6;k++){
  const gw=cx*2**k+2,gh=cy*2**k+2,g=Float32Array.from({length:gw*gh},R),e=(v)=>v*v*(3-2*v)
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
   const u=i/w*(gw-2),v=j/h*(gh-2),a=u|0,b=v|0,fu=e(u-a),fv=e(v-b),q=b*gw+a
   sum[j*w+i]+=amp*((g[q]*(1-fu)+g[q+1]*fu)*(1-fv)+(g[q+gw]*(1-fu)+g[q+gw+1]*fu)*fv)
  }
  all+=amp;amp*=.52
 }
 for(let i=0;i<sum.length;i++){const v=Math.min(1,Math.max(0,(sum[i]/all-lo)/(hi-lo)));d.data.set([...rgb,255*alpha*v*v*(3-2*v)],i*4)}
 x.putImageData(d,0,0);return o
}
// Lets a picture go to nothing at its upper and lower edge: `a` and `b` of its height.
function fade(o,a,b){const x=o.getContext('2d'),g=x.createLinearGradient(0,0,0,o.height);for(let k=0;k<=8;k++){const f=k/8,e=f*f*(3-2*f);if(a)g.addColorStop(a*f,`rgba(0,0,0,${e})`);if(b)g.addColorStop(1-b*f,`rgba(0,0,0,${e})`)}x.globalCompositeOperation='destination-in';x.fillStyle=g;x.fillRect(0,0,o.width,o.height);return o}
const black='#08162a',navy='#142942',grey='#3a536e',ice='#a0bbd6',white='#d6e4eb',roof='#243e5b'
const rect=(x,y,w,h,col)=>{c.fillStyle=col;c.fillRect(x,y,w,h)}
const circle=(x,y,r,col)=>{c.beginPath();c.fillStyle=col;c.arc(x,y,r,0,7);c.fill()}
function line(col,w,...coords){c.beginPath();c.strokeStyle=col;c.lineWidth=w;for(let i=0;i<coords.length;i+=2)c.lineTo(coords[i],coords[i+1]);c.stroke()}
function poly(col,...coords){c.beginPath();c.fillStyle=col;for(let i=0;i<coords.length;i+=2)c.lineTo(coords[i],coords[i+1]);c.fill()}
function glow(x,y,r,col){const g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,col);g.addColorStop(1,col.slice(0,7)+'00');circle(x,y,r,g)}
function gradient(x,y,h,...colors){const g=c.createLinearGradient(x,y,x,y+h);colors.forEach((col,i)=>g.addColorStop(i/(colors.length-1),col));return g}
const sky=gradient(0,0,H,'#071326','#0f213c','#213d5e','#426788','#93a9bf','#7d9db9')
rect(-1200,0,W,H,sky)
c.drawImage(fade(noise(1200,450,4,6,[150,182,215],.5,.8,.24),.3,.4),-1200,0,W,800)
c.drawImage(fade(noise(1200,300,4,6,[6,16,38],.48,.82,.42),0,.6),-1200,0,W,640)
add(()=>{c.save();c.translate(60,790);c.scale(4.2,1);glow(0,0,290,'#d88a4a30');c.restore()}) // the town's own light under the clouds
for(let i=0;i<900;i++){const y=R()**1.6*560;circle(R()*W-1200,y,R()**4*1.1+.25,`rgba(225,238,255,${(.75*(1-y/620)*R()).toFixed(2)})`)}
for(let j=0;j<3;j++){
 let tone=['#718da9','#577898','#395879'][j]
 for(let x=-1200;x<1200;){
  const w=R()*100+24,y=642+45*j-R()*52+Math.cos(x/135)*32
  rect(x,y,w,300,tone);rect(x+13,y-13,4,10,tone);rect(x+w-13,y-19,5,32,tone);rect(x+w-14,y-20,7,2,ice);rect(x+10,y-10,9,28,tone);rect(x-2,y-1,w+3,1,ice)
  if(R()<.89)poly(tone,x,y,x+15,y-16,x+w-15,y-16,x+w,y)
  for(let cx=x+7;cx<x+w-7;cx+=12)for(let cy=y+10;cy<y+130;cy+=16)rect(cx,cy,5,9,R()<.13?'#ffd08ab8':'#0c1e3126')
  if(R()<.5)smoke(x+16,y-16,.5)
  x+=w
 }
 c.drawImage(fade(noise(900,160,6,3,[150,180,208],.3,.85,.55-.09*j),.45,.3),-1200,570+45*j,W,260)
}
function smoke(x,y,k){soft(3*k,()=>{for(let i=0;i<34;i++){const f=i/34;circle(x+f*f*74*k+Math.sin(i*.55)*5*f*k,y-f*104*k,(3+f*15)*k,`rgba(196,212,230,${(.12*(1-f)).toFixed(3)})`)}})}
function steeple(x,y){
 rect(x-21,y,42,230,grey);rect(x-24,y,48,2,ice)
 rect(x-17,y-44,34,44,roof);rect(x-12,y-44,21,44,'#516e8b')
 for(let i=-1;i<=1;i++){rect(x+i*9-3,y-32,6,24,navy);circle(x+i*9,y-32,3,navy)}
 for(let i=0;i<12;i++)rect(x-14,y-30+i*2,28,.6,grey)
 rect(x-21,y-46,42,3,ice);rect(x-21,y-43,42,4,grey)
 poly(roof,x-18,y-46,x-7,y-67,x,y-132,x+9,y-67,x+18,y-46)
 poly(grey,x-18,y-46,x-7,y-67,x,y-132,x-1,y-67,x+6,y-46)
 line(ice,1,x-18,y-46,x-7,y-67,x,y-133)
 line(roof,1,x,y-128,x,y-150)
 circle(x,y-135,2,'#fff3cb')
}
steeple(-283,638);steeple(842,570)
function snow(x,y,w,h=2){
 for(let i=0;i<w;i+=2){const k=h*(.75+Math.sin(i*.07)*.17+R()*.35);rect(x+i,y-k,2,k+1,ice);rect(x+i,y-k,2,1,white)}
}
function pane(x,y,w,h,on,tree=false){
 rect(x-3,y-3,w+6,h+6,black)
 c.save();c.beginPath();c.rect(x,y,w,h);c.clip()
 if(on){
  const tone=R()
  rect(x,y,w,h,gradient(x,y,h,tone<.5?'#b8622f':'#c0702f','#f2b25e','#ffdf94','#d98a45'))
  const lx=x+w*(.3+.4*R()),ly=y+h*(.42+.12*R())
  glow(lx,ly,h*.55,'#fff3c4d8')
  if(!tree){
   if(R()<.5){poly('#7c3d24a0',lx-6,ly+7,lx-3.5,ly-1,lx+3.5,ly-1,lx+6,ly+7);rect(lx-.7,ly+7,1.4,h*.3,'#5b2c1da0')} // a lamp
   else{line('#7c3d2490',.8,lx,y,lx,ly-8);for(const a of [-7,-3.5,0,3.5,7]){line('#7c3d2490',.8,lx,ly-8,lx+a,ly-3);circle(lx+a,ly-4,1.1,'#fffbe6')}} // or a chandelier
   if(R()<.55)rect(x+w*(R()<.5?.1:.66),y+h*.34,w*.2,h*.17,'#8a4a2a80') // a picture on the wall
   if(R()<.5)poly('#5b2c1d90',x+w*.1,y+h,x+w*.12,y+h*.77,x+w*.34,y+h*.73,x+w*.44,y+h*.8,x+w*.46,y+h) // a chair back
  }else{
   const u=x+w/2,b=y+h-2
   for(let i=0;i<9;i++){const f=i/8,r=w*(.07+.36*f),v=y+h*.2+f*h*.7;poly(i%2?'#23392a':'#1b2f24',u-r,v+4,u-r*.55,v-1,u,v-h*.13,u+r*.55,v-1,u+r,v+4,u+r*.4,v+2.5,u,v+5,u-r*.4,v+2.5)}
   for(let i=0;i<42;i++){const f=R(),v=y+h*.2+f*h*.72;circle(u+(R()*2-1)*w*(.05+.32*f),v,.85,R()<.2?'#ff9b7a':'#fff2ae')}
   glow(u,y+h*.13,11,'#fff6d0');for(let i=0;i<5;i++){const a=-1.571+i*1.2566;line('#fffbe0',1.5,u,y+h*.13,u+4.2*Math.cos(a),y+h*.13+4.2*Math.sin(a))}
  }
  for(const q of [0,1]){const e=w*(tree?.13:.17+.13*R());for(let i=0;i<e;i+=1.6)rect(q?x+w-e+i:x+i,y,1.6,h,i%3.2<1.6?'#8c3f22c0':'#b25a30b0')} // curtains
  rect(x,y,w,h*.09,'#7a3820b0')
 }else{
  rect(x,y,w,h,gradient(x,y,h,'#0f2340','#294768','#1b3454','#10233c'))
  poly('#a7c6e41c',x,y+h*.55,x+w,y+h*.12,x+w,y+h*.42,x,y+h*.85);poly('#a7c6e412',x,y+h*.95,x+w,y+h*.52,x+w,y+h*.6,x,y+h*1.03) // the sky in the glass
  const e=w*(.14+.22*R());if(R()<.75)for(const q of [0,1])for(let i=0;i<e;i+=1.8)rect(q?x+w-e+i:x+i,y,1.8,h,i%3.6<1.8?'#9fb4c624':'#c4d4e02e')
  if(R()<.35)rect(x,y,w,h*(.2+.4*R()),'#c9d2d420')
 }
 for(const q of [0,1])for(let i=0;i<20;i++){const f=R();circle(x+(q?w-f*f*w*.34:f*f*w*.34),y+h-R()**2*h*.24,R()*1.6+.4,'#e8f3ff30')} // frost in the lower corners
 c.restore()
 for(let i=1;i<3;i++)rect(x+w*i/3-.55,y,1.1,h,on?'#4b2a20':navy)
 for(let i=1;i<4;i++){rect(x,y+h*i/4-.5,w,i===2?2.5:1,on?'#4b2a20':navy);if(i===2)rect(x,y+h*i/4-1.2,w,.8,'#dcebf870')}
 rect(x-2,y-2,w+4,2,grey);rect(x-2,y,1,h,grey)
 if(on)lit.push([x+w/2,y+h*.55,w])
 if(on?R()<.3:R()<.1)if(!tree&&w>24)wreath(x+w/2,y+h*.27,w*.15)
}
function wreath(x,y,r){
 for(let i=0;i<70;i++){const a=R()*6.28,k=r*(.8+.42*R());line(['#1d3a2a','#2c5138','#14291f'][i%3],1,x+k*Math.cos(a),y+k*Math.sin(a),x+(k+2)*Math.cos(a+.7),y+(k+2)*Math.sin(a+.7))}
 for(let i=0;i<7;i++)circle(x+r*Math.cos(i*.9),y+r*Math.sin(i*.9),.75,'#c9483f')
 poly('#b23a35',x,y+r,x-4,y+r-2.4,x-4,y+r+2.6);poly('#b23a35',x,y+r,x+4,y+r-2.4,x+4,y+r+2.6);line('#b23a35',1.1,x-2.5,y+r+7,x,y+r,x+2.5,y+r+7)
 for(let i=0;i<9;i++)circle(x-r*.8+i*r*.2,y-r*1.05+Math.abs(i-4)**1.6*.35,.9,'#f0f7ff')
}
function icicles(x,y,w){for(let u=x+2;u<x+w-2;u+=2+R()*7){if(R()<.45)continue;const l=2+R()**2.4*13;poly('#c4ddf2b0',u-.9,y,u+.9,y,u,y+l)}}
function bulbs(x,y,w,sag){ // a string of lamps along a rail
 for(let u=0;u<=w;u+=5.5){const v=y+sag*Math.abs(Math.sin(u/w*Math.PI*Math.round(w/44)));circle(x+u,v,1.1,'#fff0b8');add(()=>glow(x+u,v,7,'#ffac4a55'))}
}
function cornice(x,y,w){
 rect(x,y,w,15,black);rect(x-3,y-2,w+6,4,navy);rect(x-2,y+2,w+4,1,grey)
 for(let u=x+2;u<x+w-2;u+=6){rect(u,y+5,3,4,grey);rect(u,y+4,3,1,ice)}
 rect(x,y+11,w,1,grey);icicles(x,y+15,w);snow(x-4,y-3,w+8,4)
}
function chimney(x,y){
 rect(x,y,22,94,navy);rect(x+2,y,12,94,grey)
 rect(x-2,y,26,6,black);rect(x-1,y,22,3,grey);snow(x-3,y,28)
 for(let u=x+4;u<x+22;u+=10){rect(u,y-10,6,10,navy);rect(u,y-11,6,1,ice)}
 for(let i=y+6;i<y+90;i+=5){rect(x,i,16,1,'#1020324d');for(let u=x+(i%2)*3;u<x+15;u+=6)rect(u,i,1,5,'#1020323a')}
 if(R()<.6)smoke(x+9,y-12,1)
}
function house(x,y,w,style,mid){
 let tone=['#273b58','#23334b','#1d3450','#354864'][style%4]
 chimney(x+w-29,y-23)
 if(style%2===1){
  poly(roof,x,y+72,x+9,y,x+w-9,y,x+w,y+72)
  for(let i=0,r=0;i<70;i+=3.5,r++){
   rect(x+9-i*.12,y+i,w-18+i*.24,.7,navy)
   for(let u=x+11+(r%2)*3;u<x+w-10;u+=6){rect(u,y+i,.6,3.5,'#0b1b30a0');if(R()<.3)rect(u,y+i+.7,5.4,2.8,R()<.5?'#86a4c21c':'#06122420');if(R()<.05+.3*(1-i/70)**4)rect(u,y+i+.5,5.4,1.6,'#d7e7f5b0')}
  }
  rect(x+8,y,w-16,2,black);snow(x+8,y,w-16,3)
  for(let j=0;j<3;j++){
   let u=x+w*(j+.5)/3
   poly(black,u-18,y+62,u-18,y+18,u,y+6,u+18,y+18,u+18,y+62)
   poly(grey,u-18,y+18,u,y+7,u+18,y+18)
   line(white,3,u-22,y+20,u,y+6,u+21,y+20)
   pane(u-10,y+23,20,33,R()<.24)
   snow(u-15,y+59,30)
  }
  y+=70
 }
 rect(x,y,w,420,tone)
 for(let row=0;row<100;row++)for(let u=x;u<x+w-9;u+=10){const k=R();rect(u+(row%2)*4,y+row*4.5,9.2,3.8,k<.4?'#0007172c':k<.8?'#9ab0c814':k<.93?'#b98a7a1c':'#c9d8e822')}
 c.save();c.beginPath();c.rect(x,y,w,430);c.clip()
 c.globalAlpha=.5;c.drawImage(noise(130,220,3,5,[5,12,26],.42,.8,.8),x,y,w,430);c.globalAlpha=1
 for(let i=0;i<26;i++){const u=x+R()*w,v=y+15+R()*300;rect(u,v,1+R()*3,20+R()*60,gradient(u,v,70,'#040c1c30','#040c1c00'))}
 for(let i=0;i<130;i++)circle(x+R()*w,y+R()*420,R()*.9+.2,'#e6f1ff50') // snow caught on the brick
 c.restore()
 for(let v=y+16,k=0;v<y+430;v+=13,k++)for(const u of [x,x+w-(k%2?14:10)]){rect(u,v,k%2?14:10,12,'#8ba0b826');rect(u,v,k%2?14:10,1,'#bfd2e540')} // corner stones
 rect(x,y,6,430,navy);rect(x+w-5,y,4,430,black)
 rect(x,y+15,w,34,gradient(x,y+15,34,'#030a18b0','#030a1800'))
 cornice(x,y,w)
 for(let row=0;row<4&&y+24+row*102<905;row++){
  for(let j=0;j<3;j++){
   let u=x+w*(j+.5)/3,v=y+row*102+34,ours=mid&&row===0&&j===1,b=w*(ours?.27:.17),h=60 // ours: the window with the tree of the room
   rect(u-b*.5-7,v-6,b+14,h+12,navy)
   rect(u-b*.5-6,v-6,b+4,h+11,grey)
   rect(u-b*.5-7,v+h+1,b+14,8,black)
   rect(u-b*.5-8,v+h,b+16,4,grey)
   snow(u-b*.5-9,v+h,b+18)
   rect(u-b*.5-8,v-10,b+16,9,black)
   rect(u-b*.5-7,v-10,b+14,5,grey)
   snow(u-b*.5-9,v-10,b+18)
   if(style%3===0){
    poly(grey,u-b*.5-9,v-10,u,v-21,u+b*.5+9,v-10)
    poly(navy,u-b*.5-1,v-11,u,v-17,u+b*.5+1,v-11)
    line(ice,2,u-b*.5-11,v-10,u,v-21,u+b*.5+10,v-10)
   }
   icicles(u-b*.5-7,v+h+9,b+14)
   pane(u-b*.5,v,b,h,mid&&row===0||R()<.27,ours)
  }
  if(row===1||mid&&row===0){
   let v=y+row*102+100;rect(x+3,v,w-6,7,black);snow(x+4,v,w-8)
   rect(x+4,v-21,w-8,2,black);snow(x+4,v-21,w-8,1)
   for(let u=x+7;u<x+w-6;u+=7){
    rect(u,v-21,1.4,20,black);circle(u,v-13,1.7,black)
    line(black,.9,u,v-18,u+3.5,v-12,u,v-5,u-3.5,v-12,u,v-18)
   }
   icicles(x+4,v+7,w-8)
   if(mid||R()<.4){for(let i=0;i<w*1.6;i++)line(['#1d3a2a','#2c5138','#14291f'][i%3],1.1,x+6+R()*(w-12),v-20+R()*3,x+6+R()*4+i/1.6*(w-14)/w,v-15+R()*4);bulbs(x+6,v-18,w-12,5)}
  }
 }
 if(mid)glow(x+w/2,y+59,144,'#ffb95038')
 rect(x,y,w,430,gradient(x,y,430,'#9cc0e61c','#08122400','#0510227a')) // the sky's light from above, the street's dark below
}
house(-94,754,188,0,true)
let x=94
for(const [w,y,s] of [[172,642,1],[162,670,2],[210,547,3],[166,568,0],[190,625,1],[208,530,3],[148,545,0]]){house(x,y,w,s);x+=w}
x=-94
for(const [w,y,s] of [[154,693,2],[187,622,1],[176,589,0],[202,510,3],[181,572,0],[176,481,1],[183,494,2]]){x-=w;house(x,y,w,s)}
function branch(x,y,a,l,w,n,col){
 const xx=x+l*Math.cos(a),yy=y+l*Math.sin(a),k=(R()-.5)*l*.22
 let mx=(x+xx)/2+k,my=(y+yy)/2+k
 line(col,w,x,y,mx,my,xx,yy)
 if(w>1.2&&Math.abs(yy-y)<l*.86)line(ice,w*.3,x,y-w*.48,mx,my-w*.48,xx,yy-w*.48)
 if(n<=0)return
 branch(xx,yy,a+(R()-.5)*.62,l*(.72+R()*.13),w*.72,n-1,col)
 branch(mx,my,a+(R()<.5?1:-1)*(.34+R()*.73),l*(.5+R()*.34),w*.55,n-1,col)
 if(n>2)branch(xx,yy,a+(R()<.5?1:-1)*.72,l*.55,w*.45,n-2,col)
}
add(()=>{for(const [x,y,w] of lit){glow(x,y+w*.4,w*3,'#ff8f3420');glow(x,y+w*1.4,w*1.3,'#ffb45c1c')}}) // the windows light the wall and the snow round them
c.drawImage(fade(noise(900,220,7,3,[120,155,192],.35,.85,.45),.7,0),-1200,620,W,310)
for(const [x,h,s] of [[-880,110,1],[-461,95,1],[-300,64,-1],[262,68,1],[436,89,-1],[772,120,-1],[1102,94,1]]){
 branch(x,932,-1.58,h,13,11,black)
 branch(x,842,-1.65+s*.5,h*.8,7,10,black)
 branch(x,831,-1.65-s*.4,h*.7,6,10,black)
}
add(()=>{for(const [x,y,w] of lit)glow(x,y,w*1.5,'#ff9a401e')}) // and shine through the twigs
function lamp(x,y,k){
 add(()=>{glow(x,y,150*k,'#ff9a3c30');glow(x,y,52*k,'#ffc06a66')})
 rect(x-2*k,y+17*k,4*k,300,black);rect(x-1.8*k,y+17*k,1*k,300,'#6f8cab70');rect(x-5*k,y+52*k,10*k,3*k,black);rect(x-11*k,y+26*k,22*k,1.8*k,black)
 poly('#ffe7b0',x-7*k,y-11*k,x+7*k,y-11*k,x+4.6*k,y+13*k,x-4.6*k,y+13*k);glow(x,y+2*k,9*k,'#ffffff')
 for(const u of [-1,0,1])line(black,1.1*k,x+u*7*k,y-11*k,x+u*4.6*k,y+13*k)
 rect(x-6*k,y+13*k,12*k,4*k,black);poly(black,x-10*k,y-11*k,x-4*k,y-20*k,x+4*k,y-20*k,x+10*k,y-11*k);rect(x-1*k,y-27*k,2*k,8*k,black)
 poly(white,x-9*k,y-13*k,x-4*k,y-21.5*k,x+4*k,y-21.5*k,x+9*k,y-13*k,x+5*k,y-15.5*k,x-5*k,y-15.5*k)
 wreath(x,y+38*k,6*k)
}
for(const [x,y,k] of [[-128,800,1],[128,800,1],[-640,800,1.05],[628,800,1.05],[-1050,804,1],[1010,804,1]])lamp(x,y,k)
// The near side of the street: a railing and a drift.
c.drawImage(fade(noise(900,120,9,2,[20,38,66],.1,.6,.75),.8,0),-1200,800,W,110)
for(let x=-1200;x<1200;x+=13){const post=Math.round(x/13)%9===0;rect(x,post?846:856,post?5:1.8,60,'#050d1b');if(post){circle(x+2.5,843,4.4,'#050d1b');snow(x-2.5,841,10,4)}else poly('#050d1b',x-1.4,857,x+.9,849,x+3.2,857)}
rect(-1200,866,W,3,'#050d1b');snow(-1200,866,W,3)
const drift=(x)=>886+Math.sin(x*.0062+1)*4+Math.sin(x*.021)*2+Math.sin(x*.057)*.7
c.beginPath();c.moveTo(-1200,H);for(let x=-1200;x<=1200;x+=3)c.lineTo(x,drift(x));c.lineTo(1200,H);c.fillStyle=gradient(0,880,20,'#c9dbeb','#7f9dbd');c.fill()
for(let i=0;i<2600;i++){const x=R()*W-1200,y=drift(x)+R()*16;rect(x,y,R()*4+.5,.6,R()<.5?'#eef6ff66':'#5c7da044')}
add(()=>{for(const x of [-1050,-640,-128,128,628,1010]){c.save();c.translate(x,892);c.scale(4,.5);glow(0,0,34,'#ff9a3c66');c.restore()}}) // the lamps on the snow
c.drawImage(fade(noise(700,260,6,3,[205,222,240],.52,.9,.13),.4,0),-1200,330,W,570)
let pix=c.getImageData(0,0,W*S,H*S)
for(let i=0;i<pix.data.length;i+=4){let v=(R()+R()-1)*5;for(let j=0;j<3;j++)pix.data[i+j]+=v}
c.putImageData(pix,0,0)
const cut=(w,h,sw)=>{const o=document.createElement('canvas');o.width=w;o.height=h;const x=o.getContext('2d');x.imageSmoothingQuality='high';x.drawImage(canvas,(W*S-sw)/2,0,sw,H*S,0,0,w,h);return o.toDataURL('image/webp',.86)}
return {evening:cut(3600,1350,W*S),portrait:cut(1440,1440,H*S)}
})
for(const [name,url] of Object.entries(urls))fs.writeFileSync(new URL(`${name}.webp`,process.argv[2]?`file:///${process.argv[2]}/`:import.meta.url),Buffer.from(url.split(',')[1],'base64'))
await b.close()
