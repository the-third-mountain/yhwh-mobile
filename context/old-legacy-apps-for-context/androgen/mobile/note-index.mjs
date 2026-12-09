import { markdownLanguage } from '@codemirror/lang-markdown';
import { wikiLinks } from '../../yhwh-default/src/live-markdown.js';
import { filenameLanguage } from '../../lib/editor-language.mjs';
import { isDictionaryNote, resolveLocalLink, wikiReference } from '../../lib/wiki-link.mjs';

const parser = markdownLanguage.parser.configure(wikiLinks);
const order = new Intl.Collator(undefined, { numeric: true });
const limits = { folders: 96, entries: 4000, files: 240, fileBytes: 256 * 1024, totalBytes: 8 * 1024 * 1024, stats: 1200, results: 60 };
const basename = path => path.split('/').at(-1);
export const noteParent = path => path.slice(0, path.lastIndexOf('/')) || '/';
export const insideNoteScope = (path, scope) => scope === '/' || path === scope || path.startsWith(scope + '/');

export function noteHeadings(source, limit = Infinity) {
  const headings = [];
  parser.parse(source).iterate({ enter({ name, from, to, node }) {
    const heading = /^(ATX|Setext)Heading([1-6])$/.exec(name);
    if (!heading || headings.length > limit) return;
    const marks = node.getChildren('HeaderMark');
    const start = heading[1] === 'ATX' ? marks[0]?.to ?? from : from;
    const end = heading[1] === 'Setext' || marks.length > 1 ? marks.at(-1)?.from ?? to : to;
    const title = source.slice(start, end).trim();
    if (title) headings.push({ title, level: Number(heading[2]), from });
  } });
  return headings;
}

function references(source) {
  const links = [], labels = new Map();
  const text = node => node && source.slice(node.from, node.to);
  const label = value => value?.slice(1, -1).trim().replace(/\s+/g, ' ').toLowerCase();
  const url = node => text(node.getChild('URL'))?.replace(/^<(.*)>$/, '$1');
  parser.parse(source).iterate({ enter({ name, node, from, to }) {
    if (name === 'Image') return false;
    if (name === 'WikiLink') {
      const reference = wikiReference(source.slice(from + 2, to - 2));
      if (reference) links.push({ href: reference.href, wiki: true, from, to });
    }
    if (name === 'LinkReference') {
      const key = label(text(node.getChild('LinkLabel')));
      if (!labels.has(key)) labels.set(key, url(node));
    }
    if (name === 'Link') {
      const link = url(node);
      const mark = node.getChildren('LinkMark')[1];
      const reference = label(text(node.getChild('LinkLabel'))) || label(source.slice(from, mark?.to));
      links.push({ href: link, reference, wiki: false, from, to });
    }
  } });
  return links.map(link => link.href ? link : { ...link, href: labels.get(link.reference) });
}

function decode(path) {
  try { return decodeURIComponent(path); }
  catch { return path; }
}

async function matchingLink(source, path, target, root, stat, list, live) {
  const targetName = basename(target);
  for (const link of references(source)) {
    if (!live()) break;
    const name = link.href?.split('#', 1)[0];
    if (!name || /^[a-z][\w+.-]*:/i.test(name) || name.startsWith('//')) continue;
    // Try the literal spelling first for wiki links, as the renderer does.
    const names = link.wiki ? new Set([name, decode(name)]) : [decode(name)];
    const possible = [...names].some(value => basename(value) === targetName
      || link.wiki && !/\.md$/i.test(value) && basename(value) + '.md' === targetName);
    if (!possible) continue;
    for (const candidate of names) {
      let info;
      try { info = await resolveLocalLink({ name: candidate, directory: noteParent(path), root, wiki: link.wiki, stat, list }); }
      catch (error) {
        if (link.wiki && error.message.startsWith('Link target not found:')) continue;
        break;
      }
      if (info.path === target && !info.directory) return link;
      break;
    }
  }
  return null;
}

