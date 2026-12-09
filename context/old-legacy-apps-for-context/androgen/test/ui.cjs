const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { output } = require('../../lib/paths.cjs');
const ui = output('mobile/ui'), artifacts = output('mobile/screenshots');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.css': 'text/css', '.json': 'application/json', '.ttf': 'font/ttf', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.mp4': 'video/mp4' };
const url = 'http://localhost';
async function mobileMenu(page, group) {
  await page.locator('#mobile-workspace-tools').getByRole('button', { name: 'Open menu', exact: true }).tap();
  const menu = page.locator('#mobile-dialog[open]');
  for (const name of Array.isArray(group) ? group : group ? [group] : []) {
    await menu.getByRole('button', { name, exact: typeof name === 'string' }).tap();
  }
  return menu;
}
async function serveAsset(route) {
  try {
    const pathname = decodeURIComponent(new URL(route.request().url()).pathname);
    const filename = path.resolve(ui, '.' + (pathname === '/' ? '/index.html' : pathname));
    if (!filename.startsWith(ui + path.sep)) return route.fulfill({ status: 403 });
    const body = await fs.readFile(filename);
    return route.fulfill({ contentType: types[path.extname(filename)] || 'application/octet-stream', body });
  } catch { return route.fulfill({ status: 404 }); }
}

async function createAndroidEntry(page, kind, name) {
  if (!await page.locator('#navigation-area').isVisible()) {
    await page.locator('#mobile-workspace-tools').getByRole('button', { name: 'Files', exact: true }).tap();
  }
  await page.getByRole('button', { name: 'Create in this folder', exact: true }).tap();
  await page.getByRole('button', { name: `${kind}…`, exact: true }).tap();
  const dialog = page.getByRole('dialog').filter({ has: page.getByRole('heading', { name: kind, exact: true }) });
  await dialog.getByRole('textbox', { name: 'Name', exact: true }).fill(name);
  await dialog.getByRole('button', { name: 'Create', exact: true }).tap();
  await dialog.waitFor({ state: 'hidden' });
}

async function checkAndroidFiles(page) {
  const nav = page.getByRole('navigation', { name: 'Workspace' });
  const manager = page.getByRole('region', { name: 'File manager' });
  const closeFiles = manager.getByRole('button', { name: 'Close files', exact: true });
  const fileList = manager.getByRole('listbox', { name: 'Directory contents' });
  const entry = name => fileList.getByRole('option').getByText(name, { exact: true });
  await createAndroidEntry(page, 'New folder', 'Field Notes');
  await page.waitForFunction(() => window.YHWH.active().cwd === '/Field Notes');
  await page.evaluate(async () => {
    await window.yhwh.call('file:create', '/Field Notes/Archive', true);
    await window.yhwh.call('file:save', '/Field Notes/Café Trail.md', '# Trail notes\n\nStart at the old gate.\n', null);
    await window.yhwh.call('file:save', '/Field Notes/Archive/Trail map.md', '# Trail map\n', null);
    await window.yhwh.call('file:save', '/Pantry.md', '# Pantry\n', null);
    await window.YHWH.refresh();
  });

  await closeFiles.tap();
  await manager.waitFor({ state: 'hidden' });
  await nav.getByRole('button', { name: 'Files', exact: true }).tap();
  await manager.getByRole('navigation', { name: 'Folder path', exact: true }).getByRole('button', { name: 'Field Notes', exact: true }).waitFor();
  await manager.getByRole('button', { name: 'Parent directory', exact: true }).tap();
  await page.waitForFunction(() => window.YHWH.active().cwd === '/');
  await entry('Field Notes').tap();
  await page.waitForFunction(() => window.YHWH.active().cwd === '/Field Notes');

  const view = manager.getByRole('combobox', { name: 'Files view', exact: true });
  await view.selectOption('icons');
  assert.equal(await fileList.getAttribute('data-view'), 'icons');
  await mobileMenu(page, ['Files actions', 'Preview size', 'Large']);
  assert.equal(await manager.getAttribute('data-preview-size'), 'large');
  await view.selectOption('list');
  await manager.getByRole('button', { name: 'Actions for Café Trail.md', exact: true }).tap();
  const fileActions = page.getByRole('dialog').filter({ has: page.getByRole('heading', { name: 'Café Trail.md', exact: true }) });
  await fileActions.getByRole('button', { name: 'Rename…', exact: true }).tap();
  const rename = page.getByRole('dialog').filter({ has: page.getByRole('heading', { name: 'Rename', exact: true }) });
  await rename.getByRole('textbox', { name: 'Name', exact: true }).fill('Café Trail revised.md');
  await rename.getByRole('button', { name: 'Save', exact: true }).tap();
  await entry('Café Trail revised.md').waitFor();

  await manager.getByRole('button', { name: 'Actions for Café Trail revised.md', exact: true }).tap();
  await page.getByRole('button', { name: 'Move to folder…', exact: true }).tap();
  const folder = page.locator('#mobile-dialog[open]');
  await folder.getByRole('heading', { name: 'Choose folder', exact: true }).waitFor();
  await folder.getByRole('button', { name: 'Archive', exact: true }).tap();
  await folder.getByText('/Field Notes/Archive', { exact: true }).waitFor();
  await folder.getByRole('button', { name: 'Use this folder', exact: true }).tap();
  await entry('Café Trail revised.md').waitFor({ state: 'hidden' });

  const expand = manager.getByRole('button', { name: 'Toggle contents of Archive', exact: true });
  await expand.tap();
  await entry('Café Trail revised.md').waitFor();
  assert.equal(await page.evaluate(() => window.YHWH.active().cwd), '/Field Notes');
  await expand.tap();

  await page.setViewportSize({ width: 800, height: 360 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  const close = await closeFiles.boundingBox();
  assert.ok(close && close.height >= 44 && close.width >= 44, 'Files close is reachable in landscape');
  await page.setViewportSize({ width: 360, height: 800 });
  await closeFiles.tap();
  await manager.waitFor({ state: 'hidden' });

  const finder = () => nav.getByRole('button', { name: 'Find file', exact: true }).tap();
  await finder();
  const find = page.getByRole('dialog', { name: 'Find a file', exact: true });
  const query = find.getByRole('searchbox', { name: 'Find a file', exact: true });
  const results = find.getByRole('list', { name: 'File results', exact: true });
  await query.fill('cafe trl');
  await results.getByRole('button', { name: /Café Trail revised\.md/ }).tap();
  const editedPath = '/Field Notes/Archive/Café Trail revised.md';
  await page.waitForFunction(path => window.YHWH.active().file?.path === path, editedPath);

  const editor = page.getByRole('textbox', { name: 'Document editor', exact: true });
  assert.equal(await page.getByRole('button', { name: 'Draw a gesture from the center', exact: true }).isVisible(), false);
  await editor.tap();
  await editor.press('Control+End');
  await page.keyboard.insertText('\nBring a lantern.');
  await page.waitForFunction(async path => (await window.yhwh.call('file:read', path)).content.includes('Bring a lantern.'), editedPath);

  const toolbar = page.locator('#mobile-editor-toolbar');
  if (!await toolbar.isVisible()) await page.getByRole('button', { name: 'Editing tools', exact: true }).tap();
  await toolbar.getByRole('button', { name: 'Find a file to link', exact: true }).tap();
  const linker = page.getByRole('dialog', { name: 'Link to a file', exact: true });
  await linker.getByRole('searchbox', { name: 'Link to a file', exact: true }).fill('trl map');
  await linker.getByRole('button', { name: 'Trail map.md', exact: true }).tap();
  await page.waitForFunction(async path => /\[\[[^\]]*Trail map[^\]]*\]\]/.test((await window.yhwh.call('file:read', path)).content), editedPath);
  await editor.press('Control+End');
  await page.keyboard.insertText('\n[[Tra');
  const wikiLinks = page.getByRole('group', { name: 'Wiki link suggestions', exact: true });
  await wikiLinks.getByRole('button', { name: 'Trail map.md', exact: true }).tap();
  await page.waitForFunction(async path => (await window.yhwh.call('file:read', path)).content.includes('[[Trail map.md]]'), editedPath);

  // Model the shorter visual viewport a software keyboard leaves behind.
  await page.evaluate(() => {
    Object.defineProperty(visualViewport, 'height', { value: innerHeight - 300, configurable: true });
    visualViewport.dispatchEvent(new Event('resize'));
  });
  try {
    await nav.waitFor({ state: 'hidden' });
    await toolbar.getByRole('button', { name: 'Save file', exact: true }).waitFor();
    const toolBounds = await toolbar.boundingBox();
    assert.ok(toolBounds.y + toolBounds.height <= 501, 'Editing toolbar fits above simulated keyboard');
  } finally {
    await page.evaluate(() => {
      delete visualViewport.height;
      visualViewport.dispatchEvent(new Event('resize'));
    });
  }

  await finder();
  await results.getByRole('button', { name: 'Café Trail revised.md', exact: true }).waitFor();
  await query.fill('pantry');
  await find.getByRole('button', { name: 'Search storage', exact: true }).tap();
  await results.getByRole('button', { name: /Pantry\.md/ }).tap();
  await page.waitForFunction(() => window.YHWH.active().file?.path === '/Pantry.md');
  await page.evaluate(() => window.YHWH.navigate('/'));
}

