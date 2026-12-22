import test from 'node:test'
import assert from 'node:assert/strict'
import { Quaternion, Vector3 } from 'three'
import { feed, inCourt, netHeight, RADIUS, sampleArc, sampleFeed, shot } from '../src/ball.js'
import { Player, STEP } from '../src/player.js'
import { receiveArc, serve } from '../src/rally.js'
import { rad, stance } from '../src/stroke.js'
import { makeAthlete } from './athlete.js'

const athlete = await makeAthlete()

// The player's court position belongs to the controls. A reach changes
// the pose and the point of contact, never the position of the player.
function play(f, dx, dz, delay, aim = { x: 0, z: 0 }) {
  const cues = []
  const p = new Player(athlete, type => cues.push(type))
  const ideal = stance(f)
  const x = ideal.x + dx, z = ideal.z + dz
  Object.assign(p.player, { x, z })
  athlete.reset(p.player)
  p.receive(f)
  let pressed = false
  let wrist
  while (p.t < f.hitTime + 1) {
    const { phase } = p.player
    if (!pressed && p.t >= f.bounceTime + delay) {
      p.hold(true)
      p.hold(false)
      pressed = true
    }
    p.advance(pressed ? aim : undefined)
    const miss = p.incoming()
    assert.equal(p.player.x, x, 'automatic movement across court')
    assert.equal(p.player.z, z, 'automatic movement in depth')
    assert.ok(Math.abs(p.player.phase - phase) < .016, 'wind-up jumped at ' + p.t)
    const next = new Vector3().setFromMatrixPosition(athlete.bones.hand_r.matrixWorld)
    if (wrist) assert.ok(wrist.distanceTo(next) < .155, 'wrist jump')
    wrist = next
    if (miss || p.contact) break
  }
  assert.equal(cues.filter(t => t === 'contact').length, +!!p.contact)
  const swings = cues.filter(t => t === 'swing').length
  assert.ok(swings <= 1)
  if (p.contact || !pressed) assert.equal(swings, +!!p.contact)
  if (p.contact) {
    assert.ok(p.ball.distanceTo(sampleFeed(f, p.hitAt)) < .00001, 'ball moved to meet the racket')
    const local = p.ball.clone().applyMatrix4(athlete.bed.clone().invert())
    assert.ok(Math.abs(Math.abs(local.z) - RADIUS) < .0005)
    assert.ok(p.contact.offset <= 1)
    const net = sampleArc(p.arc, -p.arc.origin.z / p.arc.velocity.z)
    assert.ok(net.y > netHeight(net.x) + RADIUS)
    assert.ok(inCourt(sampleArc(p.arc, p.arc.duration)))
    for (let n = 0; n < 1 / STEP; n++) p.advance()
    assert.equal(p.player.x, x, 'automatic recovery to centre')
    assert.equal(p.player.z, z)
  }
  return p
}

test('reaching from either side of the ideal spot costs pace and control on both wings', () => {
  for (const index of [0, 1, 6, 9]) {
    const aim = { x: 1, z: -.25 }
    const clean = play(feed(index), 0, 0, -.62, aim)
    assert.ok(clean.contact)
    for (const offset of [-.42, .42]) {
      const wide = play(feed(index), offset, 0, -.62, aim)
      assert.ok(wide.contact, 'missed a reachable feed ' + index + ' at ' + offset)
      assert.ok(wide.speed < clean.speed - 5)
      assert.ok(sampleArc(wide.arc, wide.arc.duration).x < sampleArc(clean.arc, clean.arc.duration).x - .1)
    }
  }
})

test('a step forward or back changes when the strings meet the same flight', () => {
  for (const index of [0, 1]) {
    const f = feed(index)
    const early = play(f, 0, -.95, -.4)
    const late = play(f, 0, .95, -.4)
    assert.ok(early.contact && late.contact)
    assert.ok(early.hitAt < f.hitTime - .06 && late.hitAt > f.hitTime + .06)
    assert.ok(early.quality < .94 && late.quality < .94)
  }
})

test('a ball tight to the body can be blocked with a shorter swing', () => {
  for (const index of [0, 1]) {
    const f = feed(index)
    const offset = stance(f).dx * .89
    const crowded = play(f, offset, 0, -.3)
    assert.ok(crowded.contact && crowded.quality < .6, 'crowded feed ' + index)
  }
})

test('crowded and reaching strokes keep the wrist open and the elbow moving continuously', () => {
  const joint = key => new Vector3().setFromMatrixPosition(athlete.bones[key].matrixWorld)
  for (const [i, dx, dz] of [[12, -.85, .9], [12, -.68, 0], [1, -.68, -1.4], [2, -.54, .9], [6, .54, -.78], [9, -.42, 0]]) {
    for (const x of [-1, 0, 1]) {
      const f = feed(i), s = stance(f)
      const p = new Player(athlete)
      Object.assign(p.player, { x: s.x + dx, z: s.z + dz })
      athlete.reset(p.player)
      p.receive(f, f.hitTime - 1)
      const previous = {}
      for (let n = 0; n < 220 && p.player.phase < .29; n++) {
        if (!p.preparing && !p.contact && p.t >= f.bounceTime - .36) p.hold(true)
        p.advance(p.preparing ? { x, z: 0 } : undefined)
        if (p.stage === 'feed' && p.incoming()) break
        for (const side of ['r', 'l']) {
          const wrist = joint('hand_' + side), elbow = joint('lowerarm_' + side)
          const forearm = wrist.clone().sub(elbow)
          const rotation = new Quaternion().setFromRotationMatrix(athlete.bones['lowerarm_' + side].matrixWorld)
          const prefix = 'feed ' + i + ', ' + side + ' at ' + p.player.phase
          assert.ok(forearm.angleTo(joint('middle_01_' + side).sub(wrist)) < 80 * rad, prefix + ' wrist')
          if (previous[side]) {
            assert.ok(elbow.distanceTo(previous[side].elbow) < .08, prefix + ' elbow jump')
            assert.ok(rotation.angleTo(previous[side].rotation) < 20 * rad, prefix + ' forearm twist')
          }
          previous[side] = { elbow, rotation }
        }
      }
    }
  }
})

test('pressing after the bounce yields a softer block even from a good position', () => {
  for (const side of [-1, 1]) {
    const f = receiveArc(serve(new Vector3(.334 + side * .98, 2.52, 12.28), side, { x: 0, z: 0 }, .87))
    const early = play(f, 0, 0, -.55)
    const late = play(f, 0, 0, .17)
    assert.ok(early.contact && late.contact)
    assert.ok(early.speed > late.speed + 12)
    const drive = receiveArc(shot(new Vector3(0, .96, 10.5), { x: .6 * side, z: -.5 }, .85, 14, 0))
    assert.ok(play(drive, .18, 0, .11).contact)
  }
})

test('no button, a passed ball and an unreachable ball all miss without chasing', () => {
  const f = feed(0)
  assert.ok(!play(f, -.2, 0, Infinity).contact)
  assert.ok(!play(f, 0, 0, f.hitTime - f.bounceTime + .01).contact)
  assert.ok(!play(f, -1.2, 0, -.4).contact)
})
