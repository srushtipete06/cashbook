// Bridges to the Android app shell (Capacitor). In a normal browser every function here is a no-op
// or falls back to web behaviour, so the same code runs as a website and as an Android app.
import { Capacitor } from '@capacitor/core';
import { pushToast } from './store.js';

export const isNative = Capacitor.isNativePlatform();

/**
 * Android WebViews cannot "download" a blob, so on the app we write the file to the cache
 * folder and open the Android share sheet (Save to Drive / Files, WhatsApp, Gmail…).
 */
export async function saveFileNative(filename, text) {
  try {
    const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem');
    const { Share } = await import('@capacitor/share');
    const written = await Filesystem.writeFile({
      path: filename,
      data: text,
      directory: Directory.Cache,
      encoding: Encoding.UTF8,
    });
    await Share.share({ title: filename, files: [written.uri], dialogTitle: 'Save or send file' });
  } catch (err) {
    const msg = String(err?.message || err);
    if (!/cancel/i.test(msg)) pushToast('Could not save the file: ' + msg, 'error');
  }
}

/**
 * Android back button: close the open dialog first, then go back a screen,
 * and exit the app only from the dashboard.
 */
export async function setupAndroidBackButton(isModalOpen) {
  if (!isNative) return;
  const { App } = await import('@capacitor/app');
  App.addListener('backButton', () => {
    if (isModalOpen()) {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      return;
    }
    const hash = window.location.hash.replace(/^#\/?/, '');
    if (hash) window.history.back();
    else App.exitApp();
  });
}