async function checkNotesWorkspace(page) {
  const dock = page.getByRole('navigation', { name: 'Workspace' });
  const manager = page.getByRole('region', { name: 'File manager' });
  const sheet = page.locator('#mobile-dialog[open]');
  await page.evaluate(async () => {
    await window.YHWH.showFilesAt('/Field Notes');
    await window.yhwh.call('file:save', '/Field Notes/Project.md', '# Project\n\n## Milestones\n', null);
    await window.yhwh.call('file:save', '/Field Notes/Journal.md', 'See [[Project#Milestones|the plan]].\n', null);
    await window.yhwh.call('file:save', '/Field Notes/Project.txt', 'Plain text', null);
  });
  await manager.getByRole('button', { name: 'Locations', exact: true }).tap();
  await sheet.getByRole('button', { name: /Pin current folder/ }).tap();
  await sheet.getByRole('button', { name: 'Unpin /Field Notes' }).waitFor();
  await sheet.getByRole('button', { name: 'App files', exact: true }).tap();
  await page.waitForFunction(() => window.YHWH.active().cwd === '/');
  await manager.getByRole('button', { name: 'Locations', exact: true }).tap();
  await sheet.getByRole('button', { name: /Field Notes/ }).filter({ hasNotText: 'Unpin' }).tap();
  await page.waitForFunction(() => window.YHWH.active().cwd === '/Field Notes');
  await page.evaluate(() => window.YHWH.run('mobile-back'));
  await page.waitForFunction(() => window.YHWH.active().cwd === '/');

  const notes = () => dock.getByRole('button', { name: 'Notes', exact: true }).tap();
  await notes();
  await sheet.getByRole('button', { name: 'Use a different folder…' }).tap();
  await sheet.getByRole('button', { name: 'Field Notes', exact: true }).tap();
  await sheet.getByRole('button', { name: 'Use this folder', exact: true }).tap();
  await sheet.getByRole('heading', { name: 'Notes', exact: true }).waitFor();
  await sheet.getByRole('button', { name: 'Today’s note', exact: true }).tap();
  await page.waitForFunction(() => /^\/Field Notes\/\d{4}-\d{2}-\d{2}\.md$/.test(window.YHWH.active().file?.path));
  const today = await page.evaluate(() => window.YHWH.active().file.path);
  await page.evaluate(path => window.yhwh.call('file:save', path, '# Keep this\n', null), today);
  await notes();
  await sheet.getByRole('button', { name: 'Today’s note', exact: true }).tap();
  await sheet.waitFor({ state: 'hidden' });
  assert.equal(await page.evaluate(async path => (await window.yhwh.call('file:read', path)).content, today), '# Keep this\n');

  await notes();
  await sheet.getByRole('button', { name: 'Find a note', exact: true }).tap();
  await sheet.getByRole('searchbox').fill('project');
  await sheet.getByRole('button', { name: 'Project.md', exact: true }).tap();
  await page.waitForFunction(() => window.YHWH.active().file?.path === '/Field Notes/Project.md');
  const details = page.getByRole('button', { name: 'Note details', exact: true });
  await details.tap();
  await sheet.getByRole('button', { name: 'Milestones', exact: true }).waitFor();
  await sheet.getByRole('button', { name: /Journal\.md/ }).tap();
  await page.waitForFunction(() => window.YHWH.active().file?.path === '/Field Notes/Journal.md');

  await notes();
  await sheet.getByRole('button', { name: 'New note…', exact: true }).tap();
  await sheet.getByRole('textbox', { name: 'Name', exact: true }).fill('Scratch');
  await sheet.getByRole('button', { name: 'Create', exact: true }).tap();
  await page.waitForFunction(() => window.YHWH.active().file?.path === '/Field Notes/Scratch.md');
}

async function checkImageSwipe(page) {
  await page.evaluate(async () => {
    await window.yhwh.call('file:create', '/Swipe fixture', true);
    await window.YHWH.showFilesAt('/Swipe fixture');
  });
  const chooser = page.waitForEvent('filechooser');
  await page.evaluate(() => window.YHWH.run('mobile-import'));
  const svg = require('../../test/viewer-fixtures.cjs')()['preview.svg'];
  await (await chooser).setFiles(['01.svg', '02.svg'].map(name => ({ name, mimeType: 'image/svg+xml', buffer: svg })));
  await page.waitForFunction(() => document.querySelector('#toast').textContent.includes('Imported 2'));
  await page.evaluate(() => window.YHWH.openFile('/Swipe fixture/01.svg'));
  const stage = page.locator('.viewer-image .image-stage');
  await page.waitForFunction(() => document.querySelector('.viewer-image img')?.naturalWidth === 20);
  await page.getByRole('button', { name: 'Next image', exact: true }).isEnabled().then(value => assert.ok(value));
  const bounds = await stage.boundingBox();
  const touch = await page.context().newCDPSession(page);
  try {
    const x = bounds.x + bounds.width * .75, y = bounds.y + bounds.height * .5;
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x - bounds.width * .45, y }] });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForFunction(() => window.YHWH.active().file?.path === '/Swipe fixture/02.svg');
  } finally { await touch.detach(); }
}

