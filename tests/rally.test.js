import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { netHeight, OVERHEAD, RADIUS, sampleArc, sampleFeed, shot } from '../src/ball.js'
import { receiveArc, serve, serveAt, won } from '../src/rally.js'
import { stance } from '../src/stroke.js'

test('seven-point tiebreak alternates service after one then two points and requires a two point lead', () => {
  assert.deepEqual(Array.from({ length: 9 }, (_, i) => serveAt(i)), [1, 0, 0, 1, 1, 0, 0, 1, 1])
  assert.equal(won(6, 1), false)
  assert.equal(won(7, 5), true)
  assert.equal(won(7, 6), false)
  assert.equal(won(8, 8), false)
  assert.equal(won(10, 8), true)
})

test('serves clear the tape, land in the diagonal box and come up for a groundstroke', () => {
  for (const side of [-1, 1]) for (const x of [-1, 0, 1]) for (const z of [-1, 0, 1]) {
    const origin = new Vector3(side * .98, 0, 12.57).add(OVERHEAD)
    for (const power of [0, .28, .8, .98, 1]) for (const slice of [false, true]) {
      const arc = serve(origin, side, { x, z }, power, slice)
      const f = receiveArc(arc)
      const net = sampleFeed(f, -f.origin.z / f.velocity.z)
      assert.ok(net.y - RADIUS > netHeight(net.x))
      assert.ok(f.bounce.z > 0 && f.bounce.z < 6.4)
      assert.ok(f.bounce.x * side > 0 && Math.abs(f.bounce.x) < 4.115)
      assert.ok(f.hit.y > .38 && f.hit.y < 1.48)
      assert.ok(f.hit.z >= 7.9 && f.hit.z <= 13)
    }
  }
})

test('flipping ends preserves ball position, pace and bounce for both players', () => {
  const turn = v => new Vector3(-v.x, v.y, -v.z)
  for (const origin of [new Vector3(.9, .92, 10.77), new Vector3(-3.7, .55, 11.83)]) {
    for (const x of [-1, 0, 1]) for (const z of [-1, 0, 1]) for (const power of [.55, .81, 1]) {
      const arc = shot(origin, { x, z }, power, 10, 0)
      const f = receiveArc(arc)
      for (let t = 0; t <= arc.duration; t += 1 / 120) {
        assert.ok(sampleFeed(f, t).distanceTo(turn(sampleArc(arc, t))) < 1e-8)
      }
      assert.ok(f.bounce.distanceTo(turn(sampleArc(arc, arc.duration))) < 1e-8)
      assert.ok(f.rebound.y > 0 && f.rebound.z > 0 && f.rebound.z < f.velocity.z)
      const target = stance(f)
      assert.ok(target.z > 6.7 && target.z < 14.01, 'unreachable depth ' + target.z)
      assert.ok(Math.abs(target.x) < 5.8, 'unreachable width ' + target.x)
      assert.ok(f.hit.y >= .39 && f.hit.y <= 1.55, 'unreachable height ' + f.hit.y)
    }
  }
})
