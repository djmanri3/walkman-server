# walkman-server
Small music player for Emby, Jellyfin, and Plex with the style of the Walkman app of Xpetia NXT series

# Access without install on presmise
You can access in this link: https://djmanri3.github.io/walkman-server/

## Recommended Web Browsers
### Windows
- Google Chrome
- Microsoft Edge
- Firefox
- Zen Browser
- Samsung Internet Browser
  
### Android
- Google Chrome
- Google Chrome (WebApp)
- Samsung Internet Browser
- Samsung Internet Browser (WebApp)

### MacOs
- Firefox
- Zen Browser
- Chrome
- Safari (only rewind and ast-forward)

### iOS and iPadOS (iPad and iPhone) [NO VIEW ALBUM ART]
- Safari (WebApp) (not show album art but gets next and previous buttons)
- Google Chrome (not button to next or previous song, only advance or rewind 30 seconds)
- Brave (not button to next/previous song, only advance or rewind 30 seconds)
- Firefox (not button to next/previous song, only advance or rewind 30 seconds)
- Opera Browser (not button to next/previous song, only advance or rewind 30 seconds)

# How to install on premise
- Do you need to install Docker and docker-compose
- Only download docker-compose.yaml file and exec in the same folder you donwload it
```
docker-compose up -d
```
- And acces to <ip server or locahost>:8081

The image runs Nginx plus a small Python service that resolves animated artwork on demand. Nginx serves the web app and proxies `/api/` to the Python process; no Node.js or external lookup service is required at runtime.

To build and run the current checkout (including changes not yet published to GHCR):

```sh
docker build -t walkman-server:local .
docker run -d --name walkman-server --restart unless-stopped -p 8081:80 -v walkman-data:/var/cache/walkman walkman-server:local
```

Open <http://localhost:8081>. The existing Compose file uses the artwork service once the updated image has been built and published.

# SensMe™

Open **My music → SensMe™** or **Settings → SensMe™**. In the Music theme, use the navigation drawer. In XMB, use Settings. Choose **Analyze music on this device**, then select a channel to play its tracks in order or shuffle them.

The classifier from `walkman-z1-web/channels.js` uses energy, brightness, dynamics and attacks in 50 ms windows at 12 kHz. A track can belong to several of the eight mood channels. A ninth channel combines moods according to local time. This is a heuristic and can differ from Sony’s classification.

Analysis is optional and runs in the browser, one track at a time. For Emby, Jellyfin and Plex it downloads each pending track from your server, so check your data connection first. Use Stop to interrupt analysis. Local folders must still be selected again after reload.

- **Self-hosted** installations use the Walkman Python service (`POST /api/sensme`). It saves hashed track identifiers and channel labels in SQLite. Devices using the same Walkman instance can reuse results for matching tracks. On first access, missing results are imported from older IndexedDB caches when the browser supports database discovery. The Compose volume `walkman-data` preserves results across container replacements. Clearing browser data leaves the server copy intact. The API is shared and has no separate login, so restrict access to trusted users.
- **GitHub Pages** builds use IndexedDB on each client, including on custom domains. Clearing the app cache removes those classifications.

Silent tracks and files over 100 MiB are skipped. Unsupported codecs, network errors and server restrictions can leave tracks pending for retry. The analyzer does not upload audio or save downloaded songs for offline playback.

# Features
- Mobile rendering budget: touch devices use one composited background wave, 20 fps PS3 scenes, up to 30 fps audio effects and visualizers, and capped canvas resolution. Audio-reactive effects stop while hidden or paused without interrupting background audio; decorative waves keep moving while playback is paused and stop when the app is hidden. Disconnected controllers do not poll.
- Native equaliser with 5 bands [not working on iPad and iPhone]
- Open Bass: an independently written bass effect using public DSP equations and runtime-calculated coefficients. Uses AudioWorklet on HTTPS/localhost and the same DSP in compatible mode over plain HTTP, with a final anti-clipping guard. [Design, validation and provenance](docs/open-bass.md). Audio effects remain disabled on iPad and iPhone.
- Add equaliser space (VPT) with 3 profiles [not working on iPad and iPhone]
- Add song visualizer
  - Anillos pulsantes
  - Barras de frecuencia
  - Onda estéreo
  - Ondas PS3
  - Cosmic Flow
  - Particulas del álbum
  - Bloques ritmicos
