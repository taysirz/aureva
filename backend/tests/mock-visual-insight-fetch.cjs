'use strict';
const originalFetch=global.fetch;
global.fetch=async(input,init={})=>{
  const url=String(input);
  if(url.startsWith('https://generativelanguage.googleapis.com/')){
    const body=JSON.parse(String(init.body||'{}'));
    if(body.store!==false) throw new Error('Gemini Interactions must use store:false.');
    if(!Array.isArray(body.input) || !body.input.some(item=>item.type==='image') || !body.input.some(item=>item.type==='text')) throw new Error('Gemini visual input must contain image and text blocks.');
    if(!init.headers?.['x-goog-api-key']) throw new Error('Gemini API key must be sent only in the server-side header.');
    return new Response(JSON.stringify({
      model:'gemini-3.8-flash',
      output_text:JSON.stringify({summary:'A simple diagram with three connected stages.',details:['Three boxes are connected by arrows.','The labels are legible.'],accessibilityDescription:'Three rectangular boxes arranged left to right and connected by arrows.',contentType:'diagram',uncertainties:[]})
    }),{status:200,headers:{'Content-Type':'application/json'}});
  }
  return originalFetch(input,init);
};
