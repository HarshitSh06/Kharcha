#!/usr/bin/env node
// Installs the UpiCapture native bridge into the Capacitor Android project.
//   npx cap add android && node scripts/patch-android.mjs && npx cap sync android
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const cfg = readFileSync(path.join(root, 'capacitor.config.ts'), 'utf8');
const appId = cfg.match(/appId:\s*['"]([^'"]+)['"]/)?.[1];
if (!appId) throw new Error('Could not read appId from capacitor.config.ts');

const app = path.join(root, 'android', 'app');
if (!existsSync(app)) {
  console.error('No android/ project found. Run `npm run android:add` first.');
  process.exit(1);
}

// 1) Java sources
const javaDir = path.join(app, 'src/main/java', ...appId.split('.'));
mkdirSync(javaDir, { recursive: true });
const src = path.join(root, 'android-native/java');
for (const f of readdirSync(src)) {
  writeFileSync(path.join(javaDir, f), readFileSync(path.join(src, f), 'utf8').replaceAll('__APP_ID__', appId));
}
console.log(`✓ wrote ${readdirSync(src).length} Java files to ${path.relative(root, javaDir)}`);

// 2) Manifest
const mf = path.join(app, 'src/main/AndroidManifest.xml');
let xml = readFileSync(mf, 'utf8');
if (xml.includes('UpiNotificationListener')) {
  console.log('• manifest already patched');
} else {
  const perm = '    <uses-permission android:name="android.permission.RECEIVE_SMS" />\n';
  const comps = `
        <service android:name=".UpiNotificationListener" android:label="Kharcha UPI capture" android:exported="true"
            android:permission="android.permission.BIND_NOTIFICATION_LISTENER_SERVICE">
            <intent-filter><action android:name="android.service.notification.NotificationListenerService" /></intent-filter>
        </service>
        <receiver android:name=".UpiSmsReceiver" android:exported="true" android:permission="android.permission.BROADCAST_SMS">
            <intent-filter><action android:name="android.provider.Telephony.SMS_RECEIVED" /></intent-filter>
        </receiver>
`;
  if (!xml.includes('<application') || !xml.includes('</application>')) throw new Error('Unexpected AndroidManifest.xml shape');
  xml = xml.replace(/(\s*)<application/, `\n${perm}$1<application`).replace('</application>', `${comps}    </application>`);
  writeFileSync(mf, xml);
  console.log('✓ patched AndroidManifest.xml');
}

// 3) WorkManager dependency
const gradle = path.join(app, 'build.gradle');
let g = readFileSync(gradle, 'utf8');
if (g.includes('androidx.work:work-runtime')) {
  console.log('• build.gradle already has WorkManager');
} else {
  g = g.replace(/dependencies\s*\{/, 'dependencies {\n    implementation "androidx.work:work-runtime:2.9.1"');
  writeFileSync(gradle, g);
  console.log('✓ added WorkManager to app/build.gradle');
}
console.log('\nNext: npx cap sync android && npx cap open android, then build & install the APK.');