- Fix search
- Add buttons of playlist, repeat, repeat playlist and shuffle
- View in carousel mode
- Background colour adapts to album cover
- Add install on smartphone with web app
- Compatible with medIa widget browser 
- Add connection with Emby, Jellyfin, Plex AND LOCAL!!!
- FIX LIST ALBUM COVERS ON EMBY SERVERS!!!!!
- Add Side Show of albums on tab My Music (can be disable on settings)
- Add reorder song on play queue
- Fix auto-close equaliser when clic or touch on another part
- Fix clean cache
- Add settings to resize some things
- Fix add song by Album on play queue
- Add banner when adding local music on Android to wait ready
- Update lib of get album color
- Add a glow adjustment based on the song's rhythm on settings.
- Add option on settings to simulate LED effect of Xperia SP LEDs
- Add option to view lyrics, lyrics get from service LRCLIB and translated into your language use api.memory.translated.net
- Fix connection to Plex servers and fix getting data from them (Songs, Artists, Albums and Playlists)
- Add menu when clic or touch on an album cover is playing with these options:
  - Search song on YouTube
  - Search album on Google
  - Search artist on Google
  - More songs from this artist
- Add config parameters on docker-compose
  - DEFAULT_LANGUAGE: English, Español, Français, Deutsch, Italiano or Português
  - DEFAULT_SERVER_TYPE: Emby, Jellyfin, Plex or Local
  - DEFAULT_SERVER_URL: your server URL
- Add media controls with keyboard
  - r: repeat song mode
  - s: random song mode
  - ->: next song
  - <-: previous song
  - space bar: play/pause
- Enable or disable auto scroll on lyrics
- Redesign settings menu
- Add hi-res icon when music is hi-res
- Application security improved

### Version 3.0
- Add icon when song is Hi-Res audio (can be disable on settings)
- Favorites on My music tab added
- Added can add song to playlist
- Add independent Open Bass DSP with HTTP support and output limiting
- Add more visualizer effects
- Add new Classic theme
- Refine Xperia SP light bar with paired pulses and adaptive album color
- Add interactive album swipe animations for Modern and Classic themes
- Harden metadata rendering, cover parsing and service worker caching
- Add show app version in settings and Walkman easter egg ;)
- Center desktop navigation (Playing and My music text) while preserving mobile header layout
- Animate overflowing Playing titles in Modern and Classic themes
- Add images to describe type librarys on My music tab
- Add default image when music haven't album cover
- Add new Z1 theme change all of UI Playing and My Music tab

### Version 4.0
- Add progress bar particles to Modern, Classic and Z1, including the visualizer and Z1 mini-player
- Add album-based or custom particle colors, plus RGB rainbow, color cycle, breathing and wave effects
- Add round and square particle shapes and save effect preferences
- Keep the particle preview running in Settings and smooth animation as playback advances
- Add the Music theme with Sony Music-inspired portrait/landscape playback, blurred artwork, queue cards, newly added songs, colored navigation, a tabbed library and Sony-style HR markers for FLAC
- Restore server playback after reload, including the current track, position and playing/paused state
- Improve Classic controls on narrow windows and activate the compact layout at 640px
- Add translated update notices with Update and Later actions, preserving settings
- Detect installed and available cache revisions on hosted installations and local file bundles
- Add hold bottons of next and prev song to rewind or avance song 5 seconds to 5 seconds
- Add lyrics get servers first next search on internet
- Add menu song open near

### Version 4.1
- Add settings on theme Music to change background on My Library and Home the same with player (album cover blur...)
- Add Folder view

### Version 4.5
- Add theme ericsony
- Add theme WalkmanHiRes

### Version 4.6
- The lyrics button was not accessible; the "three dots" menu has been added
- Fix change size of album art all sizes, on all themes
- Add settings to show more albums arts on carrusel on Modern theme
- Optimize count number of all song, albums, artists, playlists, folders, Favorites
- Optimize cache albums arts
- Optimeze albums images load

