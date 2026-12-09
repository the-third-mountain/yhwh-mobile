const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');

test('ios packages local content and keeps its native sharing configuration', async () => {
  const config = require('../capacitor.config.json');
  assert.equal(config.server?.url, undefined);
  const root = path.resolve(__dirname, '..');
  assert.match(await fs.readFile(path.join(root, 'ios/App/App/Info.plist'), 'utf8'), /UIFileSharingEnabled/);
  assert.match(await fs.readFile(path.join(root, 'ios/App/App.xcodeproj/project.pbxproj'), 'utf8'), /PrivacyInfo.xcprivacy in Resources/);
  assert.match(await fs.readFile(path.join(root, 'ios/App/App/PrivacyInfo.xcprivacy'), 'utf8'), /C617\.1.*3B52\.1/);
  assert.match(await fs.readFile(path.join(root, 'ios/App/App.xcodeproj/project.pbxproj'), 'utf8'), /prepare\.cjs.* ios/);
});
