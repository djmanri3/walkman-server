// Serve the repository on localhost:3579 and run with Playwright available.
const assert = require('node:assert/strict')
const { chromium } = require('playwright')

function wav(frequency, amplitude) {
  const size = 24000
  const bytes = Buffer.alloc(44 + size)
  bytes.write('RIFF')
  bytes.writeUInt32LE(size + 36, 4)
  bytes.write('WAVEfmt ', 8)
  for (const [offset, value] of [[16, 16], [20, 1], [22, 1], [24, 12000], [28, 24000], [32, 2], [34, 16]]) {
    bytes.writeUInt16LE(value, offset)
  }
  bytes.write('data', 36)
  bytes.writeUInt32LE(size, 40)
  for (let i = 0; i < size / 2; i++) {
    bytes.writeInt16LE(Math.round(amplitude * Math.sin(i * 2 * Math.PI * frequency / 12000)), 44 + 2 * i)
  }
  return bytes
}

async function test() {
  const browser = await chromium.launch({ channel: 'chrome' })
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' })
    const errors = []
    page.on('pageerror', err => errors.push(err.message))
    page.setDefaultTimeout(5000)
    await page.route('https://**', route => route.abort())
    await page.goto(process.env.APP_URL || 'http://127.0.0.1:3579/', {waitUntil:'domcontentloaded',timeout:15000})
    const files = [wav(120, 2000), wav(220, 1000), wav(1500, 18000), wav(0, 0)]
    const load = () => page.evaluate(async buffers => {
      setLang('es')
      switchServerType('local')
      const files = buffers.map((data, i) => new File([new Uint8Array(data)], 'Test' + i + '.wav', { lastModified: 1 }))
      await handleLocalFolderInput({ target: { files } })
    }, files.map(file => [...file]))
    await load()
    await page.evaluate(() => {
      Date.prototype.getHours = () => 8
    })
    await page.click('#sensme-home')
    await page.click('#sm-start')
    await page.waitForSelector('#sm-start', { state: 'hidden' })
    const counts = () => page.locator('#sm-list strong').allTextContents()
    assert.equal(await page.locator('#sm-list span').first().textContent(), 'Matutino')
    assert.deepEqual(await counts(), ['1', '1', '2', '1', '2', '3', '0', '0', '1'])
    assert.match(await page.innerText('#sm-status'), /Sin clasificar: 1/)
    if (process.env.SCREENSHOT) await page.screenshot({path: process.env.SCREENSHOT})
    const themes = ['modern', 'classic', 'z1', 'music', 'ericsony', 'mediago', 'walkmanhires', 'ps3']
    for (const [width, height] of [[390, 844], [1280, 800], [640, 360]]) {
      await page.setViewportSize({ width, height })
      for (const theme of themes) {
        await page.evaluate(theme => applyPlayingTheme(theme), theme)
        const dialog = page.locator('#sensme')
        const box = await dialog.boundingBox()
        assert.ok(box && box.x >= 0 && box.y >= 0 && box.x + box.width <= width + 1 &&
          box.y + box.height <= height + 1, theme + ' ' + width + ' ' + JSON.stringify(box))
        if (process.env.THEME_SHOTS && width === 390) {
          await page.screenshot({path: process.env.THEME_SHOTS + theme + '.png'})
        }
        await page.locator('[data-channel="relax"]').click()
        assert.equal(await dialog.locator('.list-item-info').count(), 2)
        assert.equal(await dialog.locator('.list-item-more').count(), 0)
        await page.keyboard.press('ArrowDown')
        assert.match(await page.evaluate(() => document.activeElement.textContent), /Test0/)
        if (theme === 'ps3') await page.evaluate(() => ps3ControllerAction('back'))
        else await page.keyboard.press('Escape')
        await page.waitForSelector('#sm-list [data-channel=relax]:focus')
      }
    }
    await page.setViewportSize({ width: 390, height: 844 })
    await page.evaluate(() => applyPlayingTheme('modern'))
    await page.getByText('Relajante', { exact: true }).click()
    await page.keyboard.press('Escape')
    await page.click('#sm-close')
    await page.reload({waitUntil:'domcontentloaded',timeout:15000})
    await load()
    await page.click('#sensme-home')
    await page.waitForSelector('#sm-list strong')
    assert.equal(await page.isVisible('#sm-start'), false)
    await page.getByText('Relajante', { exact: true }).click()
    await page.locator('#sm-list button').filter({hasText:'Test1'}).click()
    assert.deepEqual(await page.evaluate(() => playlist.map(t => t.Name)), ['Test0', 'Test1'])
    assert.equal(await page.evaluate(() => getCurrentTrack().Name), 'Test1')
    await page.evaluate(() => audio.pause())
    const requests = []
    let hold = true
    let release
    const blocked = new Promise(resolve => { release = resolve })
    await page.route('**/fixture/**', async route => {
      const path = new URL(route.request().url()).pathname
      if (path.endsWith('/stream')) {
        requests.push(path)
        if (hold) await blocked
        return route.fulfill({ contentType: 'audio/wav', body: files[0] })
      }
      const Items = [{ Id: '42', Type: 'Audio', Name: 'Test' }]
      const Metadata = [{ ratingKey: '42', type: 10, title: 'Test', Media: [{ Part: [{ id: '84' }] }] }]
      return route.fulfill({ json: { Items, MediaContainer: { Metadata } } })
    })
    for (const type of ['emby', 'jellyfin', 'plex']) {
      const before = requests.length
      await page.evaluate(serverType => {
        embyConfig = { serverType, host: location.origin + '/fixture', userId: 'u', libraryId: 'l', token: 'test' }
        SensMe.open()
      }, type)
      await page.waitForSelector('#sm-start')
      assert.match(await page.innerText('#sm-status'), /descargará/)
      assert.equal(requests.length, before)
      if (hold) {
        const first = page.waitForRequest(request => request.url().includes('/Audio/42/stream'))
        await page.click('#sm-start')
        await first
        await page.getByText('Detener', { exact: true }).click()
        await page.waitForSelector('#sm-progress', { state: 'hidden' })
        assert.match(await page.innerText('#sm-status'), /Pendientes: 1/)
        hold = false
        release()
        requests.length = 0
      }
      await page.click('#sm-start')
      await page.waitForSelector('#sm-start', { state: 'hidden' })
      assert.equal(requests.length, before + 1)
      assert.equal(requests.at(-1), type === 'plex' ? '/fixture/library/parts/84/stream' : '/fixture/Audio/42/stream')
      assert.equal((await counts())[2], '1')
      await page.click('#sm-close')
      await page.waitForSelector('#sm-list button', { state: 'detached' })
    }
    assert.deepEqual(errors, [])
    console.log('SensMe local analysis, channel counts, cache, queue and mock servers OK')
  } finally { await browser.close() }
}
test().catch(error => { console.error(error); process.exitCode = 1 })
