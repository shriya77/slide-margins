import './style.css';
import { PDFDocument } from 'pdf-lib';
import { build, buildPreviewPage, outputPageCount, DEFAULT_OPTIONS } from './pdf/layouts.js';
import { setupInstall } from './install.js';
import { setupFeedback } from './feedback.js';
import { setupInAppNotice } from './inapp.js';
import { setupCount, countPerson } from './count.js';

// pdf.js is big, so it loads only once there's something to preview.
const loadRenderer = () => import('./render.js');

// ---------- state ----------
/** @type {{id:number, file:File, name:string, bytes?:ArrayBuffer, doc?:PDFDocument, pages?:number, error?:string, sample?:boolean}[]} */
let files = [];
let nextId = 1;
let selectedId = null;
let previewIndex = 0;
/** @type {{name:string, blob:Blob}[]} */
let results = [];
let busy = false;

const $ = (id) => document.getElementById(id);
const el = {
  app: document.querySelector('.app'),
  drop: $('dropzone'),
  input: $('file-input'),
  sample: $('try-sample'),
  fileList: $('file-list'),
  form: $('options'),
  layoutHint: $('layout-hint'),
  paperField: $('paper-field'),
  spacingField: $('spacing-field'),
  combineRow: $('combine-row'),
  combine: $('combine'),
  process: $('process'),
  status: $('status'),
  results: $('results'),
  resultList: $('result-list'),
  downloadAll: $('download-all'),
  shareAll: $('share-all'),
  stage: $('preview-stage'),
  canvas: $('preview-canvas'),
  empty: $('preview-empty'),
  title: $('preview-title'),
  pager: $('pager'),
  prev: $('prev'),
  next: $('next'),
  pageLabel: $('page-label'),
};

const LAYOUT_HINTS = {
  margin: 'Note space beside every slide.',
  cornell: 'A cue column on the left and a summary strip at the bottom of every slide.',
  blank: 'A full page of note paper after every slide.',
  handout: 'Slides on portrait pages with lines for notes. Pick 1 per page for the slide on top and notes below.',
};

// ---------- options (remembered per browser) ----------
const PREF_KEY = 'slide-margins:options';

function readOptions() {
  const fd = new FormData(el.form);
  return {
    layout: fd.get('layout'),
    side: fd.get('side'),
    widthRatio: Number(fd.get('widthRatio')),
    style: fd.get('style'),
    spacingMm: Number(fd.get('spacingMm')),
    color: fd.get('color'),
    perSheet: Number(fd.get('perSheet')),
    sheet: fd.get('sheet'),
    noteSpace: fd.get('noteSpace') === 'true',
    combine: el.combine.checked,
  };
}

function restoreOptions() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(PREF_KEY) || 'null'); } catch { /* storage unavailable */ }
  const opts = { ...DEFAULT_OPTIONS, combine: false, ...(saved || {}) };
  for (const [name, value] of Object.entries(opts)) {
    if (name === 'combine') { el.combine.checked = !!value; continue; }
    const input = el.form.querySelector(`input[name="${name}"][value="${value}"]`);
    if (input) input.checked = true;
  }
  syncFields();
}

function saveOptions() {
  try { localStorage.setItem(PREF_KEY, JSON.stringify(readOptions())); } catch { /* ignore */ }
}

/** Show the options that apply to the chosen layout. */
function syncFields() {
  const o = readOptions();
  for (const fs of el.form.querySelectorAll('fieldset[data-for]')) {
    fs.hidden = !fs.dataset.for.split(' ').includes(o.layout);
  }
  el.layoutHint.textContent = LAYOUT_HINTS[o.layout] || '';
  const noPaper = o.layout === 'handout' && !o.noteSpace;
  el.paperField.disabled = noPaper;
  el.spacingField.disabled = noPaper || o.style === 'blank';
}

// ---------- files ----------
function isPdf(file) {
  return file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
}

// "Lecture 2" before "Lecture 10".
const byName = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

