import {isIP} from 'node:net';

export const isLoopback=address=>{
 const ip=address?.startsWith('::ffff:')?address.slice(7):address;
 return ip==='::1'||(isIP(ip||'')===4&&ip.startsWith('127.'));
};

// Even a forwarding header claiming localhost is not a direct local request.
export const hasForwardedHeaders=headers=>Object.keys(headers||{}).some(name=>{
 const key=name.toLowerCase();
 return key==='forwarded'||key==='x-real-ip'||key.startsWith('x-forwarded-');
});

export const isDirectLoopbackRequest=req=>isLoopback(req.socket?.remoteAddress)&&!hasForwardedHeaders(req.headers);
