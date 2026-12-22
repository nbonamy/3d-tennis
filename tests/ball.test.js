import test from 'node:test'
import assert from 'node:assert/strict'
import { Matrix4, Vector3 } from 'three'
import { feed, sampleFeed, sampleArc, shot, netHeight, inCourt, MACHINE, RADIUS, sweepStrings } from '../src/ball.js'

const v = (...args) => new Vector3(...args)
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} vs ${b}`)

test('feeds leave the barrel, clear the tape, bounce once in singles and reach both wings', () => {
  const balls = Array.from({ length: 64 }, (_, i) => feed(i))
  for (const f of balls) {
    near(sampleFeed(f, 0).distanceTo(MACHINE), 0)
    const crossing = sampleFeed(f, -MACHINE.z / f.velocity.z)
    assert.ok(crossing.y - RADIUS > netHeight(crossing.x), 'clears net')
    const p = sampleFeed(f, f.bounceTime)
    near(p.y, RADIUS)
    near(p.distanceTo(f.bounce), 0)
    assert.ok(inCourt(p) && p.z > 0)
    near(sampleFeed(f, f.hitTime).distanceTo(f.hit), 0)
    assert.ok(f.hit.y > 0.38 && f.hit.y < 1.6)
    assert.ok(sampleFeed(f, f.bounceTime + 0.02).y > p.y)
  }
  assert.ok(balls[0].hit.x > 0.65 && balls[0].hit.x < 1.1 && balls[0].bounceTime > 1.4)
  for (const values of [balls.filter(f => f.hit.x > 0), balls.filter(f => f.hit.x < 0)]) {
    for (const [read, span] of [
      [f => f.hit.y, 0.65], [f => f.hit.z, 3], [f => Math.abs(f.hit.x), 3.2], [f => f.velocity.z, 4],
    ]) {
      const range = values.map(read)
      assert.ok(Math.max(...range) - Math.min(...range) > span)
    }
  }
})

test('moving strings meet a fast ball between frames, from either face', () => {
  for (const side of [-1, 1]) {
    const pose = z => new Matrix4().makeRotationY(side === 1 ? 0 : Math.PI).setPosition(0, 1, z)
    const collide = x => sweepStrings(pose(9.1), pose(8.9), v(x, 1.01, 8.86), v(x, 1.01, 9.14), 1 / 60)
    const hit = collide(0.06)
    near(hit.point.z, 9.1 - hit.fraction * 0.2 - RADIUS)
    near(hit.speed, 12)
    near(hit.local.x, side * 0.06)
    near(hit.local.y, 0.01)
    assert.equal(collide(0.22), null)
    assert.equal(sweepStrings(pose(9), pose(9), v(0, 1, 8.9), v(0, 1, 9.1), 0.01), null)
  }
})

test('clean strokes clear the net and land at the selected depth and width', () => {
  for (const start of [v(-4.2, 0.42, 8.5), v(3.75, 1.42, 12.5)]) {
    for (const x of [-1, 0, 1]) for (const z of [-1, 0, 1]) {
      const arc = shot(start, {x, z}, 1, 12, 0)
      const net = sampleArc(arc, -start.z / arc.velocity.z)
      assert.ok(net.y - RADIUS > netHeight(net.x))
      const landed = sampleArc(arc, arc.duration)
      near(landed.y, RADIUS)
      assert.ok(inCourt(landed))
      near(landed.x, x * 3.5)
      near(landed.z, -8.6 + z * 2.5)
    }
  }
  assert.equal(inCourt(v(4.5, 0, -6.5)), false)
  assert.equal(inCourt(v(0, 0, -12.1)), false)
})

test('full power rewards a clean hit without overriding short aim or the type of shot', () => {
  const start = v(.91, .96, 10.77)
  for (const kind of ['drive', 'slice', 'lob', 'smash']) {
    const power = (z, charge, quality = 1) => shot(start, { x: 1, z }, quality, 12, 0, 1, kind, charge)
    const full = power(0, 1), tap = power(0, 0), short = power(1, 1), reach = power(0, 1, .63)
    const end = arc => sampleArc(arc, arc.duration)
    assert.ok(full.velocity.length() > tap.velocity.length())
    assert.ok(end(full).z < -10.3 && end(full).z < end(tap).z - 1)
    assert.ok(end(short).z > -6.2)
    assert.ok(end(reach).x < end(full).x && end(reach).z > end(full).z)
    if (kind !== 'lob') assert.ok(full.velocity.length() > reach.velocity.length())
    for (const arc of [full, tap, short, reach, power(-1, 1)]) {
      const net = sampleArc(arc, -start.z / arc.velocity.z)
      assert.ok(net.y - RADIUS > netHeight(net.x))
      assert.ok(inCourt(end(arc)))
    }
  }
})
