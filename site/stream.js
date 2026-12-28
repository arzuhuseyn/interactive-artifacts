// Only the trusted host's video dialog can start a provider. No URL parameters.
'use strict';
if(self!==parent && self.origin===location.origin){
  addEventListener('message',function start(event){
    if(event.source!==parent || event.origin!==location.origin ||
        parent.document.querySelector('#stream iframe')?.contentWindow!==self)return;
    const target=videoTarget(event.data);
    if(!target)return;
    removeEventListener('message',start);
    const frame=document.createElement('iframe');
    frame.title=target.provider+' video';
    frame.sandbox='allow-scripts allow-same-origin allow-presentation';
    frame.allow="fullscreen; camera 'none'; microphone 'none'; geolocation 'none'; clipboard-read 'none'; clipboard-write 'none'; display-capture 'none'";
    frame.referrerPolicy='strict-origin-when-cross-origin';
    frame.src=target.url+(target.provider==='Vimeo'?'?dnt=1':'');
    document.body.append(frame);
  });
}
