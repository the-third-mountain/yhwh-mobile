const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');

test('android packages local content and keeps its native sharing configuration', async () => {
  const config = require('../capacitor.config.json');
  assert.equal(config.server?.url, undefined);
  const root = path.resolve(__dirname, '..');
  assert.match(await fs.readFile(path.join(root, 'android/app/src/main/res/xml/file_paths.xml'), 'utf8'), /files-path[^>]+YHWH\//);
  assert.match(await fs.readFile(path.join(root, 'android/app/src/main/AndroidManifest.xml'), 'utf8'), /android.permission.MANAGE_EXTERNAL_STORAGE/);
  assert.match(await fs.readFile(path.join(root, 'android/app/build.gradle'), 'utf8'), /prepareYhwhWeb/);
});
