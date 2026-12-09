import { Capacitor, CapacitorHttp, registerPlugin } from '@capacitor/core';
import { App } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { AppLauncher } from '@capacitor/app-launcher';
import { Clipboard } from '@capacitor/clipboard';
import { Share } from '@capacitor/share';
import { Keyboard } from '@capacitor/keyboard';
import { createVerseLibrary } from '../../lib/verse-library.cjs';
import { ORIGIN, parsePair, withCartoon } from '../../lib/circus.cjs';
import defaults from '../../../etc/default/defaults.json';
import words from '../../../etc/default/words.json';
import fanMail from '../../../etc/default/fan-mail.json';
import sinaiBooks from '../../../mnt/sinai/mnt/sinai/README.md';
import horebBooks from '../../../mnt/roots/mnt/horeb/READWE.md';
import { createStorage } from './storage.mjs';
import { createMobileBridge } from './bridge.mjs';
import { installMobile, pickPath } from './mobile.js';
import './mobile.css';
import './garden.css';

const platform = Capacitor.getPlatform();
const phone = Math.min(screen.width, screen.height) < 600;
const compact = platform === 'android' || (platform === 'ios' && phone)
  || (platform === 'web' && new URLSearchParams(location.search).get('layout') === 'compact');
const androidLayout = platform === 'android' || (platform === 'web' && compact);
if (androidLayout) document.body.classList.add('androgen');

const workspaceViewer = platform === 'android' ? registerPlugin('WorkspaceViewer') : undefined;
const folders = platform === 'ios' ? registerPlugin('WorkspaceFolders') : undefined;
const storage = createStorage(platform, { android: workspaceViewer, folders });
await storage.init();
const verses = createVerseLibrary({
  loadData: async () => { const response = await fetch('./verses.json'); if (!response.ok) throw new Error('The bundled verse library could not load.'); return response.json(); },
  loadEdits: () => storage.loadState('commentaries', {}),
  persistEdits: edits => storage.saveState('commentaries', edits),
});
async function circus() {
  const timeouts = { readTimeout: 12000, connectTimeout: 12000 };
  const page = await CapacitorHttp.get({ url: ORIGIN + '/', ...timeouts, responseType: 'text', headers: { 'Cache-Control': 'no-cache' } });
  if (page.status !== 200 || typeof page.data !== 'string') throw new Error('The Circus is unavailable. Try again or open the original site.');
  const pair = parsePair(page.data);
  const asset = await CapacitorHttp.get({ url: ORIGIN + pair.image, ...timeouts, responseType: 'arraybuffer' });
  if (asset.status !== 200 || typeof asset.data !== 'string') throw new Error('The cartoon could not be loaded.');
  const encoded = asset.data.replace(/\s/g, '');
  if (!encoded || encoded.length > 4_000_000 || !/^[a-z\d+/]+={0,2}$/i.test(encoded)) throw new Error('The cartoon could not be displayed.');
  return withCartoon(pair, encoded);
}
const workspaceWords = androidLayout ? {
  ...words,
  letterExodusLettersFromTheMine: words.letterExodusLettersFromTheMine.replace(
    'The Wadi el-Hol tracings and the drawings from Serabit el-Khadim are two places to look.',
    'The drawings from Serabit el-Khadim are a place to look.',
  ),
} : words;
window.yhwh = createMobileBridge({
  platform, storage, defaults: androidLayout ? { ...defaults, thumbnails: 'true' } : defaults,
  words: workspaceWords, verses,
  fanMail, bookLists: { sinai: sinaiBooks, horeb: horebBooks },
  circus: Capacitor.isNativePlatform() ? circus : undefined,
  prepareMedia: folders ? async path => Capacitor.convertFileSrc(await storage.uri(path)) : undefined,
  prepareThumbnail: workspaceViewer ? async (path, kind) => {
    const result = await workspaceViewer.thumbnail({ uri: await storage.uri(path), kind });
    return result?.url;
  } : undefined,
  songMediaURL: Capacitor.isNativePlatform() ? path => Capacitor.convertFileSrc(storage.mediaURI(path)) : undefined,
  builtinPlugins: [{ directory: 'hello-world', source: await (await fetch('./hello-world.js')).text() }],
  clipboard: string => Clipboard.write({ string }),
  merchBrowser: url => {
    if (Capacitor.isNativePlatform()) return Browser.open({ url });
    window.open(url, '_blank', 'noopener');
  },
  external: async url => {
    if (!Capacitor.isNativePlatform()) { window.open(url, '_blank', 'noopener'); return; }
    if (url.startsWith('mailto:')) { const result = await AppLauncher.openUrl({ url }); if (!result.completed) throw new Error('No mail app could open this link.'); }
    else await Browser.open({ url });
  },
  share: async (path, { shareOnly = false } = {}) => {
    if (Capacitor.isNativePlatform()) {
      const uri = await storage.uri(path);
      if (workspaceViewer && !shareOnly && (await workspaceViewer.open({ uri })).opened) return;
      await Share.share({ title: path.split('/').at(-1), files: [uri] });
    } else {
      const url = URL.createObjectURL(new Blob([await storage.read(path)]));
      const anchor = document.createElement('a'); anchor.href = url; anchor.download = path.split('/').at(-1); anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  },
  choose: (...args) => pickPath(storage, ...args),
});
if (Capacitor.isNativePlatform()) {
  window.yhwh.fileURL = path => {
    const uri = storage.mediaURI(path);
    if (uri) return Capacitor.convertFileSrc(uri);
  };
}
document.body.classList.add('is-mobile');
window.addEventListener('yhwh:ready', () => {
  const app = window.YHWH;
  const refreshFiles = installMobile(app, storage, { compact, androidLayout });
  if (Capacitor.isNativePlatform()) {
    App.addListener('backButton', async () => {
      try {
        if (await app.run('mobile-back') === 'minimize') await App.minimizeApp();
      } catch (error) { app.notice(error.message); }
    }).catch(error => app.notice(error.message));
    App.addListener('appStateChange', ({ isActive }) => {
      app.setMailForeground(isActive);
      if (isActive) refreshFiles().catch(error => app.notice(error.message));
    }).catch(error => app.notice(error.message));
    // On Android the layout and visual viewports can resize together. Native
    // keyboard events distinguish an IME transition from a window resize.
    const setKeyboard = state => {
      if (document.body.dataset.nativeKeyboard === state) return;
      document.body.dataset.nativeKeyboard = state;
      window.dispatchEvent(new Event('yhwh:mobile-viewport'));
    };
    for (const stage of ['Will', 'Did']) {
      Keyboard.addListener(`keyboard${stage}Show`, () => setKeyboard('open')).catch(console.warn);
      Keyboard.addListener(`keyboard${stage}Hide`, () => setKeyboard('closed')).catch(console.warn);
    }
  }
}, { once: true });
await import('../../yhwh-default/src/renderer.js');
