import { EditorView } from '@codemirror/view';
import { renderMarkdown } from '../../yhwh-default/src/editor.js';
import { insideNoteScope, noteHeadings, noteParent, scanBacklinks } from './note-index.mjs';
import './note-details.css';

const outlineLimit = 120;

function item(list, { title, description, level, select }) {
  const row = document.createElement('li');
  const button = document.createElement('button');
  button.type = 'button';
  const label = document.createElement('strong');
  label.textContent = title;
  button.append(label);
  if (description) {
    const detail = document.createElement('small');
    detail.textContent = description;
    button.append(detail);
  }
  if (level) {
    button.style.setProperty('--heading-depth', String(level - 1));
    button.setAttribute('aria-description', `Heading level ${level}`);
  }
  button.onclick = select;
  row.append(button);
  list.append(row);
}

function scrollEditor(editor, position) {
  editor.dispatch({ selection: { anchor: position },
    effects: EditorView.scrollIntoView(position, { y: 'start', yMargin: 12 }) });
}

function sourceHeadings(source) {
  // The shared document renderer decides whether an opening block is properties.
  const opening = /^---[ \t]*\n[\s\S]*?\n---[ \t]*(?:\n|$)/.exec(source.slice(0, 8192))?.[0];
  const offset = opening && !renderMarkdown(opening, null, 'document').trim() ? opening.length : 0;
  return noteHeadings(source.slice(offset), outlineLimit).map(heading => ({ ...heading, from: heading.from + offset }));
}

export function showNoteDetails({ app, sheet, storage, scope }) {
  const tab = app.active(), file = tab?.file, editor = tab?.editor;
  if (!editor || file?.language !== 'markdown') return app.notice('Open a Markdown note to see its outline and backlinks.');

  const dialog = sheet('Note details');
  const panel = dialog.querySelector('.mobile-sheet-content');
  panel.classList.add('mobile-note-details');
  panel.innerHTML = `
    <p class="mobile-note-name"></p>
    <section aria-labelledby="note-outline-heading">
      <h3 id="note-outline-heading">Outline</h3>
      <ul class="mobile-note-outline"></ul>
      <p class="mobile-note-outline-status"></p>
    </section>
    <section aria-labelledby="note-backlinks-heading">
      <h3 id="note-backlinks-heading">Backlinks</h3>
      <div class="mobile-note-scope"><span></span><button type="button" hidden></button></div>
      <ul class="mobile-note-backlinks"></ul>
      <p class="mobile-note-backlinks-status" role="status"></p>
    </section>`;
  panel.querySelector('.mobile-note-name').textContent = file.name;
  const outline = panel.querySelector('.mobile-note-outline');
  const outlineStatus = panel.querySelector('.mobile-note-outline-status');
  const scopeLabel = panel.querySelector('.mobile-note-scope span');
  const scopeButton = panel.querySelector('.mobile-note-scope button');
  const backlinks = panel.querySelector('.mobile-note-backlinks');
  const status = panel.querySelector('.mobile-note-backlinks-status');
  const current = () => app.active() === tab && file === tab.file;
  const live = () => dialog.open && dialog.contains(panel) && current();

  const reading = file.mode === 'reading' && tab.document.querySelector('.reading-view:not([hidden])');
  const template = document.createElement('template');
  const headings = reading ? Array.from(reading.querySelectorAll('h1,h2,h3,h4,h5,h6'), heading => ({
    title: heading.textContent.trim(), level: Number(heading.tagName[1]), heading,
  })).filter(heading => heading.title) : sourceHeadings(editor.state.doc.toString());
  for (const { from, heading, level, title } of headings.slice(0, outlineLimit)) {
    if (!reading) template.innerHTML = renderMarkdown(title, null, 'chat');
    item(outline, { title: (reading ? title : template.content.textContent.trim()) || title, level,
      async select() {
        if (!live()) return;
        dialog.close();
        try {
          if (tab.focusView !== 'document' || tab.showFiles) await app.run('focus-document');
          if (!current()) return;
          if (heading) heading.scrollIntoView({ block: 'start' });
          else scrollEditor(editor, Math.min(from, editor.state.doc.length));
        } catch (error) { app.notice(error.message); }
      },
    });
  }
  if (!headings.length) outlineStatus.textContent = 'No headings yet.';
  else if (headings.length > outlineLimit) outlineStatus.textContent = `Showing the first ${outlineLimit} headings.`;

  const world = tab.worldName === 'folder' && tab.worldRoot;
  const storageRoot = storage.mountRoot(file.path);
  const root = world && insideNoteScope(file.path, world) ? world : undefined;
  const local = root || (scope && insideNoteScope(file.path, scope) && insideNoteScope(scope, storageRoot) ? scope : noteParent(file.path));
  const broad = root || storageRoot;
  const showHidden = tab.config.values.show_hidden === 'true';
  let activeScope = local, generation = 0;
  scopeButton.hidden = local === broad;

  async function updateBacklinks() {
    const request = ++generation;
    const requestedScope = activeScope;
    const scanning = () => live() && request === generation;
    scopeLabel.textContent = requestedScope;
    scopeButton.textContent = requestedScope === local ? 'Search storage' : 'This folder';
    backlinks.replaceChildren();
    status.textContent = 'Looking for notes that link here…';
    try {
      function add(source) {
        item(backlinks, { title: source.name, description: [noteParent(source.path), source.snippet].filter(Boolean).join(' · '),
          async select() {
            if (!live()) return;
            dialog.close();
            try {
              if (!await app.openFile(source.path, tab, { keepDirectory: true, newTab: tab.dirty })) return;
              const nextTab = app.active();
              const next = nextTab?.editor;
              if (nextTab?.file?.path === source.path && nextTab.file.mode !== 'reading'
                  && next?.state.sliceDoc(source.from, source.from + source.text.length) === source.text) {
                scrollEditor(next, source.from);
              }
            } catch (error) { app.notice(error.message); }
          },
        });
      }
      const result = await scanBacklinks({ storage, target: file.path, scope: requestedScope, root, showHidden, live: scanning, onMatch: add });
      if (!scanning()) return;
      if (result.partial) status.textContent = result.links.length
        ? 'Search limit reached. More notes may link here.' : 'Search limit reached. No backlinks found in the notes scanned.';
      else if (result.skipped) status.textContent = result.links.length
        ? 'Some files or folders could not be scanned.' : 'No backlinks found. Some files or folders could not be scanned.';
      else status.textContent = result.links.length ? '' : 'No notes link here yet.';
    } catch (error) {
      if (scanning()) status.textContent = error.message;
    }
  }
  scopeButton.onclick = () => { activeScope = activeScope === local ? broad : local; void updateBacklinks(); };
  void updateBacklinks();
}
