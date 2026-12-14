/* Media Go uses the shared playback engine, queue and server library. */
function navigateMediaGo(category) {
  if (category === 'settings') {
    toggleSettingsMenu();
  } else if (category === 'playing') {
    switchTab('playing');
  } else {
    switchTab('music');
    loadCategory(category);
  }
  updateMediaGoNavigation();
}

function updateMediaGoNavigation() {
  if (document.body.dataset.theme !== 'mediago') return;
  const playing = document.getElementById('view-playing').classList.contains('active');
  const settings = document.getElementById('settings-overlay').classList.contains('open');
  document.querySelectorAll('[data-media-go-category]').forEach(button => {
    const category = button.dataset.mediaGoCategory;
    const selected = settings ? category === 'settings' : playing ? category === 'playing'
      : category === currentCategory && document.getElementById('list-view').style.display !== 'none';
    button.setAttribute('aria-current', String(selected));
  });
}

function updateMediaGoData() {
  const carousel = document.querySelector('#view-playing .carousel-container');
  if (document.body.dataset.theme !== 'mediago') {
    carousel.querySelectorAll('.media-go-far').forEach(card => card.remove());
    return;
  }
  // The outer covers are real queue neighbours; do not wrap at queue boundaries.
  for (const slot of [-2, 2]) {
    const index = currentTrackIndex + slot;
    const track = playlist[index];
    let card = carousel.querySelector(`[data-media-go-slot="${slot}"]`);
    if (!track) { card?.remove(); continue; }
    if (!card) {
      card = document.createElement('button');
      card.type = 'button';
      card.className = 'art-card media-go-far';
      card.dataset.mediaGoSlot = slot;
      card.style.setProperty('--media-go-slot', slot);
      const image = document.createElement('img');
      image.alt = '';
      image.draggable = false;
      card.append(image);
      card.addEventListener('click', () => {
        if (playlist[currentTrackIndex + slot]) playTrack(currentTrackIndex + slot);
      });
      carousel.append(card);
    }
    card.setAttribute('aria-label', track.Name || track.Album || t('selectTrack'));
    const image = card.querySelector('img');
    const url = getEmbyImageUrl(track);
    if (image.getAttribute('src') !== url) setCardImg(image, url);
  }
  const container = document.getElementById('media-go-queue-tracks');
  const fragment = document.createDocumentFragment();
  const start = Math.max(0, Math.min(currentTrackIndex, playlist.length - 3));
  for (let index = start; index < Math.min(start + 3, playlist.length); index++) {
    const track = playlist[index];
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'media-go-queue-track';
    row.setAttribute('aria-current', String(index === currentTrackIndex));
    const number = document.createElement('span');
    number.className = 'media-go-track-number';
    number.textContent = String(index + 1).padStart(2, '0');
    const title = document.createElement('span');
    title.className = 'media-go-track-name';
    title.textContent = track.Name || track.Album || t('selectTrack');
    const duration = document.createElement('span');
    duration.className = 'media-go-track-duration';
    const seconds = Number(track.RunTimeTicks) / 10000000;
    duration.textContent = seconds > 0 ? formatTime(seconds) : '—';
    row.append(number, title, duration);
    row.addEventListener('click', () => playTrack(index));
    fragment.append(row);
  }
  container.replaceChildren(fragment);
  updateMediaGoNavigation();
}

// Observe navigation only; no animation loop or audio polling is needed.
const mediaGoNavigationObserver = new MutationObserver(updateMediaGoNavigation);
for (const id of ['view-playing', 'list-view', 'settings-overlay', 'selected-category-title']) {
  mediaGoNavigationObserver.observe(document.getElementById(id), {
    attributes: true, attributeFilter: ['class', 'style'], childList: true
  });
}
new MutationObserver(updateMediaGoData).observe(document.body, {
  attributes: true, attributeFilter: ['data-theme']
});

// A separate preference keeps Media Go independent of the global accent and PS3 palette.
const MEDIA_GO_BACKGROUND_DEFAULT = '#283d9b';
let mediaGoBackground = { mode: 'original', color: MEDIA_GO_BACKGROUND_DEFAULT };
try {
  const saved = JSON.parse(loadLS('walkman_mediago_background'));
  if (saved && ['original', 'custom', 'album'].includes(saved.mode)) {
    mediaGoBackground.mode = saved.mode;
    if (/^#[0-9a-f]{6}$/i.test(saved.color)) mediaGoBackground.color = saved.color;
  }
} catch { /* Use the original blue when the stored preference is invalid. */ }

function updateMediaGoBackground() {
  const { mode, color } = mediaGoBackground;
  document.querySelectorAll('[data-media-go-background]').forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.mediaGoBackground === mode));
  });
  document.getElementById('media-go-background-picker').hidden = mode !== 'custom';
  document.getElementById('media-go-background-color').value = color;
  if (document.body.dataset.theme !== 'mediago') return;
  const background = document.getElementById('media-go-background');
  const properties = ['bg-top', 'bg-middle', 'bg-bottom', 'bg-glow', 'wave-top', 'wave-bottom', 'wave-edge', 'wave-glow'];
  if (mode === 'original') {
    properties.forEach(property => background.style.removeProperty('--media-go-' + property));
    return;
  }
  let rgb = color.slice(1).match(/../g).map(channel => parseInt(channel, 16));
  if (mode === 'album') {
    const image = document.getElementById('img-current');
    // Keep a useful blue fallback while artwork is loading or unavailable.
    if (image.complete && image.naturalWidth) {
      const { r, g, b } = dominantFromCanvas(image, true);
      rgb = [r, g, b];
    } else {
      rgb = MEDIA_GO_BACKGROUND_DEFAULT.slice(1).match(/../g).map(channel => parseInt(channel, 16));
    }
  }
  const tone = (scale, white = 0) => `rgb(${rgb.map(value => Math.min(255, Math.round(value * scale + 255 * white))).join(',')})`;
  // Dark gradients keep the white text legible even with bright artwork or colors.
  const palette = [tone(.12), tone(.38), tone(.24), tone(.85), tone(.45, .45), tone(.7), tone(.25, .65), tone(.5, .3)];
  properties.forEach((property, index) => background.style.setProperty('--media-go-' + property, palette[index]));
}

function setMediaGoBackground(mode) {
  if (!['original', 'custom', 'album'].includes(mode)) return;
  mediaGoBackground.mode = mode;
  saveLS('walkman_mediago_background', JSON.stringify(mediaGoBackground));
  updateMediaGoBackground();
}

function setMediaGoBackgroundColor(color) {
  if (!/^#[0-9a-f]{6}$/i.test(color)) return;
  mediaGoBackground.color = color.toLowerCase();
  setMediaGoBackground('custom');
}

document.getElementById('img-current').addEventListener('load', updateMediaGoBackground);
document.getElementById('img-current').addEventListener('error', updateMediaGoBackground);
new MutationObserver(updateMediaGoBackground).observe(document.body, {
  attributes: true, attributeFilter: ['data-theme']
});
// Clear the previous album's tint as soon as the shared player requests new artwork.
new MutationObserver(updateMediaGoBackground).observe(document.getElementById('img-current'), {
  attributes: true, attributeFilter: ['src']
});
updateMediaGoBackground();
