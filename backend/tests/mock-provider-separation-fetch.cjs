'use strict';
const originalFetch = global.fetch.bind(global);
global.__aurevaProviderCalls = [];
global.__groqJsonValidationFailedOnce = false;
global.fetch = async (input, init = {}) => {
  const url = String(input?.url || input);
  const headers = init.headers || {};
  const authorization = String(headers.Authorization || headers.authorization || '');
  if (url.startsWith('https://api.cloudflare.com/client/v4/accounts/') && url.includes('/ai/v1/responses')) {
    if (authorization !== `Bearer ${process.env.MOCK_CLOUDFLARE_TOKEN}`) {
      return new Response(JSON.stringify({ success: false, errors: [{ code: 10000, message: 'Invalid mock Cloudflare token.' }] }), { status: 401, headers: { 'Content-Type': 'application/json' } });
    }
    const requestPayload = JSON.parse(init.body || '{}');
    if (typeof requestPayload.input !== 'string' || requestPayload.reasoning?.effort !== 'low' || Number(requestPayload.max_output_tokens) < 2048 || requestPayload.stream !== false) {
      throw new Error('Cloudflare GPT-OSS Responses API request is missing required settings.');
    }
    const status = Number(process.env.MOCK_CLOUDFLARE_STATUS || 200);
    if (status !== 200) {
      return new Response(JSON.stringify({
        success: false,
        errors: [{ code: 3036, message: 'You have used up your daily free allocation of 10,000 neurons.' }]
      }), { status, headers: { 'Content-Type': 'application/json' } });
    }
    const text = requestPayload.input.includes('Return valid JSON only with exactly')
      ? JSON.stringify({ summary: 'A steady, balanced plan.', objectives: [
          { label: 'Study one topic', type: 'studying', targetMinutes: 25 },
          { label: 'Take a movement break', type: 'exercise', targetMinutes: 10 },
          { label: 'Rest and recharge', type: 'rest', targetMinutes: 15 }
        ], strategy: 'Keep the plan flexible.', focusMinutes: 25 })
      : 'AURÉVA AI is responding through Cloudflare.';
    return new Response(JSON.stringify({
      id: 'resp_mock_cloudflare',
      model: '@cf/openai/gpt-oss-20b',
      output: [{ type: 'message', role: 'assistant', content: [{ type: 'output_text', text }] }]
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }
  if (url.startsWith('https://api.groq.com/openai/v1/chat/completions')) {
    if (authorization !== `Bearer ${process.env.MOCK_GROQ_KEY}`) {
      return new Response(JSON.stringify({ error: { message: 'Invalid mock Groq key.' } }), { status: 401, headers: { 'Content-Type': 'application/json' } });
    }
    const requestPayload = JSON.parse(init.body || '{}');
    if (requestPayload.reasoning_effort !== 'low' || requestPayload.include_reasoning !== false || Object.hasOwn(requestPayload, 'reasoning_format')
      || requestPayload.messages?.length !== 1 || requestPayload.messages[0]?.role !== 'user'
      || Number(requestPayload.max_completion_tokens) < 2048) {
      return new Response(JSON.stringify({ error: { message: 'GPT-OSS user-message and reasoning settings are required.' } }), { status: 400, headers: { 'Content-Type': 'application/json' } });
    }
    const isJsonRequest = requestPayload.response_format?.type === 'json_object';
    if (isJsonRequest && process.env.MOCK_GROQ_JSON_VALIDATION_ONCE === 'true' && !global.__groqJsonValidationFailedOnce) {
      global.__groqJsonValidationFailedOnce = true;
      return new Response(JSON.stringify({ error: { message: 'Failed to validate JSON. Please adjust your prompt.' } }), { status: 400, headers: { 'Content-Type': 'application/json' } });
    }
    const text = requestPayload.messages[0].content.includes('Return valid JSON only with exactly')
      ? JSON.stringify({ summary: 'A steady, balanced plan.', objectives: [
          { label: 'Study one topic', type: 'studying', targetMinutes: 25 },
          { label: 'Take a movement break', type: 'exercise', targetMinutes: 10 },
          { label: 'Rest and recharge', type: 'rest', targetMinutes: 15 }
        ], strategy: 'Keep the plan flexible.', focusMinutes: 25 })
      : 'AURÉVA AI is responding through Groq.';
    return new Response(JSON.stringify({
      model: 'openai/gpt-oss-20b',
      choices: [{ message: { role: 'assistant', content: text } }]
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }
  return originalFetch(input, init);
};