async function addFiles(fileList, { sample = false } = {}) {
  const all = [...fileList];
  const incoming = all.filter(isPdf).sort((a, b) => byName.compare(a.name, b.name));
  const skipped = all.length - incoming.length;
  if (!incoming.length) {
    setStatus(skipped ? 'Those don’t look like PDFs. Export your slides as a PDF first.' : '', true);
    return;
  }
  const added = incoming.map((file) => ({ id: nextId++, file, name: file.name, sample }));
  files.push(...added);
  if (selectedId == null) { selectedId = added[0].id; previewIndex = 0; }
  clearResults();
  renderFileList();
  setStatus(skipped ? (skipped === 1 ? 'Skipped 1 file that wasn’t a PDF.' : `Skipped ${skipped} files that weren’t PDFs.`) : '');

  // Parse each file so we know page counts and catch locked/broken PDFs early.
  await Promise.all(added.map(loadEntry));
  if (files.find((f) => f.id === selectedId)?.error) {
    selectedId = files.find((f) => f.doc)?.id ?? selectedId;
  }
  renderFileList();
  updateButtons();
  schedulePreview();
}

async function loadEntry(entry) {
  try {
    entry.bytes = await entry.file.arrayBuffer();
    entry.doc = await PDFDocument.load(entry.bytes, { updateMetadata: false });
    entry.pages = entry.doc.getPageCount();
  } catch (err) {
    entry.error = describeError(err);
  }
}

function describeError(err) {
  const msg = String((err && err.message) || err);
  if (/encrypt/i.test(msg)) return 'This PDF is locked by its author, so it can’t be changed. Ask for an unlocked copy.';
  return 'Couldn’t read this PDF. It may be damaged.';
}

function removeFile(id) {
  files = files.filter((f) => f.id !== id);
  if (selectedId === id) {
    selectedId = files.find((f) => !f.error)?.id ?? files[0]?.id ?? null;
    previewIndex = 0;
  }
  clearResults();
  renderFileList();
  updateButtons();
  schedulePreview();
}

function moveFile(id, delta) {
  const i = files.findIndex((f) => f.id === id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= files.length) return;
  [files[i], files[j]] = [files[j], files[i]];
  clearResults();
  renderFileList();
  // Keep keyboard focus on the arrow that was pressed.
  el.fileList.querySelector(`[data-move="${id}:${delta}"]`)?.focus();
}

const ICONS = {
  up: '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M4 10l4-4 4 4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  down: '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  x: '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
};

function iconButton(icon, label, onClick, attrs = {}) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'icon-btn';
  b.setAttribute('aria-label', label);
  b.title = label;
  b.innerHTML = ICONS[icon];
  for (const [k, v] of Object.entries(attrs)) b.setAttribute(k, v);
  b.addEventListener('click', (e) => { e.stopPropagation(); onClick(); });
  return b;
}

function renderFileList() {
  el.app.classList.toggle('has-files', files.length > 0);
  el.combineRow.hidden = readyFiles().length < 2;
  const many = files.length > 1;

  el.fileList.replaceChildren(
    ...files.map((f, idx) => {
      const li = document.createElement('li');
      li.className = 'file-item' + (f.id === selectedId ? ' active' : '') + (f.error ? ' error' : '');
      li.tabIndex = f.error ? -1 : 0;
      li.title = f.error ? f.error : 'Preview this file';

      const name = document.createElement('span');
      name.className = 'name';
      name.textContent = f.name;

      const meta = document.createElement('span');
      meta.className = 'meta';
      meta.textContent = f.error ? f.error : f.pages != null ? `${f.pages} page${f.pages === 1 ? '' : 's'}` : 'Reading…';

      li.append(name, meta);
      if (many) {
        const reorder = document.createElement('span');
        reorder.className = 'reorder';
        const up = iconButton('up', `Move ${f.name} up`, () => moveFile(f.id, -1), { 'data-move': `${f.id}:-1` });
        const down = iconButton('down', `Move ${f.name} down`, () => moveFile(f.id, 1), { 'data-move': `${f.id}:1` });
        up.disabled = idx === 0;
        down.disabled = idx === files.length - 1;
        reorder.append(up, down);
        li.append(reorder);
      }
      li.append(iconButton('x', `Remove ${f.name}`, () => removeFile(f.id)));

      const select = () => {
        if (f.error || f.id === selectedId) return;
        selectedId = f.id;
        previewIndex = 0;
        renderFileList();
        schedulePreview();
      };
      li.addEventListener('click', select);
      li.addEventListener('keydown', (e) => {
        if (e.target === li && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); select(); }
      });
      return li;
    }),
  );
}

