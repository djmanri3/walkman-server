// Layout only. The normal category and track handlers own navigation and playback.
const librarySplit = (() => {
  const themes = new Set(['ericsony', 'modern', 'classic', 'z1', 'mediago'])
  const landscape = matchMedia('(orientation: landscape)')
  const body = document.body
  const view = document.getElementById('view-music')
  const left = document.getElementById('category-view')
  const right = document.getElementById('list-view')
  const mini = document.getElementById('z1-mini-player')
  const favorites = document.getElementById('fav-view')
  const cards = document.getElementById('home-grid').children
  const title = document.getElementById('selected-category-title')
  for (const card of cards) {
    if (card.tagName === 'BUTTON') continue
    card.addEventListener('keydown', event => {
      if (split && (event.key === 'Enter' || event.key === ' ')) {
        event.preventDefault()
        card.click()
      }
    })
  }
  let route, leftScroll = 0, split = false, previousTheme
  let previousDetail, wasWide = false

  function fits() {
    // Use the unscaled layout width, including any padding removed in split mode.
    return themes.has(body.dataset.theme) && landscape.matches && view.offsetWidth >= 900
  }

  // Only choose a default for an empty library landing page. Explicit navigation wins.
  function enter() {
    if (!fits() || navStack.length || (!embyConfig.libraryId && !localTracks.length)) return
    const id = musicLibraryRequestId
    queueMicrotask(() => {
      if (id === musicLibraryRequestId && fits() && !navStack.length) loadCategory('Songs')
    })
  }

  function update() {
    const pinned = homeGrid.sync()
    const active = view.classList.contains('active')
    if (!active && themes.has(body.dataset.theme)) { wasWide = false; return }
    const themeChanged = previousTheme !== body.dataset.theme
    previousTheme = body.dataset.theme
    const entry = navStack.at(-1)
    const list = right.style.display !== 'none'
    const favMenu = !list && entry?.type === 'favmenu'
    const changed = route !== entry
    const wide = active && fits()
    if (wide && !wasWide && !list && !favMenu) enter()
    wasWide = wide
    route = entry
    const next = wide && (list || favMenu)
    if (!next && !split) return
    const resized = split !== next
    const pane = favMenu ? favorites : right
    const scroll = resized && !changed ? (split ? pane : view).scrollTop : 0
    if (split && !next) leftScroll = left.scrollTop
    split = next
    body.classList.toggle('music-split-open', split)
    // Keep the original favorites submenu and its callbacks in the right pane.
    if (split && favMenu && favorites.parentElement === left) left.after(favorites)
    else if ((!split || !favMenu) && favorites.parentElement !== left) left.append(favorites)
    const category = navStack[0]?.type === 'favmenu' ? 'favorites' :
      (navStack[0]?.category || currentCategory || '').toLowerCase()
    for (const card of cards) {
      const match = split && (pinned ? card === pinned : !card.dataset.shortcut && (card.dataset.category || 'sensme') === category)
      if (resized && card.tagName !== 'BUTTON') {
        if (split) {
          card.tabIndex = 0
          card.setAttribute('role', 'button')
        } else {
          card.removeAttribute('tabindex')
          card.removeAttribute('role')
        }
      }
      card.classList.toggle('music-split-active', match)
      if (match) card.setAttribute('aria-current', 'true')
      else card.removeAttribute('aria-current')
    }
    if (resized) {
      // Dock the existing controls outside the scrolling category grid.
      if (split) view.append(mini)
      else view.after(mini)
      updateZ1MiniPlayer()
      if (list || favMenu) (split ? pane : view).scrollTop = scroll
      if (split) left.scrollTop = leftScroll
    }
    if (!split) {
      right.style.removeProperty('--split-art')
      return
    }
    const detail = entry?.type === 'subitems' ? subItems : null
    if (changed || resized || themeChanged || previousDetail !== detail) {
      previousDetail = detail
      const card = [...cards].find(node => node.classList.contains('music-split-active'))
      const art = detail?.channelArt || (detail?.item && getEmbyImageUrl(detail.item, 320))
      const background = art ? 'url(' + JSON.stringify(art) + ')' :
        card ? getComputedStyle(card).backgroundImage : 'none'
      right.style.setProperty('--split-art', background)
      title.dataset.library = t('myMusic')
      if (changed) {
        pane.scrollTop = 0
        if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
          pane.animate([{opacity: .6, transform: 'translateX(6px)'}, {opacity: 1, transform: 'none'}], {duration: 180, easing: 'ease-out'})
        }
      }
    }
  }

  let pending = 0
  function schedule() {
    if (!pending) pending = requestAnimationFrame(() => { pending = 0; update() })
  }
  new ResizeObserver(schedule).observe(view, {box: 'border-box'})
  landscape.addEventListener('change', schedule)
  return { update, get enabled() { return split } }
})()
