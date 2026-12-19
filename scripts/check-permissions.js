/** Fails if the built APK asks for a permission nobody approved (libraries add their own). */
const { execFileSync } = require('child_process');
const { existsSync, readdirSync } = require('fs');
const { join } = require('path');

const ALLOWED = [
  'INTERNET', 'ACCESS_NETWORK_STATE', 'WAKE_LOCK', 'VIBRATE', 'POST_NOTIFICATIONS', 'SCHEDULE_EXACT_ALARM',
  'RECEIVE_BOOT_COMPLETED', 'CAMERA', 'RECORD_AUDIO', 'MODIFY_AUDIO_SETTINGS', 'ACCESS_FINE_LOCATION', 'ACCESS_COARSE_LOCATION',
].map((name) => `android.permission.${name}`).concat('dev.charrette.app.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION');

const apk = process.argv[2] ?? join('android', 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk');
const sdk = process.env.ANDROID_HOME ?? join(process.env.LOCALAPPDATA ?? '', 'Android', 'Sdk');
const tools = join(sdk, 'build-tools');
const version = readdirSync(tools).sort().at(-1);
const aapt2 = [join(tools, version, 'aapt2.exe'), join(tools, version, 'aapt2')].find(existsSync);

const found = execFileSync(aapt2, ['dump', 'permissions', apk], { encoding: 'utf8' })
  .split('\n')
  .map((line) => line.match(/^uses-permission[^:]*: name='([^']+)'/)?.[1])
  .filter(Boolean);
const extra = found.filter((p) => !ALLOWED.includes(p));
console.log(`${found.length} permissions: ${found.map((p) => p.split('.').pop()).join(', ')}`);
if (extra.length) {
  console.error(`Not approved:\n  ${extra.join('\n  ')}`);
  process.exit(1);
}
console.log('All approved.');
