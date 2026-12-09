const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');

const script = path.resolve(__dirname, '../tools/android-run');

test('android-run selects an authorized device and only deploys after a successful build', async t => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), 'yhwh-android-run-'));
  t.after(() => fs.rm(cwd, { recursive: true, force: true }));
  const adb = path.join(cwd, 'mock-adb');
  await fs.writeFile(adb, `#!/bin/sh
printf '%s\n' "$*" >> calls
case "$1" in
    devices) printf 'List of devices attached\n%s\n' "$MOCK_DEVICES" ;;
    -s)
        case "$3" in
            get-state) printf '%s\n' "\${MOCK_STATE:-device}" ;;
            install)
                test "$4" = -r && test -s "$5" && test -z "$MOCK_INSTALL_FAILURE" || exit 1
                case "$5" in
                    */yhwh-debug.apk) mismatch=$MOCK_SIGNATURE_MISMATCH ;;
                    */yhwh-dev-debug.apk) mismatch=$MOCK_DEV_SIGNATURE_MISMATCH ;;
                esac
                if [ -n "$mismatch" ]; then
                    printf '%s\n' 'Failure [INSTALL_FAILED_UPDATE_INCOMPATIBLE: Existing package signatures do not match newer version; ignoring!]' >&2
                    exit 1
                fi ;;
            shell) printf 'Status: %s\r\n' "\${MOCK_LAUNCH:-ok}" ;;
            *) exit 64 ;;
        esac ;;
    *) exit 64 ;;
esac
`, { mode: 0o755 });
  const build = `printf 'build %s\n' "$0" >> calls
test -z "$MOCK_BUILD_FAILURE" || exit 2
mkdir -p var/tmp/yhwh/mobile
case "$0" in
  YHWH_ANDROID_SIDE_BY_SIDE=1) apk=yhwh-dev-debug.apk ;;
  *) apk=yhwh-debug.apk ;;
esac
printf 'test APK\n' > "var/tmp/yhwh/mobile/$apk"`;

  async function run(overrides = {}) {
    await fs.writeFile(path.join(cwd, 'calls'), '');
    const child = spawn('sh', [script, adb, 'sh', '-c', build], {
      cwd, env: { ...process.env, MAKEFLAGS: '', ANDROID_SERIAL: '', YHWH_ANDROID_SIDE_BY_SIDE: '0', MOCK_DEVICES: 'phone\tdevice\nother\tunauthorized', ...overrides },
    });
    let stderr = '';
    child.stderr.setEncoding('utf8').on('data', chunk => { stderr += chunk; });
    child.stdout.resume();
    const [status] = await once(child, 'close');
    const calls = (await fs.readFile(path.join(cwd, 'calls'), 'utf8')).trim().split('\n').filter(Boolean);
    return { status, stderr, calls };
  }

  const connected = await run();
  assert.equal(connected.status, 0, connected.stderr);
  assert.deepEqual(connected.calls, [
    'devices -l', '-s phone get-state', 'build sh', '-s phone install -r var/tmp/yhwh/mobile/yhwh-debug.apk',
    '-s phone shell am start -S -W -a android.intent.action.MAIN -c android.intent.category.LAUNCHER -n com.thedynamiclinker.yhwh/com.thedynamiclinker.yhwh.MainActivity',
  ]);
  const selected = await run({ ANDROID_SERIAL: 'chosen' });
  assert.equal(selected.status, 0, selected.stderr);
  assert.deepEqual(selected.calls, connected.calls.slice(1).map(call => call.replace('phone', 'chosen')));

  const multiple = await run({ MOCK_DEVICES: 'phone\tdevice\nother\tdevice' });
  assert.equal(multiple.status, 1);
  assert.match(multiple.stderr, /ANDROID_SERIAL/);
  assert.deepEqual(multiple.calls, ['devices -l']);
  const unauthorized = await run({ MOCK_DEVICES: 'phone\tunauthorized' });
  assert.equal(unauthorized.status, 1);
  assert.match(unauthorized.stderr, /No authorized Android device/);
  assert.deepEqual(unauthorized.calls, ['devices -l']);

  const failedBuild = await run({ MOCK_BUILD_FAILURE: '1' });
  assert.equal(failedBuild.status, 2);
  assert.deepEqual(failedBuild.calls, connected.calls.slice(0, 3));
  const failedInstall = await run({ MOCK_INSTALL_FAILURE: '1' });
  assert.equal(failedInstall.status, 1);
  assert.deepEqual(failedInstall.calls, connected.calls.slice(0, 4));
  const devCalls = [
    'build YHWH_ANDROID_SIDE_BY_SIDE=1', '-s phone install -r var/tmp/yhwh/mobile/yhwh-dev-debug.apk',
    connected.calls.at(-1).replace('yhwh/', 'yhwh.dev/'),
  ];
  const mismatch = await run({ MOCK_SIGNATURE_MISMATCH: '1' });
  assert.equal(mismatch.status, 0, mismatch.stderr);
  assert.match(mismatch.stderr, /YHWH Dev alongside it with a separate workspace/);
  assert.deepEqual(mismatch.calls, [...connected.calls.slice(0, 4), ...devCalls]);
  const dev = await run({ YHWH_ANDROID_SIDE_BY_SIDE: '1' });
  assert.equal(dev.status, 0, dev.stderr);
  assert.deepEqual(dev.calls, [...connected.calls.slice(0, 2), ...devCalls]);
  const devMismatch = await run({ MOCK_SIGNATURE_MISMATCH: '1', MOCK_DEV_SIGNATURE_MISMATCH: '1' });
  assert.equal(devMismatch.status, 1);
  assert.match(devMismatch.stderr, /original signing key/);
  assert.deepEqual(devMismatch.calls, mismatch.calls.slice(0, -1));
  const failedLaunch = await run({ MOCK_LAUNCH: 'timeout' });
  assert.equal(failedLaunch.status, 1);
  assert.match(failedLaunch.stderr, /adb -s phone logcat/);

  assert.deepEqual(await run({ MAKEFLAGS: 'nw --jobserver-auth=3,4' }), { status: 0, stderr: '', calls: [] });
});
