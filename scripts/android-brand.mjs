// Puts the app name from capacitor.config.json into the Android project, and optionally the version.
// `npx cap sync` does not do this, so an android/ folder made when the app was still "Cashbook" keeps the old name.
// Usage: node scripts/android-brand.mjs [versionCode] [versionName]
import fs from 'node:fs';

const cfg = JSON.parse(fs.readFileSync('capacitor.config.json', 'utf8'));
const strings = 'android/app/src/main/res/values/strings.xml';
if (!fs.existsSync(strings)) {
  console.error('No android/ folder yet. Run "npm run android:init" first.');
  process.exit(1);
}
let xml = fs.readFileSync(strings, 'utf8');
for (const key of ['app_name', 'title_activity_main']) {
  xml = xml.replace(new RegExp(`(<string name="${key}">)[^<]*(</string>)`), `$1${cfg.appName}$2`);
}
fs.writeFileSync(strings, xml);

const [code, name] = process.argv.slice(2);
if (code) {
  const gradle = 'android/app/build.gradle';
  let g = fs.readFileSync(gradle, 'utf8');
  g = g.replace(/versionCode \d+/, `versionCode ${Number(code)}`);
  if (name) g = g.replace(/versionName "[^"]*"/, `versionName "${name}"`);
  fs.writeFileSync(gradle, g);
}
console.log(`Android app name set to ${cfg.appName}${code ? `, version ${name || ''} (${code})` : ''}`);