function readyFiles() {
  return files.filter((f) => f.doc);
}

function updateButtons() {
  const ready = readyFiles();
  const o = readOptions();
  el.combineRow.hidden = ready.length < 2;
  el.process.disabled = busy || ready.length === 0;
  const verb = { margin: 'Add margins', cornell: 'Make Cornell notes', blank: 'Add note pages', handout: 'Make handout' }[o.layout];
  el.process.textContent = busy
    ? 'Working…'
    : ready.length > 1 && !o.combine ? `${verb} (${ready.length} files)` : verb;
}

function setStatus(text, isError = false) {
  el.status.textContent = text;
  el.status.classList.toggle('err', isError);
}

// ---------- preview ----------
let previewTimer = 0;
let previewToken = 0;

function schedulePreview() {
  clearTimeout(previewTimer);
  previewTimer = setTimeout(updatePreview, 60);
}

async function updatePreview() {
  const entry = files.find((f) => f.id === selectedId && f.doc);
  const token = ++previewToken;
  if (!entry) {
    el.canvas.hidden = true;
    el.empty.hidden = false;
    el.pager.hidden = true;
    el.title.textContent = 'Preview';
    return;
  }
  const o = readOptions();
  const total = outputPageCount(entry.pages, o);
  previewIndex = Math.max(0, Math.min(previewIndex, total - 1));
  el.title.textContent = entry.name;
  el.pager.hidden = total <= 1;
  el.pageLabel.textContent = `${o.layout === 'handout' ? 'Sheet ' : ''}${previewIndex + 1} / ${total}`;
  el.prev.disabled = previewIndex === 0;
  el.next.disabled = previewIndex >= total - 1;

  el.stage.classList.add('loading');
  try {
    const bytes = await buildPreviewPage(entry.doc, previewIndex, o);
    if (token !== previewToken) return; // a newer preview started
    const maxW = el.stage.clientWidth - 36;
    const maxH = Math.max(320, Math.min(window.innerHeight * 0.72, 760));
    const { renderFirstPage } = await loadRenderer();
    await renderFirstPage(bytes, el.canvas, { maxWidth: maxW, maxHeight: maxH, isStale: () => token !== previewToken });
    if (token !== previewToken) return;
    el.canvas.hidden = false;
    el.empty.hidden = true;
  } catch (err) {
    console.error(err);
    if (token === previewToken) setStatus('Couldn’t draw a preview of this page, but you can still make the file.', true);
  } finally {
    if (token === previewToken) el.stage.classList.remove('loading');
  }
}

// ---------- processing ----------
function outputName(base, o) {
  return base.replace(/\.pdf$/i, '') + (o.layout === 'handout' ? ' - handout.pdf' : ' - notes.pdf');
}

const tick = () => new Promise((r) => setTimeout(r, 16)); // let the status text paint

async function processAll() {
  const ready = readyFiles();
  if (!ready.length || busy) return;
  busy = true;
  updateButtons();
  clearResults();
  const o = readOptions();
  const out = [];
  let pages = 0;
  try {
    if (o.combine && ready.length > 1) {
      setStatus(`Combining ${ready.length} files…`);
      await tick();
      const bytes = await build(ready, o);
      out.push({ name: outputName('Combined slides', o), blob: new Blob([bytes], { type: 'application/pdf' }) });
      pages = outputPageCount(ready.reduce((n, f) => n + f.pages, 0), o);
    } else {
      for (let i = 0; i < ready.length; i++) {
        const f = ready[i];
        setStatus(ready.length > 1 ? `Working on ${i + 1} of ${ready.length}: ${f.name}` : 'Working…');
        await tick();
        const bytes = await build([f], o);
        out.push({ name: outputName(f.name, o), blob: new Blob([bytes], { type: 'application/pdf' }) });
        pages += outputPageCount(f.pages, o);
      }
    }
    results = out;
    renderResults();
    setStatus(`Done: ${pages} page${pages === 1 ? '' : 's'} ready.`);
    if (ready.some((f) => !f.sample)) countPerson();
  } catch (err) {
    console.error(err);
    setStatus('Something went wrong. Try that file on its own, or a different layout.', true);
  } finally {
    busy = false;
    updateButtons();
  }
}

function clearResults() {
  results = [];
  el.results.hidden = true;
  el.resultList.replaceChildren();
}

