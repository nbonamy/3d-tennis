import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { checkStrings, input, inspect, joint, launch } from './browser.js'
import { checkAnalytics, stubAnalytics } from './analytics.js'

const url = process.env.GAME_URL || 'http://127.0.0.1:4199/'
const out = process.env.CAPTURES || '.check/screens'
await mkdir(out, { recursive: true })
const browser = await launch()
const errors = []

async function keyboardNavigation() {
  const page = await browser.newPage({ viewport: { width: 320, height: 568 }, reducedMotion: 'reduce' })
  await stubAnalytics(page, { missing: true })
  page.on('pageerror', e => errors.push(e.message))
  const press = key => page.keyboard.press(key)
  async function focus(id, ...keys) {
    for (const key of keys) await press(key)
    assert.equal(await page.evaluate(() => document.activeElement.id), id)
  }
  try {
    await page.goto(url)
    await page.waitForSelector('#start')
    await press('m')
    assert.ok(await page.getByRole('button', { name: 'Enable sound' }).isVisible())
    await press('m')
    await focus('start', 'Tab')
    await focus('friend', 'Tab')
    await focus('closeFriends', 'Enter')
    await focus('shared', 'Tab')
    await focus('playLocal', 'Enter')
    await press('Enter')
    await page.waitForSelector('#costa.server')
    for (const [width, height] of [[320, 568], [568, 320]]) {
      await page.setViewportSize({ width, height })
      const score = await page.locator('#score').boundingBox()
      const controls = await page.locator('#controls').boundingBox()
      assert.ok(score.x + score.width < controls.x, 'score and pause controls overlap at ' + width)
    }
    assert.match(await page.locator('#score').ariaSnapshot(), /Serving/)
    await focus('resume', 'Escape')
    await focus('guide', 'Tab', 'Tab')
    await focus('dismiss', 'Enter')
    assert.ok(await page.locator('#instructions').getByText(/Enter for Costa/).isVisible())
    await focus('guide', 'Escape')
    await focus('back', 'Tab')
    await press('Enter')
    await page.waitForSelector('body[data-state=menu]')
    console.log('Keyboard navigation, sound, score, pause, help and menu passed.')
  } finally {
    await page.close()
  }
}

async function netRally() {
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } })
  await stubAnalytics(page, { offline: true })
  page.on('pageerror', e => errors.push(e.message))
  await inspect(page, 2)
  const press = key => page.keyboard.press(key)
  const snap = label => page.screenshot({path: out + '/net-' + label + '.jpg', quality: 95, animations: 'disabled'})
  const tick = ms => page.evaluate(t => window.tick(t), ms)
  const shots = []
  const held = []
  async function prepare(...keys) {
    for (const key of keys) {
      await page.keyboard.down(key)
      held.push(key)
    }
  }
  async function release() {
    for (const key of held.splice(0)) await page.keyboard.up(key)
  }
  try {
    await page.goto(url)
    await page.locator('#friend').click()
    await page.locator('#shared').click()
    await page.locator('#playLocal').click()
    let f = await tick(0), last
    await press('Enter')
    await prepare('Space')
    for (let i = 0; i < 42; i++) {
      f = await tick(20)
      if (i === 25) await release()
    }
    await press('Enter')
    let lob = false, running = 0
    for (let n = 0; n < 540 && shots.length < 8; n++) {
      const before = last
      last = f
      f = await tick(20)
      running += 20
      if (shots.length === 2 && running === 620) await page.keyboard.up('a')
      if (shots.length === 4 && running === 560) await page.keyboard.up('a')
      if (shots.length === 4 && running === 880) await page.keyboard.up('ArrowUp')
      if (held.length && f.load >= 74 && shots.length < 7) await release()
      if (f.contacts === 5 && !lob && f.ball[1] > 3.35) {
        lob = true
        await snap('lob')
      }
      if (f.contacts === last.contacts) continue
      running = 0
      shots.push(f.shot)
      checkStrings(f, before, shots.length % 2)
      await release()
      if (shots.length === 1) {
        assert.ok(f.load >= 72 && f.load < 80)
      } else if (shots.length === 2) {
        await prepare('Enter')
        await page.keyboard.down('w')
        await page.keyboard.down('a')
      } else if (shots.length === 3) {
        await page.keyboard.up('w')
        await prepare('ShiftLeft')
        await snap('approach')
      } else if (shots.length === 4) {
        assert.ok(f.ball[2] < 7.5 && f.ball[1] > .4)
        await snap('volley')
        await page.keyboard.down('w')
        await page.keyboard.down('a')
        await page.keyboard.down('ArrowUp')
        await prepare('ShiftRight', 'Enter')
      } else if (shots.length === 5) {
        await page.keyboard.up('w')
        await prepare('Space')
      } else if (shots.length === 6) {
        assert.ok(f.ball[2] < 4.5 && f.ball[1] > 2.45, 'overhead at ' + f.ball)
        await snap('smash')
        await prepare('Enter')
      } else if (shots.length === 7) {
        await prepare('Space')
      } else if (shots.length === 8) await snap('block')
    }
    assert.ok(lob)
    assert.deepEqual(shots, ['Serve', 'Forehand', 'Backhand', 'Volley', 'Lob', 'Smash', 'Backhand', 'Volley'])
    await checkAnalytics(page, { mode: 'shared', multiplayer: true }, 'start')
    console.log('Shared-keyboard rally', shots.join(' → '))
  } catch (e) {
    console.log('Net play', shots)
    await snap('failure')
    throw e
  } finally { await page.close() }
}

