import type { LaunchOptions } from "@playwright/test";

/**
 * Browser settings for anything that opens a real WebRTC connection between two
 * local browsers (benchmark, end-to-end tests).
 *
 * - channel "chrome": the installed Google Chrome. On macOS the application
 *   firewall can block incoming UDP for Playwright's bundled headless shell,
 *   which makes ICE fail between two local browsers; Chrome is usually allowed.
 *   Override with PW_CHANNEL (e.g. PW_CHANNEL=chromium) where that isn't an issue.
 * - WebRtcHideLocalIpsWithMdns disabled: two separate browsers can't resolve each
 *   other's ".local" mDNS host candidates, so expose plain host IPs instead.
 * - --unlimited-storage: tests that save into the browser's private file system
 *   (tests/support/savePicker.ts "save" mode) need more than a test profile's default quota.
 */
export const webrtcLaunchOptions: LaunchOptions = {
  channel: process.env.PW_CHANNEL ?? "chrome",
  headless: true,
  args: ["--disable-features=WebRtcHideLocalIpsWithMdns", "--unlimited-storage"],
};

/**
 * Playwright's Firefox for the same purpose. Firefox has no showSaveFilePicker, so it always
 * takes the service-worker download path. Host-address obfuscation is turned off for the same
 * reason as the Chrome mDNS flag above.
 */
export const firefoxLaunchOptions: LaunchOptions = {
  headless: true,
  firefoxUserPrefs: { "media.peerconnection.ice.obfuscate_host_addresses": false },
};
