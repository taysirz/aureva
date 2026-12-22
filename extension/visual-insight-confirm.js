'use strict';
const $ = id => document.getElementById(id);
let pendingId = '';
let busy = false;
const TASKS = {
  describe: { title:'Describe this image', info:'Gemini will describe visible objects, layout and relevant context in the selected image.' },
  'explain-diagram': { title:'Explain this chart or diagram', info:'Gemini will explain the visible structure, labels and relationships in the selected chart or diagram.' },
  accessibility: { title:'Create an accessibility description', info:'Gemini will create a concise description intended to make the selected image easier to understand.' }
};
function setError(message) {
  $('error').textContent = String(message || 'The image could not be prepared.');
  $('error').classList.remove('hidden');
  $('content').classList.add('hidden');
}
async function boot() {
  const response = await chrome.runtime.sendMessage({ type:'AUREVA_GEMINI_GET_PENDING_VISUAL' });
  if (!response?.ok) { setError(response?.error || 'The image preview expired.'); return; }
  pendingId = response.id;
  const task = TASKS[response.task] || TASKS.describe;
  $('taskTitle').textContent = task.title;
  $('taskInfo').textContent = task.info;
  $('preview').src = response.dataUrl;
  $('imageMeta').textContent = `${response.width} × ${response.height} px · ${response.mimeType} · selected from ${response.sourceHost || 'webpage'} · resized and metadata-stripped locally`;
  $('content').classList.remove('hidden');
}
$('confirmConsent').addEventListener('change', () => { $('send').disabled = !pendingId || !$('confirmConsent').checked || busy; });
$('send').addEventListener('click', async () => {
  if (!pendingId || !$('confirmConsent').checked || busy) return;
  busy = true; $('send').disabled = true; $('cancel').disabled = true;
  $('status').textContent = 'Sending the selected image for AURÉVA Visual Insight…';
  try {
    const result = await chrome.runtime.sendMessage({ type:'AUREVA_GEMINI_CONFIRM_VISUAL', id:pendingId });
    if (!result?.ok) throw new Error(result?.error || 'Gemini could not complete the request.');
    $('status').textContent = 'Analysis complete. The result opened in a new tab.';
    $('status').classList.remove('error');
    setTimeout(() => window.close(), 900);
  } catch (error) {
    $('status').textContent = String(error?.message || 'The request failed.');
    $('status').classList.add('error');
    busy = false; $('cancel').disabled = false; $('send').disabled = !$('confirmConsent').checked;
  }
});
$('cancel').addEventListener('click', async () => {
  $('send').disabled = true; $('cancel').disabled = true;
  await chrome.runtime.sendMessage({ type:'AUREVA_GEMINI_CANCEL_VISUAL', id:pendingId }).catch(() => {});
  window.close();
});
void boot().catch(error => setError(error?.message || 'Could not load the image preview.'));
