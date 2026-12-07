const MATCH_REFRESH_MS = 60_000;
const FOCUS_REFRESH_GAP_MS = 1_000;

export function startMatchRefresh(load: () => Promise<void>) {
  let refreshing = false;
  let lastStarted = -Infinity;

  async function refreshVisible() {
    const now = performance.now();
    if (document.visibilityState !== 'visible' || refreshing || now - lastStarted < FOCUS_REFRESH_GAP_MS) return;
    lastStarted = now;
    refreshing = true;
    try {
      await load();
    } finally {
      refreshing = false;
    }
  }

  void refreshVisible();
  const timer = window.setInterval(refreshVisible, MATCH_REFRESH_MS);
  window.addEventListener('focus', refreshVisible);
  document.addEventListener('visibilitychange', refreshVisible);
  return () => {
    window.clearInterval(timer);
    window.removeEventListener('focus', refreshVisible);
    document.removeEventListener('visibilitychange', refreshVisible);
  };
}
