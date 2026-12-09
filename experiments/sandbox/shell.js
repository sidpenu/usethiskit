// SPDX-License-Identifier: AGPL-3.0-or-later
// Runs in the trusted shell page during the sandbox experiment.
// It records the frame's report and performs "save through the shell".
window.__report = null;
window.__saved = [];
window.__sw = 'not requested';
window.__runnerSw = 'not requested';

addEventListener('message', (e) => {
  const frame = document.getElementById('f');
  const helper = document.getElementById('swhelper');
  const m = e.data;
  if (!m || typeof m !== 'object') return;
  if (helper && e.source === helper.contentWindow && m.type === 'runner-sw') {
    window.__runnerSw = String(m.state);
    return;
  }
  if (!frame || e.source !== frame.contentWindow) return;
  if (m.type === 'report') window.__report = m.data;
  if (m.type === 'save' && m.buffer instanceof ArrayBuffer && typeof m.name === 'string') {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([m.buffer], { type: 'application/octet-stream' }));
    a.download = m.name.replace(/[^\w.-]/g, '_').slice(0, 80);
    document.body.append(a);
    a.click();
    a.remove();
    window.__saved.push(a.download);
  }
});

if (new URLSearchParams(location.search).get('sw') === '1') {
  if ('serviceWorker' in navigator) {
    window.__sw = 'registering';
    navigator.serviceWorker
      .register('/sw.js')
      .then(() => navigator.serviceWorker.ready)
      .then(() => { window.__sw = 'ready'; })
      .catch((e) => { window.__sw = 'failed: ' + e.name; });
  } else {
    window.__sw = 'unsupported';
  }
}
