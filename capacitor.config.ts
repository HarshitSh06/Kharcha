import type { CapacitorConfig } from '@capacitor/cli';

// The Android shell is a thin WebView around your deployed Next.js app, plus the
// native UpiCapture plugin (see android-native/). Next's API routes need a server,
// so we point the WebView at it instead of bundling static files.
const config: CapacitorConfig = {
  appId: 'app.kharcha.glass',
  appName: 'Kharcha',
  webDir: 'capacitor-www',
  server: {
    url: process.env.CAP_SERVER_URL ?? 'https://your-kharcha.example.com',
    androidScheme: 'https',
    cleartext: false,
  },
  android: { allowMixedContent: false },
};

export default config;