### Version 5.0
- Add Media Go theme inspired by PSP and Media Go, with animated blue ribbons, horizontal category navigation, five queue covers on desktop, a three-song queue preview and mobile playback controls. Select it in Settings → Customization → Playing theme. Its dedicated Background · Media Go setting offers original blue, a custom color picker or automatic album-cover colors; the preference is saved independently of other themes.
- Add PS3 · XMB theme with animated waves, a console-style player and horizontal library categories. Select it in Settings → Playing theme. XMB Settings integrates the live customization, effects, sound controls, equalizer/VPT, language, library settings, fullscreen, cache reset and version information directly in the menu. Server settings open the standard connection window. The equalizer button in Playing opens the regular EQ/VPT panel over the player; in My Music it uses the integrated XMB settings. The selected category stays at the XMB crossing while the icons slide horizontally. Use left/right arrows or horizontal swipes to change categories, and up/down + Enter to browse tracks. Playback keyboard shortcuts are disabled in My Music for the PS3 theme so XMB navigation does not change playback or volume. Tap an item to select it and tap again to open it. Sorting is available from the triangle button. The PS3 player displays the current album cover beside its metadata and shows previous, play/pause, next, queue and lyrics in a single row above the playback time. Player backgrounds include XMB, spectrum, wave and particles. Their selector appears when the mouse approaches its lower-screen area or a button receives keyboard focus; it stays visible on touchscreens. Favorites use the same vertical XMB rows for albums and songs. The supplied cut PS3 navigation click is embedded unchanged for direct file:// use, bundled in Docker and cached offline. It can be enabled or disabled in Settings → Customization. With the PS3 theme selected, Settings → Customization offers twelve classic XMB color presets and an Album cover option that follows the current artwork; the saved color applies to both the library and the original playback background.
- Dynamic albums resolve animated artwork at playback time through the bundled Python service, proxied by Nginx under `/api/` **ONLY WORK ONPREMISE (DOCKER COMPOSE)**.

### Version 5.1
- Add new theme Media Go
- Add more keyboard compatibility on PS3 - XMB theme
- Add compability with game controls on PS3 - XMB theme
- Add standby mode on PS3 - XMB theme
- Optimize PS3 -XMB theme
- Fix improve XMB ambient timer and album artwork

### Version 5.2
- Add **SensMe™** to the music library in all themes. Browse eight mood channels and a ninth channel that changes with the time of day. Analysis continues in the background while you browse, with a floating progress indicator and a Stop button.
- Add a **two-pane My Music layout** to EricSony, Modern, Classic, Z1 and Media Go. It activates in landscape when the library has at least 900 CSS pixels of available width.
- Keep the album slideshow and category grid in the left pane (45%). The selected category is highlighted, and its contents open in the right pane (55%). Each pane scrolls independently. Z1 and Media Go also show a mini player below the panes.
- Switch back to a single pane in portrait or when space is limited. Rotating or resizing preserves the current selection, scroll position and playback.
- Improve the animation when switching tracks.
- Add the ability to create direct access to any artist, album or playlist, reopenable from the home grid and kept between sessions.

### App update notices
When hosted over HTTP(S), the app checks `version.json` without using the cached response on each page load. It compares the installed cache revision with the available one and shows an update notice in the selected language. **Update** activates the downloaded service worker, removes obsolete app caches and reloads; server configuration, preferences and local-library storage are preserved. **Later** hides the notice until the next page load. Offline checks leave the current installation unchanged.

For each deployment that changes app files, increment the `walkman-v…` cache revision in `sw.js`, `version.json` and the `walkman-cache-version` metadata in `index.html`. Set the display version in `version.json`, the `walkman-version` metadata and the Settings/About labels when releasing a new app version. Deploy these files together.

When opened with `file://`, the app compares the bundle version embedded in `index.html` with the last accepted local version. The first load establishes a baseline; replacing the files with a newer bundle and reloading shows the notice. Update reloads that local bundle without erasing settings. Local mode cannot detect or download a newer hosted release and does not use service workers.

# Bugs
- Tell me :)

# Screenshots

## Player
### Theme Modern
<img width="1915" height="952" alt="image" src="https://github.com/djmanri3/walkman-server/blob/dev/Demo_images/Player_Modern.png?raw=true" />
<img width="1915" height="952" alt="image" src="https://github.com/djmanri3/walkman-server/blob/dev/Demo_images/Player_Modern_more.png?raw=true" />

### Theme Classic
<img width="1915" height="952" alt="image" src="https://github.com/djmanri3/walkman-server/blob/dev/Demo_images/Player_Classic.png?raw=true" />

### Theme Z1
<img width="1915" height="952" alt="image" src="https://github.com/djmanri3/walkman-server/blob/dev/Demo_images/Player_Z1.png?raw=true" />

### Theme Music
<img width="1915" height="952" alt="image" src="https://github.com/djmanri3/walkman-server/blob/dev/Demo_images/Player_Music.png?raw=true" />

