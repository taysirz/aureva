'use strict';
const originalFetch=global.fetch;
global.fetch=async function(input,init={}){
  const url=String(input?.url||input);
  if(!url.startsWith('https://api.groq.com/openai/v1/chat/completions')) return originalFetch(input,init);
  const request=JSON.parse(String(init.body||'{}'));
  if(request.model!=='openai/gpt-oss-20b') throw new Error('Unexpected Groq Product model in mock request.');
  if(request.response_format?.type!=='json_schema' || request.response_format?.json_schema?.strict!==true) throw new Error('Groq product requests must use strict structured output.');
  const task=request.response_format.json_schema.name;
  const content=task==='aureva_product_command'
    ? {summary:'Snooze all notifications for 30 minutes',action:'snooze_notifications',minutes:30,thresholdMinutes:0,enforcement:'none',rationale:'A temporary quiet period matches your request.'}
    : {summary:'The database is healthy; syncing appears to be pending.',severity:'info',likelyCause:'sync_retry_pending',nextChecks:['Open Setup and check the last sync time.','Confirm the Render service is healthy.']};
  return new Response(JSON.stringify({model:request.model,choices:[{message:{content:JSON.stringify(content)}}]}),{status:200,headers:{'Content-Type':'application/json'}});
};
