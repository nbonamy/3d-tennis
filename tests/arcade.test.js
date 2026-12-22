import test from 'node:test'
import assert from 'node:assert/strict'
import { Quaternion, Vector3 } from 'three'
import { feed, RADIUS, sampleArc, shot } from '../src/ball.js'
import { Player, STEP } from '../src/player.js'
import { Match } from '../src/match.js'
import { receiveArc } from '../src/rally.js'
import { makeAthlete } from './athlete.js'

const [near, far] = await Promise.all([makeAthlete(), makeAthlete()])

function attempt({ f = feed(0), at = .75, tap = true, kind = 'drive', aim, position } = {}) {
  const p = new Player(near)
  if (position) {
    Object.assign(p.player, position)
    near.reset(p.player)
  }
  p.receive(f)
  while (p.t < f.hitTime + .5) {
    if (p.t >= at && !p.preparing && !p.release) {
      p.hold(true, kind)
      if (tap) p.hold(false)
    }
    p.advance(p.t >= at + .07 ? aim : undefined)
    if (p.incoming() || p.contact) break
  }
  return p
}

function struck(p) {
  assert.ok(p.contact, 'miss at ' + p.t)
  const local = p.ball.clone().applyMatrix4(p.athlete.bed.clone().invert())
  assert.ok(Math.abs(Math.abs(local.z) - RADIUS) < .0005)
  assert.ok(p.contact.offset <= 1)
  assert.ok(p.arc.origin.distanceTo(p.ball) < .0001)
}

test('one press commits to one stroke, aiming afterwards works with a tap or a hold', () => {
  for (const tap of [false, true]) {
    const p = attempt({ tap, aim: { x: 1, z: 0 } })
    struck(p)
    assert.ok(sampleArc(p.arc, p.arc.duration).x > 3.2)
    assert.ok(p.quality >= .92)
  }
})

test('holding adds pace to the same well-placed return, releasing banks the charge', () => {
  const play = duration => {
    const p = new Player(near)
    p.receive(feed(0), .83)
    p.hold(true)
    let banked
    for (let n = 0; n < 180 && !p.contact; n++) {
      if (n === duration) {
        p.hold(false)
        banked = p.charge
      }
      p.advance({ x: 1, z: 0 })
      if (banked !== undefined) assert.equal(p.charge, banked)
      if (p.incoming()) break
    }
    struck(p)
    assert.equal(p.charging, false)
    assert.equal(p.player.x, 0)
    return p
  }
  const tap = play(0), half = play(42), full = play(Infinity)
  const banked = play(84)
  assert.equal(tap.charge, 0)
  assert.ok(half.charge > .35 && half.charge < .65)
  assert.equal(full.charge, 1)
  assert.equal(banked.charge, 1)
  assert.equal(banked.speed, full.speed)
  assert.ok(tap.speed + 6 < half.speed)
  assert.ok(full.speed >= 140 && full.speed > half.speed + 40, 'full drive ' + full.speed)
  assert.ok(sampleArc(full.arc, full.arc.duration).z < -10.3, 'power shot falls short')
  assert.ok(full.arc.duration < half.arc.duration * .78)
  for (const p of [tap, half]) {
    assert.ok(Math.abs(p.quality - full.quality) < .02)
    assert.ok(Math.abs(p.hitAt - full.hitAt) < STEP)
    assert.ok(Math.abs(sampleArc(p.arc, p.arc.duration).x - sampleArc(full.arc, full.arc.duration).x) < .02)
  }
  const late = attempt({ at: 1.77, tap: false })
  struck(late)
  assert.ok(late.charge < half.charge && late.speed < tap.speed)
  full.receive(feed(1))
  assert.equal(full.charge, 0)
  assert.equal(full.charging, false)
})

test('a queued return of serve counts only time held and never moves the receiver', () => {
  const g = new Match(near, far, undefined, 31, false)
  g.hold(true)
  for (let i = 0; i < 36; i++) g.step({ x: 1, z: 0 })
  const charge = g.near.charge
  assert.ok(charge > .3 && charge < .6)
  g.hold(false)
  g.hold(true, 1)
  for (let i = 0; i < 400 && g.rally < 2; i++) g.step()
  assert.equal(g.rally, 2)
  assert.equal(g.near.charge, charge)
  assert.equal(g.near.player.x, 1.56)
  assert.equal(g.far.charge, 0)
})

