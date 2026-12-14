/* Efectos visuales: color de fondo/accent dinámico, beat glow, LEDs Xperia SP, fullscreen y fallback de imagen de artista. */

    // --- Fallback de imagen de artista: si Emby/Jellyfin no tiene foto, la
    // buscamos en Deezer vía JSONP (Deezer no envía CORS, pero sí JSONP;
    // iTunes devuelve 403 en muchos entornos, así que no lo usamos). ---
    const artistImageCache = Object.create(null);
    const artistImageCacheExpires = Object.create(null);
    const ARTIST_PHOTO_CACHE_KEY='walkman_artist_photos_v1';
    try{
      const saved=JSON.parse(loadLS(ARTIST_PHOTO_CACHE_KEY) || '[]');
      if(Array.isArray(saved))for(const entry of saved.slice(0,128)){
        if(Array.isArray(entry) && typeof entry[0]==='string' && entry[0].length<=300 && Number.isFinite(entry[2]) && entry[2]>Date.now()){
          const url=artistPictureUrl(entry[1]);
          if(url){artistImageCache[entry[0]]=url;artistImageCacheExpires[entry[0]]=entry[2];}
        }
      }
    }catch{}
    let artistPhotoSaveTimer=null,artistPhotoPreconnected=false;
    function artistPictureUrl(value){
      try{
        const url=new URL(value);
        return ['https:','http:'].includes(url.protocol) && !url.username && !url.password && !url.pathname.includes('/images/artist//')?url.href:'';
      }catch{return '';}
    }
    function persistArtistImageCache(){
      clearTimeout(artistPhotoSaveTimer);
      artistPhotoSaveTimer=setTimeout(()=>{
        const entries=Object.entries(artistImageCache).filter(([key,url])=>url && artistImageCacheExpires[key]>Date.now())
          .sort((a,b)=>artistImageCacheExpires[b[0]]-artistImageCacheExpires[a[0]]).slice(0,128)
          .map(([key,url])=>[key,url,artistImageCacheExpires[key]]);
        saveLS(ARTIST_PHOTO_CACHE_KEY,entries);
      },100);
    }
    // Cola limitada: Deezer limita el número de peticiones por instante, así
    // que lanzamos como máximo 4 búsquedas a la vez y reintentamos una vez
    // si una falla (por tiempo de espera, tasa limitada o error temporal).
    const _extQueue = [];
    let _extActive = 0;
    const _extMaxConcurrent = 4;
    const _extInFlight = {};

    function jsonp(url) {
      return new Promise((resolve, reject) => {
        const cb = 'dz_cb_' + Date.now() + '_' + Math.floor(Math.random() * 1e6);
        const script = document.createElement('script');
        const cleanup = () => {
          delete window[cb];
          clearTimeout(timer);
          script.remove();
        };
        const timer = setTimeout(() => { cleanup(); reject(new Error('JSONP timeout')); }, 8000);
        window[cb] = (data) => { cleanup(); resolve(data); };
        script.onerror = () => { cleanup(); reject(new Error('JSONP error: ' + url)); };
        script.src = url + (url.includes('?') ? '&' : '?') + 'callback=' + cb;
        document.head.appendChild(script);
      });
    }

    function _extNext() {
      while (_extActive < _extMaxConcurrent && _extQueue.length) {
        const task = _extQueue.shift();
        _extActive++;
        task().then(() => { _extActive--; _extNext(); }, () => { _extActive--; _extNext(); });
      }
    }

    function loadArtistPicture(url){
      return new Promise(resolve=>{
        const image=new Image();image.referrerPolicy='no-referrer';
        const done=valid=>{clearTimeout(timer);image.onload=image.onerror=null;if(!valid)image.removeAttribute('src');resolve(valid);};
        const timer=setTimeout(()=>done(false),2500);
        image.onload=()=>done(image.naturalWidth>0);image.onerror=()=>done(false);image.src=url;
      });
    }
    function _queryDeezerImage(key) {
      return jsonp(`https://api.deezer.com/search/artist?q=${encodeURIComponent(key)}&limit=10&output=jsonp`)
        .then(async ddata => {
          const artists = ddata && ddata.data;
          if (!Array.isArray(artists) || !artists.length) return '';
          const exact = artists.filter(a => String(a.name || '').trim().toLowerCase() === key);
          const candidates=[];
          for(const artist of exact.length?exact:artists.slice(0,1)){
            for(const value of [artist.picture_medium,artist.picture_big,artist.picture_xl]){
              // Prefer the lighter photo; keep larger versions as fallbacks.
              const url=artistPictureUrl(value);if(url)candidates.push(url);
            }
          }
          for(const url of [...new Set(candidates)].slice(0,3))if(await loadArtistPicture(url))return url;
          return '';
        });
    }

    function _extTask(key) {
      return async () => {
        let url = '';
        try { url = await _queryDeezerImage(key); } catch (e) {
          // Retry transient request errors, not valid empty search results.
          await new Promise(r => setTimeout(r, 150));
          try { url = await _queryDeezerImage(key); } catch (e) {}
        }
        artistImageCache[key] = url || '';
        artistImageCacheExpires[key]=Date.now()+(url?7*24*60*60*1000:30000);
        if(url)persistArtistImageCache();
        delete _extInFlight[key];
        return url;
      };
    }

    function fetchExternalArtistImage(name,priority=false) {
      const key = String(name || '').trim().toLowerCase();
      if (!key) return Promise.resolve('');
      if (key in artistImageCache && artistImageCacheExpires[key]>Date.now()) return Promise.resolve(artistImageCache[key]);
      if (_extInFlight[key]) {
        const index=_extQueue.findIndex(task=>task.artistKey===key);
        if(priority && index>0)_extQueue.unshift(_extQueue.splice(index,1)[0]);
        return _extInFlight[key];
      }
      if(!artistPhotoPreconnected){
        artistPhotoPreconnected=true;
        for(const href of ['https://api.deezer.com','https://cdn-images.dzcdn.net']){
          const link=document.createElement('link');link.rel='preconnect';link.href=href;document.head.appendChild(link);
        }
      }
      const p = new Promise(resolve => {
        const task=()=>_extTask(key)().then(resolve, resolve);task.artistKey=key;
        if(priority)_extQueue.unshift(task);else _extQueue.push(task);
        _extNext();
      });
      _extInFlight[key] = p;
      return p;
    }
    function showExternalArtistPicture(image,url,name,request){
      setArtworkImage(image,url);
      image.onerror=()=>{
        if(image._artistFallbackRequest!==request)return;
        const key=String(name).trim().toLowerCase();
        if(artistImageCache[key]===url){delete artistImageCache[key];delete artistImageCacheExpires[key];persistArtistImageCache();}
        handleArtworkError(image);
      };
    }

    async function handleImageFallback(el, item) {
      if (!el) return;
      const request=el._artistFallbackRequest;
      const original = originalArtworkSource(el.src);
      if (original && original !== el.src) {
        el.onerror = () => handleImageFallback(el, item);
        el.src = original;
        return;
      }
      el.onerror = null;
      if (!item) { handleArtworkError(el); return; }
      if (item.Type !== 'MusicArtist' || el.dataset.extTried) {
        handleArtworkError(el);
        return;
      }
      el.dataset.extTried = '1';
      el.referrerPolicy = 'no-referrer';
      const name = String(item.Name || item.AlbumArtist || '').trim();
      const url = await fetchExternalArtistImage(name,el.loading==='eager').catch(()=> '');
      if(request!==el._artistFallbackRequest)return;
      if (url) showExternalArtistPicture(el,url,name,request);
      else handleArtworkError(el);
    }

    function hasServerImage(item) {
      if (!item) return false;
      if (embyConfig.serverType === 'local' || item.IsLocal) {
        return !!item.coverUrl;
      }
      if (embyConfig.serverType === 'plex') {
        return !!(item._plexThumb || item._plexGrandparentThumb);
      }
      return !!(item.ImageTags && item.ImageTags.Primary) || !!item.PrimaryImageTag;
    }

    // Imagen de artista: si Emby/Jellyfin ya tiene foto, se respeta y no se
    // toca. Solo si el servidor no tiene imagen usamos la externa de Deezer
    // (un artista sin foto devuelve un placeholder 200, por lo que el onerror
    // no se dispara; por eso comprobamos ImageTags en vez de esperar el error).
    function applyArtistImageFallback(imgEl, item) {
      if (!imgEl || !item) return;
      const request={};imgEl._artistFallbackRequest=request;
      if (item.Type !== 'MusicArtist') {
        if(item._ps3ArtworkSources?.length && typeof applyPS3AlbumImageFallback==='function'){
          applyPS3AlbumImageFallback(imgEl,item);return;
        }
        imgEl.onerror = () => handleArtworkError(imgEl);
        return;
      }
      if(document.body.dataset.theme==='ps3' && typeof ps3ArtistPhotoUrl==='function'){
        const loaded=ps3ArtistPhotoUrl(item);
        ps3RememberArtistPhoto(imgEl,item,request);
        if(loaded){
          setArtworkImage(imgEl,loaded);
          imgEl.onerror=()=>{ps3ForgetArtistPhoto(item,loaded);handleImageFallback(imgEl,item);};
          return;
        }
      }
      if (hasServerImage(item)) {
        imgEl.onerror = () => handleImageFallback(imgEl, item);
        if(imgEl.complete && !imgEl.naturalWidth)queueMicrotask(()=>imgEl.onerror?.());
        return;
      }
      // The external lookup is already in flight; image errors must use the
      // packaged fallback rather than launch a second artist lookup.
      imgEl.onerror=()=>handleArtworkError(imgEl);
      if(imgEl.complete && !imgEl.naturalWidth)queueMicrotask(()=>imgEl.onerror?.());
      imgEl.referrerPolicy = 'no-referrer';
      const name = String(item.Name || item.AlbumArtist || '').trim();
      fetchExternalArtistImage(name,imgEl.loading==='eager').then(url => {
        if (url && imgEl._artistFallbackRequest===request) {
          imgEl.dataset.extTried = '1';
          showExternalArtistPicture(imgEl,url,name,request);
        }
      }).catch(() => {});
    }

    // WEB AUDIO API - ECUALIZADOR, CLEAR BASS, VPT REVERB Y ANALYZER DE VISUALIZADOR
    // En iOS el AudioContext se suspende al minimizar la app, cortando el sonido
    // (ya que el audio va enrutado a través de él). Para poder reproducir en
    // background, en iOS desactivamos el procesado Web Audio y dejamos que el
    // elemento <audio> reproduzca de forma nativa directamente.

    function dominantFromCanvas(img, colorful = false) {
      const cv = document.createElement('canvas');
      const size = 32;
      cv.width = size; cv.height = size;
      const ctx = cv.getContext('2d', { willReadFrequently: true });
      try {
        ctx.drawImage(img, 0, 0, size, size);
        const data = ctx.getImageData(0, 0, size, size).data;
        let r = 0, g = 0, b = 0, n = 0;
        const swatches = new Map();
        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 3] < 128) continue;
          r += data[i]; g += data[i + 1]; b += data[i + 2]; n++;
          if (colorful) {
            const channels = [data[i], data[i + 1], data[i + 2]];
            const max = Math.max(...channels), min = Math.min(...channels);
            const saturation = max ? (max - min) / max : 0;
            if (max < 70 || saturation < .2) continue;
            const key = channels.map(value => value >> 5).join(',');
            const bucket = swatches.get(key) || { r: 0, g: 0, b: 0, count: 0, score: 0 };
            bucket.r += channels[0]; bucket.g += channels[1]; bucket.b += channels[2]; bucket.count++;
            bucket.score += saturation * (max / 255) ** 2;
            swatches.set(key, bucket);
          }
        }
        if (swatches.size) {
          const best = [...swatches.values()].sort((a, b) => b.score - a.score)[0];
          return { r: Math.round(best.r / best.count), g: Math.round(best.g / best.count), b: Math.round(best.b / best.count) };
        }
        if (!n) return { r: 120, g: 120, b: 120 };
        r = Math.round(r / n); g = Math.round(g / n); b = Math.round(b / n);
        return { r: r, g: g, b: b };
      } catch (e) {
        return { r: 120, g: 120, b: 120 };
      }
    }

    let ericsonyArtworkColor = null;

    function paintAlbumBackground(color) {
      const bg = $('bg-container');
      const playing = $('view-playing');
      const { r, g, b } = color;
      // Boost saturation around the HSL midpoint, preserving hue and lightness.
      const midpoint = (Math.max(r, g, b) + Math.min(r, g, b)) / 2;
      const chroma = Math.max(r, g, b) - Math.min(r, g, b);
      const gain = chroma > 0 ? Math.min(1.65, 2 * Math.min(midpoint, 255 - midpoint) / chroma) : 1;
      const glowColor = [r, g, b].map(channel => Math.round(midpoint + (channel - midpoint) * gain));
      bg.style.setProperty('--music-beat-color', glowColor.join(' '));
      if (playing.dataset.theme === 'walkmanhires') {
        const swatch = ericsonyArtworkColor || color;
        const channels = [swatch.r, swatch.g, swatch.b];
        const lift = .3 * (Math.max(...channels) / 255) ** 2;
        const top = channels.map(channel => Math.round(channel + (255 - channel) * lift));
        document.body.style.setProperty('--walkman-beat-color', top.join(' '));
        // Ease into black across the full height, avoiding a visible cutoff
        // where the old gradient reached black above the bottom controls.
        const stops = [[0, 1], [25, .66], [50, .32], [70, .12], [85, .035], [94, .008], [100, 0]]
          .map(([position, intensity]) =>
            `rgb(${top.map(channel => Math.round(channel * intensity)).join(',')}) ${position}%`);
        document.body.style.setProperty('--walkman-hires-wash',
          `linear-gradient(180deg, ${stops.join(', ')})`);
        const miniStops = [[0, .72], [20, .6], [42, .36], [64, .15], [82, .035], [94, .004], [100, 0]]
          .map(([position, intensity]) =>
            `rgb(${top.map(channel => Math.round(channel * intensity)).join(',')}) ${position}%`);
        document.body.style.setProperty('--walkman-hires-mini-wash',
          `linear-gradient(90deg, ${miniStops.join(', ')})`);
        bg.style.background = '#000';
        return;
      }
      if (playing.dataset.theme === 'ericsony') {
        // Keep the artwork's vivid swatch for the title, seek bar and spotlight,
        // independently of the user's global accent preference.
        const swatch = ericsonyArtworkColor || color;
        const channels = [swatch.r, swatch.g, swatch.b];
        const peak = Math.max(...channels), floor = Math.min(...channels);
        const neutral = peak - floor < 12;
        const normalized = channels.map(channel => Math.round(channel * (peak ? 185 / peak : 1)));
        document.body.style.setProperty('--walkman-beat-color', (neutral ? [180, 180, 180] : normalized).join(' '));
        const accent = neutral ? 'rgb(180,180,180)' : `rgb(${normalized.join(',')})`;
        const spotlight = neutral ? 'rgb(55,55,55)' : `rgb(${normalized.map(channel => Math.round(channel * .44)).join(',')})`;
        document.body.style.setProperty('--ericsony-accent', accent);
        bg.style.background = `radial-gradient(ellipse at 25% 48%, ${spotlight} 0%, #030303 85%)`;
        return;
      }
      if (playing.dataset.theme !== 'z1') {
        bg.style.background = `radial-gradient(circle at 50% 60%, rgb(${r},${g},${b}) 0%, #050505 85%)`;
        return;
      }
      // The original Xperia background spreads the artwork hue across the
      // whole screen, with a broad glow and tinted edges rather than black.
      const red = r / 255, green = g / 255, blue = b / 255;
      const max = Math.max(red, green, blue), min = Math.min(red, green, blue);
      const delta = max - min, light = (max + min) / 2;
      let hue = 0, saturation = 0;
      if (delta > 0) {
        hue = max === red ? ((green - blue) / delta + 6) % 6
          : max === green ? (blue - red) / delta + 2 : (red - green) / delta + 4;
        hue *= 60;
        saturation = delta / (1 - Math.abs(2 * light - 1));
      }
      saturation = saturation < .04 ? 0 : Math.min(.68, Math.max(.35, saturation * 1.4));
      const glow = 22 + max * 8;
      const tone = brightness => `hsl(${hue.toFixed(1)}, ${(saturation * 100).toFixed(1)}%, ${brightness.toFixed(1)}%)`;
      bg.style.setProperty('--z1-beat-color', tone(glow + 30));
      bg.style.background = `radial-gradient(ellipse farthest-corner at 50% 45%, ${tone(glow)} 0%, ${tone(glow * .85)} 55%, ${tone(glow * .55)} 100%)`;
    }

    // Color Thief
    const imgCurrent = document.getElementById('img-current');
    imgCurrent.addEventListener('load', function() {
      try {
        if (imgCurrent.complete && imgCurrent.naturalWidth !== 0) {
          const { r, g, b } = dominantFromCanvas(imgCurrent);
          const colorHex = `rgb(${r}, ${g}, ${b})`;
          
          // Guardar color del álbum para el visualizador estilo PS3
          visAlbumColor = { r: r, g: g, b: b };

          // El fondo SIEMPRE se adapta al color de la carátula, independientemente del modo
          ericsonyArtworkColor = dominantFromCanvas(imgCurrent, true);
          paintAlbumBackground(visAlbumColor);
          
          // Solo el color de acento depende del modo
          if (accentMode === 'dynamic') {
            document.documentElement.style.setProperty('--accent-color', colorHex);
          }
        }
      } catch (e) {}
    });

    // ---- Color de acento dinámico/custom ----
    let accentMode = 'dynamic'; // 'dynamic' | 'custom'
    let customAccentHex = '#aa00ff';

    function applyAccent() {
      const isDynamic = accentMode === 'dynamic';
      document.getElementById('accent-opt-dynamic').classList.toggle('active', isDynamic);
      document.getElementById('accent-opt-custom').classList.toggle('active', !isDynamic);
      document.getElementById('accent-custom-row').style.display = isDynamic ? 'none' : 'flex';

      if (!isDynamic) {
        document.documentElement.style.setProperty('--accent-color', customAccentHex);
      } else {
        // Restaurar dinámico: el próximo load de imgCurrent lo recalculará
        try {
          if (imgCurrent.complete && imgCurrent.naturalWidth !== 0) {
            const { r, g, b } = dominantFromCanvas(imgCurrent);
            document.documentElement.style.setProperty('--accent-color', `rgb(${r}, ${g}, ${b})`);
          }
        } catch (e) {}
      }
      saveAccentSettings();
    }

    function setAccentMode(mode) {
      accentMode = mode;
      applyAccent();
    }

    function setCustomAccent(hex) {
      customAccentHex = hex;
      accentMode = 'custom';
      applyAccent();
    }

    function saveAccentSettings() {
      try {
        saveLS('walkman_accent', JSON.stringify({ mode: accentMode, custom: customAccentHex }));
      } catch (e) {}
    }

    function restoreAccentSettings() {
      try {
        const saved = loadLS('walkman_accent');
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed.mode) accentMode = parsed.mode;
          if (parsed.custom) customAccentHex = parsed.custom;
        }
      } catch (e) {}
      document.getElementById('accent-color-input').value = customAccentHex;
      applyAccent();
    }

    // ---- Partículas sobre el tramo reproducido (todos los temas) ----
    let progressParticlesEnabled = false;
    let progressParticlesShape = 'round';
    let progressParticlesColorMode = 'dynamic';
    let progressParticlesCustomColor = '#aa00ff';
    let progressParticlesRgbEnabled = false;
    let progressParticlesRgbEffect = 'rainbow';
    const progressParticlesRgbEffects = ['rainbow', 'cycle', 'breathing', 'wave'];
    let progressParticlesFrame = null;
    let progressParticlesTime = 0;
    const progressParticleLayers = [];

    function setProgressParticlesShape(shape) {
      if (shape !== 'round' && shape !== 'square') return;
      progressParticlesShape = shape;
      saveLS('walkman_particles_shape', shape);
      syncProgressParticles();
    }

    function toggleProgressParticlesRgb() {
      progressParticlesRgbEnabled = !progressParticlesRgbEnabled;
      saveLS('walkman_particles_rgb', progressParticlesRgbEnabled ? 'on' : 'off');
      syncProgressParticles();
    }

    function setProgressParticlesRgbEffect(effect) {
      if (!progressParticlesRgbEffects.includes(effect)) return;
      progressParticlesRgbEffect = effect;
      saveLS('walkman_particles_rgb_effect', effect);
      syncProgressParticles();
    }

    function getProgressParticlesRgb(now, position) {
      const seconds = now / 1000;
      let hue = seconds * 30;
      let brightness = 1;
      if (progressParticlesRgbEffect === 'rainbow') hue += position * 360;
      if (progressParticlesRgbEffect === 'breathing') {
        brightness = .15 + .85 * (.5 - .5 * Math.cos(seconds * Math.PI / 2));
      }
      if (progressParticlesRgbEffect === 'wave') {
        hue += position * 180;
        brightness = .15 + .85 * Math.pow(.5 + .5 * Math.cos(position * Math.PI * 2 - seconds * 2.5), 3);
      }
      return { color: `hsl(${hue % 360}, 100%, 65%)`, brightness };
    }

    function setProgressParticlesColorMode(mode) {
      if (mode !== 'dynamic' && mode !== 'custom') return;
      progressParticlesColorMode = mode;
      saveLS('walkman_particles_color_mode', mode);
      syncProgressParticles();
    }

    function setProgressParticlesCustomColor(color) {
      if (!/^#[0-9a-f]{6}$/i.test(color)) return;
      progressParticlesCustomColor = color;
      saveLS('walkman_particles_custom_color', color);
      syncProgressParticles();
    }

    function getProgressParticlesColor() {
      if (progressParticlesColorMode === 'custom') return progressParticlesCustomColor;
      const { r, g, b } = visAlbumColor;
      return `rgb(${r}, ${g}, ${b})`;
    }

    function toggleProgressParticles() {
      progressParticlesEnabled = !progressParticlesEnabled;
      saveLS('walkman_progress_particles', progressParticlesEnabled ? 'on' : 'off');
      syncProgressParticles();
    }

    function clearProgressParticles() {
      if (progressParticlesFrame !== null) cancelAnimationFrame(progressParticlesFrame);
      progressParticlesFrame = null;
      progressParticlesTime = 0;
      progressParticleLayers.forEach(layer => {
        layer.particles.length = 0;
        layer.emission = 0;
        layer.canvas.hidden = true;
        layer.ctx.clearRect(0, 0, layer.canvas.width, layer.canvas.height);
      });
    }

    function syncProgressParticles() {
      const btn = document.getElementById('progress-particles-btn');
      btn.classList.toggle('on', progressParticlesEnabled);
      btn.setAttribute('aria-pressed', String(progressParticlesEnabled));
      document.getElementById('progress-particles-color-options').style.display = progressParticlesEnabled ? '' : 'none';
      ['round', 'square'].forEach(shape => {
        const option = document.getElementById('particles-shape-' + shape);
        option.classList.toggle('active', progressParticlesShape === shape);
        option.setAttribute('aria-pressed', String(progressParticlesShape === shape));
      });
      const custom = progressParticlesEnabled && progressParticlesColorMode === 'custom';
      document.getElementById('particles-custom-color-row').style.display = custom && !progressParticlesRgbEnabled ? 'flex' : 'none';
      document.getElementById('particles-rgb-options').style.display = custom ? 'flex' : 'none';
      const rgbBtn = document.getElementById('particles-rgb-btn');
      rgbBtn.classList.toggle('on', progressParticlesRgbEnabled);
      rgbBtn.setAttribute('aria-pressed', String(progressParticlesRgbEnabled));
      document.getElementById('particles-rgb-effect-row').style.display = custom && progressParticlesRgbEnabled ? 'flex' : 'none';
      document.getElementById('particles-rgb-effect').value = progressParticlesRgbEffect;
      ['dynamic', 'custom'].forEach(mode => {
        const option = document.getElementById('particles-color-' + mode);
        option.classList.toggle('active', progressParticlesColorMode === mode);
        option.setAttribute('aria-pressed', String(progressParticlesColorMode === mode));
      });
      document.getElementById('particles-color-input').value = progressParticlesCustomColor;
      if (!progressParticlesEnabled || document.hidden) {
        clearProgressParticles();
      } else if (progressParticlesFrame === null && !audio.paused && !audio.ended) {
        progressParticlesTime = 0;
        progressParticlesFrame = requestAnimationFrame(drawProgressParticles);
      }
    }

    function initProgressParticles() {
      ['progress-bar', 'vis-progress-bar', 'z1-mini-progress'].forEach(id => {
        const bar = document.getElementById(id);
        if (!bar) return;
        const canvas = document.createElement('canvas');
        canvas.className = 'progress-particles-canvas';
        canvas.setAttribute('aria-hidden', 'true');
        canvas.hidden = true;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        document.body.appendChild(canvas);
        progressParticleLayers.push({ bar, canvas, ctx, particles: [], emission: 0 });
      });
      progressParticlesEnabled = loadLS('walkman_progress_particles') === 'on';
      progressParticlesShape = loadLS('walkman_particles_shape') === 'square' ? 'square' : 'round';
      progressParticlesColorMode = loadLS('walkman_particles_color_mode') === 'custom' ? 'custom' : 'dynamic';
      const savedColor = loadLS('walkman_particles_custom_color');
      if (/^#[0-9a-f]{6}$/i.test(savedColor || '')) progressParticlesCustomColor = savedColor;
      progressParticlesRgbEnabled = loadLS('walkman_particles_rgb') === 'on';
      const savedRgbEffect = loadLS('walkman_particles_rgb_effect');
      if (progressParticlesRgbEffects.includes(savedRgbEffect)) progressParticlesRgbEffect = savedRgbEffect;
      audio.addEventListener('play', syncProgressParticles);
      audio.addEventListener('emptied', clearProgressParticles);
      audio.addEventListener('seeking', clearProgressParticles);
      audio.addEventListener('seeked', syncProgressParticles);
      document.addEventListener('visibilitychange', syncProgressParticles);
      syncProgressParticles();
    }

    function drawProgressParticles(now) {
      progressParticlesFrame = null;
      if (!progressParticlesEnabled || document.hidden) { clearProgressParticles(); return; }
      if (isMobileVisualDevice() && particleVisualLastFrame && now - particleVisualLastFrame < 1000 / 30) {
        progressParticlesFrame = requestAnimationFrame(drawProgressParticles); return;
      }
      particleVisualLastFrame = now;
      const dt = progressParticlesTime ? Math.min(.05, (now - progressParticlesTime) / 1000) : 1 / 60;
      progressParticlesTime = now;
      const playing = !audio.paused && !audio.ended;
      // timeupdate and range values advance in discrete steps. Sample the
      // media clock on every animation frame instead of stretching the cloud.
      const progress = Number.isFinite(audio.duration) && audio.duration > 0
        ? Math.max(0, Math.min(1, audio.currentTime / audio.duration)) : 0;
      const color = getProgressParticlesColor();
      const rgb = progressParticlesColorMode === 'custom' && progressParticlesRgbEnabled;
      const visualizerOpen = document.getElementById('visualizer-overlay').classList.contains('open');
      let alive = false, hasVisibleLayer = false;
      progressParticleLayers.forEach(layer => {
        const { bar, canvas, ctx } = layer;
        const rect = bar.getBoundingClientRect();
        const y = rect.top + rect.height / 2;
        // Settings cover the player with a transparent backdrop. Keep the
        // preview running underneath while editing the effect's color.
        const coveringElement = document.elementFromPoint(rect.left + rect.width / 2, y);
        const settingsCover = coveringElement && coveringElement.closest('#settings-overlay, #settings-menu, .settings-submenu');
        const visible = rect.width > 0 && rect.height > 0 && y > 0 && y < innerHeight
          && getComputedStyle(bar).visibility === 'visible'
          && (!visualizerOpen || bar.id === 'vis-progress-bar')
          && (coveringElement === bar || settingsCover);
        if (!visible) {
          canvas.hidden = true;
          layer.particles.length = 0;
          layer.emission = 0;
          return;
        }
        hasVisibleLayer = true;
        canvas.hidden = false;
        const width = rect.width, height = 76;
        const dpr = Math.min(window.devicePixelRatio || 1, isMobileVisualDevice() ? 1 : 2);
        const pixels = Math.round(width * dpr);
        if (canvas.width !== pixels || canvas.height !== height * dpr) {
          canvas.width = pixels;
          canvas.height = height * dpr;
        }
        canvas.style.left = rect.left + 'px';
        canvas.style.top = (y - 76) + 'px';
        canvas.style.width = width + 'px';
        canvas.style.height = height + 'px';
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, width, height);
        // Native range thumbs travel inside the rail, inset by half their width.
        const inset = bar.id === 'z1-mini-progress' ? 4.5 : 6;
        const railWidth = Math.max(0, width - inset * 2);
        const played = railWidth * progress;
        if (playing && played > 0) {
          layer.emission += dt * Math.min(65, played * .16);
          while (layer.emission >= 1 && layer.particles.length < 160) {
            layer.emission--;
            layer.particles.push({ x: Math.random() * progress, rise: 0, age: 0,
              life: 1 + Math.random() * 1.3, speed: 16 + Math.random() * 16,
              radius: .7 + Math.random() * 1.4, drift: (Math.random() - .5) * 8 });
          }
          layer.emission = Math.min(layer.emission, 1);
        }
        ctx.save();
        ctx.beginPath();
        ctx.rect(inset, 0, played, height);
        ctx.clip();
        ctx.fillStyle = ctx.shadowColor = color;
        ctx.shadowBlur = progressParticlesShape === 'square' ? 2 : 5;
        layer.particles = layer.particles.filter(p => {
          p.age += dt;
          p.rise += p.speed * dt;
          if (p.age >= p.life) return false;
          const light = rgb ? getProgressParticlesRgb(now, p.x) : null;
          ctx.fillStyle = ctx.shadowColor = light ? light.color : color;
          ctx.globalAlpha = .8 * Math.pow(1 - p.age / p.life, 1.4) * (light ? light.brightness : 1);
          const x = inset + p.x * railWidth + p.drift * p.age;
          const y = 70 - p.rise;
          if (progressParticlesShape === 'square') {
            ctx.fillRect(x - p.radius, y - p.radius, p.radius * 2, p.radius * 2);
          } else {
            ctx.beginPath();
            ctx.arc(x, y, p.radius, 0, Math.PI * 2);
            ctx.fill();
          }
          return true;
        });
        ctx.restore();
        alive = alive || layer.particles.length > 0;
      });
      if ((playing && hasVisibleLayer) || alive) progressParticlesFrame = requestAnimationFrame(drawProgressParticles);
      else progressParticlesTime = 0;
    }

    // ---- Resplandor al ritmo de la música ----
    let beatGlowEnabled = false;
    let beatGlowSens = 2;
    let beatGlowAnimId = null;
    let beatGlowPulse = 0;
    let beatGlowAvg = 0;
    let z1BeatAvg = 0, z1BeatPulse = 0, z1BeatLevel = 0, z1BeatLastTime = 0, z1BeatRms = 0;
    let z1BeatWaveform = null;

    function resetZ1BeatEnvelope() {
      z1BeatAvg = z1BeatPulse = z1BeatLevel = z1BeatLastTime = z1BeatRms = 0;
    }

    function updateZ1BeatEnvelope(bands, dt, binHz, rms = null) {
      dt = Math.max(.001, Math.min(.1, dt));
      let bass = 0, body = 0, bassCount = 0, bodyCount = 0;
      if (bands) for (let i = 1; i < bands.length; i++) {
        const hz = i * binHz;
        if (hz >= 50 && hz < 250) { bass += bands[i] / 255; bassCount++; }
        else if (hz >= 250 && hz < 900) { body += bands[i] / 255; bodyCount++; }
      }
      bass /= bassCount || 1; body /= bodyCount || 1;
      const spectral = bass * .82 + body * .18;
      const hasRms = Number.isFinite(rms) && rms >= 0;
      if (hasRms) z1BeatRms += (rms - z1BeatRms) * (1 - Math.exp(-dt / .04));
      // Waveform amplitude retains beat dynamics that byte FFT magnitudes
      // compress. Do not clip it before detecting changes in loud music.
      const energy = hasRms ? spectral * .4 + z1BeatRms * 2.4 : spectral;
      z1BeatAvg += (energy - z1BeatAvg) * (1 - Math.exp(-dt / .45));
      // Mastered music often has only small level changes between beats.
      // Normalize those changes against the current level, rather than
      // requiring another jump as large as starting playback from silence.
      const rise = Math.max(0, energy - z1BeatAvg - .002);
      const attack = Math.min(1, rise / Math.max(.018, z1BeatAvg * .055));
      z1BeatPulse = Math.max(z1BeatPulse * Math.exp(-dt / .22), attack);
      const gain = [.75, 1, 1.25][beatGlowSens - 1] || 1;
      const target = energy < .015 ? 0 : Math.min(.72, z1BeatPulse * .58 * gain + energy * .045);
      const tau = target > z1BeatLevel ? .065 : .3;
      z1BeatLevel += (target - z1BeatLevel) * (1 - Math.exp(-dt / tau));
      if (z1BeatLevel < .0005) z1BeatLevel = 0;
      return z1BeatLevel;
    }

    function getBeatGlow() {
      return loadLS('walkman_beatglow') === 'on';
    }

    function getBeatGlowSens() {
      return Number(loadLS('walkman_beatglow_sens')) || 2;
    }

    function applyBeatGlowUI() {
      const btn = document.getElementById('beatglow-btn');
      if (btn) btn.classList.toggle('on', beatGlowEnabled);
      const label = document.getElementById('beatglow-btn-label');
      if (label) label.textContent = beatGlowEnabled ? t('beatGlow') + ': ON' : t('beatGlow');
      const wrap = document.getElementById('beatglow-sens-wrap');
      if (wrap) wrap.style.display = beatGlowEnabled ? '' : 'none';
      const opts = document.querySelectorAll('#beatglow-sens-options .accent-option');
      opts.forEach(o => o.classList.toggle('active', Number(o.dataset.bsens) === beatGlowSens));
    }

    // ---- Pantalla completa ----
    let fullscreenEnabled = false;

    function getFullscreenSetting() {
      return loadLS('walkman_fullscreen') === 'on';
    }

    function applyFullscreenUI() {
      const btn = document.getElementById('fullscreen-btn');
      if (btn) btn.classList.toggle('on', fullscreenEnabled);
      const label = document.getElementById('fullscreen-btn-label');
      if (label) label.textContent = fullscreenEnabled ? t('fullscreen') + ': ON' : t('fullscreen');
    }

    function isFullscreen() {
      return !!(document.fullscreenElement || document.webkitFullscreenElement);
    }

    function toggleFullscreen() {
      fullscreenEnabled = !isFullscreen();
      saveLS('walkman_fullscreen', fullscreenEnabled ? 'on' : 'off');
      if (fullscreenEnabled) {
        const el = document.documentElement;
        if (el.requestFullscreen) { el.requestFullscreen().catch(() => {}); }
        else if (el.webkitRequestFullscreen) { el.webkitRequestFullscreen(); }
        else if (el.msRequestFullscreen) { el.msRequestFullscreen(); }
      } else {
        if (document.exitFullscreen) { document.exitFullscreen().catch(() => {}); }
        else if (document.webkitExitFullscreen) { document.webkitExitFullscreen(); }
      }
    }

    function initFullscreen() {
      fullscreenEnabled = getFullscreenSetting();
      applyFullscreenUI();
      document.addEventListener('fullscreenchange', syncFullscreenUI);
      document.addEventListener('webkitfullscreenchange', syncFullscreenUI);
      if (fullscreenEnabled) {
        const el = document.documentElement;
        if (el.requestFullscreen) { el.requestFullscreen().catch(() => {}); }
        else if (el.webkitRequestFullscreen) { el.webkitRequestFullscreen(); }
      }
    }

    function syncFullscreenUI() {
      const fs = isFullscreen();
      fullscreenEnabled = fs;
      applyFullscreenUI();
      saveLS('walkman_fullscreen', fs ? 'on' : 'off');
    }

    function setBeatGlowSens(v) {
      beatGlowSens = Number(v) || 2;
      saveLS('walkman_beatglow_sens', String(beatGlowSens));
      applyBeatGlowUI();
    }

    function toggleBeatGlow() {
      beatGlowEnabled = !beatGlowEnabled;
      saveLS('walkman_beatglow', beatGlowEnabled ? 'on' : 'off');
      applyBeatGlowUI();
      syncThemeVisualEffects();
      if (beatGlowEnabled) {
        beatGlowPulse = 0; beatGlowAvg = 0;
        resetBeatGlowBackground();
        try { if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume(); } catch (e) {}
        const bg = document.getElementById('bg-container');
        if (bg) bg.style.transition = 'background 90ms linear';
        if (!beatGlowAnimId) beatGlowLoop();
      } else {
        if (beatGlowAnimId !== null) cancelAnimationFrame(beatGlowAnimId);
        beatGlowAnimId = null;
        const bg = document.getElementById('bg-container');
        if (bg) bg.style.transition = 'background 1.5s ease-in-out';
        resetBeatGlowBackground();
      }
    }

    function beatGlowLoop(now = performance.now()) {
      if (!beatGlowEnabled || !themeBeatVisible || document.hidden || audio.paused) { beatGlowAnimId = null; return; }
      if (isMobileVisualDevice() && beatVisualLastFrame && now - beatVisualLastFrame < 1000 / 30) {
        beatGlowAnimId = requestAnimationFrame(beatGlowLoop); return;
      }
      beatVisualLastFrame = now;
      try {
        if (!analyserNode && audio) initAudioContext();
        if (analyserNode && audioCtx && audioCtx.state === 'suspended') {
          try { audioCtx.resume(); } catch (e) {}
        }
      } catch (e) {}

      if (['z1', 'music', 'ericsony', 'walkmanhires'].includes($('view-playing').dataset.theme)) {
        const dt = z1BeatLastTime ? (now - z1BeatLastTime) / 1000 : 1 / 60;
        z1BeatLastTime = now;
        let bands = null, binHz = 1, rms = null;
        if (analyserNode && audio && !audio.paused) {
          try {
            const bin = analyserNode.frequencyBinCount;
            if (!visBands || visBands.length !== bin) visBands = new Uint8Array(bin);
            readVisualFrequencyData(visBands);
            bands = visBands;
            binHz = audioCtx.sampleRate / analyserNode.fftSize;
            if (typeof analyserNode.getFloatTimeDomainData === 'function') {
              if (!z1BeatWaveform || z1BeatWaveform.length !== analyserNode.fftSize) z1BeatWaveform = new Float32Array(analyserNode.fftSize);
              analyserNode.getFloatTimeDomainData(z1BeatWaveform);
              let power = 0;
              for (const sample of z1BeatWaveform) power += sample * sample;
              rms = Math.sqrt(power / z1BeatWaveform.length);
            }
          } catch (e) {}
        }
        // Only opacity changes on beats: the artwork hue and base gradient
        // remain stable, including on pause, silence and high-energy tracks.
        const level = updateZ1BeatEnvelope(bands, dt, binHz, rms);
        $('bg-container').style.setProperty('--z1-beat-level', level.toFixed(3));
        if (['ericsony', 'walkmanhires'].includes($('view-playing').dataset.theme)) {
          document.body.style.setProperty('--walkman-beat-level', level.toFixed(3));
        }
      } else if (analyserNode && audio && !audio.paused) {
        try {
          const bin = analyserNode.frequencyBinCount;
          if (bin > 0) {
            if (!visBands || visBands.length !== bin) visBands = new Uint8Array(bin);
            readVisualFrequencyData(visBands);
            // Energía de graves (donde suele estar el ritmo)
            const low = Math.min(24, bin);
            let sum = 0;
            for (let i = 0; i < low; i++) sum += visBands[i];
            const energy = (sum / low) / 255;
            beatGlowAvg = beatGlowAvg * 0.97 + energy * 0.03;
            const diff = energy - beatGlowAvg;
            const k = [1.8, 3.0, 4.5][beatGlowSens - 1] || 3.0;
            const target = diff > 0 ? Math.min(0.85, diff * k) : 0;
            beatGlowPulse = Math.max(beatGlowPulse * 0.86, target);
            const breathe = energy * 0.15;
            const level = 1 + beatGlowPulse + breathe;
            const c = visAlbumColor || { r: 120, g: 120, b: 120 };
            const r = Math.min(255, Math.floor(c.r * level));
            const g = Math.min(255, Math.floor(c.g * level));
            const b = Math.min(255, Math.floor(c.b * level));
            const bg = document.getElementById('bg-container');
            if (bg) {
              paintAlbumBackground({ r, g, b });
            }
          }
        } catch (e) {}
      }
      beatGlowAnimId = requestAnimationFrame(beatGlowLoop);
    }

    function resetBeatGlowBackground() {
      resetZ1BeatEnvelope();
      document.body.style.setProperty('--walkman-beat-level', '0');
      const c = visAlbumColor || { r: 120, g: 120, b: 120 };
      const bg = document.getElementById('bg-container');
      if (bg) {
        bg.style.setProperty('--z1-beat-level', '0');
        paintAlbumBackground(c);
      }
    }

    function initBeatGlow() {
      beatGlowEnabled = getBeatGlow();
      beatGlowSens = getBeatGlowSens();
      applyBeatGlowUI();
      if (beatGlowEnabled) {
        const bg = document.getElementById('bg-container');
        if (bg) bg.style.transition = 'background 90ms linear';
        if (!beatGlowAnimId) beatGlowLoop();
      }
    }

    // ---- LEDs estilo Xperia SP (barra de iluminación que late con la música) ----

    let xpspLedEnabled = false;
    let xpspLedAnimId = null;
    let xpspLedEls = [];
    let xpspLedPulse = 0;
    let xpspLedAvg = 0;
    let xpspLedSens = 2;
    let xpspLedLastTime = 0;
    const xpspLedLevels = new Float32Array(3);
    const XPSP_LED_COUNT = 3;

    function getXpspLeds() {
      return loadLS('walkman_xpsp_leds') === 'on';
    }

    function getXpspLedSens() {
      return Number(loadLS('walkman_xpsp_leds_sens')) || 2;
    }

    function setXpspLedSens(v) {
      xpspLedSens = Number(v) || 2;
      saveLS('walkman_xpsp_leds_sens', String(xpspLedSens));
      applyXpspLedUI();
    }

    function buildXpspLedStrip() {
      const strip = document.getElementById('xpsp-led-strip');
      if (!strip) return;
      if (xpspLedEls.length) return;
      for (let i = 0; i < XPSP_LED_COUNT; i++) {
        const led = document.createElement('div');
        led.className = 'xpsp-led';
        strip.appendChild(led);
        xpspLedEls.push(led);
      }
    }

    function applyXpspLedUI() {
      const btn = document.getElementById('xpsp-led-btn');
      if (btn) btn.classList.toggle('on', xpspLedEnabled);
      const label = document.getElementById('xpsp-led-btn-label');
      if (label) label.textContent = xpspLedEnabled ? t('xpspLeds') + ': ON' : t('xpspLeds');
      const wrap = document.getElementById('xpsp-sens-wrap');
      if (wrap) wrap.style.display = xpspLedEnabled ? '' : 'none';
      const opts = document.querySelectorAll('#xpsp-sens-options .accent-option');
      opts.forEach(o => o.classList.toggle('active', Number(o.dataset.ssens) === xpspLedSens));
      const strip = document.getElementById('xpsp-led-strip');
      if (strip) {
        strip.style.display = xpspLedEnabled ? 'flex' : 'none';
        strip.classList.toggle('on', xpspLedEnabled && xpspLedLevels.some(level => level > 0.01));
      }
    }

    function toggleXpspLeds() {
      xpspLedEnabled = !xpspLedEnabled;
      saveLS('walkman_xpsp_leds', xpspLedEnabled ? 'on' : 'off');
      applyXpspLedUI();
      if (xpspLedEnabled) {
        buildXpspLedStrip();
        resetXpspLedLevels();
        syncThemeVisualEffects();
        try { if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume(); } catch (e) {}
        if (!xpspLedAnimId) xpspLedLoop();
      } else {
        if (xpspLedAnimId !== null) cancelAnimationFrame(xpspLedAnimId);
        xpspLedAnimId = null;
        resetXpspLedLevels();
        paintXpspLeds();
      }
    }

    function resetXpspLedLevels() {
      xpspLedPulse = 0;
      xpspLedAvg = 0;
      xpspLedLastTime = 0;
      xpspLedLevels.fill(0);
    }

    // Approximation of the supplied Xperia SP video: a persistent center glow
    // and paired side flashes on musical attacks, rather than one band per LED.
    // Timing uses elapsed seconds so 60 Hz and 120 Hz screens pulse alike.
    function updateXpspLedLevels(bands, dt, binHz) {
      let bass = 0, body = 0, bassCount = 0, bodyCount = 0;
      for (let i = 1; i < bands.length; i++) {
        const hz = i * binHz;
        if (hz >= 50 && hz < 250) { bass += bands[i] / 255; bassCount++; }
        else if (hz >= 250 && hz < 1800) { body += bands[i] / 255; bodyCount++; }
      }
      bass /= bassCount || 1;
      body /= bodyCount || 1;
      const energy = bass * 0.35 + body * 0.65;
      const silent = Math.max(bass, body) < 0.015;
      xpspLedAvg += (energy - xpspLedAvg) * (1 - Math.exp(-dt / 0.3));
      // Compare attacks with the recent musical level, instead of keeping the
      // whole strip bright for as long as a bass note or vocal is sustained.
      const rise = Math.max(0, energy - xpspLedAvg - 0.012);
      const attack = Math.min(1, rise / Math.max(0.06, xpspLedAvg * 0.35));
      xpspLedPulse = silent ? 0 : Math.max(attack, xpspLedPulse * Math.exp(-dt / 0.16));
      const gain = [0.7, 1, 1.5][xpspLedSens - 1] || 1;
      const side = energy * 0.04 + xpspLedPulse * 0.95;
      const center = 0.14 + energy * 0.3 + xpspLedPulse * 0.65;
      const targets = [side, center, side];
      for (let i = 0; i < 3; i++) {
        const target = silent ? 0 : Math.min(1, targets[i] * gain);
        const tau = silent ? 0.09 : (target > xpspLedLevels[i] ? 0.02 : (i === 1 ? 0.16 : 0.11));
        xpspLedLevels[i] += (target - xpspLedLevels[i]) * (1 - Math.exp(-dt / tau));
        if (xpspLedLevels[i] < 0.001) xpspLedLevels[i] = 0;
      }
    }

    function paintXpspLeds() {
      const strip = document.getElementById('xpsp-led-strip');
      if (!strip) return;
      const color = visAlbumColor || { r: 170, g: 0, b: 255 };
      const rgb = [color.r, color.g, color.b].join(', ');
      if (strip.dataset.ledColor !== rgb) {
        strip.dataset.ledColor = rgb;
        strip.style.setProperty('--xpsp-rgb', rgb);
        strip.style.setProperty('--xpsp-light', [color.r, color.g, color.b].map(v => Math.round(v * 0.35 + 255 * 0.65)).join(', '));
        strip.style.setProperty('--xpsp-core', [color.r, color.g, color.b].map(v => Math.round(v * 0.1 + 255 * 0.9)).join(', '));
      }
      const peak = Math.max(...xpspLedLevels);
      strip.classList.toggle('on', peak > 0.01);
      strip.style.setProperty('--xpsp-level', peak.toFixed(3));
      xpspLedEls.forEach((led, i) => {
        led.style.opacity = xpspLedLevels[i].toFixed(3);
      });
    }

    function xpspLedLoop(frameTime = performance.now()) {
      if (!xpspLedEnabled || !themeLedsVisible || document.hidden || audio.paused) { xpspLedAnimId = null; return; }
      if (isMobileVisualDevice() && ledVisualLastFrame && frameTime - ledVisualLastFrame < 1000 / 30) {
        xpspLedAnimId = requestAnimationFrame(xpspLedLoop); return;
      }
      ledVisualLastFrame = frameTime;
      try {
        if (!analyserNode && audio) initAudioContext();
        if (analyserNode && audioCtx && audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
        const now = performance.now();
        const dt = xpspLedLastTime ? Math.min(0.1, Math.max(0.001, (now - xpspLedLastTime) / 1000)) : 1 / 60;
        xpspLedLastTime = now;
        if (analyserNode && audio && !audio.paused && !audio.ended && analyserNode.frequencyBinCount > 0) {
          const bin = analyserNode.frequencyBinCount;
          if (visBands.length !== bin) visBands = new Uint8Array(bin);
          readVisualFrequencyData(visBands);
          updateXpspLedLevels(visBands, dt, audioCtx.sampleRate / analyserNode.fftSize);
        } else {
          resetXpspLedLevels();
        }
      } catch (e) { resetXpspLedLevels(); }
      paintXpspLeds();
      xpspLedAnimId = requestAnimationFrame(xpspLedLoop);
    }

    function initXpspLeds() {
      xpspLedEnabled = getXpspLeds();
      xpspLedSens = getXpspLedSens();
      if (xpspLedEnabled) {
        buildXpspLedStrip();
        if (!xpspLedAnimId) xpspLedLoop();
      }
      applyXpspLedUI();
    }


