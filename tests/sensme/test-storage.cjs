// Run against server/artwork.py on 3579 and the prepare-pages.mjs output on 3580.
const assert = require('node:assert/strict')
const { chromium } = require('playwright')
const wav = require('./wav.cjs')

async function test() {
  const browser = await chromium.launch({ channel: 'chrome' })
  const stamp = Date.now()
  try {
    for (const client of [false, true]) {
      const url = client ? 'http://127.0.0.1:3580/' : 'http://127.0.0.1:3579/'
      const calls = []
      const open = async (page, modified = stamp) => {
        if (!page) {
          page = await browser.newPage({ serviceWorkers: 'block' })
          page.setDefaultTimeout(5000)
          await page.route('https://**', route => route.abort())
          page.on('request', req => {
            if (req.url().endsWith('/api/sensme')) calls.push(req.postDataJSON())
          })
        }
        await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 })
        await page.evaluate(async ({ buffers, stamp }) => {
          switchServerType('local')
          const files = buffers.map((data, i) => new File([new Uint8Array(data)], 'Private' + i + '.wav', { lastModified: stamp }))
          await handleLocalFolderInput({ target: { files } })
          await SensMe.open()
        }, { buffers: [wav(120, 2000), wav(0, 0)].map(b => [...b]), stamp: modified })
        return page
      }
      const page = await open()
      await page.locator('#sm-start').evaluate(button => button.click())
      await page.waitForSelector('.sm-summary', { state: 'attached' })
      assert.equal(await page.evaluate(async () => (await indexedDB.databases()).some(d => d.name === 'walkman-sensme')), client)
      const restored = await open(client ? page : null)
      assert.equal(await restored.locator('.sm-summary').count(), 1)
      assert.equal(await restored.locator('[data-channel="relax"]').getAttribute('data-empty'), 'false')
      if (client) {
        assert.deepEqual(calls, [])
        assert.equal(await (await open()).locator('#sm-start').count(), 1)
      } else {
        assert.equal(calls.filter(c => c.entries).length, 2)
        // A previous client-only installation has one matching classification.
        await page.evaluate(modified => new Promise((resolve, reject) => {
          const request = indexedDB.open('walkman-sensme', 1)
          request.onupgradeneeded = () => request.result.createObjectStore('channels')
          request.onerror = () => reject(request.error)
          request.onsuccess = () => {
            const tx = request.result.transaction('channels', 'readwrite')
            tx.objectStore('channels').put(['relax'], ['local', 'Private0.wav', 24044, modified])
            tx.oncomplete = () => { request.result.close(); resolve() }
            tx.onabort = () => reject(tx.error)
          }
        }), stamp + 1)
        await open(page, stamp + 1)
        assert.equal(calls.filter(c => c.entries).length, 3)
        const migrated = await open(null, stamp + 1)
        assert.equal(await migrated.locator('[data-channel="relax"]').getAttribute('data-empty'), 'false')
        assert.doesNotMatch(JSON.stringify(calls), /Private/)
      }
      console.log(client ? 'Pages IndexedDB OK' : 'Shared server storage OK')
    }
  } finally { await browser.close() }
}
test().catch(error => { console.error(error); process.exitCode = 1 })
