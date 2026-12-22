import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { receiveArc } from '../src/rally.js'
import { Match } from '../src/match.js'
import { BED, RADIUS, sampleFeed, shot } from '../src/ball.js'
import { Player, STEP } from '../src/player.js'
import { makeAthlete } from './athlete.js'

const athletes = await Promise.all([makeAthlete(), makeAthlete()])

function checkContact(p) {
  const local = p.ball.clone().applyMatrix4(p.athlete.bed.clone().invert())
  const gap = Math.abs(local.z) - RADIUS
  assert.ok(Math.abs(gap) < .0005, `${1000 * gap} mm gap at z=${p.player.z}`)
  assert.ok(Math.hypot(local.x / BED.length, local.y / BED.width) <= 1)
  assert.ok(local.setZ(0).distanceTo(p.contact.local) < .0005)
  assert.ok(p.arc.origin.distanceTo(p.ball) < .0001)
}

test('opening serve, return and counter are three live strokes with no change of position at handoff', () => {
  const hits = [], sounds = []
  const g = new Match(...athletes, (event, i) => {
    const p = g.players[i]
    if (event === 'swing') sounds.push(i)
    if (event !== 'contact') return
    const ball = g.ball.clone()
    if (i === 1) { ball.x *= -1; ball.z *= -1 }
    checkContact(p)
    assert.ok(p.ball.distanceTo(ball) < .0001)
    hits.push(i)
  }, 33)
  g.hold(true)
  while (g.time < 8 && g.points === 0) {
    if (g.near.stage === 'feed' && g.near.t >= g.near.feed.bounceTime) g.hold(false)
    const previous = g.ball.clone()
    const tracking = g.phase === 'rally' && g.players[g.receiver]
    g.step()
    if (tracking) {
      // A loaded drive travels more than 32 cm in one tick. Require
      // the exact flight on both sides of the handoff, even during hit stop.
      const expected = sampleFeed(tracking.feed, tracking.t)
      assert.ok(tracking.ball.distanceTo(expected) < .0001)
    } else assert.ok(g.ball.distanceTo(previous) < .32)
  }
  assert.deepEqual(hits, [1, 0, 1])
  assert.deepEqual(sounds, hits)
  assert.deepEqual(g.score, [0, 1])
  assert.equal(g.reason, 'No swing')
})

test('win or lose, service changes and the athletes run to the next start without teleporting', () => {
  const sides = [], shots = []
  const g = new Match(...athletes, (type, end) => {
    if (type === 'contact' && g.players[end].player.serving) {
      sides.push(g.side)
      shots.push(end)
    }
  }, 143)
  const before = g.players.map(p => ({ ...p.player }))
  while (g.time < 110 && g.phase !== 'over') {
    if (g.phase === 'ready' && !g.server) {
      g.hold(true)
      if (g.elapsed > .5) g.hold(false)
    }
    g.step()
    for (const [i, p] of g.players.entries()) {
      assert.ok(Math.hypot(p.player.x - before[i].x, p.player.z - before[i].z) <= STEP * 5.66)
      Object.assign(before[i], p.player)
    }
  }
  assert.equal(g.phase, 'over')
  assert.equal(g.winner, 1)
  assert.ok(g.score[1] >= 7 && g.score[1] - g.score[0] >= 2)
  assert.deepEqual(shots.slice(0, 7), [1, 0, 0, 1, 1, 0, 0])
  assert.deepEqual(sides.slice(0, 7), [1, -1, 1, -1, 1, -1, 1])
})

test('clean angled returns can beat a moving opponent and finish a tiebreak', () => {
  const g = new Match(...athletes, (type, end) => {
    if (type === 'contact') checkContact(g.players[end])
  }, 122)
  let wins = 0
  while (g.time < 150 && g.phase !== 'over') {
    let move
    if (g.phase === 'ready' && !g.server) {
      g.hold(true)
      move = { x: -g.side, z: -1 }
      if (g.elapsed > .62) g.hold(false)
    } else if (g.near.stage === 'feed' && !g.near.release) {
      const p = g.near
      const x = p.target.x - p.player.x, z = p.target.z - p.player.z
      const r = Math.hypot(x, z)
      if (!p.preparing && r > .53) move = { x: x / r, z: z / r }
      else {
        g.hold(p.t < p.feed.bounceTime)
        move = { x: g.far.player.x > 0 ? 1 : -1, z: .8 }
      }
    } else if (g.phase === 'rally' && g.receiver === 1) {
      const { x, z } = g.near.player
      move = { x: Math.abs(x) > .51 ? -Math.sign(x) : 0, z: Math.abs(z - 11.6) > .51 ? Math.sign(11.6 - z) : 0 }
    }
    g.step(move)
    if (g.score[0] > wins) {
      assert.ok(['Out of reach', 'Too late', 'Too early', 'No swing', 'Net', 'Out'].includes(g.reason))
      wins++
    }
  }
  assert.ok(wins >= 7, 'score ' + g.score)
  assert.equal(g.winner, 0)
  assert.equal(g.phase, 'over')
})

test('a prepared receiver takes a deep drive on the rise even when the button is released early', () => {
  for (const delay of [-.36, .065]) for (const side of [-1, 1]) {
    const p = new Player(athletes[0])
    const f = receiveArc(shot(new Vector3(0, .87, 11.1), { x: .85 * side, z: -1 }, 1, 13, 0))
    p.receive(f)
    Object.assign(p.player, { x: p.target.x, z: p.target.z })
    p.athlete.reset(p.player)
    p.hold(true)
    let held = true
    while (!p.contact && p.t < f.hitTime + .15) {
      if (held && p.t >= f.bounceTime + delay) {
        p.hold(false)
        held = false
        assert.ok(p.preparing)
      }
      const before = p.player.phase
      p.advance()
      assert.ok(Math.abs(before - p.player.phase) < .016, 'no jump on release')
      p.incoming()
    }
    assert.ok(p.contact, 'missed a prepared return at ' + delay)
    checkContact(p)
  }
})

test('a player already out wide uses the nearer wing for a ball back toward the middle', () => {
  const p = new Player(athletes[0])
  const origin = new Vector3(.3, .92, 11)
  const incoming = receiveArc(shot(origin, { x: -.15, z: 0 }, 1, 12, 0))
  assert.ok(incoming.hit.x > 0)
  p.player.x = 2.8
  p.receive(incoming)
  assert.equal(p.player.side, -1)
  assert.ok(p.target.x > incoming.hit.x)
  p.player.x = 0
  p.receive(incoming)
  assert.equal(p.player.side, 1)
  p.receive(receiveArc(shot(origin.setX(0), { x: 0, z: 0 }, 1, 12, 0)))
  assert.equal(p.player.side, 1, 'a dead-centre ball still has a playable side')
})
