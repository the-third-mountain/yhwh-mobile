const assert = require('node:assert/strict');
const path = require('node:path');

module.exports = async function shellUI(page, artifacts) {
  const nav = page.locator('#mobile-nav');
  const dialog = page.locator('#initial-dialog');
  const input = dialog.getByRole('textbox', { name: 'Command', exact: true });
  const manager = page.locator('#navigation-area');
  const dot = page.locator('#initial-dot');
  const close = async () => {
    await dialog.getByRole('button', { name: 'Close', exact: true }).click();
    await dialog.waitFor({ state: 'hidden' });
  };
  const cwd = directory => page.waitForFunction(value => window.YHWH.active().cwd === value, directory);
  const tap = name => nav.getByRole('button', { name, exact: true }).tap();
  const sh = async source => {
    if (!await input.isVisible()) await nav.getByRole('button', { name: 'sh', exact: true }).click();
    await input.fill(source);
    await input.press('Enter');
  };
  const touch = await page.context().newCDPSession(page);
  async function flick(x, y, dx = 85, dy = -86) {
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx / 2, y: y + dy / 2 }] });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx, y: y + dy }] });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    // Let Chromium finish this touch sequence before the Playwright context taps again.
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  }

  try {
    assert.deepEqual((await nav.getByRole('button').allTextContents()).map(text => text.trim()), ['bin', 'sh', '𐤔', '+']);
    await page.evaluate(async () => {
      await window.YHWH.navigate('/');
      await window.YHWH.run('focus-files');
      await window.YHWH.initial.run("mkdir 'Glass folder'");
      for (const name of ['one.mp4', 'two.txt']) await window.yhwh.call('file:save', '/Glass folder/' + name, '', null);
      await window.yhwh.call('file:save', '/root.mp4', '', null);
      await window.YHWH.refresh();
    });
    await manager.waitFor();
    assert.ok((await manager.boundingBox()).width >= (await page.locator('#workspace').boundingBox()).width - 1);
    await tap('sh');
    assert.equal(await input.evaluate(element => document.activeElement === element && parseFloat(getComputedStyle(element).fontSize) >= 20), true);
    assert.notEqual(await dialog.evaluate(element => getComputedStyle(element).backgroundColor), 'rgba(0, 0, 0, 0)');
    assert.equal(await manager.isVisible(), true);
    await page.screenshot({ path: path.join(artifacts, 'shell-command.png') });
    await close();

    await tap('New action');
    await dialog.getByRole('textbox', { name: 'Name' }).fill('glassgo');
    await dialog.getByRole('textbox', { name: 'Short aliases' }).fill('gg go2');
    await dialog.getByRole('textbox', { name: 'Commands' }).fill("cd '/Glass folder'\nicon");
    await dialog.getByRole('button', { name: 'Draw 𐤔' }).tap();
    const canvas = dialog.locator('canvas');
    await canvas.waitFor();
    const full = await canvas.boundingBox();
    await flick(full.x + 80, full.y + 200);
    await dialog.getByRole('button', { name: 'Use gesture' }).click();
    await dialog.getByRole('button', { name: 'Save', exact: true }).tap();
    await dialog.getByRole('button', { name: 'glassgo', exact: true }).waitFor();
    await dialog.getByRole('button', { name: 'Edit glassgo', exact: true }).tap();
    assert.equal(await dialog.getByRole('textbox', { name: 'Short aliases' }).inputValue(), 'gg go2');
    await close();

    await tap('sh');
    await input.fill('gl');
    await input.press('Tab');
    assert.equal(await input.inputValue(), 'glassgo ');
    await input.press('Enter');
    await cwd('/Glass folder');
    assert.equal(await page.locator('#file-list').getAttribute('data-view'), 'icons');

    await sh('cd /');
    await cwd('/');
    await sh('gg');
    await cwd('/Glass folder');
    await sh('cd /');
    await cwd('/');
    await tap('Draw a gesture');
    await canvas.waitFor();
    await flick(full.x + 100, full.y + 260);
    await cwd('/Glass folder');

    await sh('cd /');
    await cwd('/');
    const center = await dot.boundingBox();
    await flick(center.x + center.width / 2, center.y + center.height / 2);
    await cwd('/Glass folder');

    await sh('ls | grep mp4 | icon');
    const grid = page.locator('.initial-file-grid');
    await grid.getByText('one.mp4', { exact: true }).waitFor();
    assert.equal(await grid.getByText('two.txt', { exact: true }).count(), 0);
    await sh('find / | grep mp4 | list');
    const list = page.locator('.initial-file-grid.as-list:visible');
    await list.getByText('one.mp4', { exact: true }).waitFor();
    await list.getByText('root.mp4', { exact: true }).waitFor();
    assert.equal(await list.getByText('two.txt', { exact: true }).count(), 0);
    await sh('#!');
    await dialog.getByRole('textbox', { name: 'Commands' }).fill('cd /');
    await dialog.getByRole('button', { name: 'Draw 𐤔' }).click();
    await canvas.waitFor();
    await flick(full.x + 210, full.y + 250, -95, 0);
    await dialog.getByRole('button', { name: 'Use gesture' }).click();
    await dialog.getByRole('button', { name: 'Save', exact: true }).click();
    await dialog.getByRole('button', { name: '𐤔 1', exact: true }).waitFor();
    await close();
    await nav.getByRole('button', { name: 'Draw a gesture', exact: true }).click();
    await canvas.waitFor();
    await flick(full.x + 210, full.y + 280, -95, 0);
    await cwd('/');
  } finally { await touch.detach(); }
};
