/** OS desktop/web background notifications for nearby chat (Windows/macOS via Tauri plugin or Web Notification API). */
import { Platform } from "react-native";

function isDesktopApp(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function isNotificationWindowBackground(): boolean {
  if (Platform.OS !== "web" || typeof document === "undefined") return false;
  return document.hidden || !document.hasFocus();
}

export function isOsNotificationSupported(): boolean {
  if (Platform.OS !== "web" || typeof globalThis === "undefined") return false;
  return isDesktopApp() || "Notification" in globalThis;
}

/** Current browser permission, when this page uses the browser notification API. */
export function browserNotificationPermission(): NotificationPermission | undefined {
  return !isDesktopApp() && isOsNotificationSupported() ? Notification.permission : undefined;
}

let browserPermissionRequested = false;

/** Requests the default browser permission once from the user's garden entry click. */
export function requestDefaultBrowserChatNotifications(enabled: boolean): void {
  if (!enabled) return;
  const permission = browserNotificationPermission();
  if (permission === "granted") {
    void browserNotificationWorker();
    return;
  }
  if (permission !== "default" || browserPermissionRequested) return;
  browserPermissionRequested = true;
  void requestBrowserChatNotificationPermission();
}

/** Run from a click so browsers can present the site permission prompt. */
export async function requestBrowserChatNotificationPermission(): Promise<NotificationPermission | undefined> {
  const permission = browserNotificationPermission();
  try {
    if (permission === "default") await Notification.requestPermission();
  } catch { /* Read the actual permission again even if the prompt failed. */ }
  const current = browserNotificationPermission();
  if (current === "granted") void browserNotificationWorker();
  return current;
}

let workerRegistration: Promise<ServiceWorkerRegistration | undefined> | undefined;

function browserNotificationWorker(): Promise<ServiceWorkerRegistration | undefined> {
  if (!("serviceWorker" in navigator)) return Promise.resolve(undefined);
  // The worker has its own directory scope and never controls the game page.
  return workerRegistration ??= navigator.serviceWorker.register("/chat-notifications/worker.js")
    .catch(() => {
      workerRegistration = undefined;
      return undefined;
    });
}

/** Returns whether the browser or desktop bridge accepted the request. */
export async function sendNearbyChatNotification(senderName: string, text: string): Promise<boolean> {
  if (!isOsNotificationSupported()) return false;
  const title = senderName ? `${senderName} — Hush Garden` : "Hush Garden";
  if (isDesktopApp()) {
    try {
      // The JS plugin uses a fire-and-forget constructor. Await its IPC command instead.
      const { invoke } = await import("@tauri-apps/api/core");
      await invoke("plugin:notification|notify", { options: { title, body: text } });
      return true;
    } catch {
      return false;
    }
  }
  if (browserNotificationPermission() !== "granted") return false;
  const options = { body: text, silent: true };
  try {
    const registration = await browserNotificationWorker();
    if (registration?.active?.state === "activated") {
      await registration.showNotification(title, options);
      return true;
    }
    const notification = new Notification(title, options);
    return await new Promise((resolve) => {
      const finish = (accepted: boolean) => {
        notification.onshow = null;
        notification.onerror = null;
        resolve(accepted);
      };
      notification.onshow = () => finish(true);
      notification.onerror = () => finish(false);
    });
  } catch {
    return false;
  }
}
