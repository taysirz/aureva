'use strict';
const $ = id => document.getElementById(id);
function textList(id, items) {
  const target = $(id); target.replaceChildren();
  for (const value of Array.isArray(items) ? items : []) {
    const li = document.createElement('li'); li.textContent = String(value).slice(0, 220); target.append(li);
  }
  if (!target.children.length) { const li=document.createElement('li'); li.textContent='No additional details were returned.'; target.append(li); }
}
async function boot() {
  const { aurevaVisualInsightProviderInsight: insight } = await chrome.storage.session.get('aurevaVisualInsightProviderInsight');
  if (!insight) { $('errorCard').textContent='No recent visual analysis was found. Right-click an image in Chrome and choose an AURÉVA Visual Insight action.'; $('errorCard').classList.remove('hidden'); return; }
  if (insight.ok !== true || !insight.result) {
    $('errorCard').textContent=String(insight.error || 'The visual analysis could not be completed.');
    $('errorCard').classList.remove('hidden'); return;
  }
  const result=insight.result;
  $('result').classList.remove('hidden');
  $('contentType').textContent=String(result.contentType || 'unknown').replace(/-/g,' ');
  $('model').textContent='AURÉVA Visual Insight';
  $('summary').textContent=String(result.summary || 'No summary was returned.');
  textList('details',result.details);
  $('accessibility').textContent=String(result.accessibilityDescription || 'No accessibility description was returned.');
  textList('uncertainties',result.uncertainties);
  if (!(result.uncertainties || []).length) $('uncertaintyCard').classList.add('hidden');
  $('timestamp').textContent=`Analysed ${insight.savedAt ? new Date(insight.savedAt).toLocaleString() : 'just now'} · Image not retained by AURÉVA.`;
}
$('copy').addEventListener('click',async()=>{
  const result=$('result');
  if (result.classList.contains('hidden')) return;
  const text=[$('summary').textContent,'Details:',...Array.from($('details').children,x=>`- ${x.textContent}`),'Accessibility:',$('accessibility').textContent].join('\n');
  try { await navigator.clipboard.writeText(text); $('copy').textContent='Copied'; } catch { $('copy').textContent='Copy unavailable'; }
});
$('close').addEventListener('click',()=>window.close());
void boot().catch(error=>{ $('errorCard').textContent=String(error?.message || 'Could not load the visual insight.'); $('errorCard').classList.remove('hidden'); });
