import test from 'node:test'
import assert from 'node:assert/strict'
import { Practice } from '../src/practice.js'
import { Player, STEP } from '../src/player.js'
import { feed, RADIUS } from '../src/ball.js'
import { makeAthlete } from './athlete.js'

const player = await makeAthlete()
function play(when, aim = { x: 0, z: 0 }) {
  const events = []
  const g = new Practice(player, type => events.push(type))
  for (let i = 0; i < 6 / STEP && g.stage !== 'result'; i++) {
    if (when !== null && g.t >= when && !g.release && !g.preparing) g.hold(true)
    g.step(g.preparing ? aim : undefined)
  }
  assert.equal(g.stage, 'result')
  return { g, events }
}

test('the first feed needs no running, the next ball resets the stroke', () => {
  const { g, events } = play(0)
  assert.equal(g.streak, 1)
  assert.equal(g.landed, 1)
  assert.ok(g.contact.offset < .1)
  assert.ok(g.quality > .96)
  assert.deepEqual(events.filter(x => ['launch', 'bounce', 'contact', 'result'].includes(x)), ['launch', 'bounce', 'contact', 'result'])
  for (let i = 0; i < 1.5 / STEP; i++) g.step()
  assert.equal(g.stage, 'feed')
  assert.ok(g.target.side < 0)
  assert.equal(g.contact, null)
  assert.equal(g.streak, 1)
})

test('a late press still returns a reachable ball with less pace and angle', () => {
  const early = play(.4, { x: -1, z: 0 }).g
  const late = play(1.63, { x: 1, z: -1 }).g
  const perfect = play(0).g
  assert.ok(early.contact && late.contact)
  assert.ok(early.ball.x < -2.5 && late.ball.x > 2.5)
  assert.ok(perfect.speed >= early.speed - 2 && perfect.speed > late.speed + 14)
  assert.ok(Math.abs(early.ball.x) > late.ball.x)
})

test('aim turns the racket face through impact on high, low and wide strokes', () => {
  for (let i = 0; i < 16; i++) {
    const yaw = [-1, 1].map(x => {
      const p = new Player(player)
      p.receive(feed(i))
      Object.assign(p.player, { x: p.target.x, z: p.target.z })
      player.reset(p.player)
      p.hold(true)
      while (!p.contact && p.t < p.feed.hitTime + .13) {
        if (p.t >= p.feed.bounceTime) p.hold(false)
        p.advance({ x, z: -.35 })
        p.incoming()
      }
      assert.ok(p.contact && p.contact.offset < .3, 'lost contact while aiming on feed ' + i)
      assert.ok(x * (p.arc.origin.x + p.arc.velocity.x * p.arc.duration) > 3.4)
      const e = player.bed.elements
      return Math.atan(e[8] / e[10])
    })
    assert.ok(yaw[0] - yaw[1] > .085, 'same face for both directions on feed ' + i)
  }
})

test('a last-second block can catch the outer strings, too late or no press still misses', () => {
  const scramble = play(1.93).g
  assert.ok(scramble.contact && scramble.contact.offset > .65)
  assert.ok(scramble.quality < .3)
  for (const t of [1.97, 2.04, null]) {
    const { g, events } = play(t)
    assert.equal(g.landed, 0)
    assert.equal(g.streak, 0)
    assert.equal(g.contact, null)
    assert.ok(!events.includes('contact'))
    assert.ok(g.result)
  }
})

test('running away from a feed cannot earn a return even with exact timing', () => {
  const g = new Practice(player)
  while (g.stage !== 'result' && g.time < 5) {
    if (g.t > g.feed.bounceTime - .4) g.hold(true)
    g.step({ x: -1, z: 0 })
  }
  assert.equal(g.contact, null)
  assert.equal(g.result, 'Out of reach')
  assert.ok(g.player.x < -3)
})

test('timing alone gets a beginner started, reaching the wide ball requires movement', () => {
  const g = new Practice(player)
  while (g.count < 3 && g.time < 20) {
    if (g.stage === 'feed' && !g.release) g.hold(g.t < g.feed.bounceTime)
    g.step()
    assert.equal(g.player.x, 0)
    assert.equal(g.player.z, 11.35)
  }
  assert.equal(g.landed, 2)
  assert.equal(g.result, 'Out of reach')
  // Run left for the next ball. Aim right from that position.
  while (g.count < 4 && g.time < 26) {
    if (g.stage === 'feed' && g.player.x < -1.65 && !g.release) g.hold(true)
    g.step(g.stage === 'feed' ? { x: g.preparing ? 1 : -1, z: 0 } : undefined)
  }
  assert.equal(g.landed, 3)
  assert.ok(g.ball.x > 2.5)
  assert.ok(g.player.x < -2)
})

test('one swing cue per forward stroke, including hurried late strokes', () => {
  for (const delay of [-.35, .9, 1.45, 1.66, 1.77]) {
    const {events} = play(delay)
    assert.equal(events.filter(x => x === 'swing').length, 1, 'preparation time ' + delay)
  }
  assert.ok(!play(null).events.includes('swing'))
  assert.ok(!play(2.4).events.includes('swing'))
})

test('run to every ball and recover through a full basket without a position reset', () => {
  let swings = 0, hits = 0
  const g = new Practice(player, type => {
    if (type === 'swing') swings++
    if (type === 'contact') {
      hits++
      const onStrings = g.ball.clone().applyMatrix4(player.bed.clone().invert())
      const gap = Math.abs(onStrings.z) - RADIUS
      assert.ok(Math.abs(gap) < .003, 'visible ball / string gap on feed ' + g.index + ' of ' + gap)
      assert.ok(onStrings.setZ(0).distanceTo(g.contact.local) < .005, 'contact moved along the strings')
    }
  })
  while (g.count < 16 && g.time < 85) {
    const target = g.stage === 'feed' ? g.target : g.home
    const dx = target.x - g.player.x, dz = target.z - g.player.z
    const d = Math.hypot(dx, dz)
    const { x, z } = g.player
    let move
    if (g.stage === 'feed' && !g.release) {
      if (g.preparing || d < .51) g.hold(g.t < g.feed.bounceTime)
      else move = { x: dx / d, z: dz / d }
    } else if (g.contact && d > .51) {
      move = { x: dx / d, z: dz / d }
    }
    g.step(move)
    assert.ok(Math.hypot(g.player.x - x, g.player.z - z) < 5.66 * STEP)
  }
  assert.equal(g.streak, 16)
  assert.equal(hits, 16)
  assert.equal(swings, 16)
})
