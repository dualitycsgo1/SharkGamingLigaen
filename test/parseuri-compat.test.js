import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import parse from '../lhm/vendor/parseuri-compat/index.cjs';

const require=createRequire(new URL('../lhm/package.json',import.meta.url));

test('Both Socket.IO 2 and Engine.IO resolve the callable compatibility module',()=>{
 const socketRequire=createRequire(require.resolve('socket.io-client'));
 const engineRequire=createRequire(require.resolve('engine.io-client'));
 assert.equal(typeof parse,'function');
 assert.equal(socketRequire('parseuri'),parse);
 assert.equal(engineRequire('parseuri'),parse);
});

test('Local IPv4, localhost and IPv6 URLs retain Socket.IO connection fields',()=>{
 for(const [input,protocol,host,port,ipv6]of [
  ['http://127.0.0.1:1349','http','127.0.0.1','1349',false],
  ['http://localhost:1349','http','localhost','1349',false],
  ['ws://[::1]:1349/socket.io/?EIO=3&transport=websocket','ws','::1','1349',true],
  ['wss://example.com/socket.io/','wss','example.com','',false],
  ['localhost:1349','','localhost','1349',false]
 ]){
  const parsed=parse(input);
  assert.equal(parsed.source,input);assert.equal(parsed.protocol,protocol);
  assert.equal(parsed.host,host);assert.equal(parsed.port,port);assert.equal(!!parsed.ipv6uri,ipv6);
 }
});

test('The legacy Socket.IO URL helper still resolves relative namespaces and default ports',()=>{
 const url=require('socket.io-client/lib/url');
 const loc={protocol:'http:',host:'localhost:1349',port:'1349'};
 for(const [input,host,port,path]of [
  [undefined,'localhost','1349','/'],['/room','localhost','1349','/room'],
  ['//example.com/room','example.com','80','/room'],
  ['example.com/room','example.com','80','/room'],
  ['http://localhost:80','localhost','80','/'],
  ['https://example.com:443','example.com','443','/'],
  ['ws://[::1]:80','::1','80','/']
 ]){
  const parsed=url(input,loc);
  assert.equal(parsed.host,host);assert.equal(parsed.port,port);assert.equal(parsed.path,path);
 }
 assert.equal(url('ws://[::1]:1349',loc).id,'ws://[::1]:1349');
});

test('Paths, encoded queries and user information retain the legacy data contract',()=>{
 const parsed=parse('https://user:pass@example.com/a/b.html?repeat=1&repeat=2&encoded=%2F+x#part');
 assert.equal(parsed.user,'user');assert.equal(parsed.password,'pass');assert.equal(parsed.userInfo,'user:pass');
 assert.equal(parsed.authority,'user:pass@example.com');assert.equal(parsed.directory,'/a/');
 assert.equal(parsed.file,'b.html');assert.deepEqual(parsed.pathNames,['a','b.html']);
 assert.equal(parsed.query,'repeat=1&repeat=2&encoded=%2F+x');
 assert.deepEqual(parsed.queryKey,{repeat:'2',encoded:'%2F+x'});assert.equal(parsed.anchor,'part');
 assert.equal(parse('http://localhost:1349').path,'');
 assert.equal(parse('http://localhost:1349/').path,'/');
 const keys=parse('http://localhost/?__proto__=value&constructor=other').queryKey;
 assert.equal(Object.getPrototypeOf(keys),Object.prototype);assert.equal(keys.__proto__,'value');
});

test('The advisory long-URL payload is rejected without the original regex parser',()=>{
 assert.throws(()=>parse('http://example.com/'+'a'.repeat(30000)+'?key=value'),RangeError);
 assert.throws(()=>parse('a'.repeat(8001)),RangeError);
 for(const input of ['file:///private','ftp://example.com/file','http://[::1','http://example.com:bad'])assert.throws(()=>parse(input),TypeError);
 for(const input of [null,undefined,123,{}])assert.throws(()=>parse(input),TypeError);
});
