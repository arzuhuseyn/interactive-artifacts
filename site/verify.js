// One worker, one snapshot. The host terminates the worker after receiving a result.
self.onmessage=async({data})=>{
  try{
    if(!(data instanceof ArrayBuffer)||!data.byteLength||data.byteLength>16*1024*1024)throw Error('Size limit');
    const binary=await fetch('reader.wasm');
    if(!binary.ok)throw Error('Missing reader');
    const {instance}=await WebAssembly.instantiate(await binary.arrayBuffer());
    const {memory,allocate,inspect}=instance.exports;
    const dest=allocate(data.byteLength);
    if(!dest)throw Error('Size limit');
    new Uint8Array(memory.buffer,dest,data.byteLength).set(new Uint8Array(data));
    const at=inspect();
    const length=new DataView(memory.buffer).getUint32(at,true);
    const report=JSON.parse(new TextDecoder().decode(new Uint8Array(memory.buffer,at+4,length)));
    if(report.error)return postMessage(report);
    const payload=report.inventory.map(([path,start,len])=>[path,memory.buffer.slice(start,start+len)]);
    postMessage({report,payload},payload.map(entry=>entry[1]));
  }catch{postMessage({error:'Reader unavailable or invalid input'})}
};
