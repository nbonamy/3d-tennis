import test from 'node:test'
import assert from 'node:assert/strict'
import { Quaternion, Vector3 } from 'three'
import { feed, sampleFeed, sweepStrings } from '../src/ball.js'
import { HEAD, rad, stance } from '../src/stroke.js'
import { SECOND_HAND } from '../src/hands.js'
import { makeAthlete } from './athlete.js'

const player = await makeAthlete()
const joint = name => new Vector3().setFromMatrixPosition(player.bones[name].matrixWorld)
const dt = 1 / 120

test('the same rig that holds the racket meets every nominal ball on the strings', () => {
  for (let i = 0; i < 16; i++) {
    const f = feed(i)
    const s = stance(f)
    player.reset(s)
    let hit
    const elbows = {}
    const prev = player.bed.clone()
    const from = new Vector3()
    for (let step = -72; step <= 78; step++) {
      const t = step * dt
      player.pose({ ...s, vx: 0, vz: 0, phase: t, time: f.hitTime + t, look: f.hit }, dt)
      const ball = sampleFeed(f, f.hitTime + t)
      if (step > -20 && step < 15) hit ??= sweepStrings(prev, player.bed, from, ball, dt)
      for (const [a, b] of [['upperarm_r', 'lowerarm_r'], ['lowerarm_r', 'hand_r'], ['thigh_r', 'calf_r'], ['calf_r', 'foot_r']]) {
        const length = joint(a).distanceTo(joint(b))
        assert.ok(Math.abs(length - player.bones[b].position.length()) < 1e-6)
      }
      assert.ok(Math.abs(joint('hand_r').distanceTo(new Vector3().setFromMatrixPosition(player.bed)) - player.reach) < 1e-6)
      for (const name of ['lowerarm_l', 'lowerarm_r']) {
        const q = new Quaternion().setFromRotationMatrix(player.bones[name].matrixWorld)
        const p = joint(name)
        if (elbows[name]) {
          assert.ok(p.distanceTo(elbows[name].p) < .06, `elbow jump on feed ${i} at ${t}`)
          assert.ok(q.angleTo(elbows[name].q) < .26, `forearm twist on feed ${i} at ${t}`)
        }
        elbows[name] = { p, q }
      }
      prev.copy(player.bed)
      from.copy(ball)
    }
    assert.ok(hit, 'missed feed ' + i)
    assert.ok(hit.offset < 0.3, `feed ${i} off centre ${hit.offset}`)
    assert.ok(hit.speed > 5, 'contact lacks racket speed')
  }
})

test('holding the low backswing keeps the same height and rotation', () => {
  const f = feed(9), s = stance(f)
  player.reset(s)
  const p = { ...s, vx: 0, vz: 0, phase: -.24, time: 1, look: f.hit }
  for (let i = 0; i < 80; i++) player.pose(p, dt)
  const reference = joint('upperarm_r')
  for (let i = 0; i < 240; i++) player.pose(p, dt)
  assert.ok(reference.distanceTo(joint('upperarm_r')) < .0001)
})

test('one-handed backhand guides the throat, extends in front and opens the free arm', () => {
  for (const i of [9, 7, 5]) {
    const f = feed(i), s = stance(f)
    assert.ok(s.side < 0 && !s.two)
    player.reset(s)
    for (let frame = -110; frame <= 0; frame++) {
      const phase = Math.max(-.6, frame * dt)
      player.pose({ ...s, vx: 0, vz: 0, phase, time: f.hitTime + phase, look: f.hit }, dt)
      if (frame === -29) {
        const guide = joint('middle_01_l').applyMatrix4(player.bed.clone().invert())
        assert.ok(guide.x > -.31 && guide.x < -.21, 'left hand at throat on feed ' + i)
      }
    }
    const elbow = joint('lowerarm_r'), wrist = joint('hand_r')
    const forearm = wrist.clone().sub(elbow)
    const bend = forearm.angleTo(elbow.sub(joint('upperarm_r'))) / rad
    const shaft = new Vector3(1, 0, 0).transformDirection(player.bed)
    const angle = forearm.angleTo(shaft) / rad
    const knuckle = joint('index_01_r').applyMatrix4(player.bed.clone().invert())
    assert.ok(knuckle.y > .012 && Math.abs(knuckle.z) < .012, 'index knuckle on top')
    assert.ok(bend < 40, 'bent hitting arm at ' + bend + '° on feed ' + i)
    assert.ok(angle > 45 && angle < 100, 'shaft to forearm angle ' + angle)
    assert.ok(wrist.z < s.z - .63, 'caught next to the hip')
    const free = joint('hand_l')
    assert.ok(free.z > s.z + .3 && free.y < joint('upperarm_l').y - .18)
    assert.ok(joint('middle_03_l').y < free.y, 'fingers should hang below the wrist')
    assert.ok(joint('foot_l').z - joint('foot_r').z > .6, 'step across with the right foot')
    for (let frame = 1; frame <= 17; frame++) {
      const phase = frame * dt
      player.pose({ ...s, vx: 0, vz: 0, phase, time: f.hitTime + phase, look: f.hit }, dt)
      const e = joint('lowerarm_r'), arm = joint('hand_r').sub(e)
      assert.ok(arm.angleTo(joint('upperarm_r').sub(e)) > 130 * rad, 'arm folds on extension')
      assert.ok(arm.angleTo(shaft.set(1, 0, 0).transformDirection(player.bed)) > 34 * rad, 'wrist rolls too early')
    }
  }
})