function canShareFiles(fileObjs) {
  try {
    return typeof navigator.canShare === 'function' && navigator.canShare({ files: fileObjs });
  } catch {
    return false;
  }
}

function asFiles(list) {
  return list.map((r) => new File([r.blob], r.name, { type: 'application/pdf' }));
}

function download(r) {
  const url = URL.createObjectURL(r.blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = r.name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

async function share(list) {
  try {
    await navigator.share({ files: asFiles(list) });
  } catch (err) {
    if (err && err.name === 'AbortError') return; // user closed the share sheet
    console.error(err);
    setStatus('Sharing didn’t work here. Use Download instead.', true);
  }
}

function renderResults() {
  if (!results.length) return;
  const shareable = canShareFiles(asFiles(results.slice(0, 1)));
  el.shareAll.hidden = !(shareable && results.length > 1 && canShareFiles(asFiles(results)));
  el.downloadAll.hidden = results.length < 2;

  el.resultList.replaceChildren(
    ...results.map((r) => {
      const li = document.createElement('li');
      li.className = 'result-item';
      const name = document.createElement('span');
      name.className = 'name';
      name.textContent = r.name;
      li.append(name);
      if (shareable) {
        const s = document.createElement('button');
        s.type = 'button';
        s.className = 'secondary';
        s.textContent = 'Send to app';
        s.addEventListener('click', () => share([r]));
        li.append(s);
      }
      const d = document.createElement('button');
      d.type = 'button';
      d.className = 'secondary';
      d.textContent = 'Download';
      d.addEventListener('click', () => download(r));
      li.append(d);
      return li;
    }),
  );
  el.results.hidden = false;
}

async function downloadAll() {
  for (const r of results) {
    download(r);
    // Browsers can drop rapid back-to-back downloads; space them out a little.
    await new Promise((res) => setTimeout(res, 350));
  }
}

// ---------- wiring ----------
el.input.addEventListener('change', () => {
  addFiles(el.input.files);
  el.input.value = '';
});
el.sample.addEventListener('click', async () => {
  el.sample.disabled = true;
  try {
    const { makeSample } = await import('./sample.js');
    await addFiles([await makeSample()], { sample: true });
    el.app.scrollIntoView({ behavior: 'smooth', block: 'start' }); // on phones the preview sits at the top
  } catch (err) {
    console.error(err);
    setStatus('Couldn’t load the sample. Try one of your own PDFs.', true);
  } finally {
    el.sample.disabled = false;
  }
});
el.drop.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); el.input.click(); }
});
for (const type of ['dragenter', 'dragover']) {
  el.drop.addEventListener(type, (e) => { e.preventDefault(); el.drop.classList.add('drag'); });
}
for (const type of ['dragleave', 'drop']) {
  el.drop.addEventListener(type, () => el.drop.classList.remove('drag'));
}
el.drop.addEventListener('drop', (e) => {
  e.preventDefault();
  if (e.dataTransfer?.files?.length) addFiles(e.dataTransfer.files);
});
// Dropping anywhere else on the page shouldn't navigate away to the PDF.
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => {
  e.preventDefault();
  if (!el.drop.contains(e.target) && e.dataTransfer?.files?.length) addFiles(e.dataTransfer.files);
});

let lastLayout = null;
el.form.addEventListener('change', () => {
  const o = readOptions();
  if (o.layout !== lastLayout) { previewIndex = 0; lastLayout = o.layout; }
  syncFields();
  saveOptions();
  clearResults();
  updateButtons();
  if (files.length) setStatus('');
  schedulePreview();
});

el.process.addEventListener('click', processAll);
el.downloadAll.addEventListener('click', downloadAll);
el.shareAll.addEventListener('click', () => share(results));
el.prev.addEventListener('click', () => { previewIndex--; schedulePreview(); });
el.next.addEventListener('click', () => { previewIndex++; schedulePreview(); });

let resizeTimer = 0;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(schedulePreview, 150);
});

restoreOptions();
lastLayout = readOptions().layout;
updateButtons();
setupInstall();
setupInAppNotice();
setupCount();
setupFeedback({
  // Which layout they were on and their browser, to help reproduce requests.
  getContext: () => `layout: ${readOptions().layout} | ${navigator.userAgent}`,
});