async function match(label, { width, height }, touch = false, shared = false) {
  const page = await browser.newPage({ viewport: { width, height }, hasTouch: touch, isMobile: touch })
  // Hold the module through the first shared match, retry and exit.
  const client = shared ? Promise.withResolvers() : null
  await stubAnalytics(page, { ready: client?.promise })
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', e => { if (['error', 'warning'].includes(e.type())) errors.push(e.text()) })
  await inspect(page, 2)
  const click = name => page.getByRole('button', { name, exact: true })[touch ? 'tap' : 'click']()
  const snap = name => page.screenshot({path: out + '/' + label + '-' + name + '.jpg', quality: 95, animations: 'disabled'})
  const press = key => page.keyboard.press(key)
  let f, before, previous, missedSwings = 0
  const strikes = []
  async function tick(ms = 0) {
    before = previous
    previous = f
    f = await page.evaluate(t => window.tick(t), ms)
    if (f.contacts > (previous?.contacts ?? 0)) {
      const end = +(f.ball[2] < 0)
      checkStrings(f, before, end)
      strikes.push(end)
      assert.equal(f.swings, f.contacts + missedSwings)
    }
  }
  async function advance(ms) {
    for (; ms > 0; ms -= 75) await tick(Math.min(ms, 75))
  }
  async function until(fn, timeout = 4000, step = 65) {
    while (!fn(f) && timeout > 0) { await tick(step); timeout -= step }
    assert.ok(fn(f), JSON.stringify({ ...f, palette: undefined }))
  }
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('#start')
    await tick()
    if (shared) {
      await click('Play a friend')
      await snap('friends')
      await click('Share keyboard')
      await snap('keys')
      await click('Start match')
    } else if (touch) await click('Play computer')
    else await press('Enter')
    await tick()
    assert.equal(f.state, 'playing')
    assert.equal(f.server, 1)
    const drive = await input(page, touch)
    const startX = joint(f, 'pelvis').x
    if (shared) {
      await drive.hold()
      await press('Enter')
      await until(f => f.now, 1500, 25)
      assert.match(f.hint, /Costa.*Serve!/)
      assert.ok(f.power > 91)
      await press('Enter')
    }
    // The engine skips unchanged transforms. The first ball update can
    // arrive after play starts, when the server starts to move.
    await until(f => f.ball?.[1] > 2.45)
    await snap('toss')
    await until(f => f.contacts === 1, 1500, 20)
    assert.ok(f.ball[1] > 2.45)
    await snap('serve')
    if (shared) await drive.release()
    await until(f => f.ball[1] < .15 && f.ball[2] > 0, 1800, 20)
    await snap('bounce')
    if (!shared) {
      // A new player may wait to see the bounce before pressing. The
      // receiver must stay put until the player chooses to move.
      assert.equal(f.hint, 'Hit now')
      assert.ok(Math.abs(joint(f, 'pelvis').x - startX) < .1)
      await advance(230)
      await drive.hold()
      await tick(30)
      assert.equal(f.hint, null)
      await drive.release()
    }
    await until(f => f.contacts === 2, 750, 20)
    assert.equal(f.shot, 'Forehand')
    await snap('return')
    if (shared) {
      await press('Enter')
      await page.keyboard.down('ArrowRight')
    }
    await until(f => f.contacts === 3, 2000, 20)
    if (shared) await page.keyboard.up('ArrowRight')
    await snap('counter')
    assert.deepEqual(strikes, [1, 0, 1])
    if (shared) {
      await advance(480)
      assert.ok(f.ball[0] > 1, 'Costa must aim right on screen')
    }
    await until(f => f.score[1] === 1)
    assert.deepEqual(f.score, [0, 1])
    assert.equal(f.feedback, shared ? 'Costa scores' : 'No swing')
    await snap('miss')
    await until(f => f.hint?.includes('Toss to serve'))
    assert.equal(f.server, 0)
    await drive.hold()
    await drive.release()
    await drive.move('d')
    await until(f => f.now, 1500, 25)
    await snap('aim')
    await drive.hold()
    await drive.release()
    await drive.move('')
    await until(f => f.contacts === 4, 1600, 25)
    assert.ok(f.ball[1] > 2.4 && f.ball[2] > 11.88)
    await snap('overhead')
    await advance(480)
    assert.ok(f.ball[0] > 1.4)
    if (shared) {
      await until(f => f.score[0] === 1)
      assert.deepEqual(f.score, [1, 1])
      assert.equal(f.feedback, 'Riva scores')
    }
    if (touch) await click('Restart match')
    else await press('r')
    await tick()
    assert.deepEqual(f.score, [0, 0])
    assert.ok(Math.abs(joint(f, 'pelvis').x - startX) < .1)
    if (!shared) {
      // The same opening serve can be put away into the open corner.
      const start = f.contacts
      await drive.hold()
      await advance(75)
      await drive.move('d')
      await until(f => f.load === 100)
      await snap('max')
      await until(f => f.contacts === start + 2, 4000, 25)
      assert.equal(f.load, null)
      const speed = Number(await page.locator('#readout.power b').textContent())
      assert.ok(speed >= 140)
      await drive.move('')
      await drive.release()
      await snap('power')
      await advance(185)
      await snap('drive')
      await until(f => f.score[0] + f.score[1] > 0)
      assert.deepEqual(f.score, [1, 0])
      assert.equal(f.contacts, start + 2)
      // Costa swings late at the passing shot. The whoosh must have
      // no corresponding impact, even on a restart of the tiebreak.
      missedSwings++
      assert.equal(f.swings, f.contacts + missedSwings)
      await snap('winner')
      console.log(label, speed, 'km/h into the open corner for a clean winner')
      if (touch) await click('Restart match')
      else await press('r')
      await tick()
    }
    if (!touch && !shared) {
      // Play the entire tiebreak through the menu, using live serves
      // and letting the computer put every return away.
      for (let n = 0; f.state === 'playing' && n < 1000; n++) {
        if (f.hint === 'Toss to serve') {
          await drive.hold()
          await advance(350)
          await drive.release()
        }
        await tick(80)
      }
      assert.equal(f.state, 'finished')
      assert.ok(f.score[1] >= 7 && f.score[1] - f.score[0] >= 2)
      await snap('finished')
      await click('Rematch')
      await tick()
      assert.deepEqual(f.score, [0, 0])
    }
    if (touch) await click('Pause')
    else await press('Escape')
    await tick()
    assert.equal(f.state, 'paused')
    await click('Main menu')
    await tick()
    assert.equal(f.state, 'menu')
    if (shared) {
      client.resolve()
      await checkAnalytics(page, { mode: 'shared', multiplayer: true }, 'start', 'start', 'pause', 'quit')
    } else {
      await checkAnalytics(page, { mode: 'computer', multiplayer: false },
        'start', 'start', 'start', ...(touch ? [] : ['finish', 'start']), 'pause', 'quit')
    }
    console.log(label, strikes.length, 'contacts on the moving strings, point, service change, reset and exit')
  } catch (e) {
    console.log(label, strikes, { ...f, palette: undefined })
    await snap('failure')
    throw e
  } finally {
    await page.close()
  }
}
try {
  await netRally()
  await keyboardNavigation()
  await match('match', { width: 1440, height: 900 })
  await match('shared', { width: 1280, height: 768 }, false, true)
  await match('mobile', { width: 390, height: 844 }, true)
} finally {
  await browser.close()
  if (errors.length) console.log(errors)
}
assert.deepEqual(errors, [])
