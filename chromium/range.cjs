'use strict';
// Single byte ranges support seeking within a verified local media member.
module.exports = function range(bytes,header) {
  const size=bytes.length;
  const headers={'Accept-Ranges':'bytes','Content-Length':String(size)};
  if(header===null) return {body:bytes,status:200,headers};
  const match=/^bytes=(\d{0,15})-(\d{0,15})$/i.exec(header);
  if(match && size && (match[1] || match[2])) {
    const start=match[1] ? Number(match[1]) : Math.max(0,size-Number(match[2]));
    const end=match[1] && match[2] ? Math.min(Number(match[2]),size-1) : size-1;
    if(start<=end) {
      headers['Content-Length']=String(end-start+1);
      headers['Content-Range']='bytes '+start+'-'+end+'/'+size;
      return {status:206,headers,body:bytes.subarray(start,end+1)};
    }
  }
  headers['Content-Range']='bytes */'+size;
  headers['Content-Length']='0';
  return {body:null,status:416,headers};
};
