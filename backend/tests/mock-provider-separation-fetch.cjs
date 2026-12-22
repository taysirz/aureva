'use strict';
const originalFetch = global.fetch.bind(global);
global.__aurevaProviderCalls = [];
global.fetch = async (input, init = {}) => {
  const url = String(input?.url || input);
  const headers = init.headers || {};
  const authorization = String(headers.Authorization || headers.authorization || '');
  if (url.startsWith('https://api.cloudflare.com/client/v4/accounts/') && url.includes('/ai/v1/chat/completions')) {
    if (authorization !== `Bearer ${process.env.MOCK_CLOUDFLARE_TOKEN}`) {
      return new Response(JSON.stringify({ success: false, errors: [{ code: 10000, message: 'Invalid mock Cloudflare token.' }] }), { status: 401, headers: { 'Content-Type': 'application/json' } });
    }
    const requestPayload = JSON.parse(init.body || '{}');
    if (Number(requestPayload.max_tokens) < 1024) throw new Error('Cloudflare GPT-OSS request must reserve enough completion tokens for a final answer.');
    const status = Number(process.env.MOCK_CLOUDFLARE_STATUS || 200);
    if (status !== 200) {
      return new Response(JSON.stringify({
        success: false,
        errors: [{ code: 3036, message: 'You have used up your daily free allocation of 10,000 neurons.' }]
      }), { status, headers: { 'Content-Type': 'application/json' } });
    }
    return new Response(JSON.stringify({
      model: '@cf/openai/gpt-oss-20b',
      choices: [{ message: { role: 'assistant', content: [{ type: 'text', text: 'AURÉVA AI is responding through Cloudflare.' }] } }]
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }
  if (url.startsWith('https://api.groq.com/openai/v1/chat/completions')) {
    if (authorization !== `Bearer ${process.env.MOCK_GROQ_KEY}`) {
      return new Response(JSON.stringify({ error: { message: 'Invalid mock Groq key.' } }), { status: 401, headers: { 'Content-Type': 'application/json' } });
    }
    const requestPayload = JSON.parse(init.body || '{}');
    if (requestPayload.reasoning_effort !== 'low' || requestPayload.include_reasoning !== false || Object.hasOwn(requestPayload, 'reasoning_format')) {
      return new Response(JSON.stringify({ error: { message: 'GPT-OSS reasoning settings are required for the Groq compatibility test.' } }), { status: 400, headers: { 'Content-Type': 'application/json' } });
    }
    return new Response(JSON.stringify({
      model: 'openai/gpt-oss-20b',
      choices: [{ message: { role: 'assistant', content: 'AURÉVA AI is responding through Groq.' } }]
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }
  return originalFetch(input, init);
};
