'use strict';
const assert = require('node:assert/strict');
const { userFriendlyAIError } = require('../ai-error-messages');

const missingModel = userFriendlyAIError(new Error('Local Ollama could not find model "qwen2.5:3b". Run ollama pull qwen2.5:3b'));
assert.match(missingModel, /AURÉVA Powerhouse is not ready/i);
assert.match(missingModel, /garden, tracking, Focus and protection still work/i);
assert.doesNotMatch(missingModel, /ollama|qwen|pull/i);

const notConfigured = userFriendlyAIError('The primary cloud model API key is not configured on the server.');
assert.match(notConfigured, /not been fully connected/i);
assert.doesNotMatch(notConfigured, /api key|cloud model/i);

assert.match(userFriendlyAIError('Local AI is busy. Try again.'), /busy right now/i);
assert.match(userFriendlyAIError('The AI request timed out.'), /too long to respond/i);
assert.match(userFriendlyAIError('fetch failed: ECONNREFUSED'), /cannot reach its service/i);
assert.match(userFriendlyAIError('No active current data-sharing consent'), /paused until you review/i);
assert.match(userFriendlyAIError('Unexpected model failure'), /could not complete that request/i);
console.log('PASS AURÉVA AI fallback copy: provider/model setup failures are clear without leaking provider or model details');
