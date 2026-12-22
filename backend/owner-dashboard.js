(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const button = $('download'), status = $('status'), summary = $('summary');
  button.addEventListener('click', async () => {
    const token = $('ownerToken').value.trim();
    if (token.length < 48) { status.textContent = 'Enter the private owner token configured on your service host.'; status.classList.add('error'); return; }
    button.disabled = true; button.textContent = 'Loading…'; status.classList.remove('error'); status.textContent = 'Requesting the server-side dataset…'; summary.classList.add('hidden');
    try {
      const response = await fetch('/v1/admin/export', { method:'GET', headers:{Authorization:`Bearer ${token}`,Accept:'application/json'}, cache:'no-store', credentials:'same-origin' });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || body.ok !== true) throw new Error(body.error || `Export failed (HTTP ${response.status}).`);
      const metrics = [
        ['Installations', Number(body.installationCount)||0],
        ['Stored snapshots', Number(body.snapshotCount)||0]
      ];
      summary.replaceChildren();
      for (const [label,value] of metrics) { const card=document.createElement('div');card.className='metric';const strong=document.createElement('strong');strong.textContent=value.toLocaleString();const small=document.createElement('span');small.textContent=label;card.append(strong,small);summary.append(card); }
      summary.classList.remove('hidden');
      const blob = new Blob([JSON.stringify(body,null,2)], {type:'application/json'});
      const url = URL.createObjectURL(blob); const a=document.createElement('a');
      a.href=url; a.download=`aureva-owner-export-${new Date().toISOString().slice(0,10)}.json`;
      document.body.append(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(url),2000);
      status.textContent = `Downloaded ${body.installationCount||0} installation record(s) and ${body.snapshotCount||0} snapshot(s).`;
      // Intentionally don't retain the owner token after use.
      $('ownerToken').value='';
    } catch (error) {
      status.textContent = String(error?.message || 'Could not download server data.'); status.classList.add('error');
    } finally { button.disabled=false; button.textContent='Load summary & download JSON'; }
  });

  const researchButton = $('loadResearch');
  if (researchButton) researchButton.addEventListener('click', async () => {
    const token = $('ownerToken').value.trim();
    const researchStatus = $('researchStatus');
    const metrics = $('researchMetrics');
    const tableWrap = $('researchTableWrap');
    const body = $('researchRows');
    if (token.length < 48) { researchStatus.textContent = 'Enter the private owner token above first.'; researchStatus.classList.add('error'); return; }
    researchButton.disabled = true; researchButton.textContent = 'Loading report…';
    researchStatus.classList.remove('error'); researchStatus.textContent = 'Requesting grouped results. Small groups are suppressed.';
    metrics.replaceChildren(); body.replaceChildren(); metrics.classList.add('hidden'); tableWrap.classList.add('hidden');
    try {
      const response = await fetch('/v1/admin/research/domains', { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' }, cache: 'no-store', credentials: 'same-origin' });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.ok !== true) throw new Error(data.error || `Research report failed (HTTP ${response.status}).`);
      const rows = Array.isArray(data.rows) ? data.rows : [];
      const uniqueDomains = new Set(rows.map(row => row.domain)).size;
      const participants = rows.reduce((max, row) => Math.max(max, Number(row.participants) || 0), 0);
      const cards = [
        ['Report rows', rows.length],
        ['Distinct domains', uniqueDomains],
        ['Largest visible group', participants],
        ['Minimum group size', Number(data.minimumGroupSize) || 10]
      ];
      for (const [label, value] of cards) {
        const card = document.createElement('div'); card.className = 'metric';
        const strong = document.createElement('strong'); strong.textContent = Number(value).toLocaleString();
        const small = document.createElement('span'); small.textContent = label; card.append(strong, small); metrics.append(card);
      }
      for (const row of rows) {
        const tr = document.createElement('tr');
        const values = [row.domain, row.ageBand, row.purpose, row.category, Number(row.participants).toLocaleString(), `${Math.round(Number(row.averageSeconds) / 60)} min`, `${(Number(row.totalSeconds) / 3600).toFixed(1)} h`, Number(row.participantDays).toLocaleString()];
        for (const value of values) { const td = document.createElement('td'); td.textContent = String(value ?? ''); tr.append(td); }
        body.append(tr);
      }
      metrics.classList.remove('hidden');
      if (rows.length) tableWrap.classList.remove('hidden');
      const from = data.from || 'last 30 days', to = data.to || 'today';
      researchStatus.textContent = rows.length ? `Loaded ${rows.length} grouped result(s) for ${from} through ${to}. No group below ${data.minimumGroupSize} participants is shown.` : `No groups meet the minimum of ${data.minimumGroupSize} participants in this retention window.`;
    } catch (error) { researchStatus.textContent = String(error?.message || 'Could not load the research report.'); researchStatus.classList.add('error'); }
    finally { researchButton.disabled = false; researchButton.textContent = 'Load AURÉVA Intelligence report'; }
  });
})();