### WalkmanHiRes
<img width="1915" height="952" alt="image" src="https://github.com/djmanri3/walkman-server/blob/dev/Demo_images/Player_WalkmanHiRes.png?raw=true" />
<img width="1915" height="952" alt="image" src="https://github.com/djmanri3/walkman-server/blob/dev/Demo_images/Player_WalkmanHiRes_Standby.png?raw=true" />

### MediaGo
<img width="1915" height="952" alt="image" src="https://github.com/djmanri3/walkman-server/blob/dev/Demo_images/Player_MediaGo.png?raw=true" />

### Theme PS3-XMB
<img width="1915" height="952" alt="image" src="https://github.com/djmanri3/walkman-server/blob/dev/Demo_images/Player_XMB.png?raw=true" />

<img width="1915" height="952" alt="image" src="https://github.com/djmanri3/walkman-server/blob/dev/Demo_images/Player_XMB_Standby.png?raw=true" />

### Settings
<img width="1915" height="952" alt="image" src="https://github.com/djmanri3/walkman-server/blob/dev/Demo_images/Settings.png?raw=true" />

<img width="1915" height="952" alt="image" src="https://github.com/djmanri3/walkman-server/blob/dev/Demo_images/Settings_XMB.png?raw=true" />

## Player search
<img width="1915" height="952" alt="image" src="https://github.com/djmanri3/walkman-server/blob/main/Demo_images/Playing_search.png?raw=true" />



## Lyrics
### Theme Modern
<img width="1915" height="952" alt="image" src="https://github.com/djmanri3/walkman-server/blob/main/Demo_images/Lyris_Modern.png?raw=true" />

### Theme Classic
<img width="1915" height="952" alt="image" src="https://github.com/djmanri3/walkman-server/blob/main/Demo_images/Lyris_Classic.png?raw=true" />

### Theme Z1
<img width="1915" height="952" alt="image" src="https://github.com/djmanri3/walkman-server/blob/main/Demo_images/Lyris_Z1.png?raw=true" />

### Theme Music
<img width="1915" height="952" alt="image" src="https://github.com/djmanri3/walkman-server/blob/main/Demo_images/Lyris_Music.png?raw=true" />

### WalkmanHiRes
<img width="1915" height="952" alt="image" src="https://github.com/djmanri3/walkman-server/blob/dev/Demo_images/Lyris_WalkmanHiRes.png?raw=true" />

### MediaGo
<img width="1915" height="952" alt="image" src="https://github.com/djmanri3/walkman-server/blob/dev/Demo_images/Lyris_MediaGo.png?raw=true" />

### Theme PS3-XMB
<img width="1915" height="952" alt="image" src="https://github.com/djmanri3/walkman-server/blob/dev/Demo_images/Lyris_XMB.png?raw=true" />

## Ecualizer
### Clear bass
<img width="1915" height="952" alt="image" src="https://github.com/djmanri3/walkman-emby/blob/main/Demo_images/Ecualizer_clear_bass.png?raw=true" />

### Spatial Equaliser (VTP)
<img width="1915" height="952" alt="image" src="https://github.com/djmanri3/walkman-emby/blob/main/Demo_images/Ecualizer_VPT.png?raw=true" />

## Visualizer
<img width="1915" height="952" alt="image" src="https://github.com/djmanri3/walkman-emby/blob/main/Demo_images/Visualizer.png?raw=true" />

## Library
### Theme Modern and Classic
<img width="1915" height="952" alt="image" src="https://github.com/djmanri3/walkman-emby/blob/main/Demo_images/Library.png?raw=true" />

### Theme Z1
<img width="1915" height="952" alt="image" src="https://github.com/djmanri3/walkman-emby/blob/main/Demo_images/Library_Z1.png?raw=true" />

### Theme Music
<img width="1915" height="952" alt="image" src="https://github.com/djmanri3/walkman-emby/blob/main/Demo_images/Library_Music_1.png?raw=true" />

<img width="1915" height="952" alt="image" src="https://github.com/djmanri3/walkman-emby/blob/main/Demo_images/Library_Music_2.png?raw=true" />

### WalkmanHiRes
<img width="1915" height="952" alt="image" src="https://github.com/djmanri3/walkman-server/blob/dev/Demo_images/Library_WalkmanHiRes.png?raw=true" />

### MediaGo
<img width="1915" height="952" alt="image" src="https://github.com/djmanri3/walkman-server/blob/dev/Demo_images/Library_MediaGo.png?raw=true" />

### Theme PS3-XMB
<img width="1915" height="952" alt="image" src="https://github.com/djmanri3/walkman-server/blob/dev/Demo_images/Library_XMB.png?raw=true" />


