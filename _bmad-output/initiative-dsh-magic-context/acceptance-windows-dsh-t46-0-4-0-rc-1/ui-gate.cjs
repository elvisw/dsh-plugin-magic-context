const assert = require('node:assert/strict')
const { createHash } = require('node:crypto')
const { readFileSync, writeFileSync } = require('node:fs')
const { chromium } = require(process.env.T46_PLAYWRIGHT)

const client = readFileSync(process.env.T46_CLIENT)
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')
const served = []
const catalogRequests = []
const catalogResponses = []
const evidence = { served, catalogRequests, catalogResponses }

async function openSettings(page) {
  await page.keyboard.press('Control+Alt+Comma')
  const modal = page.locator('[data-shortcut-modal="settings"]')
  try {
    await modal.waitFor({ timeout: 5000 })
    return modal
  } catch {
    const trigger = page.getByRole('button', { name: /^(设置|Settings)$/i }).first()
    if (await trigger.isVisible().catch(() => false)) await trigger.click()
  }
  await modal.waitFor({ timeout: 10000 })
  return modal
}

async function main() {
  const browser = await chromium.launch({ channel: 'msedge' })
  try {
    evidence.browser = `Edge ${browser.version()}`
    const page = await browser.newPage({ viewport: { width: 1566, height: 904 } })
    const scripts = []
    const catalogPromise = page.waitForResponse((response) => {
      const pathname = new URL(response.url()).pathname
      return pathname === '/api/models/catalog' && response.request().method() === 'POST'
    }, { timeout: 60000 })
    page.on('request', (request) => {
      const url = new URL(request.url())
      if (url.pathname.endsWith('/api/models/catalog')) {
        catalogRequests.push({ method: request.method(), pathname: url.pathname })
      }
    })
    page.on('response', (response) => {
      const url = new URL(response.url())
      if (url.pathname.endsWith('/api/models/catalog')) {
        catalogResponses.push({
          method: response.request().method(),
          pathname: url.pathname,
          status: response.status(),
        })
      }
    })
    page.on('response', (response) => {
      if (response.request().resourceType() !== 'script' || !new URL(response.url()).pathname.startsWith('/plugins/')) return
      scripts.push(response.body().then((body) => {
        const offset = body.indexOf(client)
        if (offset >= 0) served.push({ sha256: sha256(body.subarray(offset, offset + client.length)), bytes: client.length })
      }).catch(() => {}))
    })
    await page.route('**/*', (route) => new URL(route.request().url()).hostname === '127.0.0.1'
      ? route.continue() : route.abort())
    for (const name of [/^(继续|Continue)$/, /^(稍后配置|Configure later)$/]) {
      const button = page.getByRole('dialog').getByRole('button', { name })
      await page.addLocatorHandler(button, () => button.click())
    }
    await page.goto(process.env.T46_URL, { waitUntil: 'domcontentloaded' })
    const newSession = page.getByRole('button', { name: /^(新建会话|New session)$/i }).first()
    await newSession.click({ timeout: 60000 })
    const editor = page.locator('[data-composer-input][contenteditable="true"]:visible')
    await editor.fill('Set up the T46 host check.')
    await editor.press('Enter')
    const reply = page.getByText('Ready.', { exact: true }).first()
    await reply.waitFor({ timeout: 30000 })
    evidence.loopbackReplyVisible = true
    const pill = page.locator('[data-composer-dock] button[data-mc-surface]')
    await pill.waitFor({ timeout: 30000 })
    evidence.pillMounted = true

    const modal = await openSettings(page)
    evidence.settingsOpened = true
    const nav = modal.getByRole('button', { name: /Magic Context/i }).first()
    await nav.click({ timeout: 15000 })
    await modal.locator('[data-mc-section]').first().waitFor({ timeout: 15000 })
    evidence.magicContextSectionVisible = true

    const catalogResponse = await catalogPromise
    assert.equal(catalogResponse.status(), 200, 'models/catalog RPC status')
    evidence.catalogOk = true
    assert.ok(catalogResponses.some((entry) => entry.status === 200), 'successful models/catalog response recorded')
    await Promise.all(scripts)
    assert.ok(served.some((response) => response.sha256 === sha256(client)), 'candidate bytes missing in browser responses')
  } finally {
    await browser.close()
  }
}

main().then(() => {
  evidence.passed = true
}).catch((error) => {
  evidence.passed = false
  evidence.failure = error.message.replace(/([?&]token=)[^\s"'&]+/g, '$1<redacted>')
  process.exitCode = 1
}).finally(() => {
  writeFileSync(process.env.T46_EVIDENCE, JSON.stringify(evidence, null, 2) + '\n')
})
