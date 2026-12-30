/* Cola de reproducción: persistencia en localStorage, render de la lista, drag & drop y acciones de contexto. */

    // --- Cola de reproducción persistente ---
    const QUEUE_LS_KEY = 'walkman_queue';
    const PLAYBACK_LS_KEY = 'walkman_playback';
    let _saveQueueTimer = null;
    let _lastPlaybackSave = 0;
    let playbackPersistenceEnabled = true;

    function suspendPlaybackPersistence() {
      playbackPersistenceEnabled = false;
      clearTimeout(_saveQueueTimer);
      _saveQueueTimer = null;
    }

    function playbackSource() {
      return JSON.stringify([embyConfig.serverType, embyConfig.host || '', embyConfig.libraryId || '']);
    }

    function savePlaybackState() {
      if (!playbackPersistenceEnabled) return;
      const track = playlist[currentTrackIndex];
      if (!track || !audio.src || audio._loadedTrackId !== String(track.Id)) return;
      const position = audio._restorePosition ?? audio.currentTime;
      saveLS(PLAYBACK_LS_KEY, {
        source: playbackSource(), trackId: String(track.Id),
        position: Number.isFinite(position) ? Math.max(0, position) : 0,
        playing: !audio._userPaused && !audio.ended && (!!audio._resumeWanted || !audio.paused)
      });
      _lastPlaybackSave = performance.now();
    }

    function saveQueueNow() {
      if (!playbackPersistenceEnabled) return;
      clearTimeout(_saveQueueTimer);
      _saveQueueTimer = null;
      saveLS(QUEUE_LS_KEY, {
        v: 3, source: playbackSource(), playlist, originalPlaylist,
        currentTrackIndex, isShuffle, repeatMode
      });
      savePlaybackState();
    }

    function saveQueue() {
      if (!playbackPersistenceEnabled) return;
      if (_saveQueueTimer) return;
      _saveQueueTimer = setTimeout(saveQueueNow, 300);
    }

    function restoreQueue() {
      try {
        const raw = loadLS(QUEUE_LS_KEY);
        if (!raw) return false;
        const state = JSON.parse(raw);
        if (!state || !Array.isArray(state.playlist) || state.playlist.length === 0) return false;
        if (state.source && state.source !== playbackSource()) return false;
        playlist = state.playlist;
        originalPlaylist = Array.isArray(state.originalPlaylist) ? state.originalPlaylist : [...playlist];
        currentTrackIndex = Math.min(Math.max(0, state.currentTrackIndex || 0), playlist.length - 1);
        isShuffle = !!state.isShuffle;
        repeatMode = typeof state.repeatMode === 'number' ? state.repeatMode : 1;
        return true;
      } catch (e) { return false; }
    }

    function restoreQueuedPlayback() {
      const track = playlist[currentTrackIndex];
      if (!track || track.IsLocal) return;
      let saved = null;
      try { saved = JSON.parse(loadLS(PLAYBACK_LS_KEY)); } catch (e) {}
      const matching = saved && saved.source === playbackSource() && saved.trackId === String(track.Id);
      playTrack(currentTrackIndex, true, {
        autoplay: !!(matching && saved.playing),
        position: matching && Number.isFinite(saved.position) ? Math.max(0, saved.position) : 0,
        restoring: true
      });
    }

    audio.addEventListener('timeupdate', () => {
      if (performance.now() - _lastPlaybackSave >= 1500) savePlaybackState();
    });
    ['playing', 'pause', 'seeked', 'ended'].forEach(event => audio.addEventListener(event, savePlaybackState));
    // Flush synchronously: a debounced save may never run during a reload.
    function flushQueueForNavigation() {
      // Do not erase an existing queue if the page is reloaded again while
      // the saved server configuration is still being restored.
      if (playlist.length || _saveQueueTimer) saveQueueNow();
    }
    window.addEventListener('pagehide', flushQueueForNavigation);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) flushQueueForNavigation();
    });

    // ---- Seguridad: Sanitización de URLs de servidores ----

    let ctxMenuItem = null;
    let ctxQueueIdx = -1;
    const contextMenuAnchors = new Map();
    const contextMenuResizeObserver = new ResizeObserver(entries => {
      entries.forEach(entry => positionContextMenu(entry.target.parentElement));
    });

    function setContextMenuAnchor(overlay, anchor) {
      const menu = overlay.querySelector('.context-menu');
      contextMenuAnchors.delete(overlay);
      contextMenuResizeObserver.unobserve(menu);
      overlay.classList.toggle('anchored-context-menu', !!anchor);
      menu.style.left = '';
      menu.style.top = '';
      if (anchor) {
        contextMenuAnchors.set(overlay, anchor);
        contextMenuResizeObserver.observe(menu);
        positionContextMenu(overlay);
      }
    }

    function positionContextMenu(overlay) {
      const anchor = contextMenuAnchors.get(overlay);
      if (!anchor || !overlay.classList.contains('open')) return;
      const menu = overlay.querySelector('.context-menu');
      const rect = anchor.getBoundingClientRect();
      const margin = 8;
      const gap = 6;
      const width = menu.offsetWidth;
      const height = menu.offsetHeight;
      let left = rect.right - width;
      let top = rect.bottom + gap;
      // Cover actions sit over the album; button menus open beside their trigger.
      if (menu.classList.contains('context-menu-album-actions')) {
        left = rect.left + (rect.width - width) / 2;
        top = rect.top + (rect.height - height) / 2;
      } else if (rect.left - gap - width >= margin) {
        left = rect.left - gap - width;
        top = rect.top;
      } else if (rect.right + gap + width <= overlay.clientWidth - margin) {
        left = rect.right + gap;
        top = rect.top;
      } else if (top + height > overlay.clientHeight - margin) {
        top = rect.top - gap - height;
      }
      menu.style.left = Math.max(margin, Math.min(left, overlay.clientWidth - width - margin)) + 'px';
      menu.style.top = Math.max(margin, Math.min(top, overlay.clientHeight - height - margin)) + 'px';
    }

    window.addEventListener('resize', () => {
      contextMenuAnchors.forEach((anchor, overlay) => positionContextMenu(overlay));
    });

    function openContextMenu(event, item, queueIdx = -1) {
      if(document.body.dataset.theme==='ps3' && typeof openPS3Options==='function'){openPS3Options(item,queueIdx);return;}
      ctxMenuItem = item;
      homeGrid.context(item);
      ctxQueueIdx = queueIdx;
      const overlay = document.getElementById('context-menu-overlay');
      const title = document.getElementById('ctx-menu-title');
      const sub = document.getElementById('ctx-menu-sub');
      const info = document.getElementById('ctx-menu-info');
      const removeOpt = document.getElementById('ctx-remove-option');

      title.textContent = item.Name || t('noName');
      sub.textContent = item.Artists ? item.Artists.join(', ') : (item.AlbumArtist || '');
      info.style.display = 'none';
      // Solo mostrar "Eliminar de la cola" cuando el menú sale de la Play Queue
      removeOpt.style.display = queueIdx >= 0 ? 'flex' : 'none';
      updateFavoriteMenuOption();
      updateAddToPlaylistOption();
      overlay.classList.add('open');
      setContextMenuAnchor(overlay, event?.currentTarget || null);
    }

    function closeContextMenu() {
      const overlay = document.getElementById('context-menu-overlay');
      overlay.classList.remove('open');
      setContextMenuAnchor(overlay, null);
      ctxMenuItem = null;
      ctxQueueIdx = -1;
    }

    function isAlbumItem(item) {
      // Todos los álbumes llegan normalizados a Type === 'MusicAlbum' (emby, jellyfin, plex, local)
      return !!item && item.Type === 'MusicAlbum';
    }

    function isPlaylistItem(item) {
      return !!item && item.Type === 'Playlist';
    }

    function isArtistItem(item) {
      return !!item && item.Type === 'MusicArtist';
    }

    function updateAddToPlaylistOption() {
      const opt = document.getElementById('ctx-addplaylist-option');
      if (!opt) return;
      const item = ctxMenuItem;
      if (!item || item.Type !== 'Audio') {
        opt.style.display = 'none';
        return;
      }
      opt.style.display = 'flex';
    }

    // Si el elemento es un álbum, playlist o artista, devuelve sus canciones; si no, el propio elemento
    async function resolveQueueItems(item) {
      const st = embyConfig.serverType;
      if (!isAlbumItem(item) && !isPlaylistItem(item) && !isArtistItem(item)) return [item];
      let tracks = [];
      try {
        const data = await fetchItems((SERVER_TYPES[st] || {}).Audio, item.Id, item.Type);
        tracks = (data && data.Items) ? data.Items : [];
      } catch (e) { tracks = []; }
      // Fallback: si el Id del álbum no devuelve canciones, probar con el Id de canción (AlbumId)
      if (tracks.length === 0 && item.AlbumId) {
        try {
          const data2 = await fetchItems((SERVER_TYPES[st] || {}).Audio, item.AlbumId, item.Type);
          tracks = (data2 && data2.Items) ? data2.Items : [];
        } catch (e) {}
      }
      if (tracks.length > 0) return tracks;
      return [item];
    }

    async function ctxPlay() {
      if (!ctxMenuItem) return;
      const items = await resolveQueueItems(ctxMenuItem);
      if (items.length === 0) return;
      playlist = [...items];
      originalPlaylist = [...items];
      playlistVersion++;
      renderQueueList();
      refreshCarouselImages();
      playTrack(0);
      saveQueue();
      switchTab('playing');
      closeContextMenu();
    }

    async function ctxPlayNext() {
      if (!ctxMenuItem) return;
      const items = await resolveQueueItems(ctxMenuItem);
      const idx = currentTrackIndex + 1;
      playlist.splice(idx, 0, ...items);
      originalPlaylist.splice(idx, 0, ...items);
      renderQueueList();
      refreshCarouselImages();
      saveQueue();
      const kind = isArtistItem(ctxMenuItem) ? 'Artista' : (isPlaylistItem(ctxMenuItem) ? 'Playlist' : 'Álbum');
      showToast(items.length === 1 ? 'Reproducirá después de la actual' : kind + ' programado (' + items.length + ' canciones)');
      closeContextMenu();
    }

    async function ctxAddToQueue() {
      if (!ctxMenuItem) return;
      const items = await resolveQueueItems(ctxMenuItem);
      playlist.push(...items);
      originalPlaylist.push(...items);
      renderQueueList();
      refreshCarouselImages();
      saveQueue();
      const kind = isArtistItem(ctxMenuItem) ? t('kindArtist') : (isPlaylistItem(ctxMenuItem) ? t('kindPlaylist') : t('kindAlbum'));
      showToast(items.length === 1 ? t('addedToQueue') : t('addedToQueueMany').replace('{kind}', kind).replace('{n}', String(items.length)));
      closeContextMenu();
    }

    function ctxRemoveFromQueue() {
      if (!ctxMenuItem) return;
      // Al venir de la Play Queue, ctxQueueIdx es el índice real en playlist
      let idx = ctxQueueIdx;
      if (idx < 0 || idx >= playlist.length) {
        // Retroceso: buscar por coincidencia de Id/Name
        idx = playlist.findIndex(t => t && (t.Id === ctxMenuItem.Id || t.Name === ctxMenuItem.Name));
      }
      if (idx < 0) {
        showToast(t('notInQueue'));
        closeContextMenu();
        return;
      }
      playlist.splice(idx, 1);
      const oIdx = originalPlaylist.findIndex(t => t && (t.Id === ctxMenuItem.Id || t.Name === ctxMenuItem.Name));
      if (oIdx >= 0) originalPlaylist.splice(oIdx, 1);

      // Ajustar índice de reproducción si se borra algo antes o igual que la actual
      if (idx < currentTrackIndex) {
        currentTrackIndex--;
      } else if (idx === currentTrackIndex) {
        // Si se borra la canción actual, retroceder o avanzar
        if (playlist.length > 0) {
          currentTrackIndex = Math.min(currentTrackIndex, playlist.length - 1);
        }
      }

      if (playlist.length === 0) {
        currentTrackIndex = -1;
      }

      renderQueueList();
      refreshCarouselImages();
      saveQueue();
      showToast(t('removedFromQueueToast'));
      closeContextMenu();
    }


    document.addEventListener('click', event => {
      const drawer = document.getElementById('queue-drawer');
      if (!drawer.classList.contains('open')) return;
      if (event.target.closest('#queue-drawer, [aria-controls="queue-drawer"], .context-menu, #ps3-action-overlay')) return;
      drawer.classList.remove('open');
    }, true);

    function toggleQueueDrawer() {
      const drawer = document.getElementById('queue-drawer');
      if (!drawer.classList.toggle('open')) return;
      requestAnimationFrame(() => {
        if (!drawer.classList.contains('open')) return;
        const container = document.getElementById('queue-list-container');
        const current = container.querySelector('.queue-item.active');
        if (!current) return;
        // Scroll this list only, keeping the Playing view in place.
        container.scrollTop = Math.max(0, current.offsetTop - container.offsetTop -
          (container.clientHeight - current.offsetHeight) / 2);
      });
    }

    let renderedQueue = [];
    function renderQueueList({ trackChange = false } = {}) {
      if (!trackChange && document.body.dataset.theme === 'mediago') refreshCarouselImages();
      if (typeof renderMusicLibrary === 'function') renderMusicLibrary();
      if (typeof updateWalkmanHiResQueuePlayer === 'function') updateWalkmanHiResQueuePlayer();
      const container = document.getElementById('queue-list-container');
      // Keep loaded thumbnails, drag handlers and scroll position on a track change.
      if (trackChange && renderedQueue.length === playlist.length &&
          container.childElementCount === playlist.length &&
          playlist.every((item, index) => renderedQueue[index] === item)) {
        container.querySelector('.queue-item.active')?.classList.remove('active');
        container.children[currentTrackIndex]?.classList.add('active');
        return;
      }
      renderedQueue = playlist.slice();
      container.innerHTML = '';

      if (playlist.length === 0) {
        container.innerHTML = '<div style="color: #aaa; font-size: 13px; text-align: center; margin-top: 20px;">' + t('emptyQueue') + '</div>';
        return;
      }

      const fragment = document.createDocumentFragment();

      playlist.forEach((item, idx) => {
        const div = document.createElement('div');
        div.className = `queue-item ${idx === currentTrackIndex ? 'active' : ''}`;
        div.dataset.idx = idx;
        const imgUrl = getEmbyImageUrl(item, 64);
        
        div.innerHTML = `
          <button class="queue-drag" data-idx="${idx}" title="Arrastrar para reordenar"><span class="material-icons">drag_handle</span></button>
          <img loading="lazy">
          <div class="queue-item-info">
            <div class="queue-item-title"></div>
            <div class="queue-item-artist"></div>
          </div>
          <button class="list-item-more"><span class="material-icons">more_vert</span></button>
        `;

        const image = div.querySelector('img');
        setArtworkImage(image, imgUrl);
        div.querySelector('.queue-item-title').textContent = item.Name || '';
        div.querySelector('.queue-item-artist').textContent = item.Artists ? item.Artists.join(', ') : 'Artista';
        if (typeof decorateWalkmanHiResQueueRow === 'function') decorateWalkmanHiResQueueRow(div, item, idx);
        div.onclick = () => {
          if (window.__queueDragMoved) { window.__queueDragMoved = false; return; }
          playTrack(idx, true);
        };
        div.querySelector('.list-item-more').onclick = (e) => {
          e.stopPropagation();
          openContextMenu(e, item, idx);
        };

        fragment.appendChild(div);
        const dragBtn = div.querySelector('.queue-drag');
        setupQueueDrag(dragBtn, div, idx, container);
      });
      container.appendChild(fragment);
    }

    function setCardImg(imgEl, src, transitioning = false) {
      if (imgEl.getAttribute('src') === src && (!imgEl.complete || imgEl.naturalWidth)) return;
      // Local file artwork cannot be loaded with a CORS request.
      if (src && new URL(src, document.baseURI).protocol === 'file:') imgEl.removeAttribute('crossorigin');
      else if (imgEl.id === 'img-current' && !imgEl.crossOrigin) imgEl.crossOrigin = 'anonymous';
      // A slow or failed request must never expose the card's black backing.
      // Keep the last displayed cover on single-cover players while loading.
      const current = imgEl.id === 'img-current' || imgEl.id === 'ps3-player-cover';
      const previous = current && !transitioning
        && imgEl.naturalWidth && imgEl.currentSrc;
      imgEl.style.backgroundImage = 'url(' + JSON.stringify(previous || thumbnailPlaceholder) + ')';
      imgEl.style.backgroundSize = 'cover';
      // Browsers can keep painting the previous src after the motion layer
      // disappears. Match the incoming sleeve until the new image is ready.
      const card = imgEl.id === 'img-current' ? imgEl.parentElement : null;
      if (card) {
        card.style.backgroundImage = transitioning ? imgEl.style.backgroundImage : '';
        card.style.backgroundSize = 'cover';
        imgEl.style.opacity = transitioning ? '0' : '';
      }
      imgEl.onload = () => {
        if (card) {
          imgEl.style.opacity = '';
          card.style.backgroundImage = '';
        }
        imgEl.style.backgroundImage = '';
        imgEl.onload = null;
      };
      setArtworkImage(imgEl, src);
      // Decode neighbours before their first visible animation frame.
      if (imgEl.id === 'img-prev' || imgEl.id === 'img-next') imgEl.decode().catch(() => {});
    }

    function setupQueueDrag(dragBtn, itemDiv, idx, container) {
      let dragging = false;
      let dragged = false;
      let startY = 0;

      dragBtn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        dragging = true;
        dragged = false;
        window.__queueDragMoved = false;
        startY = e.clientY;
        itemDiv.classList.add('dragging');
        try { dragBtn.setPointerCapture(e.pointerId); } catch (err) {}
      });

      dragBtn.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        const delta = Math.abs(e.clientY - startY);
        if (delta > 6) dragged = true;
        if (!dragged) return;
        e.preventDefault();
        // Limpiar indicadores previos
        container.querySelectorAll('.queue-item').forEach((el) => {
          el.classList.remove('drop-above');
          el.classList.remove('drop-below');
        });
        // Encontrar el ítem sobre el que está el puntero
        const el = document.elementFromPoint(e.clientX, e.clientY);
        if (el) {
          const target = el.closest('.queue-item');
          if (target && target !== itemDiv) {
            const rect = target.getBoundingClientRect();
            const above = e.clientY < rect.top + rect.height / 2;
            target.classList.add(above ? 'drop-above' : 'drop-below');
          }
        }
      });

      function endDrag(e) {
        if (!dragging) return;
        dragging = false;
        itemDiv.classList.remove('dragging');
        const overEl = e && e.clientX != null ? document.elementFromPoint(e.clientX, e.clientY) : null;
        let target = overEl ? overEl.closest('.queue-item') : null;
        container.querySelectorAll('.queue-item').forEach((el) => {
          el.classList.remove('drop-above');
          el.classList.remove('drop-below');
        });
        if (dragged) window.__queueDragMoved = true;
        if (target && target !== itemDiv && dragged) {
          const targetIdx = Number(target.dataset.idx);
          const from = Number(itemDiv.dataset.idx);
          reorderPlaylist(from, targetIdx);
          renderQueueList();
        }
      }

      dragBtn.addEventListener('pointerup', endDrag);
      dragBtn.addEventListener('pointercancel', endDrag);
    }

    function reorderPlaylist(from, to) {
      if (from === to || from < 0 || to < 0 || from >= playlist.length || to >= playlist.length) return;
      const [moved] = playlist.splice(from, 1);
      playlist.splice(to, 0, moved);
      if (currentTrackIndex === from) {
        currentTrackIndex = to;
      } else if (from < currentTrackIndex && to >= currentTrackIndex) {
        currentTrackIndex--;
      } else if (from > currentTrackIndex && to <= currentTrackIndex) {
        currentTrackIndex++;
      }
      playlistVersion++;
      refreshCarouselImages();
      saveQueue();
    }



    async function ctxAddToPlaylist() {
      const item = ctxMenuItem;
      if (!item || item.Type !== 'Audio') {
        closeContextMenu();
        return;
      }
      try {
        const st = embyConfig.serverType;
        if (st === 'plex') {
          showToast('Añadir a listas no está soportado en Plex aún');
          closeContextMenu();
          return;
        }
        // Emby/Jellyfin: obtener playlists del usuario
        const res = await fetch(`${embyConfig.host}/Users/${embyConfig.userId}/Items?IncludeItemTypes=Playlist&Recursive=true&Fields=Id,Name&api_key=${embyConfig.token}`);
        if (!res.ok) throw new Error('no playlists');
        const data = await res.json();
        const pls = (data.Items || []).filter(p => p && p.Name);
        if (pls.length === 0) {
          showToast('No tienes listas de reproducción');
          closeContextMenu();
          return;
        }
        if (pls.length === 1) {
          const target = pls[0];
          await fetch(`${embyConfig.host}/Playlists/${target.Id}/Items?ids=${encodeURIComponent(item.Id)}&api_key=${embyConfig.token}`, { method: 'POST' });
          try { localStorage.setItem('walkman_last_playlist', String(target.Id)); } catch (e) {}
          showToast('Añadida a ' + target.Name);
          closeContextMenu();
          return;
        }
        // Mostrar selector de playlists
        showPlaylistSelect(pls, item);
        closeContextMenu();
        return;
      } catch (e) {
        showToast('Error al añadir a la lista');
        closeContextMenu();
      }
    }

    let _plSelItem = null;

    function showPlaylistSelect(playlists, item) {
      _plSelItem = item;
      const overlay = document.getElementById("playlist-select-overlay");
      const list = document.getElementById("playlist-select-list");
      const sub = document.getElementById("plsel-sub");
      if (sub && item) sub.textContent = item.Name || "";
      if (!list) return;
      list.innerHTML = "";
      playlists.forEach(function(p) {
        const opt = document.createElement("div");
        opt.className = "context-menu-option";
        opt.textContent = p.Name || "Sin nombre";
        opt.onclick = function() { addToSelectedPlaylist(p); };
        list.appendChild(opt);
      });
      if (overlay) {
        overlay.classList.add("open");
        setContextMenuAnchor(overlay, contextMenuAnchors.get(document.getElementById('context-menu-overlay')));
      }
    }

    async function addToSelectedPlaylist(playlist) {
      const item = _plSelItem;
      if (!item || !playlist) { closePlaylistSelectMenu(); return; }
      try {
        const st = embyConfig.serverType;
        if (st !== "plex") {
          const url = embyConfig.host + "/Playlists/" + playlist.Id + "/Items?ids=" + encodeURIComponent(item.Id) + "&api_key=" + embyConfig.token;
          await fetch(url, { method: "POST" });
        }
        try { localStorage.setItem("walkman_last_playlist", String(playlist.Id)); } catch (e) {}
        showToast("Añadida a " + (playlist.Name || ""));
      } catch (e) {
        showToast("Error al añadir a la lista");
      }
      closePlaylistSelectMenu();
    }

    function closePlaylistSelectMenu() {
      const overlay = document.getElementById("playlist-select-overlay");
      if (overlay) {
        overlay.classList.remove("open");
        setContextMenuAnchor(overlay, null);
      }
      _plSelItem = null;
    }
