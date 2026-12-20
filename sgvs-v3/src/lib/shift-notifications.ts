'use client';

import type { GuardLang } from './guard-i18n';

declare global {
  interface Window {
    SGVSAndroidBridge?: {
      postMessage: (message: string) => void;
    };
  }
}

export function isRunningInsideAndroidApk(): boolean {
  return typeof window !== 'undefined' && Boolean(window.SGVSAndroidBridge?.postMessage);
}

/**
 * Plays a gentle 2-tone chime via Web Audio API when a shift reminder triggers in-app.
 */
export function playReminderChime(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const playTone = (freq: number, startOffset: number, duration: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(0.18, now + startOffset + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + startOffset + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration);
    };

    playTone(880, 0, 0.22);
    playTone(1174.66, 0.2, 0.35);
    setTimeout(() => ctx.close().catch(() => {}), 800);
  } catch {
    // Ignore autoplay restrictions
  }
}

export function getBrowserNotificationStatus(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  return Notification.permission;
}

export async function requestBrowserNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  try {
    return await Notification.requestPermission();
  } catch {
    return 'denied';
  }
}

export function sendBrowserNotification(title: string, body: string): void {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;
  try {
    new Notification(title, {
      body,
      tag: 'sgvs-shift-reminder',
    });
  } catch {
    // Some mobile browsers require ServiceWorkerRegistration for notifications
  }
}

/**
 * Sends the guard's shift schedule & language to the Flutter Android APK so Android
 * schedules native lock-screen notifications (30m before start & 5m before end),
 * working even when the APK is completely closed or offline.
 */
export function syncAndroidApkShiftReminders(params: {
  guardId: string;
  guardName: string;
  postName: string;
  shiftStart: string;
  shiftEnd: string;
  lang: GuardLang;
  isClockedIn: boolean;
}): void {
  if (!isRunningInsideAndroidApk()) return;
  try {
    window.SGVSAndroidBridge!.postMessage(
      JSON.stringify({
        action: 'scheduleShiftReminders',
        ...params,
      })
    );
  } catch (err) {
    console.warn('Android APK reminder bridge error:', err);
  }
}

export function cancelAndroidApkShiftReminders(): void {
  if (!isRunningInsideAndroidApk()) return;
  try {
    window.SGVSAndroidBridge!.postMessage(
      JSON.stringify({
        action: 'cancelShiftReminders',
      })
    );
  } catch {
    // Ignore
  }
}

/**
 * Opens the phone dialer for an SOS Help Center phone number.
 * Inside the Android APK WebView, delegates to native Android ACTION_DIAL via SGVSAndroidBridge;
 * in mobile/desktop browsers, opens the standard tel: URI.
 */
export function dialEmergencyPhone(phoneNumber: string): void {
  const sanitized = phoneNumber.replace(/[^0-9+*#]/g, '');
  if (!sanitized) return;

  if (isRunningInsideAndroidApk()) {
    try {
      window.SGVSAndroidBridge!.postMessage(
        JSON.stringify({
          action: 'dialNumber',
          phone: sanitized,
        })
      );
      return;
    } catch {
      // Fallback to tel: link below
    }
  }

  if (typeof window !== 'undefined') {
    window.location.href = `tel:${sanitized}`;
  }
}
