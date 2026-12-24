import assert from 'node:assert/strict'

// Keep browser runs isolated even when a local API server is running.
export async function stubAnalytics(page, { ready, missing, offline } = {}) {
  await page.route(url => url.pathname === '/api/analytics', route => offline ? route.abort() : route.fulfill({ status: 204 }))
  await page.route(url => url.pathname === '/api/analytics.js', async route => {
    if (missing) return route.fulfill({ status: 404 })
    await ready
    await route.fulfill({
      contentType: 'text/javascript',
      body: `
        export function analytics(game) {
          const calls = window.analyticsCalls ??= []
          calls.push(game)
          const record = method => (...args) => {
            calls.push([method, ...args])
            return fetch('/api/analytics', { method: 'POST' })
          }
          return {
            start: record('start'), pause: record('pause'), resume: record('resume'),
            finish: record('finish'), quit: record('quit'),
          }
        }
      `,
    })
  })
}

export async function checkAnalytics(page, options, ...actions) {
  await page.waitForFunction(() => !!window.analyticsCalls, null, { timeout: 3000, polling: 20 })
  const expected = actions.map(action => action === 'start' ? ['start', options] : [action])
  assert.deepEqual(await page.evaluate(() => window.analyticsCalls), ['rally-bay', ...expected])
}
