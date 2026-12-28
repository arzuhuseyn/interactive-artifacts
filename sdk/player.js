// Invoke directly from a click handler. No retries, permission caching or browser fallback.
export function available() { return typeof globalThis.ia?.request === 'function'; }
export async function request(operation,value='') {
  if(!available()) throw Error('IA Player access unavailable');
  if(typeof value!=='string'||new TextEncoder().encode(value).length>8192) throw Error('Invalid request value');
  return globalThis.ia.request(operation,value);
}
