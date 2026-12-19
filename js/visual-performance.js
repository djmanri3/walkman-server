/* Share visibility and frame budgets without changing audio playback or saved effects. */
const mobileVisualMedia = matchMedia('(any-pointer: coarse), (max-width: 760px)');
function isMobileVisualDevice() { return mobileVisualMedia.matches; }
let themeBeatVisible = false, themeLedsVisible = false;
let beatVisualLastFrame = 0, ledVisualLastFrame = 0, particleVisualLastFrame = 0, overlayVisualLastFrame = 0;

function syncThemeVisualEffects() {
  const running = !document.hidden && !audio.paused && !audio.ended;
  const motion = document.hidden ? 'paused' : 'running';
  if (document.documentElement.dataset.visualMotion !== motion) document.documentElement.dataset.visualMotion = motion;
  const overlay = document.getElementById('visualizer-overlay');
  const covered = overlay.classList.contains('open');
  const visible = id => {
    const element = document.getElementById(id);
    return element.getClientRects().length > 0 && getComputedStyle(element).visibility !== 'hidden';
  };
  const audible = running && audioProcessingEnabled && !audio.muted && audio.volume > 0;
  const beat = audible && !covered && beatGlowEnabled && visible('bg-container');
  const leds = audible && !covered && xpspLedEnabled && visible('xpsp-led-strip');
  const wasBeatVisible = themeBeatVisible, wasLedsVisible = themeLedsVisible;
  themeBeatVisible = beat; themeLedsVisible = leds;
  if (!beat) {
    if (beatGlowAnimId !== null) cancelAnimationFrame(beatGlowAnimId);
    beatGlowAnimId = null; beatVisualLastFrame = 0;
    if (wasBeatVisible) resetBeatGlowBackground();
  } else if (beatGlowAnimId === null) {
    beatVisualLastFrame = 0; z1BeatLastTime = 0;
    beatGlowLoop();
  }
  if (!leds) {
    if (xpspLedAnimId !== null) cancelAnimationFrame(xpspLedAnimId);
    xpspLedAnimId = null; ledVisualLastFrame = 0;
    if (wasLedsVisible) { resetXpspLedLevels(); paintXpspLeds(); }
  } else if (xpspLedAnimId === null) {
    ledVisualLastFrame = 0; xpspLedLastTime = 0;
    xpspLedLoop();
  }
}

function initVisualPerformance() {
  let queued = false;
  const schedule = () => {
    if (queued) return;
    queued = true;
    queueMicrotask(() => { queued = false; syncThemeVisualEffects(); if (progressParticlesEnabled) syncProgressParticles(); });
  };
  ['play', 'pause', 'ended', 'emptied', 'volumechange'].forEach(event => audio.addEventListener(event, schedule));
  document.addEventListener('visibilitychange', schedule);
  window.addEventListener('pageshow', schedule);
  window.addEventListener('resize', schedule);
  document.addEventListener('scroll', schedule, { capture: true, passive: true });
  mobileVisualMedia.addEventListener('change', schedule);
  new MutationObserver(schedule).observe(document.body, { attributes: true, attributeFilter: ['data-theme', 'class'] });
  for (const id of ['view-playing', 'visualizer-overlay']) {
    new MutationObserver(schedule).observe(document.getElementById(id), { attributes: true, attributeFilter: ['class'] });
  }
  const syncOverlay = () => {
    if (visAnimationId !== null) cancelAnimationFrame(visAnimationId);
    visAnimationId = null; overlayVisualLastFrame = 0;
    if (!document.hidden && document.getElementById('visualizer-overlay').classList.contains('open')) renderVisualizer();
  };
  document.addEventListener('visibilitychange', syncOverlay);
  ['play', 'pause'].forEach(event => audio.addEventListener(event, syncOverlay));
  syncThemeVisualEffects();
}