test('arriving early beats a late or running block, pressing after the ball passes cannot rescue it', () => {
  const set = attempt()
  const late = attempt({ at: 1.65 })
  struck(late)
  assert.ok(set.speed > late.speed + 14)
  assert.ok(!attempt({ at: 2 }).contact)
})
test('slice stays down, a drop slice lands short, a lob clears an advancing player', () => {
  const drive = attempt()
  struck(drive)
  const slice = attempt({ kind: 'slice' })
  struck(slice)
  const drop = attempt({ kind: 'slice', aim: { x: .7, z: 1 } })
  struck(drop)
  const lob = attempt({ kind: 'lob' })
  struck(lob)
  assert.ok(slice.speed < drive.speed - 8)
  assert.ok(receiveArc(slice.arc).rebound.y < receiveArc(drive.arc).rebound.y * .83)
  assert.ok(Math.abs(sampleArc(drop.arc, drop.arc.duration).z) < 4.5)
  assert.ok(sampleArc(lob.arc, lob.arc.duration / 2).y > 4)
})
test('a player who has closed in can volley before the bounce and smash a short lob', () => {
  const from = new Vector3(0, .95, 10.1)
  for (const kind of ['drive', 'lob']) {
    const f = receiveArc(shot(from, { x: 0, z: 1 }, .9, 10, 0, 1, kind))
    const p = attempt({ f, position: { x: -.48, z: kind === 'lob' ? 2.79 : 3.55 }, at: .11 })
    struck(p)
    assert.ok(p.hitAt < f.bounceTime)
    if (kind === 'drive') {
      assert.equal(p.player.volley, true)
      assert.ok(p.ball.y < 1.6)
    } else {
      assert.equal(p.player.smash, true)
      assert.ok(p.ball.y > 2.43)
      assert.ok(p.speed > 99)
    }
  }
})

test('moving forward while a deep drive is in flight can turn a baseline return into a volley', () => {
  const f = receiveArc(shot(new Vector3(0, .94, 10.8), { x: 0, z: -.8 }, .88, 14, 0))
  const p = new Player(near)
  Object.assign(p.player, { x: -.846, z: 9.95 })
  near.reset(p.player)
  p.receive(f)
  assert.ok(!p.feed.volley && p.target.z > 12)
  let wrist
  for (let n = 0; n < 180 && !p.contact; n++) {
    if (n === 29) p.hold(true)
    p.advance(n < 29 ? { x: 0, z: -1 } : undefined)
    const next = new Vector3().setFromMatrixPosition(near.bones.hand_r.matrixWorld)
    if (wrist) assert.ok(next.distanceTo(wrist) < .1, 'wrist jumped on approach')
    wrist = next
    if (p.incoming()) break
  }
  assert.ok(p.feed.volley)
  struck(p)
  assert.ok(p.hitAt < f.bounceTime && p.player.z < 9.5)
})
test('a first tap tosses, a second press near the top of the gauge produces a harder serve', () => {
  function timed(delay) {
    const g = new Match(near, far, undefined, 7, false)
    g.hold(true, 1)
    assert.equal(g.phase, 'serve')
    g.hold(false, 1)
    while (g.elapsed < delay) g.step()
    g.hold(true, 1)
    g.hold(false, 1)
    while (g.phase === 'serve' && g.time < 2) g.step()
    struck(g.far)
    assert.equal(g.phase, 'rally')
    return g.far.speed
  }
  assert.ok(timed(.89) > timed(.27) + 13)
})

