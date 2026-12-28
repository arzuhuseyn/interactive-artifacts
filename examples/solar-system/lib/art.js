export function stage(canvas){
  const c=canvas.getContext('2d');
  return ()=>{
    const side=Math.max(1,Math.round(canvas.clientWidth*Math.min(devicePixelRatio,2)));
    if(canvas.width!==side) canvas.width=canvas.height=side;
    c.setTransform(side/600,0,0,side/600,side/2,side/2);
    c.clearRect(-300,-300,600,600);
    for(let i=1;i<440;i++){
      c.fillStyle=i%7?'#dce4ff61':'#f4fcffac';
      c.fillRect(Math.sin(i*2027)*300,Math.cos(i*i*7)*300,i%7?1:2,i%7?1:2);
    }
    return c;
  };
}
export function circle(c,x,y,r,color){
  c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=color;c.fill();
}
export function globe(c,w,x,y,r){
  c.save();c.translate(x,y);c.rotate(-.27);
  const ring=(from,to)=>{
    for(let k=0;k<8;k++){
      c.beginPath();c.ellipse(0,0,r*(1.34+.055*k),r*(.32+.014*k),0,from,to);
      c.strokeStyle=k===3?'#13182a':'#ffdba496';c.lineWidth=.05*r;c.stroke();
    }
  };
  if(w.index===5) ring(Math.PI,2*Math.PI);
  c.save();circle(c,0,0,r,w.color);c.clip();
  if(r>22){
    for(let i=0;i<280;i++){
      const u=Math.sin(i*881+w.index),v=Math.sin(i*5.9);
      const color=['#ffffff26','#14162f22','#ffdc9b32'][i%3];
      if([1,4,5,7].includes(w.index)){
        c.fillStyle=color;c.fillRect(-r,v*r,2*r,r*(.003+.012*Math.abs(u)));
      } else circle(c,u*r,v*r,r*(.02+.054*Math.abs(v)),w.index===2&&u*v>.1?'#83c197':color);
    }
    if(w.index===4){c.beginPath();c.ellipse(.36*r,.29*r,.21*r,.105*r,0,0,7);c.fillStyle='#be5b40';c.fill();}
  }
  const shade=c.createRadialGradient(-r*.45,-r*.45,0,0,0,r*1.1);
  shade.addColorStop(0,'#fff6d858');shade.addColorStop(.55,'#00001918');shade.addColorStop(1,'#00021dea');
  circle(c,0,0,r,shade);c.restore();
  if(w.index===5) ring(0,Math.PI);
  c.restore();
}
