const assert = require('node:assert/strict')
const { createHash } = require('node:crypto')
const { readFileSync, writeFileSync } = require('node:fs')
const { chromium } = require(process.env.T42_PLAYWRIGHT)

const client = readFileSync(process.env.T42_CLIENT)
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')
const measurements = []
const served = []
const evidence = { measurements, served }

async function main() {
  const browser = await chromium.launch({ channel: 'msedge' })
  try {
    evidence.browser = `Edge ${browser.version()}`
    const page = await browser.newPage({ viewport: { width: 1566, height: 904 } })
    const scripts = []
    page.on('response', (response) => {
      if (response.request().resourceType() !== 'script' || !new URL(response.url()).pathname.startsWith('/plugins/')) return
      scripts.push(response.body().then((body) => {
        const offset = body.indexOf(client)
        if (offset >= 0) served.push({ sha256: sha256(body.subarray(offset, offset + client.length)), bytes: client.length })
      }).catch(() => {}))
    })
    await page.route('**/*', (route) => new URL(route.request().url()).hostname === '127.0.0.1'
      ? route.continue() : route.abort())
    // The preview notice may appear after the shell's navigation is visible.
    for (const name of [/^(继续|Continue)$/, /^(稍后配置|Configure later)$/]) {
      const button = page.getByRole('dialog').getByRole('button', { name })
      await page.addLocatorHandler(button, () => button.click())
    }
    await page.goto(process.env.T42_URL, { waitUntil: 'domcontentloaded' })
    const newSession = page.getByRole('button', { name: /^(新建会话|New session)$/i }).first()
    await newSession.click({ timeout: 60000 })

    // The host only mounts the composer dock in an active conversation.
    // This prompt is answered by the runner's loopback fixture.
    const editor = page.locator('[data-composer-input][contenteditable="true"]:visible')
    await editor.fill('Set up the T42 UI check.')
    await editor.press('Enter')
    const pill = page.locator('[data-composer-dock] button[data-mc-surface]')
    await pill.waitFor()
    await page.locator('button[data-sidebar-right-expand]:visible').click()
    const sidebar = page.locator('[data-sidebar-right-open]:visible')
    await sidebar.waitFor()
    await pill.click()
    await page.locator('[data-mc-panel]').waitFor()

    const measure = async (stage, previousRight) => {
      const geometry = await page.waitForFunction(({ previousRight }) => {
        const box = (selector) => document.querySelector(selector)?.getBoundingClientRect().toJSON()
        const panel = box('[data-mc-panel]')
        const pill = box('[data-composer-dock] button[data-mc-surface]')
        const sidebar = box('[data-sidebar-right-open]')
        if (!panel || !pill || !sidebar || sidebar.width <= 0 || sidebar.height <= 0) return false
        if (previousRight !== undefined && Math.abs(pill.right - previousRight) <= 1) return false
        const width = document.documentElement.clientWidth
        const height = document.documentElement.clientHeight
        const expectedRight = Math.max(panel.width + 8, Math.min(pill.right, width - 8))
        if (panel.width <= 0 || panel.height <= 0 || panel.left < 0 || panel.right > width
          || panel.top < 0 || panel.bottom > height || Math.abs(panel.right - expectedRight) > 1
          || Math.abs(pill.top - panel.bottom - 8) > 1) return false
        return { viewport: { width, height }, sidebar, pill, panel }
      }, { previousRight }, { timeout: 5000 })
      const result = await geometry.jsonValue()
      measurements.push({ stage, ...result })
      return result
    }

    const before = await measure('sidebar-open')
    await page.setViewportSize({ width: 1280, height: 904 })
    await measure('resized-while-open', before.pill.right)
    await page.keyboard.press('Escape')
    await page.locator('[data-mc-panel]').waitFor({ state: 'detached' })
    await page.waitForFunction(() => document.activeElement
      === document.querySelector('[data-composer-dock] button[data-mc-surface]'))
    evidence.escapeRestoredFocus = true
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
  writeFileSync(process.env.T42_EVIDENCE, JSON.stringify(evidence, null, 2) + '\n')
})
