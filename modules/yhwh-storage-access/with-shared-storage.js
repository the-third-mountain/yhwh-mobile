const { withAndroidManifest, withMainActivity, AndroidConfig } = require('expo/config-plugins');

module.exports = function withSharedStorage(config) {
  config = withMainActivity(config, config => {
    const main = config.modResults;
    const dispatch = 'org.rootenterprise.yhwhmobile.storage.YhwhDirectoryShortcutsModule.dispatch(this, event)';
    if (main.contents.includes(dispatch)) return config;
    const opening = /class MainActivity\s*:\s*ReactActivity\(\)\s*\{/;
    if (main.language !== 'kt' || !opening.test(main.contents)) {
      throw new Error('Could not add directory shortcuts to the generated MainActivity.');
    }
    main.contents = main.contents.replace(opening, `$&
  override fun dispatchKeyEvent(event: android.view.KeyEvent): Boolean =
    ${dispatch} || super.dispatchKeyEvent(event)
`);
    return config;
  });
  return withAndroidManifest(config, config => {
    const manifest = config.modResults.manifest;
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(config.modResults);
    app.$['android:requestLegacyExternalStorage'] = 'true';

    const permissions = (manifest['uses-permission'] ??= []);
    for (const name of ['android.permission.READ_EXTERNAL_STORAGE', 'android.permission.WRITE_EXTERNAL_STORAGE']) {
      const previous = permissions.find(permission => permission.$['android:name'] === name);
      const attrs = {
        'android:name': name,
        'android:maxSdkVersion': '29',
        'tools:replace': 'android:maxSdkVersion',
      };
      if (previous) Object.assign(previous.$, attrs);
      else permissions.push({ $: attrs });
    }
    manifest.$['xmlns:tools'] = 'http://schemas.android.com/tools';
    return config;
  });
};
