import { fileIcons } from '../../yhwh-default/src/file-icons.js';
import './quick-find.css';

const recentKey = 'yhwh:android:recent-files';
const resultLimit = 30;
export const isNote = path => /\.(?:md|markdown)$/i.test(path);
const entryLimit = 5000;
const folderLimit = 320;
const basename = path => path.slice(path.lastIndexOf('/') + 1);
const parent = path => path.slice(0, path.lastIndexOf('/')) || '/';
const within = (path, folder) => folder === '/' || path === folder || path.startsWith(folder + '/');
const fold = text => text.normalize('NFKD').replace(/\p{Mark}/gu, '').toLowerCase();

export function recentMobileFiles() {
  try {
    const saved = JSON.parse(localStorage.getItem(recentKey));
    return Array.isArray(saved) ? saved.filter(path => typeof path === 'string' && path.startsWith('/')).slice(0, 12) : [];
  } catch { return []; }
}

export function rememberQuickFile(file) {
  if (!file?.path?.startsWith('/')) return;
  try { localStorage.setItem(recentKey, JSON.stringify([file.path, ...recentMobileFiles().filter(path => path !== file.path)].slice(0, 12))); }
  catch { /* The open tabs remain available when storage is disabled. */ }
}

function termScore(name, path, term) {
  if (name === term) return 0;
  if (name.startsWith(term)) return 2;
  if (name.includes(term)) return 6;
  if (path.includes(term)) return 12;
  if (term.length < 3) return Infinity;
  let position = -1;
  for (const letter of term) {
    position = name.indexOf(letter, position + 1);
    if (position < 0) return Infinity;
  }
  return 20 + position / name.length;
}

function matching(entries, query, cwd) {
  const terms = fold(query).trim().split(/\s+/);
  const scores = [];
  for (const entry of entries) {
    const name = fold(entry.name), path = fold(entry.path);
    const score = terms.reduce((sum, term) => sum + termScore(name, path, term), 0);
    if (Number.isFinite(score)) scores.push({ entry, score: score + (parent(entry.path) === cwd ? 0 : 1) });
  }
  return scores.sort((a, b) => a.score - b.score || a.entry.name.localeCompare(b.entry.name)
    || a.entry.path.localeCompare(b.entry.path)).slice(0, resultLimit).map(({ entry }) => entry);
}

