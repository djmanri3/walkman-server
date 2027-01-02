// The same tiles serve the single-pane library and the split sidebar.
const homeGrid = (() => {
  const grid = document.getElementById('home-grid')
  const sensme = document.getElementById('sensme-home')
  const originals = [...grid.children]
  const pin = document.getElementById('home-pin')
  const themes = new Set(['ericsony', 'modern', 'classic', 'z1'])
  const kinds = {
    MusicAlbum: 'M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20 M12 7a5 5 0 1 0 0 10 5 5 0 1 0 0-10 M12 10a2 2 0 1 0 0 4 2 2 0 1 0 0-4',
    MusicArtist: 'M12 3a4 4 0 1 0 0 8 4 4 0 1 0 0-8 M3 21v-2c0-8 18-8 18 0v2Z',
    Folder: 'M2 5h8l2 2h10v13H2Z',
    Playlist: 'M3 5h18v2H3zM3 10h12v2H3zM3 15h18v2H3z'
  }
  const enabled = () => themes.has(document.body.dataset.theme)
  const keyOf = item => item.Type + ':' + item.Id
  const tileKey = tile => tile.dataset.shortcut || tile.dataset.category || 'sensme'
  let storageKey = null, lastTheme, shortcuts = [], selected, gesture, frame, suppress = false, toolMode = null, hiddenSet = new Set()

  function save() {
    saveLS(storageKey, { order: [...grid.children].map(tileKey), shortcuts, hidden: [...hiddenSet] })
  }

  function paintArtwork(tile, item) {
    if (item.Type === 'Folder') return
    const source = { ...item }
    const local = embyConfig.serverType === 'local'
    if (local) {
      // Blob URLs belong to the current import. The first track may lack art.
      // A playlist borrows the cover it already has, or the first track's art.
      const playlist = item.Type === 'Playlist'
        ? localTracks.find(entry => entry.Type === 'Playlist' && entry.Id === item.Id) : null
      const track = playlist
        ? localTracks.find(song => playlist.PlaylistIds?.includes(song.Id) && song.coverUrl &&
            song.coverUrl !== defaultPlaceholder && song.coverUrl !== thumbnailPlaceholder)
        : localTracks.find(song => song.coverUrl && song.coverUrl !== defaultPlaceholder &&
            song.coverUrl !== thumbnailPlaceholder && (item.Type === 'MusicAlbum'
              ? (song.Album || 'Desconocido') === item.Name
              : song.Artists?.includes(item.Name) || song.AlbumArtist === item.Name))
      source.coverUrl = playlist?.coverUrl || track?.coverUrl
    } else if (embyConfig.serverType === 'plex' && !source._plexThumb && /^\d+$/.test(item.Id)) {
      source._plexThumb = '/library/metadata/' + item.Id + '/thumb'
    }
    const image = new Image()
    image.alt = ''
    image.draggable = false
    setArtworkImage(image, getEmbyImageUrl(source, 192))
    // Local artist artwork is an album cover until the library finds a portrait.
    applyArtistImageFallback(image, local && item.Type === 'MusicArtist' ? item : source)
    tile.querySelector('img')?.remove()
    tile.prepend(image)
  }

  function refreshLocal() {
    if (!enabled() || embyConfig.serverType !== 'local') return
    for (const tile of grid.querySelectorAll('.home-shortcut')) {
      const item = shortcuts.find(entry => keyOf(entry) === tile.dataset.shortcut)
      if (item) paintArtwork(tile, item)
    }
  }

  // Upgrade shortcuts saved before the physical album artwork ID was retained.
  async function restoreAlbumArt() {
    if (!['emby','jellyfin'].includes(embyConfig.serverType)) return
    const pending = shortcuts.filter(item => item.Type === 'MusicAlbum' && !item.AlbumId)
      .map(item => ({ ...item }))
    if (!pending.length) return
    const library = storageKey
    await resolveAlbumCoverIds(pending, false)
    if (library !== storageKey) return
    let changed = false
    for (const item of pending) {
      const entry = shortcuts.find(saved => keyOf(saved) === keyOf(item))
      if (!item.AlbumId || !entry || entry.AlbumId) continue
      entry.AlbumId = item.AlbumId
      const tile = [...grid.children].find(node => node.dataset.shortcut === keyOf(item))
      if (tile) paintArtwork(tile, entry)
      changed = true
    }
    if (changed) save()
  }

  function makeTile(item) {
    const tile = document.createElement('button')
    tile.type = 'button'
    tile.className = 'grid-card home-shortcut'
    tile.dataset.shortcut = keyOf(item)
    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    icon.classList.add('shortcut-icon')
    icon.setAttribute('viewBox', '0 0 24 24')
    icon.setAttribute('aria-hidden', 'true')
    const path = document.createElementNS(icon.namespaceURI, 'path')
    path.setAttribute('d', kinds[item.Type])
    icon.append(path)
    const label = document.createElement('span')
    label.className = 'grid-card-content grid-card-title'
    label.textContent = tile.title = item.Name
    tile.append(icon, label)
    paintArtwork(tile, item)
    tile.onclick = () => {
      if (item.Type === 'Folder') return loadFolderView(item.Id, false)
      navStack = [{type:'category', category:item.Type === 'MusicAlbum' ? 'Albums' : item.Type === 'Playlist' ? 'Playlists' : 'Artists'}]
      loadSubItems(item.Id, item.Name, item.Type, { ...item, coverUrl:tile.querySelector('img')?.src })
    }
    return tile
  }

  function sync() {
    const key = enabled() ? 'walkman_home_grid:' + musicLibrarySource() : null
    if (storageKey !== key || lastTheme !== document.body.dataset.theme) {
      lastTheme = document.body.dataset.theme
      sensme.classList.toggle('grid-card', ['classic', 'modern', 'ericsony'].includes(lastTheme))
      cancel()
      storageKey = key
      let data
      try { data = key && JSON.parse(loadLS(key)) } catch {}
      // Hidden tiles keep their DOM node and data; only the layout drops them.
      hiddenSet = new Set(Array.isArray(data?.hidden) ? data.hidden : [])
      // Z1 uses negative CSS order for its first three categories. Start with
      // the theme's visual order, then let DOM order drive dragging and focus.
      grid.classList.remove('customizable')
      const defaults = key ? [...originals].sort((a,b) =>
        Number(getComputedStyle(a).order) - Number(getComputedStyle(b).order)) : originals
      const tiles = new Map(defaults.map(tile => [tileKey(tile), tile]))
      shortcuts = []
      for (const item of Array.isArray(data?.shortcuts) ? data.shortcuts : []) {
        if (!item || !Object.hasOwn(kinds, item.Type) || !item.Id || !item.Name || tiles.has(keyOf(item))) continue
        shortcuts.push(item)
        tiles.set(keyOf(item), makeTile(item))
      }
      const order = Array.isArray(data?.order) ? data.order : []
      grid.replaceChildren(...[...new Set([...order, ...tiles.keys()])].map(id => tiles.get(id)).filter(Boolean))
      for (const tile of grid.children) tile.classList.toggle('home-hidden', hiddenSet.has(tileKey(tile)))
      grid.classList.toggle('customizable', !!key)
      restoreAlbumArt()
    }
    selected = navStack.at(-1)?.shortcut
    pin.hidden = !key || !selected
    if (!pin.hidden) {
      const pinned = shortcuts.some(item => keyOf(item) === keyOf(selected))
      pin.setAttribute('aria-pressed', String(pinned))
      pin.title = t(pinned ? 'removeShortcut' : 'addShortcut')
      pin.setAttribute('aria-label', pin.title)
    }
    return selected && [...grid.children].find(tile => tile.dataset.shortcut === keyOf(selected))
  }

  function toggle(item) {
    if (!enabled() || !item) return
    sync()
    const key = keyOf(item)
    const existing = [...grid.children].find(tile => tile.dataset.shortcut === key)
    if (existing) {
      existing.remove()
      shortcuts = shortcuts.filter(entry => keyOf(entry) !== key)
    } else {
      // Keep only identifiers and display metadata, never tokens or blob URLs.
      const entry = { Type:item.Type, Id:item.Id, Name:item.Name }
      if (item.Type === 'MusicAlbum' && item.AlbumId && item.AlbumId !== item.Id) entry.AlbumId = item.AlbumId
      if (item.Type === 'MusicArtist' && hasServerImage(item)) entry.PrimaryImageTag = true
      const thumb = item._plexThumb || item._plexGrandparentThumb
      if (thumb?.startsWith('/library/')) entry._plexThumb = thumb.split('?')[0]
      shortcuts.push(entry)
      grid.append(makeTile(entry))
      restoreAlbumArt()
    }
    save()
    librarySplit.update()
    showToast(t(existing ? 'shortcutRemoved' : 'shortcutAdded'))
  }
  pin.onclick = () => toggle(selected)

  function context(item) {
    const option = document.getElementById('ctx-shortcut')
    const visible = enabled() && (isArtistItem(item) || isAlbumItem(item) || isPlaylistItem(item))
    option.style.display = visible ? 'flex' : 'none'
    if (!visible) return
    sync()
    const pinned = shortcuts.some(entry => keyOf(entry) === keyOf(item))
    option.firstElementChild.textContent = pinned ? 'remove_circle_outline' : 'add_circle_outline'
    option.lastElementChild.textContent = t(pinned ? 'removeShortcut' : 'addShortcut')
    option.onclick = () => { closeContextMenu(); toggle(item) }
  }

  // Corner tools anchored to the featured artwork: a trash to drop tiles onto
  // while dragging, a gear to re-enable hidden items after a plain long press.
  const tool = document.createElement('button')
  tool.type = 'button'
  tool.id = 'home-grid-tool'
  tool.tabIndex = -1
  tool.setAttribute('aria-hidden', 'true')
  for (const [name, icon] of [['trash','delete'],['gear','settings']]) {
    const span = document.createElement('span')
    span.className = 'material-icons icon-' + name
    span.setAttribute('aria-hidden', 'true')
    span.textContent = icon
    tool.append(span)
  }
  document.getElementById('home-featured')?.append(tool)
  tool.onclick = () => { if (toolMode === 'gear') { hideTool(); openMenu() } }
  const overTool = (x, y) => {
    const rect = tool.getBoundingClientRect()
    return toolMode === 'trash' && tool.classList.contains('show') &&
      x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom
  }
  function showTool(mode) {
    toolMode = mode
    tool.classList.toggle('mode-trash', mode === 'trash')
    tool.classList.toggle('mode-gear', mode === 'gear')
    tool.classList.add('show')
    const gear = mode === 'gear'
    tool.setAttribute('aria-hidden', gear ? 'false' : 'true')
    tool.tabIndex = gear ? 0 : -1
    if (gear) { const label = t('hiddenItems'); tool.title = label; tool.setAttribute('aria-label', label) }
    else { tool.removeAttribute('title'); tool.removeAttribute('aria-label') }
  }
  function hideTool() {
    toolMode = null
    tool.classList.remove('show', 'mode-trash', 'mode-gear', 'armed')
    tool.setAttribute('aria-hidden', 'true')
    tool.tabIndex = -1
    tool.removeAttribute('title')
    tool.removeAttribute('aria-label')
  }
  const ICONS = { songs:'music_note', albums:'album', artists:'person', playlists:'queue_music',
    folders:'folder', favorites:'star', sensme:'graphic_eq', MusicAlbum:'album', MusicArtist:'person', Folder:'folder', Playlist:'queue_music' }
  const labelFor = tile => tile.querySelector('.grid-card-title')?.textContent ||
    tile.firstChild?.textContent?.trim() || tile.textContent.trim() || tileKey(tile)
  const iconFor = tile => ICONS[tileKey(tile)] || ICONS[tileKey(tile).split(':')[0]] || 'album'
  function hideTile(tile) {
    hiddenSet.add(tileKey(tile))
    tile.classList.add('home-hidden')
    save()
    librarySplit.update()
    showToast(t('itemHidden'))
  }
  // A shortcut is only a link: dropping it on the trash deletes the tile and
  // its saved entry from the grid, never the files or folders it points to.
  function removeShortcutTile(tile) {
    const key = tile.dataset.shortcut
    tile.remove()
    shortcuts = shortcuts.filter(entry => keyOf(entry) !== key)
    save()
    librarySplit.update()
    showToast(t('shortcutRemoved'))
  }
  function restoreTile(key) {
    hiddenSet.delete(key)
    const tile = [...grid.children].find(node => tileKey(node) === key)
    if (tile) tile.classList.remove('home-hidden')
    save()
    librarySplit.update()
    showToast(t('itemRestored'))
    closeMenu()
  }
  const menu = document.createElement('div')
  menu.id = 'home-grid-menu'
  menu.className = 'home-grid-menu'
  menu.setAttribute('aria-label', t('hiddenItems'))
  const menuTitle = document.createElement('div')
  menuTitle.className = 'home-grid-menu-title'
  const menuList = document.createElement('div')
  menuList.className = 'home-grid-menu-list'
  menu.append(menuTitle, menuList)
  document.body.append(menu)
  menu.addEventListener('keydown', event => { if (event.key === 'Escape') closeMenu() })
  // A press anywhere else closes the menu before the new gesture starts.
  document.addEventListener('pointerdown', event => {
    if (menu.classList.contains('open') && !menu.contains(event.target)) closeMenu()
  }, true)
  function openMenu() {
    const hidden = [...grid.children].filter(tile => hiddenSet.has(tileKey(tile)))
    menuTitle.textContent = t('hiddenItems')
    menuList.textContent = ''
    if (!hidden.length) {
      const empty = document.createElement('p')
      empty.className = 'home-grid-menu-empty'
      empty.textContent = t('allVisible')
      menuList.append(empty)
    }
    for (const tile of hidden) {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'home-grid-menu-item'
      const icon = document.createElement('span')
      icon.className = 'material-icons'
      icon.setAttribute('aria-hidden', 'true')
      icon.textContent = iconFor(tile)
      const label = document.createElement('span')
      label.textContent = labelFor(tile)
      button.append(icon, label)
      button.onclick = () => restoreTile(tileKey(tile))
      menuList.append(button)
    }
    const rect = tool.getBoundingClientRect()
    menu.style.right = Math.max(8, window.innerWidth - rect.right) + 'px'
    menu.style.bottom = Math.max(8, window.innerHeight - rect.top + 10) + 'px'
    menu.classList.add('open')
  }
  function closeMenu() { menu.classList.remove('open') }

  function cancelGesture() {
    if (!gesture) return
    clearTimeout(gesture.timer)
    cancelAnimationFrame(frame)
    gesture.tile.classList.remove('moving')
    gesture.target?.classList.remove('drop-target')
    gesture.preview?.remove()
    gesture = null
  }

  function cancel() {
    cancelGesture()
    hideTool()
    closeMenu()
  }

  function targetAt(x, y) {
    const tile = document.elementFromPoint(x, y)?.closest('#home-grid > *')
    return tile?.parentElement === grid ? tile : null
  }

  function drag() {
    const g = gesture
    const {x, y, preview, scroller} = g
    preview.style.transform = 'translate3d(' + (x-g.dx) + 'px,' + (y-g.dy) + 'px,0)'
    const bounds = scroller.getBoundingClientRect()
    if (y < bounds.top + 32) scroller.scrollTop -= 8
    else if (y > bounds.bottom - 32) scroller.scrollTop += 8
    const target = targetAt(x, y)
    if (target !== g.target) {
      g.target?.classList.remove('drop-target')
      g.target = target
      if (target !== g.tile) target?.classList.add('drop-target')
    }
    frame = requestAnimationFrame(drag)
  }

  grid.addEventListener('pointerdown', event => {
    cancel()
    suppress = false
    const tile = targetAt(event.clientX, event.clientY)
    if (!enabled() || !tile || event.button !== 0 || !event.isPrimary) return
    const g = gesture = { tile, id:event.pointerId, x:event.clientX, y:event.clientY,
      ox:event.clientX, oy:event.clientY, moved:false }
    g.timer = setTimeout(() => {
      suppress = true
      if (!tile.isConnected) return cancel()
      tile.setPointerCapture(g.id)
      const rect = tile.getBoundingClientRect()
      g.dx = g.x - rect.left
      g.dy = g.y - rect.top
      g.scroller = document.getElementById(librarySplit.enabled ? 'category-view' : 'view-music')
      const preview = g.preview = document.createElement('div')
      preview.className = 'home-drag-preview'
      preview.textContent = labelFor(tile)
      const cover = tile.querySelector('img')?.currentSrc
      Object.assign(preview.style, {width:rect.width+'px',height:rect.height+'px',
        backgroundImage:cover ? 'url(' + JSON.stringify(cover) + ')' : getComputedStyle(tile).backgroundImage})
      document.body.append(preview)
      tile.classList.add('moving')
      // A hold starts as the gear; the first real movement turns it into trash.
      showTool('gear')
      drag()
    }, 420)
  })
  // Let ordinary vertical swipes scroll until the long press actually starts.
  grid.addEventListener('touchmove', event => {
    if (gesture?.preview && event.cancelable) event.preventDefault()
  }, {passive:false})
  window.addEventListener('pointermove', event => {
    const g = gesture
    if (!g || event.pointerId !== g.id) return
    if (!g.preview) {
      if (Math.hypot(event.clientX-g.x, event.clientY-g.y) > 9) cancel()
      return
    }
    if (!g.moved && Math.hypot(event.clientX-g.ox, event.clientY-g.oy) > 9) {
      g.moved = true
      showTool('trash')
    }
    g.x = event.clientX
    g.y = event.clientY
    if (toolMode === 'trash') tool.classList.toggle('armed', overTool(event.clientX, event.clientY))
  })
  function move(tile, target) {
    if (!target || target === tile) return
    if (tile.compareDocumentPosition(target) & Node.DOCUMENT_POSITION_FOLLOWING) target.after(tile)
    else target.before(tile)
    save()
  }
  window.addEventListener('pointerup', event => {
    if (!gesture || event.pointerId !== gesture.id) return
    const {tile, preview, moved} = gesture
    const drop = toolMode === 'trash' && overTool(event.clientX, event.clientY)
    cancelGesture()
    if (!preview) return
    // A hold that never moved keeps the gear visible so items can be re-enabled.
    if (!moved) return showTool('gear')
    // Shortcuts are removed outright; category tiles are only hidden.
    if (drop) { if (tile.dataset.shortcut) removeShortcutTile(tile); else hideTile(tile); hideTool(); return }
    move(tile, targetAt(event.clientX, event.clientY))
    hideTool()
  })
  window.addEventListener('pointercancel', cancel)
  window.addEventListener('blur', cancel)
  grid.addEventListener('contextmenu', event => { if (enabled()) event.preventDefault() })
  grid.addEventListener('click', event => {
    if (suppress && event.detail) { event.stopImmediatePropagation(); event.preventDefault(); suppress = false }
  }, true)
  grid.addEventListener('keydown', event => {
    const tile = event.target.closest('#home-grid > *')
    if (!enabled() || !tile) return
    if (event.key === 'Escape') cancel()
    if (event.key === 'Delete' && tile.dataset.shortcut) toggle(shortcuts.find(item => keyOf(item) === tile.dataset.shortcut))
    if (event.altKey && ['ArrowLeft','ArrowRight'].includes(event.key)) {
      event.preventDefault()
      move(tile, event.key === 'ArrowLeft' ? tile.previousElementSibling : tile.nextElementSibling)
      tile.focus()
    }
  })
  return {sync, context, refreshLocal}
})()
