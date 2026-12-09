import { isNote, recentMobileFiles, showQuickFind } from './quick-find.js';

const prefsKey = 'yhwh:mobile:workspace';
const pinLimit = 12;
const within = (path, root) => root === '/' || path === root || path.startsWith(root + '/');
const basename = path => path.slice(path.lastIndexOf('/') + 1) || 'App files';
const parent = path => path.slice(0, path.lastIndexOf('/')) || '/';
const dateName = now => [now.getFullYear(), now.getMonth() + 1, now.getDate()]
  .map((part, i) => String(part).padStart(i === 0 ? 4 : 2, '0')).join('-') + '.md';

function loadPreferences() {
  const validPath = path => typeof path === 'string' && path.startsWith('/');
  try {
    const value = JSON.parse(localStorage.getItem(prefsKey));
    return {
      pins: Array.isArray(value?.pins) ? [...new Set(value.pins.filter(validPath))].slice(0, pinLimit) : [],
      notes: validPath(value?.notes) ? value.notes : null,
    };
  } catch { return { pins: [], notes: null }; }
}

export function installWorkspaceSheets({ app, storage, sheet, pickPath, createNote }) {
  const prefs = loadPreferences();
  const save = next => {
    try { localStorage.setItem(prefsKey, JSON.stringify(next)); }
    catch { app.notice('This device could not remember that change.'); }
    Object.assign(prefs, next);
  };

  function group(content, title, className = '') {
    const section = document.createElement('section');
    section.className = 'mobile-workspace-group ' + className;
    const heading = document.createElement('h3');
    heading.textContent = title;
    section.append(heading);
    content.append(section);
    return section;
  }

  function action(container, name, run, { detail, close = true, primary = false } = {}) {
    const dialog = container.closest('dialog');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'mobile-workspace-action';
    if (primary) button.classList.add('primary');
    const title = document.createElement('span');
    title.textContent = name;
    button.append(title);
    if (detail) {
      const subtitle = document.createElement('small');
      subtitle.textContent = detail;
      button.append(subtitle);
    }
    button.onclick = async () => {
      button.disabled = true;
      if (close) dialog.close();
      try { await run(); }
      catch (error) { app.notice(error.message); }
      finally { button.disabled = false; }
    };
    container.append(button);
    return button;
  }

  function message(container, text) {
    const item = document.createElement('p');
    item.textContent = text;
    container.append(item);
    return item;
  }

  function notesDirectory(tab = app.active()) {
    const root = tab.worldRoot || tab.systemRoot;
    return prefs.notes && (!root || within(prefs.notes, root)) ? prefs.notes : tab.cwd;
  }

  async function openDirectory(path) {
    if (!(await storage.stat(path))?.directory) throw new Error('This folder is unavailable. Check its location or storage access.');
    await app.showFilesAt(path);
  }

  async function openNote(path, { edit = false } = {}) {
    const tab = app.active();
    const root = tab.worldRoot || tab.systemRoot;
    const outside = root && !within(path, root);
    const separate = outside || (tab.dirty && tab.file?.path !== path);
    await app.openFile(path, tab, { edit, keepDirectory: !outside, newTab: Boolean(separate) });
  }

  let dailyInFlight = false;
  async function openDaily(directory) {
    if (dailyInFlight) return;
    dailyInFlight = true;
    const name = dateName(new Date());
    const path = (directory === '/' ? '' : directory) + '/' + name;
    try {
      const stat = await storage.stat(path);
      if (stat?.directory) throw new Error('A folder already uses today’s note name.');
      if (!stat) {
        try { await window.yhwh.call('file:create', path); }
        catch (error) {
          if ((await storage.stat(path).catch(() => null))?.directory !== false) throw error;
        }
      }
      await openNote(path, { edit: true });
    } finally { dailyInFlight = false; }
  }

  function showNotes() {
    const tab = app.active();
    const directory = notesDirectory(tab);
    const dialog = sheet('Notes');
    const content = dialog.querySelector('.mobile-sheet-content');
    const folder = group(content, 'Notes folder');
    action(folder, basename(directory), () => openDirectory(directory), { detail: directory });
    action(folder, 'Use a different folder…', async () => {
      const start = (await storage.stat(directory).catch(() => null))?.directory ? directory : tab.cwd;
      const selected = await pickPath(storage, 'directory', start, '', tab.worldRoot || tab.systemRoot || '/');
      if (selected) save({ notes: selected });
      showNotes();
    });
    const quick = group(content, 'Write and find', 'mobile-workspace-quick');
    action(quick, 'Today’s note', () => openDaily(directory), { primary: true });
    action(quick, 'New note…', () => createNote(directory));
    action(quick, 'Find a note', () => showQuickFind({ app, sheet, storage, directory, notesOnly: true }));
    action(quick, 'Search contents', async () => {
      await openDirectory(directory);
      await app.run('grep');
    });
    const recent = group(content, 'Recent notes');
    const pending = message(recent, 'Loading recent notes…');
    const paths = recentMobileFiles().filter(path => isNote(path) && within(path, directory)).slice(0, 8);
    void Promise.all(paths.map(async path =>
      (await storage.stat(path).catch(() => null))?.directory === false ? path : null
    )).then(results => {
      if (!dialog.open || !dialog.contains(recent)) return;
      pending.remove();
      for (const path of results.filter(Boolean)) action(recent, basename(path), () => openNote(path), { detail: parent(path) });
      if (!results.some(Boolean)) message(recent, 'Notes you open in this folder will appear here.');
    });
  }

  function showLocations() {
    const { cwd } = app.active();
    const dialog = sheet('Locations');
    const content = dialog.querySelector('.mobile-sheet-content');
    const places = group(content, 'Storage');
    if (storage.platform !== 'ios') action(places, 'App files', () => openDirectory('/'));
    if (storage.platform === 'android') {
      action(places, storage.sharedPath ? 'Phone storage' : 'Connect phone storage…', () => app.run('mobile-shared-storage'));
      if (storage.sharedPath) {
        for (const [name, directory] of [['Downloads', 'Download'], ['Documents', 'Documents'], ['Camera', 'DCIM']]) {
          const path = storage.sharedPath + '/' + directory;
          void storage.stat(path).then(stat => {
            if (stat?.directory && dialog.open && dialog.contains(places)) action(places, name, () => openDirectory(path));
          }).catch(() => {});
        }
      }
    } else if (storage.platform === 'ios') {
      action(places, 'Open folder from Files…', () => app.run('mobile-open-folder'));
    }

    const pins = group(content, 'Pinned folders');
    if (prefs.pins.length) {
      for (const path of prefs.pins) {
        const row = document.createElement('div');
        row.className = 'mobile-pin-row';
        pins.append(row);
        action(row, basename(path), () => openDirectory(path), { detail: path });
        action(row, 'Unpin', () => {
          save({ pins: prefs.pins.filter(item => item !== path) });
          showLocations();
        }, { close: false }).setAttribute('aria-label', 'Unpin ' + path);
      }
    } else message(pins, 'Pin a folder to return to it from anywhere.');
    if (!prefs.pins.includes(cwd)) action(pins, 'Pin current folder', () => {
      if (prefs.pins.length >= pinLimit) throw new Error('Unpin a folder before adding another.');
      save({ pins: [...prefs.pins, cwd] });
      showLocations();
    }, { detail: cwd, close: false, primary: true });
  }

  return { notesDirectory, openNote, openDaily, showLocations, showNotes };
}
