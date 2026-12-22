'use strict';
const assert=require('node:assert/strict');
require('../visual-image-tools.js');
const g=globalThis.AurevaVisualTools;
assert.equal(g.isSafePublicImageUrl('https://images.example.com/a.png'),true);
for (const url of ['file:///etc/passwd','http://localhost/a.png','http://127.0.0.1/a.png','http://192.168.1.4/a.png','http://10.0.0.2/a.png','http://172.16.0.4/a.png','http://router.local/a.png','https://user:pass@example.com/a.png']) assert.equal(g.isSafePublicImageUrl(url),false,url);
const source=Uint8Array.from([137,80,78,71,13,10,26,10,0]).buffer;
assert.equal(g.toBase64(source),'iVBORw0KGgoA');
assert.equal(g.ALLOWED_MIME.has('image/jpeg'),true);
assert.equal(g.ALLOWED_MIME.has('image/svg+xml'),false);
console.log('PASS  Gemini visual extension: allowlisted image formats, safe public URL checks and bounded base64 conversion');

(async()=>{
  const oldBitmap=globalThis.createImageBitmap, oldCanvas=globalThis.OffscreenCanvas;
  globalThis.createImageBitmap=async()=>({width:3200,height:1600,close(){}});
  globalThis.OffscreenCanvas=class {
    constructor(width,height){this.width=width;this.height=height;}
    getContext(){return {drawImage(){}};}
    async convertToBlob(options){assert.equal(options.type,'image/webp');return new Blob([Buffer.from('RIFF0000WEBP0')],{type:'image/webp'});}
  };
  try {
    const raw=Buffer.from('image-data');
    const input=raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength);
    const safe=await g.sanitizeAndDownscale(input,'image/png');
    assert.equal(safe.mimeType,'image/webp');
    assert.equal(safe.width,1600); assert.equal(safe.height,800);
    assert.equal(safe.buffer.byteLength,13);
  } finally {
    if(oldBitmap===undefined) delete globalThis.createImageBitmap; else globalThis.createImageBitmap=oldBitmap;
    if(oldCanvas===undefined) delete globalThis.OffscreenCanvas; else globalThis.OffscreenCanvas=oldCanvas;
  }
  console.log('PASS  Gemini image sanitisation: re-encoding, dimension cap and metadata-free WebP output');
})().catch(error=>{console.error(error);process.exitCode=1;});
