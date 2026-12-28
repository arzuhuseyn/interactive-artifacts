import {one} from './math.js';
const response=await fetch('/_assets/module.wasm?v=1');
await WebAssembly.instantiateStreaming(response);
document.querySelector('output').value=String(window.marker+one);
window.example='https://API.example.org:443/forecast?city=tokyo';
window.socketExample='wss://updates.example.org:8443/events';