function snippet(source, { from, to }) {
  const start = Math.max(source.lastIndexOf('\n', from - 1) + 1, from - 70);
  const next = source.indexOf('\n', to);
  return source.slice(start, Math.min(next < 0 ? source.length : next, from + 150)).trim();
}

export async function scanBacklinks({ storage, target, scope, root, showHidden, live, onMatch }) {
  const result = { links: [], partial: false, skipped: 0 };
  const mount = storage.mountRoot(scope);
  const listings = new Map(), stats = new Map(), visited = new Set();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let listed = 0, checkedFiles = 0, readBytes = 0;
  const limitError = () => new Error('Backlink scan limit');
  const list = path => {
    if (!live()) throw limitError();
    if (listings.has(path)) return listings.get(path);
    if (listings.size >= limits.folders || listed >= limits.entries) {
      result.partial = true;
      throw limitError();
    }
    const pending = storage.list(path).then(entries => {
      const count = limits.entries - listed;
      if (entries.length > count) result.partial = true;
      listed += Math.min(entries.length, count);
      return entries.slice(0, count).filter(entry => !entry.broken && (showHidden || !entry.name.startsWith('.'))
        && insideNoteScope(entry.path, path) && entry.path !== path && storage.mountRoot(entry.path) === mount)
        .sort((a, b) => Number(b.directory) - Number(a.directory) || order.compare(a.name, b.name));
    });
    listings.set(path, pending);
    return pending;
  };
  const stat = async path => {
    if (!live()) throw limitError();
    if (!stats.has(path)) {
      if (stats.size >= limits.stats) {
        result.partial = true;
        throw limitError();
      }
      stats.set(path, storage.stat(path));
    }
    const info = await stats.get(path);
    if (!info) throw new Error('ENOENT');
    return { ...info, path };
  };

  async function read(file) {
    const markdown = filenameLanguage(file.name) === 'markdown';
    if (!markdown && !/^[a-z0-9_][a-z0-9_-]*$/i.test(file.name)) return null;
    if (file.size > limits.fileBytes) { result.skipped++; return null; }
    if (readBytes + (file.size ?? 0) > limits.totalBytes) { result.partial = true; return null; }
    checkedFiles++;
    if (checkedFiles % 16 === 0) await new Promise(resolve => setTimeout(resolve, 0));
    if (!live()) return null;
    try {
      const bytes = await storage.read(file.path);
      readBytes += bytes.length;
      if (bytes.length > limits.fileBytes) { result.skipped++; return null; }
      if (readBytes > limits.totalBytes) { result.partial = true; return null; }
      if (!live() || bytes.includes(0) || !markdown && !isDictionaryNote(file.name, bytes)) return null;
      const source = decoder.decode(bytes);
      const hit = await matchingLink(source, file.path, target, root, stat, list, live);
      return hit && { ...file, snippet: snippet(source, hit), from: hit.from, text: source.slice(hit.from, hit.to) };
    } catch {
      result.skipped++;
      return null;
    }
  }

  const queue = [scope];
  for (let index = 0; index < queue.length && live(); index++) {
    const folder = queue[index];
    if (visited.has(folder)) continue;
    visited.add(folder);
    let entries;
    try { entries = await list(folder); }
    catch (error) {
      if (!index) throw error;
      if (listings.has(folder)) result.skipped++;
      continue;
    }
    for (const entry of entries) {
      if (!live()) return result;
      if (entry.directory) {
        if (!entry.symlink) {
          if (queue.length < limits.folders) queue.push(entry.path);
          else result.partial = true;
        }
      } else if (entry.path !== target) {
        const link = await read(entry);
        if (link && live()) {
          result.links.push(link);
          onMatch?.(link);
        }
        if (result.links.length >= limits.results) { result.partial = true; return result; }
        if (checkedFiles >= limits.files || readBytes >= limits.totalBytes || stats.size >= limits.stats) {
          result.partial = true;
          return result;
        }
      }
    }
  }
  return result;
}
