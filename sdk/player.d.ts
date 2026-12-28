export type Operation = 'storage.read'|'storage.write'|'file.open'|'file.save'|'clipboard.read'|'clipboard.write'|'network.get'|'camera.photo'|'microphone.clip';
export function available():boolean;
export function request(operation:Operation,value?:string):Promise<string>;
