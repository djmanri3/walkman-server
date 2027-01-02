// Adapted from walkman-z1-web/channels.js. Classification runs only on request.
const SensMe = (() => {
  const maxBytes = 100 * 1024 * 1024
  // Clasificación local, sin consultar servicios externos.
  const channels = {
    energetic: 'Energética',
    relax: 'Relajante',
    upbeat: 'Alegre',
    mellow: 'Suave',
    lounge: 'Lounge',
    emotional: 'Emocional',
    dance: 'Bailable',
    extreme: 'Extremo',
  }
  function timeChannel() {
    const hour = new Date().getHours()
    if (hour < 5) return ['midnight', ['mellow', 'relax']]
    if (hour < 11) return ['morning', ['upbeat', 'energetic']]
    if (hour < 17) return ['daytime', ['dance', 'upbeat']]
    if (hour < 21) return ['evening', ['lounge', 'emotional']]
    return ['night', ['lounge', 'mellow', 'relax']]
  }
  async function classify(file) {
    // Limitar la memoria de decodificación de grabaciones largas.
    if (file.size > maxBytes) return []
    const ctx = new OfflineAudioContext(1, 1, 12000)
    const buffer = await ctx.decodeAudioData(await file.arrayBuffer())
    const data = buffer.getChannelData(0)
    const frames = []
    let energy = 0,
      highs = 0,
      samples = 0
    for (let i = 1; i + 600 <= data.length; i += 600) {
      let power = 0,
        diff = 0
      for (let j = i; j < i + 600; j++) {
        power += data[j] ** 2
        diff += (data[j] - data[j - 1]) ** 2
      }
      frames.push(Math.sqrt(power / 600))
      energy += power
      highs += diff
      samples += 600
    }
    if (!samples || energy < samples * 1e-8) return []
    const rms = Math.sqrt(energy / samples),
      bright = highs / energy
    let attacks = 0,
      soft = 0
    for (let i = 1; i < frames.length; i++) {
      if (frames[i] - frames[i - 1] > rms * 0.42) attacks++
      if (frames[i] < rms * 0.55) soft++
    }
    const rate = (attacks * 20) / frames.length
    return [
      rms > 0.16 || rate > 2.6 ? 'energetic' : 'relax',
      bright > 0.09 ? 'upbeat' : 'mellow',
      soft / frames.length > 0.25 ? 'emotional' : 'lounge',
      ...(rate > 1.25 ? ['dance'] : []),
      ...(bright > 0.16 && rms > 0.14 ? ['extreme'] : []),
    ]
  }

  const messages = {
    es: {
      analyze: 'Analizar música en este dispositivo', remote: 'Se descargará cada pista pendiente del servidor para analizarla aquí. Puede consumir muchos datos.',
      stop: 'Detener', close: 'Cerrar', loading: 'Cargando biblioteca…', pending: 'Pendientes', skipped: 'Sin clasificar', error: 'No se pudo cargar la biblioteca.', retry: 'Reintentar',
      names: { ...channels, midnight: 'Medianoche', morning: 'Matutino', daytime: 'Día', evening: 'Tarde', night: 'Nocturno' }
    },
    en: {
      analyze: 'Analyze music on this device', remote: 'Each pending track will be downloaded from your server for local analysis. This may use a lot of data.',
      stop: 'Stop', close: 'Close', loading: 'Loading library…', pending: 'Pending', skipped: 'Unclassified', error: 'Could not load the library.', retry: 'Retry',
      names: { energetic: 'Energetic', relax: 'Relaxing', upbeat: 'Upbeat', mellow: 'Mellow', lounge: 'Lounge', emotional: 'Emotional', dance: 'Dance', extreme: 'Extreme', midnight: 'Midnight', morning: 'Morning', daytime: 'Daytime', evening: 'Evening', night: 'Night' }
    },
    fr: {
      analyze: 'Analyser la musique sur cet appareil', remote: 'Chaque piste en attente sera téléchargée depuis le serveur. Cela peut consommer beaucoup de données.',
      stop: 'Arrêter', close: 'Fermer', loading: 'Chargement…', pending: 'En attente', skipped: 'Non classées', error: 'Bibliothèque indisponible.', retry: 'Réessayer',
      names: { energetic: 'Énergique', relax: 'Relaxante', upbeat: 'Joyeuse', mellow: 'Douce', lounge: 'Lounge', emotional: 'Émouvante', dance: 'Dansante', extreme: 'Extrême', midnight: 'Minuit', morning: 'Matin', daytime: 'Journée', evening: 'Soirée', night: 'Nuit' }
    },
    de: {
      analyze: 'Musik auf diesem Gerät analysieren', remote: 'Ausstehende Titel werden zur Analyse vom Server geladen. Hoher Datenverbrauch möglich.',
      stop: 'Anhalten', close: 'Schließen', loading: 'Bibliothek wird geladen…', pending: 'Ausstehend', skipped: 'Nicht klassifiziert', error: 'Bibliothek nicht verfügbar.', retry: 'Erneut versuchen',
      names: { energetic: 'Energiegeladen', relax: 'Entspannend', upbeat: 'Fröhlich', mellow: 'Sanft', lounge: 'Lounge', emotional: 'Emotional', dance: 'Tanzbar', extreme: 'Extrem', midnight: 'Mitternacht', morning: 'Morgen', daytime: 'Tag', evening: 'Abend', night: 'Nacht' }
    },
    it: {
      analyze: 'Analizza musica su questo dispositivo', remote: 'I brani in attesa verranno scaricati dal server. Il consumo di dati può essere elevato.',
      stop: 'Interrompi', close: 'Chiudi', loading: 'Caricamento…', pending: 'In attesa', skipped: 'Non classificati', error: 'Libreria non disponibile.', retry: 'Riprova',
      names: { energetic: 'Energica', relax: 'Rilassante', upbeat: 'Allegra', mellow: 'Dolce', lounge: 'Lounge', emotional: 'Emozionale', dance: 'Ballabile', extreme: 'Estrema', midnight: 'Mezzanotte', morning: 'Mattina', daytime: 'Giorno', evening: 'Sera', night: 'Notte' }
    },
    pt: {
      analyze: 'Analisar música neste dispositivo', remote: 'Cada faixa pendente será transferida do servidor. O consumo de dados pode ser elevado.',
      stop: 'Parar', close: 'Fechar', loading: 'A carregar…', pending: 'Pendentes', skipped: 'Sem classificação', error: 'Biblioteca indisponível.', retry: 'Tentar novamente',
      names: { energetic: 'Energética', relax: 'Relaxante', upbeat: 'Alegre', mellow: 'Suave', lounge: 'Lounge', emotional: 'Emocional', dance: 'Dançante', extreme: 'Extremo', midnight: 'Meia-noite', morning: 'Manhã', daytime: 'Dia', evening: 'Tarde', night: 'Noite' }
    }
  }

  // Persist channel labels only. Object URLs, generated local IDs and tokens
  // are not stable identifiers across sessions.
  function cacheKey(track) {
    return track._file
      ? ['local', track.Path, track._file.size, track._file.lastModified]
      : [categoryCountsSource(), String(track.Id), track.Etag || track._plexPartId || track.DateCreated || track.CreateDate || '']
  }

  function result(request) {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
  }

  // The Pages build sets this flag even when published on a custom domain.
  const clientStorage = window.WALKMAN_CONFIG?.sensmeStorage === 'client' || location.hostname.endsWith('.github.io')

  async function serverCache(payload) {
    const response = await fetch('./api/sensme', {
      method: 'POST', cache: 'no-store', mode: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload), signal: AbortSignal.timeout(15000)
    })
    if (!response.ok) throw new Error('SensMe HTTP ' + response.status)
    return response.json()
  }

  async function openCache() {
    // On server deployments only open a pre-existing database for migration.
    if (!clientStorage) {
      const databases = await indexedDB.databases?.()
      if (!databases?.some(db => db.name === 'walkman-sensme')) return
    }
    const request = indexedDB.open('walkman-sensme', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('channels')
    const db = await result(request)
    db.onversionchange = () => db.close()
    return db
  }

  async function restore(session) {
    let db
    try {
      db = await openCache()
    } catch { /* IndexedDB may be disabled in private browsing. */ }
    if (session !== active) return db?.close()
    if (clientStorage) session.db = db
    try {
      for (let i = 0; i < session.rows.length && active === session; i += 250) {
        const batch = session.rows.slice(i, i + 250)
        if (!clientStorage) {
          // Keep file paths and media server identifiers out of the API.
          for (const row of batch) row.id = sha256(JSON.stringify(row.key))
          const saved = await serverCache({ keys: batch.map(row => row.id) })
          for (const row of batch) row.tags = saved[row.id]
        }
        if (!db) continue
        const store = db.transaction('channels').objectStore('channels')
        const entries = {}
        await Promise.all(batch.filter(row => !row.tags).map(async row => {
          row.tags = await result(store.get(row.key))
          if (!clientStorage && row.tags) entries[row.id] = row.tags
        }))
        if (Object.keys(entries).length) await serverCache({ entries })
      }
    } finally {
      if (!clientStorage) db?.close()
    }
  }

  async function save(session, row, tags) {
    if (!clientStorage) return serverCache({ entries: { [row.id]: tags } })
    try {
      const store = session.db?.transaction('channels', 'readwrite').objectStore('channels')
      if (store) await result(store.put(tags, row.key))
    } catch { /* Keep in-memory results if browser storage is full. */ }
  }

  async function audioFile(track, signal) {
    if (track._file) return track._file
    if (track.MediaSources?.[0]?.Size > maxBytes) return null
    const response = await fetch(trackStreamUrl(track), { signal, cache: 'no-store' })
    if (!response.ok || Number(response.headers.get('content-length')) > maxBytes) {
      await response.body?.cancel()
      if (!response.ok) throw new Error('Audio unavailable')
      return null
    }
    const reader = response.body.getReader()
    const chunks = []
    let size = 0
    while (true) {
      const { done, value } = await reader.read()
      if (done) return new Blob(chunks)
      size += value.byteLength
      if (size > maxBytes) {
        await reader.cancel()
        return null
      }
      chunks.push(value)
    }
  }

  const list = document.getElementById('items-container')
  const view = document.getElementById('view-music')
  const title = document.getElementById('selected-category-title')
  let active
  let labels
  const start = document.createElement('button')
  start.type = 'button'
  start.id = 'sm-start'
  start.className = 'list-item folder-row'
  start.innerHTML = `
    <span class="material-icons folder-icon" aria-hidden="true">graphic_eq</span>
    <span class="list-item-info">
      <span class="list-item-title"></span>
      <span class="list-item-sub" id="sm-status" role="status"></span>
      <progress id="sm-progress" hidden></progress>
    </span>`
  const actionLabel = start.querySelector('.list-item-title')
  const status = start.querySelector('#sm-status')
  const progress = start.querySelector('progress')
  // Floating monitor: keeps showing live progress while the channels view is closed.
  const monitor = document.createElement('div')
  monitor.id = 'sensme-monitor'
  monitor.hidden = true
  monitor.innerHTML = `
    <span class="sm-monitor-title">SensMe™</span>
    <progress id="sm-monitor-progress"></progress>
    <span class="sm-monitor-status" id="sm-monitor-status" role="status"></span>
    <button type="button" class="sm-monitor-stop" id="sm-monitor-stop"></button>`
  document.body.append(monitor)
  const monitorProgress = monitor.querySelector('progress')
  const monitorStatus = monitor.querySelector('#sm-monitor-status')
  const monitorStop = monitor.querySelector('#sm-monitor-stop')
  monitorStop.onclick = () => active?.controller?.abort()

  let monitorTimer = 0
  function inSensMeView() {
    return currentCategory === 'SensMe' && view.classList.contains('active')
  }
  function syncMonitor(session) {
    const running = session?.controller
    // The channels view shows its own progress, so the popup only appears elsewhere.
    monitor.hidden = !running || inSensMeView()
    if (!running) { clearInterval(monitorTimer); monitorTimer = 0; return }
    if (!monitorTimer) monitorTimer = setInterval(() => syncMonitor(active), 400)
    monitorProgress.max = session.total
    monitorProgress.value = session.done
    monitorStatus.textContent = session.done + ' / ' + session.total + ' · ' + session.current
    monitorStop.textContent = labels.stop
  }

  // The SensMe view can be left while analysis keeps running in the background.
  function attached(session) {
    return session === active && currentCategory === 'SensMe'
  }
  function paintProgress(session) {
    syncMonitor(session)
    if (!attached(session)) return
    progress.value = session.done
    status.textContent = session.done + ' / ' + session.total + ' · ' + session.current
  }

  function showTracks(key, tracks) {
    active.scroll = view.scrollTop
    beginMusicLibraryRequest('sensme:' + key)
    navStack.push({ type: 'subitems', category: 'SensMe', key })
    title.textContent = labels.names[key]
    subItems = { title: title.textContent, kind: 'SensMe', tracks, ordenable: false,
      channelArt: 'images/sensme/music_sensme_' + key + '.png' }
    view.scrollTop = 0
    renderTrackList(tracks)
  }

  function back() {
    if (!active || active.source !== libraryMediaSource()) return open()
    const { key } = navStack.pop()
    beginMusicLibraryRequest('sensme:channels')
    subItems = null
    showChannels()
    view.scrollTop = active.scroll
    const row = list.querySelector('[data-channel="' + key + '"]')
    if (!row) return
    if (document.body.dataset.theme === 'ps3') {
      queueMicrotask(() => { if (row.isConnected) selectPS3Row(row, true) })
    } else row.focus({ preventScroll: true })
  }

  function setChannelState(busy) {
    for (const row of list.querySelectorAll('[data-channel]')) {
      row.setAttribute('aria-disabled', String(busy || row.dataset.empty === 'true'))
    }
  }

  function showChannels() {
    const { rows, remote, controller } = active
    const pending = rows.filter(row => !row.tags).length
    const skipped = rows.filter(row => row.tags?.length === 0 || row.failed).length
    title.textContent = 'SensMe™'
    const fragment = document.createDocumentFragment()
    if (controller) {
      // Re-entering while a background analysis runs shows its live progress.
      progress.hidden = false
      progress.max = active.total
      progress.value = active.done
      status.textContent = active.done + ' / ' + active.total + ' · ' + active.current
      actionLabel.textContent = labels.stop
      start.onclick = () => controller.abort()
      fragment.append(start)
      setChannelState(true)
    } else {
      progress.hidden = true
      if (pending) {
        status.textContent = [labels.pending + ': ' + pending, skipped && labels.skipped + ': ' + skipped,
          remote && labels.remote].filter(Boolean).join(' · ')
        actionLabel.textContent = labels.analyze
        start.onclick = analyze
        fragment.append(start)
        setChannelState(false)
      } else {
        const summary = document.createElement('div')
        summary.id = 'sm-status'
        summary.className = 'sm-summary'
        summary.textContent = [musicTrackCount(rows.length), skipped && labels.skipped + ': ' + skipped].filter(Boolean).join(' · ')
        fragment.append(summary)
        setChannelState(false)
      }
    }
    const [time, keys] = timeChannel()
    for (const key of [time, ...Object.keys(channels)]) {
      const selection = key === time ? keys : [key]
      const tracks = rows.filter(row => row.tags?.some(tag => selection.includes(tag))).map(row => row.track)
      const row = document.createElement('button')
      row.type = 'button'
      row.className = 'list-item folder-row'
      row.dataset.channel = key
      row.dataset.empty = String(!tracks.length)
      row.onclick = () => {
        if (tracks.length && !active.controller) showTracks(key, tracks)
      }
      const img = document.createElement('img')
      img.src = 'images/sensme/music_sensme_' + key + '.png'
      img.alt = ''
      const info = document.createElement('span')
      info.className = 'list-item-info'
      const name = document.createElement('span')
      name.className = 'list-item-title'
      name.textContent = labels.names[key]
      const count = document.createElement('span')
      count.className = 'list-item-sub'
      count.textContent = musicTrackCount(tracks.length)
      info.append(name, count)
      row.append(img, info)
      fragment.append(row)
    }
    list.replaceChildren(fragment)
    updateMusicLibraryChrome()
    restoreMusicLibraryScroll()
  }

  async function analyze() {
    const session = active
    const pending = session.rows.filter(row => !row.tags)
    const controller = new AbortController()
    session.controller = controller
    session.total = pending.length
    session.done = 0
    session.current = ''
    actionLabel.textContent = labels.stop
    progress.max = pending.length
    progress.value = 0
    progress.hidden = false
    setChannelState(true)
    for (const row of pending) {
      if (controller.signal.aborted || session.source !== libraryMediaSource()) break
      session.done++
      session.current = row.track.Name
      paintProgress(session)
      try {
        const file = await audioFile(row.track, controller.signal)
        const tags = file ? await classify(file) : []
        if (controller.signal.aborted) break
        try {
          await save(session, row, tags)
        } catch {
          // Stop downloading tracks while the server cannot save results.
          row.failed = true
          break
        }
        row.tags = tags
        row.failed = false
      } catch {
        if (controller.signal.aborted) break
        row.failed = true // Allow a retry after network or decoding errors.
      }
    }
    session.controller = null
    syncMonitor(session)
    if (attached(session)) showChannels()
  }

  async function open() {
    if (active?.ready && active.source === libraryMediaSource()) {
      // Re-entering keeps the session; a background analysis may still be running.
      beginMusicLibraryRequest('sensme:channels')
      currentCategory = 'SensMe'
      currentCategoryItems = subItems = null
      favoritesViewKind = ''
      navStack = [{ type: 'category', category: currentCategory }]
      document.getElementById('category-view').style.display = 'none'
      document.getElementById('list-view').style.display = 'block'
      showSortBar(false)
      title.textContent = 'SensMe™'
      view.scrollTop = 0
      showChannels()
      syncMonitor(active)
      updateMusicLibraryChrome()
      return
    }
    active?.controller?.abort()
    active?.db?.close()
    active = null
    beginMusicLibraryRequest('sensme:channels')
    const session = { source: libraryMediaSource(), remote: embyConfig.serverType !== 'local' }
    active = session
    labels = messages[currentLang] || messages.en
    currentCategory = 'SensMe'
    currentCategoryItems = subItems = null
    favoritesViewKind = ''
    navStack = [{ type: 'category', category: currentCategory }]
    document.getElementById('category-view').style.display = 'none'
    document.getElementById('list-view').style.display = 'block'
    showSortBar(false)
    title.textContent = 'SensMe™'
    list.textContent = labels.loading
    view.scrollTop = 0
    updateMusicLibraryChrome()
    try {
      const data = await fetchItems(SERVER_TYPES[embyConfig.serverType].Audio)
      if (session !== active || !attached(session)) return
      session.rows = data.Items.map(track => ({ track, key: cacheKey(track) }))
      await restore(session)
      session.ready = true
      if (attached(session)) showChannels()
    } catch {
      if (session !== active || !attached(session)) return
      session.db?.close()
      status.textContent = labels.error
      actionLabel.textContent = labels.retry
      progress.hidden = true
      start.onclick = open
      list.replaceChildren(start)
    }
  }

  return { open, back }
})()
