'use strict';

function catalogLocation(privateImport) {
  const url = new URL(location.href || 'https://skill-atlas.invalid/');
  if (privateImport) url.searchParams.set('catalog', 'private');
  else url.searchParams.delete('catalog');
  return url.toString();
}

function setButtonLabel(id, label) {
  const btn = document.getElementById(id);
  if (!btn) return;
  const span = [...btn.children].find(c => c.tagName === 'SPAN');
  if (span) span.textContent = label;
  btn.setAttribute('aria-label', label);
}

function showImportError(msg) {
  const gate = document.getElementById('importGate');
  if (gate) gate.hidden = false;
  const ws = document.getElementById('webWorkspace');
  if (ws) ws.hidden = true;
  const error = document.getElementById('importError');
  if (error) { error.textContent = msg; error.hidden = false; }
  const status = document.getElementById('importStatus');
  if (status) status.textContent = '';
}

window.addEventListener('catalog-ready', event => {
  const bundled = event.detail?.is_bundled === true;
  const gate = document.getElementById('importGate');
  const ws = document.getElementById('webWorkspace');
  if (gate) gate.hidden = true;
  if (ws) ws.hidden = false;
  const evidenceBtn = document.getElementById('evidenceBtn');
  if (evidenceBtn) { evidenceBtn.disabled = false; evidenceBtn.hidden = false; }
  const startOver = document.getElementById('startOver');
  if (startOver) startOver.hidden = false;
  setButtonLabel('startOver', bundled ? 'Open private catalog' : 'Browse included');
  const privacy = document.getElementById('privacyLabel');
  if (privacy) privacy.textContent = bundled ? 'On-device · Never uploaded' : 'Private file · Tab only';
  const modePill = document.getElementById('summaryPrivacy');
  if (modePill) modePill.textContent = bundled ? 'On-device metadata' : 'Private JSON snapshot';
  const sumNote = document.getElementById('summaryPrivacySub');
  if (sumNote) sumNote.textContent = bundled ? 'No paths, hashes, or code' : 'Clears when you reload';
});

document.getElementById('startOver')?.addEventListener('click', () => {
  const isBundled = SkillAtlasData.status().is_bundled;
  location.href = catalogLocation(isBundled);
});
document.getElementById('importOpen')?.addEventListener('click', () => document.getElementById('catalogFile')?.click());
document.getElementById('demoOpen')?.addEventListener('click', () => {
  location.href = catalogLocation(false);
});

function bootCatalog() {
  const isPrivateMode = new URL(location.href || 'https://skill-atlas.invalid/').searchParams.get('catalog') === 'private';
  if (isPrivateMode) {
    const gate = document.getElementById('importGate');
    const ws = document.getElementById('webWorkspace');
    if (gate) gate.hidden = false;
    if (ws) ws.hidden = true;
    const startOver = document.getElementById('startOver');
    if (startOver) { startOver.hidden = false; setButtonLabel('startOver', 'Browse included'); }
    return;
  }
  const bundled = window.SkillAtlasBundledCatalog;
  if (!bundled) {
    showImportError('The included catalog could not load. Refresh the page or open your private JSON catalog.');
    return;
  }
  try {
    // Direct normalize — skips redundant stringify/encode/parse round-trip
    SkillAtlasData.importBundled(bundled);
    // Release duplicate raw object reference from window after normalization
    try { delete window.SkillAtlasBundledCatalog; } catch { window.SkillAtlasBundledCatalog = null; }
  } catch (err) {
    showImportError('Could not initialize the included catalog: ' + (err?.message || 'Unknown error'));
  }
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootCatalog, {once: true});
else queueMicrotask(bootCatalog);
