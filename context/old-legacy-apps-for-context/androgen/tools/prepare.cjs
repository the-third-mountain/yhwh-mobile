const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { createRequire } = require('node:module');
const { isDeepStrictEqual } = require('node:util');

const adam = path.resolve(__dirname, '..');
const project = process.cwd();
const el = path.resolve(process.env.YHWH_EL_SOURCE || 'src/yhwh-el');
const workspace = path.join(project, 'build/workspace');
const platform = process.argv[2];
const mode = process.argv[3] || 'copy';

if (!['android', 'ios'].includes(platform) || !['build', 'copy', 'sync'].includes(mode)) {
  throw new Error('Use prepare.cjs android|ios [build|copy|sync].');
}

const dependencies = path.join(adam, 'node_modules');
if (!fs.existsSync(path.join(el, 'src/lib/paths.cjs')) || !fs.existsSync(dependencies)) {
  throw new Error('Run make deps to prepare the El source and npm dependencies.');
}
if (project !== adam) {
  for (const [name, type] of [['node_modules', 'dir'], ['package.json', 'file']]) {
    const destination = path.join(project, name);
    const source = path.join(adam, name);
    const existing = fs.lstatSync(destination, { throwIfNoEntry: false });
    if (existing && (!existing.isSymbolicLink() || fs.readlinkSync(destination) !== source)) {
      if (!existing.isSymbolicLink()) throw new Error(`Cannot replace ${destination} with a shared Adam dependency.`);
      fs.unlinkSync(destination);
    }
    if (!fs.existsSync(destination)) fs.symlinkSync(source, destination, type);
  }
}

function link(source, target, type) {
  target = path.join(workspace, target);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  if (fs.lstatSync(target, { throwIfNoEntry: false })?.isSymbolicLink() && fs.readlinkSync(target) === source) return;
  fs.rmSync(target, { force: true });
  fs.symlinkSync(source, target, type);
}

for (const directory of ['etc', 'mnt', 'share', 'include']) {
  link(path.join(el, directory), directory, 'dir');
}
link(path.join(el, 'src/lib'), 'src/lib', 'dir');
link(path.join(el, 'src/yhwh-default'), 'src/yhwh-default', 'dir');
link(path.join(el, 'src/test'), 'src/test', 'dir');
link(path.join(adam, 'mobile'), 'src/yhwh-mobile/src', 'dir');
for (const file of ['core.test.cjs', 'ui.cjs', 'initial-ui.cjs']) {
  link(path.join(adam, 'test', file), 'src/yhwh-mobile/test/' + file, 'file');
}
link(dependencies, 'src/node_modules', 'dir');
link(path.join(adam, 'package.json'), 'src/package.json', 'file');
for (const file of ['viewer-assets.cjs', 'web-template.cjs']) {
  link(path.join(el, 'src/tools', file), 'src/tools/' + file, 'file');
}
link(path.join(adam, 'tools/bundle.cjs'), 'src/tools/mobile/build.cjs', 'file');

function run(cwd, args) {
  const result = spawnSync(process.execPath, args, { cwd, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status || 1);
}

run(workspace, ['--preserve-symlinks', '--preserve-symlinks-main', 'src/tools/mobile/build.cjs']);
if (mode === 'build') process.exit(0);

const load = createRequire(path.join(adam, 'package.json'));
const cli = path.join(path.dirname(load.resolve('@capacitor/cli/package.json')), 'bin/capacitor');
run(project, [cli, mode, platform]);

// Capacitor can report a copy error and still return success.
const config = JSON.parse(fs.readFileSync(path.join(project, 'capacitor.config.json'), 'utf8'));
const web = path.resolve(project, config.webDir);
const native = path.join(project, config[platform].path, platform === 'android' ? 'app/src/main/assets' : 'App/App');
for (const entry of fs.readdirSync(web, { recursive: true, withFileTypes: true })) {
  if (!entry.isFile()) continue;
  const source = path.join(entry.parentPath, entry.name);
  const relative = path.relative(web, source);
  const target = path.join(native, 'public', relative);
  if (!fs.existsSync(target) || !fs.readFileSync(source).equals(fs.readFileSync(target))) {
    throw new Error(`Capacitor did not copy the current ${platform} asset: ${relative}`);
  }
}
const nativeConfig = JSON.parse(fs.readFileSync(path.join(native, 'capacitor.config.json'), 'utf8'));
for (const name of ['android', 'ios']) delete config[name].buildOptions;
if (platform === 'ios') delete nativeConfig.packageClassList;
if (!isDeepStrictEqual(nativeConfig, config)) {
  throw new Error(`Capacitor did not copy the current ${platform} configuration`);
}

if (platform === 'ios' && mode === 'sync') {
  const manifest = path.join(project, 'ios/App/CapApp-SPM/Package.swift');
  const folder = path.dirname(manifest);
  const checkoutPath = path.relative(folder, dependencies);
  const portablePath = path.relative(folder, path.join(project, 'node_modules'));
  const original = fs.readFileSync(manifest, 'utf8');
  const normalized = original.replaceAll('path: "' + checkoutPath + '/', 'path: "' + portablePath + '/');
  if (normalized !== original) fs.writeFileSync(manifest, normalized);
}
