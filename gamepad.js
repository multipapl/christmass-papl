// A gamepad in the browser's standard layout (Xbox, DualSense and any other the browser maps so): read once a frame, presses as edges.
// Browsers show a pad to the page only after one of its buttons is pressed there.
export const B={a:0,b:1,x:2,y:3,lt:6,rt:7,view:8,menu:9,left:14,right:15}
// What each kind of pad prints on its buttons.
export const NAMES={xbox:{a:'A',b:'B',x:'X',y:'Y',lt:'LT',rt:'RT',view:'View',menu:'Menu'},ps:{a:'✕',b:'○',x:'□',y:'△',lt:'L2',rt:'R2',view:'Create',menu:'Options'}}
const DEAD=.2 // how far a stick may rest off its middle and still count as let go
// A stick's (x, y) with a round dead zone, rescaled so a push still runs from 0 to 1.
export function stick(x,y){
 const length=Math.hypot(x,y)
 if(length<=DEAD)return [0,0]
 const k=Math.min((length-DEAD)/(1-DEAD),1)/length
 return [x*k,y*k]
}
export function makePad(){
 let now=[],was=[]
 const pad={kind:'xbox',move:[0,0],look:[0,0],lt:0,rt:0,
  // Reads the pad touched last; false when there is none.
  read(){
   const p=[...(navigator.getGamepads?.()??[])].filter(p=>p?.connected&&p.mapping==='standard').sort((p,q)=>q.timestamp-p.timestamp)[0]
   was=now;now=p?p.buttons.map(b=>b.pressed):[]
   pad.move=p?stick(p.axes[0],p.axes[1]):[0,0];pad.look=p?stick(p.axes[2],p.axes[3]):[0,0]
   pad.lt=p?.buttons[B.lt]?.value??0;pad.rt=p?.buttons[B.rt]?.value??0
   // Sony's vendor id as Chrome (054c) and Firefox (54c-) print it, or the pad's own name ("Wireless Controller" alone is a DualShock 4).
   if(p)pad.kind=/054c|^54c-|dualsense|dualshock|playstation|^wireless controller/i.test(p.id)?'ps':'xbox'
   return !!p
  },
  get used(){return now.some(Boolean)||pad.move.some(Boolean)||pad.look.some(Boolean)},
  pressed:b=>!!now[B[b]]&&!was[B[b]],
  released:b=>!now[B[b]]&&!!was[B[b]]}
 return pad
}
