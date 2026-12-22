import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { Matrix4, SphereGeometry, Vector3 } from 'three'
import { BED, RADIUS } from '../src/ball.js'
import { makeAthlete } from './athlete.js'

export const launch = () => chromium.launch({
  args: process.platform === 'darwin' ? ['--enable-gpu', '--use-angle=metal'] : ['--enable-unsafe-swiftshader'],
})
const athlete = await makeAthlete()
let body
athlete.actor.traverse(node => { if (node.isSkinnedMesh) body = node.skeleton })

// Take control of frame time outside the application. Observe the actual
// skin palette and moving sphere upload, without a debug API in the game.
function observe({ joints, sphere, realtime }) {
  const gl = WebGL2RenderingContext.prototype
  const upload = gl.texSubImage2D, buffer = gl.bufferSubData
  let palette, ball
  gl.texSubImage2D = function (...args) {
    const data = args.at(-1)
    if (data instanceof Float32Array && data.length === 16 * joints) palette = Array.from(data)
    return upload.apply(this, args)
  }
  gl.bufferSubData = function (...args) {
    const [, , data, first, count] = args
    if (count === sphere) {
      // Mean of opposite poles. The second upload (normals) has length
      // one at each vertex, unlike the 48 mm position offsets.
      const last = first + count - 3
      const centre = [0, 1, 2].map(k => (data[first+k] + data[last+k]) / 2)
      if (Math.hypot(...centre.map((v, k) => v - data[first+k])) < .1) ball = centre
    }
    return buffer.apply(this, args)
  }
  const real = requestAnimationFrame.bind(window)
  // The initial frequency of the felt transient identifies each contact.
  const tune = AudioParam.prototype.setValueAtTime
  let contacts = 0, swings = 0
  AudioParam.prototype.setValueAtTime = function (hz, t) {
    if (hz === 850) contacts++
    if (hz === 335) swings++
    return tune.call(this, hz, t)
  }
  if (realtime) {
    const frames = window.cues = []
    window.requestAnimationFrame = fn => real(t => {
      fn(t)
      if (contacts > frames.length) frames.push({ palette, ball })
    })
    return
  }
  const pending = []
  let now = performance.now()
  window.requestAnimationFrame = fn => pending.push(fn)
  window.tick = ms => new Promise(resolve => real(() => {
    now += ms
    for (const fn of pending.splice(0)) fn(now)
    const el = id => document.getElementById(id)
    resolve({
      palette, ball, contacts, swings, score: [+el('nearScore').textContent, +el('farScore').textContent],
      server: +el('costa').classList.contains('server'),
      now: !el('hint').hidden && el('hint').classList.contains('now'),
      streak: +el('streak').textContent, best: +el('best').textContent,
      hint: el('hint').hidden ? null : el('hint').querySelector('span').textContent,
      shot: el('readout').hidden ? null : el('readout').querySelector('span').textContent,
      power: el('serveMeter').hidden ? null : +el('serveMeter').getAttribute('aria-valuenow'),
      load: el('shotMeter').hidden ? null : +el('shotMeter').getAttribute('aria-valuenow'),
      feedback: el('feedback').hidden ? null : el('feedback').querySelector('strong').textContent,
      speed: el('feedback').querySelector('span').textContent,
      state: document.body.dataset.state, renderer: el('scene').dataset.mode,
    })
  }))
}

export async function inspect(page, ends = 1, realtime = false) {
  await page.addInitScript(observe, {
    joints: ends * (body.bones.length + 1), realtime,
    sphere: new SphereGeometry(RADIUS, 24, 12).attributes.position.array.length,
  })
}

const at = (index, end) => (index + (body.bones.length + 1) * end) * 16

export function bed(frame, end = 0) {
  return new Matrix4().fromArray(frame.palette, at(body.bones.length, end))
}

export function joint(frame, name, end = 0) {
  const i = body.bones.findIndex(b => b.name === name)
  const world = new Matrix4().fromArray(frame.palette, at(i, end)).multiply(body.boneInverses[i].clone().invert())
  return new Vector3().setFromMatrixPosition(world)
}

export function checkStrings(frame, before, end = 0) {
  const centre = new Vector3().setFromMatrixPosition(bed(frame, end))
  const local = new Vector3(...frame.ball).applyMatrix4(bed(frame, end).invert())
  const offset = Math.hypot(local.x / BED.length, local.y / BED.width)
  assert.ok(offset <= 1, 'ball outside the moving oval ' + offset)
  const gap = Math.abs(local.z) - RADIUS
  assert.ok(Math.abs(gap) < .00051, 'visible ball / string gap of ' + gap)
  if (before) {
    const swing = new Vector3().setFromMatrixPosition(bed(before, end)).z - centre.z
    assert.ok((end ? -swing : swing) > .06, 'stationary racket')
  }
  const reach = centre.distanceTo(joint(frame, 'hand_r', end))
  assert.ok(Math.abs(reach - athlete.reach) < .001, 'handle detached')
  if (centre.y < 2) {
    assert.ok(Math.min(joint(frame, 'foot_r', end).y, joint(frame, 'foot_l', end).y) < .13, 'both feet in air')
  }
  return Math.round(offset * 100)
}

export async function input(page, touch) {
  const keyboard = page.keyboard
  let key
  if (!touch) return {
    hold(kind = 'drive') {
      key = kind === 'slice' ? 'ShiftLeft' : kind === 'lob' ? 'l' : 'Space'
      return keyboard.down(key)
    },
    release: () => keyboard.up(key),
    async move(keys) {
      for (const key of ['w', 'a', 's', 'd']) await keyboard[keys.includes(key) ? 'down' : 'up'](key)
    },
  }
  const client = await page.context().newCDPSession(page)
  const rect = async id => page.locator('#' + id).boundingBox()
  const stick = await rect('stick')
  const finger = (id, box, x = 0, y = 0) => ({ id, x: box.x + box.width * (.5 + x * .37), y: box.y + box.height * (.5 + y * .37) })
  let thumb, button
  const send = type => client.send('Input.dispatchTouchEvent', { type, touchPoints: [thumb, button].filter(Boolean) })
  return {
    async hold(kind = 'drive') {
      button = finger(2, await rect(kind === 'drive' ? 'swing' : kind))
      return send('touchStart')
    },
    release() { button = undefined; return send('touchEnd') },
    async move(keys) {
      if (!keys && !thumb) return
      if (!keys) { thumb = undefined; return send('touchEnd') }
      if (!thumb) { thumb = finger(1, stick); await send('touchStart') }
      thumb = finger(1, stick, +keys.includes('d') - keys.includes('a'), +keys.includes('s') - keys.includes('w'))
      await send('touchMove')
    },
  }
}
