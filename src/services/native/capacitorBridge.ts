import { Capacitor } from '@capacitor/core';

export interface PlatformCapabilities {
  platform: 'android' | 'ios' | 'web';
  isNativeCapacitor: boolean;
  notificationsSupported: boolean;
  notificationPermission: NotificationPermission | 'unsupported';
  microphoneSupported: boolean;
  cameraSupported: boolean;
  shareSupported: boolean;
  biometryHardwareCheck: 'webauthn_available' | 'capacitor_plugin_required' | 'unavailable';
}

export async function detectPlatformCapabilities(): Promise<PlatformCapabilities> {
  const rawPlatform = Capacitor.getPlatform();
  const platform: 'android' | 'ios' | 'web' =
    rawPlatform === 'android' || rawPlatform === 'ios' ? rawPlatform : 'web';
  const isNativeCapacitor = Capacitor.isNativePlatform();

  const notificationsSupported = typeof Notification !== 'undefined';
  const notificationPermission: NotificationPermission | 'unsupported' = notificationsSupported
    ? Notification.permission
    : 'unsupported';

  const microphoneSupported =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== 'undefined';

  const cameraSupported =
    typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia);

  const shareSupported = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  let biometryHardwareCheck: PlatformCapabilities['biometryHardwareCheck'] = 'unavailable';
  if (isNativeCapacitor) {
    biometryHardwareCheck = Capacitor.isPluginAvailable('BiometricAuth')
      ? 'webauthn_available'
      : 'capacitor_plugin_required';
  } else if (typeof window !== 'undefined' && window.PublicKeyCredential) {
    try {
      const available = await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
      biometryHardwareCheck = available ? 'webauthn_available' : 'unavailable';
    } catch {
      biometryHardwareCheck = 'unavailable';
    }
  }

  return {
    platform,
    isNativeCapacitor,
    notificationsSupported,
    notificationPermission,
    microphoneSupported,
    cameraSupported,
    shareSupported,
    biometryHardwareCheck,
  };
}

export async function requestSystemNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (typeof Notification === 'undefined') return 'unsupported';
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export function triggerSystemNotification(title: string, body: string): boolean {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') {
    return false;
  }
  try {
    new Notification(title, { body, icon: '/icon-192.svg' });
    return true;
  } catch {
    return false;
  }
}

export async function shareContentNatively(params: {
  title: string;
  text: string;
}): Promise<{ method: 'native_share' | 'clipboard' | 'failed' }> {
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title: params.title, text: params.text });
      return { method: 'native_share' };
    } catch {
      // User cancelled or share failed; try clipboard
    }
  }
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(`${params.title}\n\n${params.text}`);
      return { method: 'clipboard' };
    } catch {
      return { method: 'failed' };
    }
  }
  return { method: 'failed' };
}

export function downloadTextFile(filename: string, content: string, mimeType = 'application/json'): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
