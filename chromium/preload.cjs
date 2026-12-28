'use strict';
const {contextBridge,ipcRenderer}=require('electron');
if (process.isMainFrame) {
  let active=false;
  contextBridge.exposeInMainWorld('ia',{
    async request(operation,value='') {
      if(active || !navigator.userActivation.isActive || typeof operation!=='string' ||
          operation.length>24 || typeof value!=='string' || value.length>8192) throw Error('Request denied');
      active=true;
      try {
        const response=await ipcRenderer.invoke('ia:request',operation,value);
        if (!response?.ok) throw Error('Request denied or unavailable');
        return response.value;
      } finally {active=false;}
    }
  });
}
