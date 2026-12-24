import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { bed, checkStrings, input, inspect, joint, launch } from './browser.js'
import { checkAnalytics, stubAnalytics } from './analytics.js'

const url = new URL(process.env.GAME_URL || 'http://127.0.0.1:4199/')
const output = process.env.CAPTURES || '.check/screens'
await mkdir(output, { recursive: true })
const browser = await launch()
const errors = []

// Check the actual drawn pose after the run. A clean contact alone can
// still hide a cramped hitting arm or a trailing hand in the way.
function checkBackhand(frame, twoHands) {
  const wrist = joint(frame, 'hand_r'), elbow = joint(frame, 'lowerarm_r')
  const forearm = wrist.clone().sub(elbow)
  const angle = forearm.angleTo(joint(frame, 'upperarm_r').sub(elbow)) * 180 / Math.PI
  assert.ok(angle > (twoHands ? 110 : 140), 'cramped elbow at ' + angle)
  const local = bed(frame).invert()
  const guide = joint(frame, 'middle_01_l').applyMatrix4(local)
  if (twoHands) {
    assert.ok(guide.x > -.39 && guide.x < -.28 && Math.hypot(guide.y, guide.z) < .05)
  } else {
    assert.ok(joint(frame, 'hand_l').z > wrist.z + .9, 'free hand did not clear the swing')
    assert.ok(joint(frame, 'foot_l').z > joint(frame, 'foot_r').z + .54, 'missing step across')
    const shaft = forearm.transformDirection(local)
    assert.ok(shaft.x < .73, 'shaft aligned with the forearm')
  }
}