### Songs
### Theme Modern and Classic
<img width="1915" height="952" alt="image" src="https://github.com/djmanri3/walkman-emby/blob/main/Demo_images/Songs.png?raw=true" />

### Theme Z1
<img width="1915" height="952" alt="image" src="https://github.com/djmanri3/walkman-emby/blob/main/Demo_images/Songs_Z1.png?raw=true" />

### Theme Music
<img width="1915" height="952" alt="image" src="https://github.com/djmanri3/walkman-emby/blob/main/Demo_images/Songs_Music.png?raw=true" />

### WalkmanHiRes
<img width="1915" height="952" alt="image" src="https://github.com/djmanri3/walkman-server/blob/dev/Demo_images/Songs_WalkmanHiRes.png?raw=true" />

### MediaGo
<img width="1915" height="952" alt="image" src="https://github.com/djmanri3/walkman-server/blob/dev/Demo_images/Songs_MediaGo.png?raw=true" />

### Theme PS3-XMB
<img width="1915" height="952" alt="image" src="https://github.com/djmanri3/walkman-server/blob/dev/Demo_images/Songs_XMB.png?raw=true" />

### Artists
### Theme Modern and Classic
<img width="1915" height="952" alt="image" src="https://github.com/djmanri3/walkman-emby/blob/main/Demo_images/Artists.png?raw=true" />

### Theme Z1
<img width="1915" height="952" alt="image" src="https://github.com/djmanri3/walkman-emby/blob/main/Demo_images/Artists_Z1.png?raw=true" />

### Theme Music
<img width="1915" height="952" alt="image" src="https://github.com/djmanri3/walkman-emby/blob/main/Demo_images/Artists_Music.png?raw=true" />

### WalkmanHiRes
<img width="1915" height="952" alt="image" src="https://github.com/djmanri3/walkman-server/blob/dev/Demo_images/Artists_WalkmanHiRes.png?raw=true" />

### MediaGo
<img width="1915" height="952" alt="image" src="https://github.com/djmanri3/walkman-server/blob/dev/Demo_images/Artists_MediaGo?raw=true" />

### Theme PS3-XMB
<img width="1915" height="952" alt="image" src="https://github.com/djmanri3/walkman-server/blob/dev/Demo_images/Artists_XMB.png?raw=true" />
<img width="1915" height="952" alt="image" src="https://github.com/djmanri3/walkman-server/blob/dev/Demo_images/Artists_inside_XMB.png?raw=true" />

### Albums
### Theme Modern and Classic
<img width="1915" height="952" alt="image" src="https://github.com/djmanri3/walkman-emby/blob/main/Demo_images/Albums.png?raw=true" />

### Theme Z1
<img width="1915" height="952" alt="image" src="https://github.com/djmanri3/walkman-emby/blob/main/Demo_images/Albums_Z1.png?raw=true" />

### Theme Music
<img width="1915" height="952" alt="image" src="https://github.com/djmanri3/walkman-emby/blob/main/Demo_images/Albums_Music_1.png?raw=true" />
<img width="1915" height="952" alt="image" src="https://github.com/djmanri3/walkman-emby/blob/main/Demo_images/Albums_Music_2.png?raw=true" />

### WalkmanHiRes
<img width="1915" height="952" alt="image" src="https://github.com/djmanri3/walkman-server/blob/dev/Demo_images/Albums_WalkmanHiRes.png?raw=true" />

### MediaGo
<img width="1915" height="952" alt="image" src="https://github.com/djmanri3/walkman-server/blob/dev/Demo_images/Albums_MediaGo.png?raw=true" />

### Theme PS3-XMB
<img width="1915" height="952" alt="image" src="https://github.com/djmanri3/walkman-server/blob/dev/Demo_images/Albums_XMB.png?raw=true" />

### Playlist
### Theme Modern and Classic
<img width="1915" height="952" alt="image" src="https://github.com/djmanri3/walkman-emby/blob/main/Demo_images/Playlist.png?raw=true" />

### Theme Z1
<img width="1915" height="952" alt="image" src="https://github.com/djmanri3/walkman-emby/blob/main/Demo_images/Playlist_Z1.png?raw=true" />

### Theme Music
<img width="1915" height="952" alt="image" src="https://github.com/djmanri3/walkman-emby/blob/main/Demo_images/Playlist_Music.png?raw=true" />

### WalkmanHiRes
<img width="1915" height="952" alt="image" src="https://github.com/djmanri3/walkman-server/blob/dev/Demo_images/Playlists_WalkmanHiRes.png?raw=true" />

