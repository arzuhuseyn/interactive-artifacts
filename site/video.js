// Shared by the isolated preload, static frame and trusted Web Player.
// Only canonical player URLs cross the consent boundary. No query or fragments.
'use strict';
function videoTarget(src) {
  if(typeof src!=='string'||src.length>100||/\s/.test(src))return null;
  let match=/^https:\/\/www\.youtube(?:-nocookie)?\.com\/embed\/([A-Za-z0-9_-]{11})$/.exec(src);
  if(match)return {provider:'YouTube',id:match[1],url:'https://www.youtube-nocookie.com/embed/'+match[1]};
  match=/^https:\/\/player\.vimeo\.com\/video\/([1-9][0-9]{0,11})$/.exec(src);
  if(match)return {provider:'Vimeo',id:match[1],url:'https://player.vimeo.com/video/'+match[1]};
  return null;
}

function videoButtons(root,request) {
  for(const el of root.querySelectorAll('iframe[src],button[data-ia-video]')){
    const target=videoTarget(el.getAttribute(el.localName==='iframe'?'src':'data-ia-video'));
    if(!target)continue;
    const button=document.createElement('button');
    button.type='button';
    button.className=el.className;
    button.id=el.id;
    button.textContent='▶  Watch on '+target.provider;
    button.title=target.url;
    button.addEventListener('click',event=>{
      if(event.isTrusted && navigator.userActivation.isActive)request(target.url);
    });
    el.replaceWith(button);
  }
}