test('fingers wrap the grip through the swing without crossing the shaft', () => {
  for (const i of [1, 9]) {
    const f = feed(i), s = stance(f)
    player.reset(s)
    for (let frame = -72; frame < 77; frame++) {
      const phase = frame * dt
      player.pose({ ...s, vx: 0, vz: 0, phase, time: f.hitTime + phase, look: f.hit }, dt)
      checkFingers(s, player.bed.clone().invert())
    }
  }

  function checkFingers(s, inverse) {
    for (const hand of s.two ? ['r', 'l'] : ['r']) {
      for (const finger of ['index', 'middle', 'ring', 'pinky', 'thumb']) {
        const [base, mid, end] = [1, 2, 3].map(n =>
          joint(finger + '_0' + n + '_' + hand).applyMatrix4(inverse).setX(0))
        for (const [a, b] of [[base, mid], [mid, end]]) {
          const d = b.clone().sub(a)
          const t = Math.max(0, Math.min(1, -a.dot(d) / d.lengthSq()))
          const distance = a.clone().addScaledVector(d, t).length()
          assert.ok(distance > .021, hand + ' ' + finger + ' crosses the handle at ' + distance)
          if (finger !== 'thumb') assert.ok(distance < .033, finger + ' floats above the grip')
        }
      }
    }
  }
})

test('both arms carry the double backhand out in front from waist to shoulder height', () => {
  for (const i of [1, 3, 12, 15]) {
    const f = feed(i), s = stance(f)
    assert.ok(s.two)
    player.reset(s)
    for (let frame = -85; frame <= 0; frame++) {
      const phase = Math.max(-.6, frame * dt)
      player.pose({ ...s, vx: 0, vz: 0, phase, time: f.hitTime + phase, look: f.hit }, dt)
    }
    for (const hand of ['r', 'l']) {
      const wrist = joint('hand_' + hand), elbow = joint('lowerarm_' + hand)
      const arm = joint('upperarm_' + hand).sub(elbow)
      const open = wrist.clone().sub(elbow).angleTo(arm) / rad
      assert.ok(open > 110, 'cramped ' + hand + ' elbow at ' + open + '° on feed ' + i)
      assert.ok(wrist.z < s.z - .42)
    }
  }
})

test('one-handed reaches release the supporting hand, compact backhands keep both palms on the shaft', () => {
  const styles = new Set()
  for (let i = 0; i < 16; i++) {
    const f = feed(i), s = stance(f)
    if (s.side < 0) styles.add(s.two)
    player.reset(s)
    for (let frame = -72; frame <= 76; frame++) {
      const phase = frame * dt
      player.pose({ ...s, vx: 0, vz: 0, phase, time: f.hitTime + phase, look: f.hit }, dt)
      for (const hand of ['r', 'l']) {
        const wrist = joint('hand_' + hand)
        const elbow = joint('lowerarm_' + hand)
        const forearm = wrist.clone().sub(elbow)
        const fingers = joint('middle_01_' + hand).sub(wrist).normalize()
        assert.ok(forearm.angleTo(fingers) < 80 * rad, 'folded wrist on feed ' + i)
        assert.ok(forearm.angleTo(elbow.sub(joint('upperarm_' + hand))) < 145 * rad, 'folded elbow')
        // Reconstruct the palm centre from the deformed knuckles, then
        // measure against the actual racket in its own coordinate system.
        const normal = joint('index_01_' + hand).sub(joint('pinky_01_' + hand)).cross(fingers).normalize()
        const pivot = wrist.addScaledVector(fingers, .086).addScaledVector(normal, hand === 'r' ? .026 : -.026)
        const local = pivot.applyMatrix4(player.bed.clone().invert())
        const gap = local.distanceTo(new Vector3(-HEAD + (hand === 'l' ? SECOND_HAND : 0), 0, 0))
        if (hand === 'r' || s.two) assert.ok(gap < .0001, 'grip drift ' + gap)
        else if (frame === 0) assert.ok(gap > .35, 'trailing hand should be clear')
      }
    }
  }
  assert.deepEqual(styles, new Set([true, false]))
})
