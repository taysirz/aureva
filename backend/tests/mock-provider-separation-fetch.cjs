'use strict';
const originalFetch = global.fetch.bind(global);
global.__aurevaProviderCalls = [];
global.fetch = async (input, init = {}) => {
  const url = String(input?.url || input);
  if (url.startsWith('https://ollama.com/api/chat')) {
    global.__aurevaProviderCalls.push({ provider: 'ollama', url, authorization: String(init.headers?.Authorization || init.headers?.authorization || '') });
    return new Response(JSON.stringify({ model: 'test-ollama-cloud-model', message: { content: 'Greenhouse AI is responding.' } }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }
  if (url.startsWith('https://api.groq.com/')) {
    global.__aurevaProviderCalls.push({ provider: 'groq', url });
    return new Response(JSON.stringify({ error: { message: 'Unexpected generic Groq call in provider-separation test.' } }), { status: 500, headers: { 'Content-Type': 'application/json' } });
  }
  return originalFetch(input, init);
};