export function showQuickFind({ app, sheet, storage, query = '', onChoose, notesOnly = false, directory }) {
  const tab = app.active();
  if (!tab) return;
  const cwd = directory || tab.cwd;
  const root = tab.worldRoot || storage.mountRoot(cwd);
  const showHidden = tab.config.values.show_hidden === 'true';
  const title = notesOnly ? 'Find a note' : onChoose ? 'Link to a file' : 'Find a file';
  const dialog = sheet(title);
  const content = dialog.querySelector('.mobile-sheet-content');
  content.classList.add('mobile-quick-find');
  content.innerHTML = `<form class="mobile-quick-query">
    <input type="search" aria-label="${title}" placeholder="Filename or path" autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false" enterkeyhint="go">
  </form>
  <div class="mobile-quick-scope"><span></span><button type="button"></button></div>
  <ul aria-label="File results"></ul><p class="mobile-quick-status" role="status"></p>`;
  const form = content.querySelector('form'), input = form.querySelector('input');
  const scopeLabel = content.querySelector('.mobile-quick-scope span');
  const scopeButton = content.querySelector('.mobile-quick-scope button');
  const list = content.querySelector('ul'), status = content.querySelector('[role="status"]');
  input.value = query;
  const live = () => dialog.open && dialog.contains(input) && tab === app.active();

  let scope = cwd, index, shown = [];
  const canShow = (path, base) => showHidden || !path.slice(base.length).split('/').some(part => part.startsWith('.'));
  const recentPaths = [...new Set([tab.file?.path, ...recentMobileFiles(), ...app.tabs.map(item => item.file?.path)].filter(Boolean))];

  function choose(entry) {
    if (!live() || !entry) return;
    dialog.close();
    Promise.resolve().then(() => {
      if (onChoose) return onChoose(entry.path);
      if (entry.directory) return app.showFilesAt(entry.path);
      const outside = tab.worldRoot && !within(entry.path, tab.worldRoot);
      const separate = outside || (tab.dirty && tab.file?.path !== entry.path);
      return app.openFile(entry.path, tab, { keepDirectory: !outside, newTab: Boolean(separate) });
    }).catch(error => app.notice(error.message));
  }

  function row(entry) {
    const item = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('aria-label', entry.name);
    button.setAttribute('aria-description', parent(entry.path));
    button.innerHTML = (entry.directory ? fileIcons.folder : fileIcons.file) + '<span><strong></strong><small></small></span>';
    button.querySelector('strong').textContent = entry.name;
    button.querySelector('small').textContent = parent(entry.path);
    button.onclick = () => choose(entry);
    item.append(button);
    return item;
  }

  function render(current) {
    if (!live() || current !== index) return;
    const value = input.value.trim();
    const entries = [...current.entries.values()].filter(entry =>
      notesOnly ? !entry.directory && isNote(entry.path) : !onChoose || !entry.directory);
    const nearby = value ? [] : entries.filter(entry => parent(entry.path) === current.scope)
      .sort((a, b) => Number(b.directory) - Number(a.directory) || a.name.localeCompare(b.name, undefined, { numeric: true }));
    shown = value ? matching(entries, value, cwd)
      : [...new Map([...current.recent, ...nearby].map(entry => [entry.path, entry])).values()].slice(0, resultLimit);
    const focused = list.contains(document.activeElement);
    if (!focused || !shown.length) list.replaceChildren(...shown.map(row));
    status.textContent = current.error || (current.truncated ? 'Search stopped after scanning part of this location. Open a narrower folder to continue.'
      : shown.length ? '' : current.complete ? (value ? 'No matching files.' : 'No files here yet.') : 'Looking for files…');
  }

  async function readDirectory(directory) {
    return (await storage.list(directory)).filter(entry => within(entry.path, directory) && entry.path !== directory && canShow(entry.path, directory));
  }

  async function scan(current) {
    if (current.started) return;
    current.started = true;
    current.complete = false;
    const queue = [current.scope], visited = new Set();
    for (let offset = 0; offset < queue.length && live() && current === index; offset++) {
      const directory = queue[offset];
      if (visited.has(directory)) continue;
      visited.add(directory);
      const entries = directory === current.scope ? await current.first : await readDirectory(directory).catch(() => []);
      if (!live() || current !== index) return;
      for (const entry of entries) {
        if (current.entries.size >= entryLimit) { current.truncated = true; break; }
        current.entries.set(entry.path, entry);
        if (entry.directory && storage.mountRoot(entry.path) === storage.mountRoot(current.scope)) {
          if (queue.length < folderLimit) queue.push(entry.path);
          else current.truncated = true;
        }
      }
      if (offset % 8 === 0) {
        render(current);
        await new Promise(resolve => setTimeout(resolve, 0));
      }
      if (current.entries.size >= entryLimit) break;
    }
    current.complete = true;
    render(current);
  }

  function updateScope() {
    scopeLabel.textContent = scope;
    scopeButton.hidden = cwd === root;
    scopeButton.textContent = scope === cwd ? 'Search storage' : 'This folder';
    const current = index = { scope, entries: new Map(), recent: [] };
    current.first = readDirectory(scope).catch(error => { current.error = error.message; return []; });
    void current.first.then(entries => {
      for (const entry of entries.slice(0, entryLimit)) current.entries.set(entry.path, entry);
      if (entries.length > entryLimit) current.truncated = true;
      if (!current.started) current.complete = true;
      render(current);
    });
    void Promise.all(recentPaths.filter(path => within(path, scope) && canShow(path, scope) && (!notesOnly || isNote(path))).map(async path => {
      const entry = { name: basename(path), path, directory: false };
      return (await storage.stat(path).catch(() => null))?.directory === false ? entry : null;
    })).then(entries => { current.recent = entries.filter(Boolean); render(current); });
    if (input.value.trim()) void scan(current);
    render(current);
  }

  scopeButton.onclick = () => { scope = scope === cwd ? root : cwd; updateScope(); input.focus(); };
  input.oninput = () => { if (input.value.trim()) void scan(index); render(index); };
  form.onsubmit = event => { event.preventDefault(); choose(shown[0]); };
  content.onkeydown = event => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const rows = [...list.querySelectorAll('button')];
    if (!rows.length) return;
    event.preventDefault();
    const at = rows.indexOf(document.activeElement);
    if (event.key === 'ArrowUp' && at <= 0) input.focus();
    else rows[Math.min(rows.length - 1, Math.max(0, at + (event.key === 'ArrowDown' ? 1 : -1)))].focus();
  };
  input.onfocus = () => { if (index) render(index); };
  updateScope();
  input.focus();
}
