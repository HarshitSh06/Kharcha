import { Capacitor, registerPlugin } from '@capacitor/core';

/** JS side of the Android plugin in android-native/java/UpiCapturePlugin.java. No-ops outside the Android shell. */
export interface UpiCapturePlugin {
  configure(o: { webhookUrl: string; token: string }): Promise<void>;
  getStatus(): Promise<{ configured: boolean; notificationAccess: boolean; smsPermission: boolean }>;
  openNotificationSettings(): Promise<void>;
  requestSmsPermission(): Promise<{ granted: boolean }>;
}

export const UpiCapture = registerPlugin<UpiCapturePlugin>('UpiCapture');
export const isAndroidShell = () => Capacitor.getPlatform() === 'android';
