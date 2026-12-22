'use strict';

/**
 * Convert internal model/service failures into clear AURÉVA-facing copy.
 * Provider details stay in server logs and are never required by the consumer UI.
 */
function userFriendlyAIError(error) {
  const message = String(error?.message || error || '').toLowerCase();

  if (/local ollama|could not reach.*ollama|could not find model|model .*(not found|not installed)|ollama.*(not running|unavailable)/i.test(message)) {
    return 'AURÉVA Powerhouse is not ready on this service yet. Its intelligence connection needs attention from the service administrator. Your garden, tracking, Focus and protection still work.';
  }
  if (/not configured|api.?key|missing credential|service has not been connected|invalid.*service address/i.test(message)) {
    return 'AURÉVA Powerhouse has not been fully connected yet. Your garden, tracking, Focus and protection continue to work while the intelligence service is being set up.';
  }
  if (/429|rate.?limit|quota|busy|too many requests/i.test(message)) {
    return 'AURÉVA Powerhouse is busy right now. Wait a moment and try again. Your other AURÉVA features are unaffected.';
  }
  if (/timeout|timed out|aborterror|aborted/i.test(message)) {
    return 'AURÉVA Powerhouse took too long to respond. Try again in a moment. Your other AURÉVA features are unaffected.';
  }
  if (/failed to fetch|fetch failed|network|econnrefused|enotfound|offline|could not connect|could not reach/i.test(message)) {
    return 'AURÉVA Powerhouse cannot reach its service right now. Check the connection and try again later. Your garden, tracking, Focus and protection continue to work.';
  }
  if (/consent|sharing choice|data-sharing/i.test(message)) {
    return 'AURÉVA Powerhouse is paused until you review your data-sharing choice in Settings.';
  }
  if (/401|403|unauthori[sz]ed|token|session/i.test(message)) {
    return 'AURÉVA Powerhouse needs a secure reconnection. Open Settings and check your account and service connection.';
  }
  return 'AURÉVA Powerhouse could not complete that request. Your garden, tracking, Focus and protection still work. Please try again shortly.';
}

module.exports = { userFriendlyAIError };
