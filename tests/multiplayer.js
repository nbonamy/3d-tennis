import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { checkStrings, inspect, launch } from './browser.js'
import { checkAnalytics, stubAnalytics } from './analytics.js'

const base = process.env.GAME_URL || 'http://127.0.0.1:4199/'
const out = process.env.CAPTURES || '.check/rooms'
await mkdir(out, { recursive: true })
const browser = await launch()
const relay = !!process.env.RELAY
const errors = []
const snap = (page, name) => page.screenshot({path: out + '/' + name + '.jpg', quality: 94})
const click = (p, name) => p.getByRole('button', { name, exact: true }).click()
const wait = (p, state) => p.waitForSelector('body[data-state=' + state + ']')
const text = (p, selector) => p.locator(selector).textContent()
const waitForReturn = p => p.waitForFunction(() => {
  const shot = document.getElementById('readout')
  return !shot.hidden && shot.querySelector('span').textContent === 'Forehand'
})
async function windowSeat() {
  const page = await browser.newPage({ viewport: { width: 1130, height: 735 } })
  await stubAnalytics(page)
  await inspect(page, 2, true)
  page.setDefaultTimeout(7500)
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', e => { if (e.type() === 'error') errors.push(e.text().slice(-320)) })
  // Close the guest transport once to exercise the room's resume path.
  await page.addInitScript(relay => {
    if (relay) delete window.RTCPeerConnection
    const original = window.WebSocket
    window.connections = 0
    window.sessions = []
    window.direct = 0
    if (window.RTCDataChannel) {
      const send = RTCDataChannel.prototype.send
      RTCDataChannel.prototype.send = function (data) {
        if (this.label === 'game') window.direct++
        return send.call(this, data)
      }
    }
    window.WebSocket = class extends original {
      constructor(...args) {
        super(...args)
        if (this.url.endsWith('/api/realtime')) {
          window.roomSocket = this
          window.connections++
        }
      }
      send(data) {
        if (this === window.roomSocket) {
          const { type, game, maxPlayers } = JSON.parse(data)
          if (['create', 'join', 'resume'].includes(type)) window.sessions.push([type, game, maxPlayers ?? null])
        }
        return super.send(data)
      }
    }
  }, relay)
  await page.goto(base)
  await wait(page, 'menu')
  await click(page, 'Play a friend')
  return page
}
const players = []
try {
  const [host, guest] = await Promise.all([windowSeat(), windowSeat()])
  players.push(host, guest)
  const both = state => Promise.all(players.map(p => wait(p, state)))
  await click(host, 'Create room')
  await host.waitForSelector('#lobby')
  const code = await text(host, '#roomCode')
  assert.match(code, /^[A-Z2-9]{6}$/)
  assert.ok(await host.locator('#playOnline').isDisabled())
  await guest.getByLabel('Join with a code').fill(code.toLowerCase())
  await click(guest, 'Join room')
  await host.waitForSelector('#playOnline:enabled')
  for (const p of players) await checkAnalytics(p)
  await snap(host, 'connected')
  await click(host, 'Start match')
  await both('playing')
  assert.equal(await text(guest, '#costa span'), 'You')
  assert.equal(await text(host, '#riva span'), 'You')
  await host.keyboard.down('Space')
  await guest.keyboard.press('Space')
  await guest.waitForFunction(() => +document.getElementById('serveMeter').getAttribute('aria-valuenow') > 80)
  await Promise.all([snap(host, 'host'), snap(guest, 'guest')])
  await guest.keyboard.press('Space')
  await host.waitForSelector('#shotMeter.full')
  await waitForReturn(host)
  await host.keyboard.up('Space')
  assert.ok(await host.locator('#shotMeter').isHidden())
  await snap(host, 'return')
  await guest.keyboard.down('ShiftLeft')
  await guest.waitForFunction(() => {
    const meter = document.getElementById('shotMeter')
    return !meter.hidden && +meter.getAttribute('aria-valuenow') > 30
  })
  await snap(guest, 'charge')
  await guest.keyboard.up('ShiftLeft')
  await guest.waitForFunction(() => document.querySelector('#readout span').textContent === 'Slice')
  assert.ok(await guest.locator('#shotMeter').isHidden())
  await snap(guest, 'counter')
  const impacts = []
  for (const p of players) {
    await p.waitForFunction(() => document.getElementById('farScore').textContent === '1')
    assert.equal(await text(p, '#nearScore'), '0')
    const frames = await p.evaluate(() => window.cues)
    assert.equal(frames.length, 3, 'one sound per strike')
    impacts.push(frames.map((frame, i) => checkStrings(frame, null, [1, 0, 1][i])))
  }
  assert.deepEqual(impacts[0], impacts[1], 'both displays show the same three contacts')
  for (const p of players) assert.equal(await p.evaluate(() => window.direct > 0), !relay)
  console.log('Room created and joined. Guest served, host returned, guest countered. Both seats scored 0–1.')
  await guest.keyboard.press('Escape')
  await both('paused')
  await click(host, 'Resume')
  await both('playing')
  const count = await guest.evaluate(() => window.connections)
  await guest.evaluate(() => window.roomSocket.close(3002, 'resume test'))
  await both('paused')
  await guest.waitForFunction(n => window.connections > n, count)
  await guest.waitForSelector('#resume:enabled')
  await click(guest, 'Resume')
  await both('playing')
  assert.equal(await text(guest, '#farScore'), '1')
  assert.deepEqual(await host.evaluate(() => window.sessions), [['create', 'rally-bay', 2]])
  assert.deepEqual(await guest.evaluate(() => window.sessions), [['join', 'rally-bay', null], ['resume', 'rally-bay', null]])
  console.log('Verified rally-bay for two seats over', relay ? 'WebSocket' : 'WebRTC')
  await host.keyboard.press('r')
  for (const p of players) await p.waitForFunction(() => document.getElementById('farScore').textContent === '0')
  await guest.keyboard.press('Escape')
  await both('paused')
  await click(guest, 'Main menu')
  await both('menu')
  await host.waitForSelector('#roomError')
  for (const p of players) {
    await checkAnalytics(p, { mode: 'online', multiplayer: true },
      'start', 'pause', 'resume', 'pause', 'resume', 'start', 'pause', 'quit')
  }
  console.log('Pause from either seat, reconnect with score, restart and departure passed.')
  assert.deepEqual(errors, [])
} catch (e) {
  console.log('Browser errors', errors)
  for (const [i, p] of players.entries()) {
    console.log(i, await p.locator('body').innerText())
    await snap(p, 'failure' + i)
  }
  throw e
} finally {
  await browser.close()
}
