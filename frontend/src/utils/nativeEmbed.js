/** True when the consumer site is open inside the MedAI iOS portal WebView. */
export function isNativeEmbed() {
  if (typeof window === 'undefined') return false;
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('native') === '1') return true;
    if (window.__MEDAI_NATIVE__) return true;
    return Boolean(window.localStorage.getItem('medaiNativeUser'));
  } catch {
    return false;
  }
}