test('serve, approach, volley, lob and smash flow into the next shot without resetting either arm', () => {
  const strokes = []
  const g = new Match(near, far, (event, i) => {
    if (event !== 'contact') return
    const p = g.players[i]
    struck(p)
    strokes.push(p.player.volley ? 'volley' : p.arc.kind)
  }, 13, false)
  const tap = (seat, kind) => { g.hold(true, seat, kind); g.hold(false, seat, kind) }
  tap(1)
  g.hold(true, 0)
  const previous = new Map()
  let at = 0, last = 0
  for (let i = 0; i < 1400 && !g.points; i++) {
    if (g.phase === 'serve' && g.elapsed > .84 && !g.locked) tap(1)
    if (strokes.length !== last) {
      at = g.time
      last = strokes.length
      g.hold(false, 1 - g.receiver)
      if (last > 1) g.hold(true, g.receiver, last === 3 ? 'slice' : last === 4 ? 'lob' : 'drive')
    }
    const t = g.time - at
    // Bank a controlled return to set up the approach. A max drive
    // pushes the far baseline back too deep for this particular rush.
    const seat = g.phase === 'serve' ? 0 : g.receiver
    const receiver = g.players[seat]
    if (last < 7 && receiver.charging && receiver.charge >= .75) g.hold(false, seat)
    const rush = last === 2 || last === 4 && t < 1.22
    const x = t < (last === 2 ? .58 : .53) ? -1 : 0
    g.step(rush ? { x, z: -1 } : undefined, last === 4 && t < .86 ? { x: 0, z: 1 } : undefined)
    for (const p of g.players) for (const name of ['hand_l', 'hand_r']) {
      const bone = p.athlete.bones[name]
      const position = new Vector3().setFromMatrixPosition(bone.matrixWorld)
      if (previous.has(bone)) assert.ok(position.distanceTo(previous.get(bone)) < .155, 'wrist jump at ' + g.time)
      previous.set(bone, position)
    }
  }
  assert.deepEqual(strokes.slice(0, 8), ['serve', 'drive', 'drive', 'volley', 'lob', 'smash', 'drive', 'volley'])
})

test('both volley wings stay compact, angled lobs and slices keep neutral grip and free-arm clearance', () => {
  const pos = name => new Vector3().setFromMatrixPosition(near.bones[name].matrixWorld)
  let sharpest = 0, elbowStep = 0, armTurn = 0
  for (const kind of ['drive', 'lob', 'slice']) for (const x of [-1, 1]) {
    for (const sample of [6, 9, 12, 'left', 'right']) {
      const p = new Player(near)
      if (typeof sample === 'number') p.receive(feed(sample), .56)
      else {
        const arc = shot(new Vector3(0, .94, 10.8), { x: 0, z: -.7 }, .94, 12, 0)
        Object.assign(p.player, { x: sample === 'left' ? .81 : -.81, z: 3.28 })
        p.receive(receiveArc(arc))
        assert.ok(p.player.volley)
      }
      Object.assign(p.player, { x: p.target.x, z: p.target.z })
      near.reset(p.player)
      p.hold(true, kind)
      const elbow = {}, orientation = {}
      for (let n = 0; n < 320 && p.player.phase < .29; n++) {
        p.advance(p.contact ? undefined : { x, z: 1 })
        if (p.stage === 'feed') p.incoming()
        for (const s of ['l', 'r']) {
          const e = pos('lowerarm_' + s), w = pos('hand_' + s)
          const q = new Quaternion().setFromRotationMatrix(near.bones['lowerarm_' + s].matrixWorld)
          const finger = pos('middle_01_' + s).sub(w)
          sharpest = Math.max(sharpest, finger.angleTo(w.sub(e)))
          if (elbow[s]) elbowStep = Math.max(elbowStep, elbow[s].distanceTo(e))
          if (orientation[s]) armTurn = Math.max(armTurn, q.angleTo(orientation[s]))
          orientation[s] = q
          elbow[s] = e
        }
        if (p.player.volley && p.player.phase < 0) {
          assert.ok(pos('hand_r').z < p.player.z, 'the volley wound up behind the torso')
        }
      }
      assert.ok(p.contact)
    }
  }
  assert.ok(sharpest < 80 * Math.PI / 180)
  assert.ok(elbowStep < .068, 'elbow step in metres ' + elbowStep)
  assert.ok(armTurn < .28, 'forearm turned by ' + armTurn * 180 / Math.PI)
})