async function main() {
  await fs.mkdir(artifacts, { recursive: true });
  const metadata = JSON.parse(await fs.readFile(output('mobile/metafile.json'), 'utf8'));
  for (const name of [
    'src/yhwh-default/src/renderer.js', 'src/yhwh-default/src/editor.js', 'src/lib/verse-library.cjs', 'src/lib/file-type.cjs',
    'src/lib/inbox.cjs', 'src/lib/mail-activity.mjs', 'etc/default/mail-use.json', 'etc/default/words.json', 'etc/default/yhwh-emails.json', 'etc/default/mode-mail.json',
    'etc/nsh.json',
    'etc/default/fan-mail.json', 'mnt/sinai/mnt/sinai/README.md', 'mnt/roots/mnt/horeb/READWE.md',
    'share/yhwh/assets/mail/biblical-polygyny.png',
  ]) assert.ok(metadata.inputs[name], name);
  let executablePath = process.env.YHWH_CHROMIUM;
  if (!executablePath) {
    try { await fs.access(chromium.executablePath()); }
    catch { for (const name of ['google-chrome', 'chromium', 'chromium-browser']) { try { executablePath = execFileSync('which', [name], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); break; } catch {} } }
  }
  let browser;
  try {
    browser = await chromium.launch({ executablePath, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
    const compact = await browser.newContext({ viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true });
    await compact.route(`${url}/**`, serveAsset);
    await compact.addInitScript(() => { window.openedSites = []; window.open = url => window.openedSites.push(url); });
    const phone = await compact.newPage();
    phone.setDefaultTimeout(8000);
    const compactErrors = [];
    phone.on('pageerror', error => compactErrors.push(error.message));
    await phone.goto(`${url}/?layout=compact`);
    await phone.waitForFunction(() => window.YHWH?.commands.has('mobile-presence'));
    assert.equal(await phone.locator('body.android-mobile').count(), 1);
    const garden = phone.locator('.androgen-home');
    await garden.getByRole('heading', { name: 'Androgen' }).waitFor();
    assert.equal(await phone.locator('#navigation-area').isVisible(), false);
    assert.match(await garden.evaluate(element => getComputedStyle(element, '::after').backgroundImage), /eve-garden/);
    await phone.screenshot({ path: path.join(artifacts, 'androgen-home.png') });
    await mobileMenu(phone, ['Workspace tools', 'Show shell tools']);
    await phone.locator('#mobile-nav').getByRole('button', { name: 'sh', exact: true }).tap();
    const shell = phone.locator('.initial-command-dialog[open]');
    await shell.getByRole('textbox', { name: 'Command', exact: true }).waitFor();
    await shell.getByRole('button', { name: 'Close', exact: true }).tap();
    await mobileMenu(phone, ['Workspace tools', 'Hide shell tools']);
    const top = await mobileMenu(phone);
    for (const name of ['Locations', 'Settings', 'Files actions', 'Workspace tools']) {
      assert.equal(await top.getByRole('button', { name, exact: true }).isVisible(), true);
    }
    await top.getByRole('button', { name: 'Workspace tools', exact: true }).tap();
    for (const host of ['thedynamiclinker.com', 'wethenameless.com']) {
      await top.getByRole('button', { name: host, exact: true }).tap();
      await phone.waitForFunction(host => window.openedSites.some(url => new URL(url).hostname === host), host);
      if (!await top.isVisible()) await mobileMenu(phone, 'Workspace tools');
    }
    await top.getByRole('button', { name: 'Close', exact: true }).tap();
    await mobileMenu(phone, 'Settings');
    const settings = phone.locator('#dialog[open]');
    await settings.getByRole('heading', { name: '/etc', exact: true }).waitFor();
    await settings.getByRole('button', { name: 'llm', exact: true }).tap();
    await settings.getByRole('button', { name: 'Open /dev/llm manual', exact: true }).tap();
    const manual = phone.getByRole('dialog', { name: 'Manuals', exact: true });
    await manual.getByText('Scholars believe the name arose from a defective spelling of אל עלם.', { exact: false }).waitFor();
    await manual.getByRole('button', { name: 'Close manuals', exact: true }).tap();
    if (await settings.isVisible()) await settings.getByRole('button', { name: 'Close dialog' }).tap();
    await phone.evaluate(async () => {
      await window.yhwh.call('file:create', '/History fixture', true);
      await window.YHWH.navigate('/History fixture');
    });
    let history = await mobileMenu(phone, ['Workspace tools', 'Workspace history']);
    assert.equal(await history.getByRole('button', { name: 'Redo workspace change' }).isDisabled(), true);
    await history.getByRole('button', { name: 'Undo workspace change' }).tap();
    await phone.waitForFunction(() => window.YHWH.active().cwd === '/');
    history = await mobileMenu(phone, ['Workspace tools', 'Workspace history']);
    await history.getByRole('button', { name: 'Redo workspace change' }).tap();
    await phone.waitForFunction(() => window.YHWH.active().cwd === '/History fixture');
    await phone.evaluate(() => window.YHWH.navigate('/'));
    await checkAndroidFiles(phone);
    await createAndroidEntry(phone, 'New Markdown note', 'Notes');
    await phone.waitForFunction(() => window.YHWH.active().file?.path === '/Notes.md');
    const header = phone.locator('.document-toolbar');
    const tools = phone.locator('#mobile-editor-toolbar');
    const toggle = header.getByRole('button', { name: 'Editing tools', exact: true });
    assert.equal(await header.getByRole('textbox', { name: 'Filename' }).inputValue(), 'Notes.md');
    assert.equal(await tools.isVisible(), false);
    await phone.locator('#mobile-workspace-tools').waitFor();
    const body = await phone.locator('body').boundingBox();
    const writing = await phone.locator('.cm-editor:visible').boundingBox();
    assert.ok(writing.height >= body.height * 0.78, `editor height ${writing.height} in ${body.height}`);
    await phone.screenshot({ path: path.join(artifacts, 'android-compact-editor.png') });
    await toggle.tap();
    await tools.getByRole('button', { name: 'Save file' }).waitFor();
    await toggle.tap();
    await tools.waitFor({ state: 'hidden' });
    await mobileMenu(phone, ['Workspace tools', 'YHWH controls']);
    const presence = phone.getByRole('dialog', { name: 'YHWH controls' });
    await presence.getByRole('button', { name: 'Adjust YHWH level' }).tap();
    await presence.getByRole('slider', { name: 'YHWH level' }).waitFor();
    await presence.getByRole('button', { name: 'Close YHWH controls' }).tap();
    await phone.setViewportSize({ width: 800, height: 360 });
    assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false);
    await mobileMenu(phone, /^Tabs \(/);
    await phone.locator('#mobile-dialog[open]').getByRole('button', { name: /Notes\.md/ }).first().waitFor();
    await phone.keyboard.press('Escape');
    await phone.setViewportSize({ width: 360, height: 800 });
    assert.deepEqual(compactErrors, []);
    await checkNotesWorkspace(phone);
    await mobileMenu(phone, ['Workspace tools', 'Show shell tools']);
    await require('./initial-ui.cjs')(phone, artifacts);
    await checkImageSwipe(phone);
    await compact.close();
    console.log('Passed Android touch navigation, file search, rename, editing, keyboard layout, and landscape.');
    if (process.argv.includes('--android-ux')) return;
    for (const device of [
      { name: 'android-phone', width: 412, height: 915 },
      { name: 'iphone', width: 390, height: 844 },
      { name: 'ipad', width: 1024, height: 1366 },
    ]) {
      const context = await browser.newContext({ viewport: { width: device.width, height: device.height }, isMobile: true, hasTouch: true });
      await context.route(`${url}/**`, serveAsset);
      if (device.name === 'iphone') await context.addInitScript(() => {
        // Capacitor's iOS scheme can expose getRandomValues without randomUUID.
        Object.defineProperty(crypto, 'randomUUID', { value: undefined });
      });
      const page = await context.newPage(), errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(url);
      await page.waitForFunction(() => window.YHWH?.commands.has('mobile-tabs'));
      assert.equal(await page.locator('#mobile-nav').isVisible(), true);
      await page.locator('#navigation-area').waitFor();
      const firstTab = await page.evaluate(() => window.YHWH.active().id);
      await page.evaluate(() => window.YHWH.run('new-tab'));
      const secondTab = await page.evaluate(() => window.YHWH.active().id);
      const thirdTab = await page.evaluate(async () => (await window.YHWH.newTab()).id);
      await page.keyboard.press('Control+1');
      await page.waitForFunction(id => window.YHWH.active().id === id, firstTab);
      await page.keyboard.press('Control+b');
      const shell = page.locator('.initial-command-dialog[open]');
      await shell.getByRole('textbox', { name: 'Command', exact: true }).waitFor();
      await page.keyboard.press('Alt+2');
      await page.waitForFunction(id => window.YHWH.active().id === id, secondTab);
      await shell.waitFor({ state: 'hidden' });
      const files = page.locator('#navigation-area'), shellPane = page.locator('#terminal-panel');
      const expanded = name => page.waitForFunction(value => document.querySelector('#workspace').dataset.expanded === value, name);
      await page.keyboard.press('Control+f');
      await files.waitFor({ state: 'hidden' });
      await page.keyboard.press('Control+Shift+e');
      await files.waitFor();
      assert.ok((await files.boundingBox()).width < (await page.locator('#workspace').boundingBox()).width);
      await page.keyboard.press('Alt+Shift+ArrowRight');
      await expanded('files');
      await page.keyboard.press('Alt+Shift+ArrowLeft');
      await expanded('');
      await page.keyboard.press('Control+Shift+ArrowLeft');
      await files.waitFor({ state: 'hidden' });
      await page.keyboard.press('Control+Shift+ArrowRight');
      await files.waitFor();
      await page.keyboard.press('Alt+Shift+ArrowLeft');
      await files.waitFor({ state: 'hidden' });
      await page.keyboard.press('Control+Shift+ArrowUp');
      const paneInput = shellPane.getByRole('textbox', { name: 'Command', exact: true });
      await paneInput.waitFor();
      const splitHeight = (await shellPane.boundingBox()).height;
      await page.keyboard.press('Alt+Shift+ArrowUp');
      await expanded('terminal');
      assert.ok((await shellPane.boundingBox()).height > splitHeight);
      await paneInput.fill('pwd');
      await paneInput.press('Enter');
      await shellPane.getByRole('status', { name: 'Command output' }).waitFor();
      await page.keyboard.press('Control+Shift+ArrowDown');
      await expanded('');
      assert.equal((await shellPane.boundingBox()).height, splitHeight);
      await page.keyboard.press('Alt+Shift+ArrowDown');
      await shellPane.waitFor({ state: 'hidden' });
      await page.keyboard.press('Alt+Shift+ArrowUp');
      await shellPane.getByRole('status', { name: 'Command output' }).waitFor();
      await page.keyboard.press('Control+Shift+ArrowDown');
      await shellPane.waitFor({ state: 'hidden' });
      await page.getByRole('button', { name: 'Manage tabs' }).tap();
      const rows = page.locator('.mobile-tab-row');
      const tabOrder = () => rows.evaluateAll(rows => rows.map(row => row.dataset.tabId));
      const drag = await context.newCDPSession(page);
      const grip = await rows.nth(2).locator('.tab-drag-handle').boundingBox();
      const target = await rows.first().boundingBox();
      const pickup = { x: grip.x + grip.width / 2, y: grip.y + grip.height / 2 };
      const drop = { x: target.x + target.width / 2, y: target.y + target.height * .25 };
      await drag.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pickup] });
      await drag.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [drop] });
      await rows.first().and(page.locator('[data-tab-drop="before"]')).waitFor();
      assert.deepEqual(await tabOrder(), [firstTab, secondTab, thirdTab]);
      await page.screenshot({ path: path.join(artifacts, `${device.name}-tab-drop.png`) });
      await drag.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await drag.detach();
      assert.equal(await page.locator('.tab-drag-preview, [data-tab-drop]').count(), 0);
      assert.equal(await page.evaluate(() => window.YHWH.active().id), secondTab);
      assert.deepEqual(await tabOrder(), [thirdTab, firstTab, secondTab]);
      const moved = rows.and(page.locator(`[data-tab-id="${thirdTab}"]`));
      await moved.locator('.tab-drag-handle').press('Enter');
      const down = moved.getByRole('button', { name: /^Move down:/ });
      await down.tap();
      await down.tap();
      assert.deepEqual(await tabOrder(), [firstTab, secondTab, thirdTab]);
      assert.ok(await down.isDisabled());
      await page.locator('.mobile-tab-row').nth(1).getByRole('button', { name: /^Close / }).tap();
      await page.waitForFunction(id => window.YHWH.active().id === id, thirdTab);
      await page.evaluate(() => window.YHWH.run('close-tab'));
      await page.waitForFunction(id => window.YHWH.active().id === id, firstTab);
      await page.keyboard.press('F12');
      await page.locator('[data-record]').tap();
      await page.locator('[data-capture]').waitFor();
      await page.keyboard.press('F8');
      await page.locator('[data-action]').selectOption('inbox');
      await page.locator('[data-bind]').click();
      await page.getByRole('status').filter({ hasText: 'F8 saved.' }).waitFor();
      await page.getByRole('button', { name: 'Close dialog' }).tap();
      await page.keyboard.press('F8');
      await page.locator('#inbox-view').waitFor();
      await page.keyboard.press('Alt+BracketLeft');
      await page.locator('#inbox-view').waitFor({ state: 'hidden' });
      const play = page.locator('#mode-song');
      assert.ok((await play.boundingBox()).x < (await page.locator('#energy-button').boundingBox()).x);
      await page.getByRole('button', { name: '/var', exact: true }).tap();
      await page.getByRole('button', { name: '/var/run', exact: true }).tap();
      const lamb = page.locator('#dialog').filter({ has: page.getByRole('heading', { name: 'On the Lamb', exact: true }) });
      await lamb.getByRole('button', { name: /Scene 1.*Welcome back/ }).waitFor();
      assert.equal(await lamb.locator('[data-url]').count(), 9);
      await lamb.getByRole('button', { name: 'Close dialog' }).tap();
      await page.getByRole('button', { name: 'Play Genesis YHWH song' }).tap();
      await page.getByRole('status').filter({ hasText: 'Add /YHWH Songs/genesis.mp3' }).waitFor();
      const playlistButton = page.getByRole('button', { name: '/media', exact: true });
      await playlistButton.tap();
      await page.locator('#center-panels').getByRole('list', { name: 'Playlist' }).getByRole('button', { name: 'Astounding' }).tap();
      await page.waitForFunction(() => document.querySelector('#center-panels video[aria-label=Astounding]')?.duration > 120);
      await page.locator('.song-video-view').getByRole('button', { name: '← Back' }).tap();
      await playlistButton.tap();
      assert.equal(context.pages().length, 1);
      assert.equal(await page.evaluate(() => window.YHWH.tabs.length), 1);
      await (await mobileMenu(page, '/lib')).getByRole('button', { name: 'logos', exact: true }).tap();
      const logos = page.locator('#dialog .logos');
      await logos.getByRole('searchbox', { name: 'Filter commands' }).fill('L');
      await logos.getByRole('button', { name: 'L', exact: true }).tap();
      const command = logos.getByRole('textbox', { name: 'Shell command' });
      assert.equal(await command.inputValue(), 'L');
      await command.fill('missing-test-command');
      await logos.getByRole('button', { name: 'Run', exact: true }).tap();
      await logos.getByRole('alert').getByText(/No command named/).waitFor();
      await command.fill('echo first; L');
      await logos.getByRole('button', { name: 'Run', exact: true }).tap();
      await logos.locator('.logos-output', { hasText: 'Logos Demos' }).waitFor();
      assert.equal(await logos.locator('.logos-output').textContent(), 'first\nLogos Demos');
      assert.equal(await logos.getByRole('alert').isVisible(), false);
      await logos.getByRole('button', { name: 'bin', exact: true }).tap();
      await page.locator('#initial-dialog[open]').getByRole('button', { name: 'Close', exact: true }).tap();
      await page.getByRole('button', { name: 'Open menu' }).tap();
      await page.getByRole('button', { name: 'Help and shortcuts', exact: true }).tap();
      await page.getByRole('heading', { name: 'Hotkeys', exact: true }).waitFor();
      await page.getByText('Help guides', { exact: true }).tap();
      await page.getByRole('button', { name: 'NSH guide', exact: true }).tap();
      const guide = page.locator('.nsh-guide');
      const yhwhWord = guide.getByRole('button', { name: 'YHWH', exact: true });
      await yhwhWord.tap();
      const definition = guide.getByRole('region', { name: 'Word meaning' });
      await definition.getByRole('heading', { name: 'YHWH', exact: true }).waitFor();
      await definition.getByRole('button', { name: 'app', exact: true }).tap();
      await definition.getByRole('heading', { name: 'app', exact: true }).waitFor();
      await definition.getByRole('button', { name: 'Back', exact: true }).tap();
      await definition.getByRole('heading', { name: 'YHWH', exact: true }).waitFor();
      await definition.getByRole('button', { name: 'Back', exact: true }).tap();
      assert.equal(await yhwhWord.evaluate(word => word === document.activeElement), true);
      await page.getByRole('button', { name: 'Close dialog' }).tap();
      await (await mobileMenu(page, '/lib')).getByRole('button', { name: 'Shell directories (~ . @ /)', exact: true }).tap();
      assert.match(await page.locator('#dialog').innerText(), /Working bookmark for this tab[\s\S]*Root of this view/);
      await page.getByRole('button', { name: 'Close dialog' }).tap();
      await page.screenshot({ path: path.join(artifacts, `${device.name}-welcome.png`) });
      const dot = page.locator('#initial-dot'), dotBox = await dot.boundingBox();
      const opacity = () => dot.evaluate(element => Number(getComputedStyle(element, '::after').opacity));
      const idleOpacity = await opacity();
      assert.ok(idleOpacity > 0 && idleOpacity < 1);
      await page.touchscreen.tap(8, dotBox.y + 22);
      assert.equal(await opacity(), idleOpacity);
      const touch = await context.newCDPSession(page);
      const point = { x: dotBox.x + 34, y: dotBox.y + 22 };
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
      await page.waitForFunction(idle => Number(getComputedStyle(document.querySelector('#initial-dot'), '::after').opacity) > idle, idleOpacity);
      await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...point, x: point.x + 24 }] });
      assert.equal(await page.locator('#initial-trace').isVisible(), true);
      await touch.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
      assert.equal(await page.locator('#initial-trace').isVisible(), false);
      await page.waitForFunction(idle => Number(getComputedStyle(document.querySelector('#initial-dot'), '::after').opacity) === idle, idleOpacity);
      await dot.tap();
      await page.locator('.initial-gesture-dialog[open] canvas').waitFor();
      await page.keyboard.press('Escape');
      await touch.detach();
      await page.locator('#mobile-workspace-tools [data-command="new-file"]').tap();
      await page.waitForFunction(() => window.YHWH.active().file?.name === 'Nameless');
      await (await mobileMenu(page, 'Files actions')).getByRole('button', { name: 'Add name', exact: true }).tap();
      const nameForm = page.locator('#dialog[open] .names-form');
      await nameForm.locator('[name="kind"]').selectOption('place');
      await nameForm.locator('[name="type"]').selectOption('civ');
      await nameForm.locator('[name="name"]').fill('Workshop');
      await nameForm.getByRole('button', { name: 'Create', exact: true }).tap();
      await page.waitForFunction(() => window.YHWH.active().cwd === '/Workshop');
      assert.deepEqual(await page.evaluate(async () =>
        (await window.yhwh.call('list', window.YHWH.active().id)).entries.map(entry => entry.name)), ['bin', 'etc', 'lib']);
      await page.evaluate(() => window.YHWH.navigate('/'));
      // Drive the real system file input, then open with a touch tap.
      const fileActions = await mobileMenu(page, 'Files actions');
      const chooser = page.waitForEvent('filechooser');
      await fileActions.getByRole('button', { name: 'Import files…', exact: true }).tap();
      await (await chooser).setFiles([{ name: 'notes.md', mimeType: 'text/markdown', buffer: Buffer.from('# A mobile note\n\nShared **Markdown**.\n\n[[other|Another note]]\n') }]);
      await page.waitForFunction(() => document.querySelector('#toast').textContent.includes('Imported 1'));
      await page.locator('#mobile-workspace-tools [data-command="toggle-files"]').tap();
      assert.equal(await dot.isVisible(), true);
      assert.equal(await page.locator('#location').isVisible(), false);
      const source = page.getByRole('combobox', { name: 'Files source', exact: true });
      const filter = page.getByRole('textbox', { name: 'Filter paths', exact: true });
      await source.selectOption('find');
      await filter.fill('^\\./notes\\.md$');
      assert.equal(await page.getByRole('listbox', { name: 'Find results' }).count(), 0);
      await filter.press('Enter');
      const matches = page.getByRole('listbox', { name: 'Find results' }).getByRole('option');
      await matches.filter({ hasText: 'notes.md' }).waitFor();
      assert.equal(await matches.count(), 1);
      await source.selectOption('ls');
      assert.equal(await filter.inputValue(), '');
      await page.getByRole('button', { name: 'Select files', exact: true }).tap();
      await page.locator('#file-list [data-path="/Nameless"] .file-name').tap();
      assert.equal(await page.locator('#file-count').isVisible(), false);
      await page.locator('#file-list [data-path="/notes.md"] .file-name').tap();
      assert.equal(await page.locator('#file-count').textContent(), '2 selected');
      await page.getByRole('button', { name: 'Done selecting', exact: true }).tap();
      const expandFiles = page.getByRole('button', { name: 'Expand file manager' });
      await expandFiles.tap();
      assert.equal(await page.locator('#workspace').getAttribute('data-expanded'), 'files');
      assert.equal(await page.locator('#location').isVisible(), false);
      if (device.width < 800) assert.equal(await page.locator('#file-list .file-row .file-size').first().isVisible(), false);
      await expandFiles.tap();
      assert.equal(await page.locator('#workspace').getAttribute('data-expanded'), '');
      assert.equal(await page.locator('#navigation-area').isVisible(), true);
      await page.evaluate(() => window.yhwh.call('file:create', '/Empty folder', true));
      const emptyFolder = page.locator('#file-list [data-path="/Empty folder"]');
      await emptyFolder.locator('.file-name').tap();
      await page.waitForFunction(() => !!document.querySelector('#file-list .selected[aria-expanded="true"]'));
      assert.equal(await page.evaluate(() => window.YHWH.active().cwd), '/');
      const filesView = page.getByRole('combobox', { name: 'Files view', exact: true });
      await filesView.selectOption('icons');
      assert.equal(await page.locator('#file-list').getAttribute('data-view'), 'icons');
      await filesView.selectOption('list');
      assert.equal(await page.locator('#file-list').getAttribute('data-view'), 'list');
      await emptyFolder.locator('.file-name').tap();
      await page.waitForFunction(() => window.YHWH.active().cwd === '/Empty folder');
      const parentDirectory = page.getByRole('button', { name: 'Parent directory', exact: true });
      assert.equal(await parentDirectory.textContent(), '..');
      assert.equal(await page.locator('#file-list .file-row').count(), 0);
      await parentDirectory.tap();
      await page.waitForFunction(() => window.YHWH.active().cwd === '/');
      const folderActions = page.getByRole('button', { name: 'Actions for Empty folder', exact: true });
      await folderActions.tap();
      await page.getByRole('button', { name: 'Set as @', exact: true }).tap();
      await page.waitForFunction(() => window.YHWH.active().anchor === '/Empty folder' && window.YHWH.active().cwd === '/');
      await folderActions.tap();
      await page.getByRole('button', { name: 'Hello world', exact: true }).tap();
      assert.equal((await page.locator('#dialog[open] pre').textContent()).trim(), 'Hello world!');
      await page.keyboard.press('Escape');
      const bookmark = page.getByRole('button', { name: 'Go to working bookmark', exact: true });
      assert.equal(await bookmark.textContent(), '@');
      assert.match(await bookmark.getAttribute('title'), /Empty folder$/);
      assert.ok((await bookmark.boundingBox()).height >= 44);
      await bookmark.tap();
      await page.waitForFunction(() => window.YHWH.active().cwd === '/Empty folder');
      await page.getByRole('button', { name: 'Home directory', exact: true }).tap();
      await page.waitForFunction(() => window.YHWH.active().cwd === '/');
      await bookmark.tap();
      await page.waitForFunction(() => window.YHWH.active().cwd === '/Empty folder');
      await page.getByRole('button', { name: 'Root directory', exact: true }).tap();
      await page.waitForFunction(() => window.YHWH.active().cwd === '/' && window.YHWH.active().anchor === '/Empty folder');
      await page.locator('#file-list').press('@');
      assert.equal(await page.evaluate(() => window.YHWH.active().cwd), '/');
      await page.locator('#file-list [data-path="/notes.md"]').tap();
      await page.waitForFunction(() => window.YHWH.active()?.file?.name === 'notes.md');
      assert.equal(await page.locator('#navigation-area').isVisible(), false);
      await page.locator('#initial-dot').tap();
      await page.locator('.initial-gesture-dialog[open] canvas').waitFor();
      await page.keyboard.press('Escape');
      await page.evaluate(() => {
        const app = window.YHWH, editor = app.getEditor();
        editor.dispatch({ changes: { from: editor.state.doc.length, insert: '\nSaved from a phone.\n' } });
      });
      await page.locator('#mobile-editor-toolbar [data-command="save"]').tap();
      await page.waitForFunction(() => !window.YHWH.active().dirty);
      assert.match(await page.evaluate(async () => (await window.yhwh.call('file:read', '/notes.md')).content), /Saved from a phone/);
      await page.locator('#mobile-editor-toolbar [data-command="choose-view-mode"]').tap();
      await page.locator('#dialog [data-mode="reading"]').tap();
      await page.locator('.reading-view:visible').waitFor();
      await page.screenshot({ path: path.join(artifacts, `${device.name}-editor.png`) });
      await page.locator('#mobile-editor-toolbar [data-command="choose-view-mode"]').tap();
      await page.locator('#dialog [data-mode="live"]').tap();
      await page.locator('.cm-content:visible').waitFor();
      const picker = page.locator('#mobile-editor-toolbar #language-picker');
      assert.equal(await picker.locator(':checked').textContent(), 'Auto · Markdown');
      await picker.selectOption('plain');
      await page.locator('#language-why').tap();
      await page.locator('#dialog textarea').fill('Show the Markdown punctuation as plain text.');
      await page.locator('#dialog select[name=remember]').selectOption('filename');
      await page.locator('#dialog .primary').tap();
      await page.locator('#dialog').waitFor({ state: 'hidden' });
      assert.equal(await page.evaluate(async () => (await window.yhwh.call('file:read', '/notes.md')).language), 'plain');
      await picker.selectOption('markdown');
      await page.waitForFunction(() => window.YHWH.active().file.language === 'markdown');
      if (device.name === 'android-phone') {
        const dialog = page.locator('#dialog[open]');
        await (await mobileMenu(page, '/lib')).getByRole('button', { name: 'Commands', exact: true }).tap();
        await dialog.locator('#palette-search').fill('Fan mail');
        await dialog.getByRole('button', { name: 'Fan mail', exact: true }).tap();
        assert.match(await dialog.locator('blockquote').first().innerText(), /Richard Dawkins/);
        assert.equal(await dialog.locator('[data-command="edit-fan-mail"]').count(), 0);
        await dialog.getByRole('button', { name: 'Close dialog' }).tap();
        for (const library of ['sinai', 'horeb']) {
          await page.evaluate(command => window.YHWH.run(command), library);
          assert.equal(await dialog.getByRole('link', { name: 'Genesis' }).getAttribute('href'), 'https://www.amazon.com/dp/B0HNQ23QKT');
          assert.equal(await dialog.locator('ol > li').count(), 10);
          await dialog.getByRole('button', { name: 'Close dialog' }).tap();
        }
        await page.evaluate(() => window.YHWH.run('settings'));
        await dialog.getByRole('button', { name: 'rc', exact: true }).tap();
        await dialog.locator('input[name=stripe_payment_link]').fill('https://buy.stripe.com/test_yhwh');
        await dialog.getByRole('button', { name: 'Save settings' }).tap();
        await dialog.waitFor({ state: 'hidden' });
        await page.evaluate(() => {
          const open = window.open;
          window.offeringLinks = [];
          window.open = url => {
            window.offeringLinks.push(url);
            if (window.offeringLinks.length === 2) window.open = open;
          };
        });
        await page.evaluate(() => window.YHWH.run('offerings'));
        await dialog.locator('[data-command="burnt"]').tap();
        assert.match(await dialog.innerText(), /Stripe Payment Link in Settings → rc/);
        await dialog.getByRole('button', { name: 'Open configured payment page' }).tap();
        assert.deepEqual(await page.evaluate(() => window.offeringLinks), ['https://buy.stripe.com/test_yhwh']);
        await dialog.getByRole('button', { name: 'Close dialog' }).tap();
        await page.evaluate(() => window.YHWH.run('piece'));
        await dialog.locator('[data-command="choose-offering"]').tap();
        await page.locator('#mobile-dialog[open]').getByRole('button', { name: 'notes.md', exact: true }).tap();
        await page.waitForFunction(() => window.offeringLinks.length === 2);
        const draft = new URL((await page.evaluate(() => window.offeringLinks))[1]);
        assert.equal(draft.href.split('?')[0], 'mailto:yhwh@thedynamiclinker.com');
        assert.equal(draft.searchParams.get('subject'), 'Piece Offering');
        assert.match(draft.searchParams.get('body'), /notes\.md[\s\S]*Attach the file/);
        await dialog.getByRole('button', { name: 'Close dialog' }).tap();
      }
      // New features registered in the shared command palette remain reachable.
      await page.locator('#mobile-workspace-tools [data-command="mobile-tabs"]').tap();
      await page.locator('#mobile-dialog button', { hasText: '+ New tab' }).tap();
      await page.waitForFunction(() => window.YHWH.tabs.length === 2);
      assert.equal(await page.locator('#mobile-tab-count').textContent(), '2');
      await page.locator('#mobile-workspace-tools [data-command="mobile-tabs"]').tap();
      await page.locator('#mobile-dialog .mobile-tab-row button', { hasText: 'notes.md' }).tap();
      await page.getByRole('button', { name: '/var', exact: true }).tap();
      await page.getByRole('button', { name: '/var/mail', exact: true }).tap();
      await page.locator('#mobile-workspace-tools').getByRole('button', { name: 'Back', exact: true }).tap();
      assert.equal(await page.locator('#document').isVisible(), true);
      assert.equal(await page.evaluate(() => window.YHWH.active().file.path), '/notes.md');
      await page.evaluate(() => window.YHWH.run('settings'));
      await page.locator('#settings-form input[name=font_size]').fill('21');
      await page.locator('#settings-form button[type=submit]').tap();
      await page.waitForFunction(() => !document.querySelector('#dialog').open);
      assert.equal(await page.evaluate(() => window.YHWH.active().config.values.font_size), '21');
      await page.evaluate(() => window.YHWH.showVerse());
      await page.waitForSelector('.verse-selection .verse-heading');
      assert.match(await page.locator('.verse-selection .verse-heading').textContent(), /Genesis/);
      await page.screenshot({ path: path.join(artifacts, `${device.name}-verses.png`) });
      await page.evaluate(() => document.querySelector('#dialog').close());
      // A changed file must not be overwritten, then reload must recover the
      // persisted note and settings from the actual IndexedDB filesystem.
      await page.evaluate(async () => {
        const app = window.YHWH, file = app.active().file;
        await window.yhwh.call('file:save', file.path, 'External edit', null, true);
        try { await window.yhwh.call('file:save', file.path, 'Stale edit', file.modified); throw new Error('Conflict was not detected'); }
        catch (error) { if (!/changed/.test(error.message)) throw error; }
        await window.yhwh.call('file:save', file.path, file.content, null, true);
      });
      await page.reload(); await page.waitForFunction(() => window.YHWH?.commands.has('mobile-tabs'));
      assert.equal(await page.evaluate(() => window.YHWH.active().config.values.font_size), '21');
      await page.evaluate(() => window.YHWH.openFile('/notes.md'));
      assert.match(await page.evaluate(() => window.YHWH.getEditor().state.doc.toString()), /Saved from a phone/);
      // Recovery keeps the original on-disk content intact.
      await page.evaluate(() => {
        window.YHWH.active().config.values.autosave = 'false';
        const editor = window.YHWH.getEditor(); editor.dispatch({ changes: { from: editor.state.doc.length, insert: 'Unsaved recovery draft' } });
        document.dispatchEvent(new Event('visibilitychange'));
      });
      await page.waitForFunction(() => JSON.parse(localStorage.getItem('yhwh:mobile:drafts-v2') || '[]').length === 1);
      await page.reload(); await page.waitForSelector('#mobile-dialog[open]');
      await page.locator('#mobile-dialog button', { hasText: 'Recover /notes.md' }).tap();
      await page.waitForFunction(() => window.YHWH?.active().editor?.state.doc.toString().includes('Unsaved recovery draft'));
      assert.equal(await page.evaluate(() => window.YHWH.active().dirty), true);
      assert.doesNotMatch(await page.evaluate(async () => (await window.yhwh.call('file:read', '/notes.md')).content), /Unsaved recovery draft/);
      // Save the recovered test buffer before reloading during the Inbox checks.
      await page.evaluate(() => window.YHWH.run('save'));
      await page.evaluate(() => {
        window.openedMailLinks = [];
        window.open = url => { window.openedMailLinks.push(url); };
      });
      await require('../../test/mail-preview.cjs')(page, () => page.evaluate(() => window.openedMailLinks));
      await require('../../test/startup-inbox.cjs')(page, Object.fromEntries(['night', 'keyboard', 'settings', 'yahoo'].map(name => [name, path.join(artifacts, `${device.name}-startup-${name}.png`)])));
      const improvements = require('../../test/interface-improvements-2.cjs');
      const deviceArtifacts = path.join(artifacts, device.name); await fs.mkdir(deviceArtifacts, { recursive: true });
      await page.evaluate(async () => { await window.yhwh.call('file:create', '/table.csv'); await window.yhwh.call('file:save', '/table.csv', 'Name,Value\nAbe,42\n', null); });
      const activeDocument = await page.evaluate(() => window.YHWH.active().file?.path);
      const attachmentDownload = page.waitForEvent('download');
      await page.evaluate(() => window.YHWH.openFile('/table.csv'));
      const downloaded = await attachmentDownload; assert.equal(downloaded.suggestedFilename(), 'table.csv');
      assert.equal(await page.evaluate(() => window.YHWH.active().file?.path), activeDocument);
      const pdfChooser = page.waitForEvent('filechooser');
      await page.evaluate(() => window.YHWH.run('mobile-import'));
      const media = require('../../test/viewer-fixtures.cjs')();
      await (await pdfChooser).setFiles([
        { name: 'preview.svg', mimeType: 'image/svg+xml', buffer: media['preview.svg'] },
        { name: 'preview.webm', mimeType: 'video/webm', buffer: media['preview.webm'] },
        { name: 'scroll.pdf', mimeType: 'application/pdf', buffer: media['scroll.pdf'] },
      ]);
      await page.waitForFunction(() => document.querySelector('#toast').textContent.includes('Imported 3'));
      await page.evaluate(() => window.YHWH.openFile('/preview.svg'));
      await page.waitForFunction(() => document.querySelector('.viewer-image img')?.naturalWidth === 20);
      const previewDirectory = await page.evaluate(() => window.YHWH.active().cwd);
      await page.locator('#mobile-workspace-tools').getByRole('button', { name: 'Back', exact: true }).tap();
      await page.waitForFunction(() => !window.YHWH.active().file);
      assert.equal(await page.evaluate(() => window.YHWH.active().cwd), previewDirectory);
      await page.evaluate(() => window.YHWH.openFile('/preview.webm'));
      await page.waitForFunction(() => document.querySelector('.viewer-video video')?.readyState >= 1);
      const player = page.locator('.viewer-video:visible');
      assert.equal(await page.locator('#title-row').isVisible(), false);
      await player.getByRole('button', { name: 'Mute', exact: true }).tap();
      assert.equal(await player.locator('video').evaluate(video => video.muted), true);
      await player.getByRole('slider', { name: 'Seek', exact: true }).fill('0.2');
      assert.ok(await player.locator('video').evaluate(video => video.currentTime > 0));
      await player.getByRole('button', { name: 'Play', exact: true }).tap();
      await page.waitForFunction(() => {
        const video = document.querySelector('.viewer-video video');
        return video && (!video.paused || video.ended);
      });
      await page.evaluate(() => window.YHWH.openFile('/scroll.pdf'));
      assert.equal(await page.evaluate(() => window.YHWH.active().config.values.pdf_open), 'preview');
      await improvements.pdf({ page, artifacts: deviceArtifacts });
      try { await improvements.moves({ page, directory: '/', artifacts: deviceArtifacts, touch: true }); }
      catch (error) {
        console.error('Move UI state:', await page.evaluate(async () => {
          const files = [];
          async function walk(directory) {
            for (const file of await window.yhwh.call('directory:list', window.YHWH.active().id, directory)) { files.push(file.path); if (file.directory) await walk(file.path); }
          }
          await walk('/');
          return { files, toast: document.querySelector('#toast').textContent, tabs: window.YHWH.tabs.map(tab => ({ cwd: tab.cwd, file: tab.file?.path })) };
        }));
        await page.screenshot({ path: path.join(deviceArtifacts, 'failure.png') }); throw error;
      }
      await page.evaluate(() => window.YHWH.run('settings'));
      const settingsDialog = page.locator('#dialog');
      await settingsDialog.locator('[data-category=terminal]').tap();
      await settingsDialog.getByText(/host startup files require a Unix host/).waitFor();
      assert.equal(await settingsDialog.locator('[data-shell-field=paths]').count(), 0);
      await settingsDialog.locator('[data-category=initial]').tap();
      const lesson = settingsDialog.locator('.unix-lesson').filter({ hasText: 'Terminal, shell, command' });
      await lesson.locator('summary').tap();
      await lesson.getByRole('button', { name: 'Try in sh' }).tap();
      const practice = page.locator('#initial-dialog[open] [data-quick-input]');
      assert.equal(await practice.inputValue(), 'pwd');
      await practice.press('Enter');
      await page.locator('#initial-dialog .initial-output', { hasText: '/' }).waitFor();
      await practice.fill('');
      await page.locator('#initial-dialog [data-close]').tap();
      await page.evaluate(() => window.YHWH.run('settings'));
      await settingsDialog.locator('[data-category=eternal]').click();
      await settingsDialog.getByRole('heading', { name: '/dev/llm', exact: true }).waitFor();
      await settingsDialog.getByRole('button', { name: 'Open /dev/llm manual', exact: true }).click();
      const manual = page.getByRole('dialog', { name: 'Manuals', exact: true });
      await manual.getByText('Scholars believe the name arose from a defective spelling of אל עלם.', { exact: false }).waitFor();
      await manual.getByRole('button', { name: 'Close manuals' }).click();
      await page.evaluate(() => window.YHWH.run('settings'));
      await settingsDialog.locator('[data-category=eternal]').click();
      await settingsDialog.getByRole('button', { name: 'Open /dev/llm', exact: true }).click();
      const help = page.locator('[data-panel=yhwh-chat]');
      const composer = help.getByRole('textbox', { name: 'Message YHWH' });
      await composer.press('Shift+Slash');
      assert.equal(await composer.inputValue(), '?');
      await composer.press('Control+Shift+Slash');
      const shellDialog = page.locator('#dialog');
      await shellDialog.getByRole('heading', { name: 'Hotkeys', exact: true }).waitFor();
      await shellDialog.getByRole('button', { name: 'Close dialog' }).tap();
      assert.equal(await composer.inputValue(), '?');
      await help.getByRole('button', { name: /Slash commands/ }).tap();
      await shellDialog.getByRole('button', { name: /\/place/ }).tap();
      await shellDialog.getByRole('heading', { name: 'Add place' }).waitFor();
      await shellDialog.getByRole('button', { name: 'Cancel', exact: true }).tap();
      await composer.fill('Where am I');
      await composer.press('Shift+Slash');
      assert.equal(await composer.inputValue(), 'Where am I?');
      await help.getByRole('button', { name: 'Send', exact: true }).click();
      await help.getByRole('log').getByText(/You’re in \/, Abe/).waitFor();
      await help.getByRole('button', { name: 'Close conversation' }).click();
      await require('../../test/levels-ui.cjs')(page, path.join(deviceArtifacts, 'yue.png'));
      await page.reload(); await page.waitForFunction(() => window.YHWH?.commands.has('mobile-tabs'));
      assert.equal(await page.locator('body').getAttribute('data-level'), 'yue');
      await page.evaluate(() => window.YHWH.run('eternal'));
      await help.getByRole('button', { name: 'History', exact: true }).click();
      await help.getByRole('navigation', { name: 'Chat history' }).getByRole('button', { name: 'Where am I?' }).click();
      await help.getByRole('log').getByText(/You’re in \/, Abe/).waitFor();
      await help.getByRole('button', { name: /New conversation/ }).click();
      await help.getByRole('log').getByText(/^Josh\. Ask where you are/).waitFor();
      await help.getByRole('textbox', { name: 'Message YHWH' }).fill('Do you remember Jericho?');
      await help.getByRole('button', { name: 'Send', exact: true }).click();
      await help.getByRole('log').getByText(/Josh, remember Jericho\?/).waitFor();
      await help.getByRole('button', { name: 'Close conversation' }).click();
      await page.evaluate(() => window.YHWH.run('settings'));
      await page.locator('[data-category=files]').tap();
      await page.locator('[name=default_directory]').fill('/Empty folder');
      await page.locator('[data-category=keys]').tap();
      await page.locator('[name=panel_resize_pixels]').fill('15');
      await page.getByRole('button', { name: 'Save settings' }).tap();
      await page.locator('#dialog').waitFor({ state: 'hidden' });
      await page.reload(); await page.waitForFunction(() => window.YHWH?.commands.has('mobile-tabs'));
      assert.equal(await page.evaluate(() => window.YHWH.active().cwd), '/Empty folder');
      await page.keyboard.press('Alt+h');
      const drawer = page.locator('#navigation-area');
      await drawer.waitFor();
      const drawerWidth = (await drawer.boundingBox()).width;
      assert.ok(Math.abs((await page.locator('#workspace').boundingBox()).width - drawerWidth) < 0.5);
      await page.evaluate(() => window.YHWH.run('toggle-files')); await drawer.waitFor({ state: 'hidden' });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false);
      await page.addInitScript(() => { window.openedMerchLinks = []; window.open = url => { window.openedMerchLinks.push(url); }; });
      await page.reload(); await page.waitForFunction(() => window.YHWH?.commands.has('mobile-tabs'));
      await require('../../test/merch-ui.cjs')(page, {
        opened: () => page.evaluate(() => window.openedMerchLinks),
        screenshot: path.join(artifacts, `${device.name}-merch-setup.png`),
      });
      await require('../../test/house-ui.cjs')(page, {
        opened: () => page.evaluate(() => window.openedMerchLinks),
        screenshot: path.join(artifacts, `${device.name}-house-setup.png`),
      });
      await require('../../test/file-tools-ui.cjs')(page, { mobile: true, screenshot: path.join(artifacts, `${device.name}-sed-preview.png`) });
      assert.deepEqual(errors, []);
      await context.close(); console.log(`Passed ${device.name}: import, editor, tabs, settings, verses, persistence, recovery, touch file moves, PDF, all five YHWH levels, merch, and house setup.`);
    }
  } finally { await browser?.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