### MediaGo
<img width="1915" height="952" alt="image" src="https://github.com/djmanri3/walkman-server/blob/dev/Demo_images/Playlists_MediaGo.png?raw=true" />

### Theme PS3-XMB
<img width="1915" height="952" alt="image" src="https://github.com/djmanri3/walkman-server/blob/dev/Demo_images/Playlists_XMB.png?raw=true" />

### Inside of playlists
### Theme Modern, Classic and Z1
<img width="1915" height="952" alt="image" src="https://github.com/djmanri3/walkman-emby/blob/main/Demo_images/Inside_playlist.png?raw=true" />

### Theme Music
<img width="1915" height="952" alt="image" src="https://github.com/djmanri3/walkman-emby/blob/main/Demo_images/Inside_playlist_Music.png?raw=true" />

### WalkmanHiRes
<img width="1915" height="952" alt="image" src="https://github.com/djmanri3/walkman-server/blob/dev/Demo_images/Playlist_inside_WalkmanHiRes.png?raw=true" />

### MediaGo
<img width="1915" height="952" alt="image" src="https://github.com/djmanri3/walkman-server/blob/dev/Demo_images/Playlist_inside_MediaGo.png?raw=true" />

### Theme PS3-XMB
<img width="1915" height="952" alt="image" src="https://github.com/djmanri3/walkman-server/blob/dev/Demo_images/Playlist_inside_XMB.png?raw=true" />

### Connect to server or local
#### Emby
<img width="1915" height="952" alt="image" src="https://github.com/djmanri3/walkman-server/blob/main/Demo_images/Connect_to_server_or_local_Emby.png?raw=true" />

#### Jellyfin
<img width="1915" height="952" alt="image" src="https://github.com/djmanri3/walkman-server/blob/main/Demo_images/Connect_to_server_or_local_Jellyfin.png?raw=true" />

#### Plex
<img width="1915" height="952" alt="image" src="https://github.com/djmanri3/walkman-server/blob/main/Demo_images/Connect_to_server_or_local_Plex.png?raw=true" />

#### Local
<img width="1915" height="952" alt="image" src="https://github.com/djmanri3/walkman-server/blob/main/Demo_images/Connect_to_server_or_local_Local.png?raw=true" />

Dynamic albums ask the bundled Python service (`/api/animated-artwork`) for the current album when playback starts. The service searches Apple Music, caches results in SQLite and is proxied by Nginx in Docker. On GitHub Pages a Node version of the same lookup runs during deployment and publishes `artwork/catalog.json`, used as a static fallback. Music also mirrors the animation into its blurred background. The video itself still loads from Apple’s CDN. See [service setup, catalog generation and behavior](docs/animated-artwork.md).

PS3 · XMB also includes a triangle options sheet for the selected song, album or artist (play, play next, queue, remove from queue, favorites, add to playlist and information). The Playing screen has its own △ button. Song information shows the artwork and available format, bitrate, sample rate, bit depth and duration. Missing metadata is marked unavailable.

In **Settings → Customization → XMB experience**, ambient mode hides the playback controls after 30 seconds without interaction while music is playing; choose 15, 30 or 60 seconds, or disable it. Moving the pointer, touching the screen, pressing a key or using a controller restores the controls. The first key/button used to wake the screen does not trigger a playback action. Dialogs, paused playback and other themes prevent ambient mode.

Standard-mapped browser gamepads are supported in the PS3 theme: D-pad/left stick navigates, ✕ confirms, ○ goes back, △ opens options, L1/R1 changes library categories (previous/next song in Playing), and START plays/pauses. Controller support can be disabled in XMB experience. Polling stops outside the PS3 theme and while the page is hidden. Navigation and sheet transitions respect reduced-motion preferences.

In the PS3 theme, **H** switches between Playing and My music without interrupting playback; **O** opens or closes the triangle options sheet. Holding the key does not repeatedly switch views. The shortcut leaves connection dialogs untouched and does not run while typing in text fields.

Verified external artist photo URLs are cached for seven days across app reloads (up to 128 artists). Search/header requests take priority over queued background artist lookups, and smaller photos are preferred. Browser HTTP caching reuses the downloaded image where available; the first lookup still depends on the external service.
PS3 artist detail headers mirror the result image, including pending loads, instead of requesting a second server thumbnail size. Successfully loaded artist photos are also reused within the current media-server session when XMB search results are rebuilt.