async function play(label, width, height, touch, basic = false) {
  const page = await browser.newPage({ viewport: { width, height }, hasTouch: touch, isMobile: touch })
  await stubAnalytics(page)
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', e => { if (['error', 'warning'].includes(e.type())) errors.push(e.text()) })
  page.on('request', r => {
    const request = new URL(r.url())
    if (/^https?:$/.test(request.protocol) && request.origin !== url.origin) errors.push('External request ' + r.url().slice(0, 256))
  })
  await inspect(page)
  let f
  const tick = async (ms = 0) => { f = await page.evaluate(t => window.tick(t), ms); return f }
  async function advance(ms) {
    while (ms > .01) {
      const dt = Math.min(80, ms)
      await tick(dt)
      ms -= dt
    }
  }
  async function until(fn, timeout = 4000, step = 60) {
    while (!fn(f) && timeout > 0) { await tick(step); timeout -= step }
    assert.ok(fn(f), JSON.stringify({ ...f, palette: undefined }))
  }
  const click = async name => {
    const b = page.getByRole('button', { name, exact: true })
    await (touch ? b.tap() : b.click())
  }
  const snap = name => page.screenshot({path: output + '/' + label + '-' + name + '.jpg', quality: 95, animations: 'disabled'})
  const target = new URL(url)
  if (basic) target.searchParams.set('basic', '')
  await page.goto(target.href)
  await page.waitForSelector('#start')
  await tick()
  assert.equal(f.state, 'menu')
  if (basic) assert.equal(f.renderer, 'basic')
  await snap('menu')
  await click('How to play')
  assert.ok(await page.getByRole('dialog', { name: 'How to play' }).isVisible())
  await snap('controls')
  await page.keyboard.press('Escape')
  await click('Mute sound')
  await click('Enable sound')
  await click('Practice')
  await page.waitForSelector('body[data-state=playing]')
  await tick()
  assert.equal(f.state, 'playing')
  const drive = await input(page, touch)
  const offsets = []
  // Signed key durations in milliseconds, first across then in depth.
  // Play the reverse inputs between feeds to recover manually.
  const runs = [
    [0, 0], [-172, -67], [316, -218], [-431, 225], [222, -461], [-563, 61],
    [688, 167], [-286, -470], [490, 308], [-680, 289], [50, 331], [645, -406],
    [-193, 335], [377, -279], [-694, -244], [63, 87],
  ]
  async function run(x, z, sprint = false) {
    for (const [axis, ms] of [x, z].entries()) {
      if (!ms) continue
      await drive.move(axis ? ms < 0 ? 'w' : 's' : ms < 0 ? 'a' : 'd')
      await advance(Math.round(Math.abs(ms) * .12) / .12)
      if (sprint && !axis) await snap('sprint')
      await drive.move('')
      if (!axis && z) await advance(190)
    }
  }
  for (const [i, [x, z]] of runs.slice(0, touch ? 3 : runs.length).entries()) {
    await until(f => f.hint !== null)
    await run(x, z, i === 6)
    await drive.hold(i === 1 ? 'slice' : i === 2 ? 'lob' : 'drive')
    await advance(75)
    if (i > 1) await drive.release()
    if (!i) {
      await drive.move('d')
      await advance(265)
      assert.ok(f.load > 40 && f.load < 60)
      await snap('prepare')
      await advance(485)
      assert.equal(f.load, 100)
      await snap('power')
    }
    await until(f => f.ball[1] < .16 && f.ball[2] > 0, 3000, 22)
    if (!i) await snap('bounce')
    // Keep at least one full frame of motion before the collision.
    // The impact can fall at the very beginning of the last 20 ms.
    let before = f, previous = f
    for (let n = 0; n < 34 && !f.feedback; n++) {
      before = previous
      previous = f
      await tick(20)
    }
    if (!i) await drive.move('')
    if (i <= 1) await drive.release()
    assert.equal(f.load, null)
    if (i <= 1) assert.equal(f.feedback, 'Power!')
    else assert.match(f.feedback, /^(Perfect!|Good)$/, 'feed ' + (i + 1) + ': ' + f.feedback)
    assert.equal(f.contacts, i + 1)
    assert.equal(f.swings, i + 1)
    assert.match(f.speed, /^\d+ km\/h$/)
    if (!i) assert.ok(parseInt(f.speed) >= 140)
    offsets.push(checkStrings(f, before))
    if (i === 1 || i === 9) checkBackhand(f, i === 1)
    if ([0, 1, 6, 9].includes(i)) {
      await snap(['forehand', 'two-handed'][i] || (i === 6 ? 'low-forehand' : 'one-handed'))
    }
    const impact = f.ball
    await advance(175)
    assert.ok(f.ball[2] < impact[2] - 1, 'ball did not return toward machine')
    if (i === 2) {
      await advance(835)
      assert.ok(f.ball[1] > 4)
      await snap('lob')
    }
    if (!i) {
      await snap('return')
      await advance(470)
      assert.ok(f.ball[0] > 1.45, 'right aim was ignored')
    }
    if (i && i !== 2) await advance(240)
    await run(-x, -z)
    await advance(190)
    await until(f => f.streak === i + 1, 2300)
    assert.equal(f.best, i + 1)
  }

  await until(f => f.hint !== null)
  await until(f => f.feedback === 'No swing')
  assert.equal(f.streak, 0)
  await snap('miss')
  if (touch) await click('Pause')
  else await page.keyboard.press('Escape')
  await tick()
  assert.equal(f.state, 'paused')
  await snap('pause')
  const paused = f.ball
  await advance(400)
  assert.deepEqual(f.ball, paused)
  await click('Resume')
  await tick()
  assert.equal(f.state, 'playing')
  if (touch) await click('Restart practice')
  else await page.keyboard.press('r')
  await tick()
  assert.equal(f.streak, 0)
  assert.equal(f.best, offsets.length)
  assert.ok(Math.abs(joint(f, 'pelvis').x) < .05)
  assert.ok(f.ball[2] < -12)
  await click('Pause')
  await click('Main menu')
  await page.waitForSelector('body[data-state=menu]')
  assert.equal((await tick()).state, 'menu')
  await checkAnalytics(page, { mode: 'practice', multiplayer: false },
    'start', 'pause', 'resume', 'start', 'pause', 'quit')
  console.log(label, f.renderer, offsets.length, 'in, miss, pause, reset, menu. Offsets (% of string radius)', offsets)
  await page.close()
}
try {
  await play('desktop', 1440, 900, false)
  await play('phone', 390, 844, true)
  await play('landscape', 844, 390, true, true)
} finally {
  await browser.close()
  if (errors.length) console.log(errors)
}
assert.deepEqual(errors, [])
