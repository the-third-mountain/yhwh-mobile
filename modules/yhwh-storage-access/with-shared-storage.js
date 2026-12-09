const { withAndroidManifest, AndroidConfig } = require('expo/config-plugins');

module.exports = function withSharedStorage(config) {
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
