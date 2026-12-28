const note=document.querySelector('textarea'), statusLine=document.querySelector('output');
for(const button of document.querySelectorAll('button')){
  button.onclick=async()=>{
    const op=button.dataset.op;
    const value=op==='network.get'?'https://example.com/':/write|save/.test(op)?note.value:'';
    try{
      const data=await window.ia.request(op,value);
      statusLine.textContent='Done';
      if(op==='camera.photo'||op==='microphone.clip'){
        const media=document.querySelector(op==='camera.photo'?'img':'audio');
        media.src=data;
        media.hidden=false;
      }else if(op==='network.get') statusLine.textContent=data;
      else if(/read|open/.test(op)) note.value=data;
    }catch{statusLine.textContent='Request denied or unavailable';}
  };
}
