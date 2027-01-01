// ARCA Connect — hand-off to external apps
export const STORES = {
  ios: 'https://apps.apple.com/us/app/happ-proxy-utility/id6504287215',
  android: 'https://play.google.com/store/apps/details?id=com.happproxy',
  site: 'https://www.happ.su/main',
};
export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* fallback below */ }
  const t = document.createElement('textarea');
  t.value = text; t.readOnly = true; t.style.cssText = 'position:fixed;opacity:0';
  document.body.append(t); t.select(); t.setSelectionRange(0, text.length);
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { ok = false; }
  t.remove();
  return ok;
}
// Opens a link from a user tap. A browser cannot tell whether any app handled it.
export function openDeepLink(url) {
  const a = document.createElement('a');
  a.href = url; a.rel = 'noreferrer';
  document.body.append(a); a.click(); a.remove();
}
// Not confirmed in Happ's official docs; offered as experimental only.
export const happAddSubscription = (url) => 'happ://add/' + url;
