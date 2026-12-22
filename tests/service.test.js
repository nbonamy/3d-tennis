import test from 'node:test'
import assert from 'node:assert/strict'
import { Quaternion, Vector3 } from 'three'
import { Player, STEP } from '../src/player.js'
import { RADIUS } from '../src/ball.js'
import { makeAthlete } from './athlete.js'

const athlete = await makeAthlete()
const joint = name => new Vector3().setFromMatrixPosition(athlete.bones[name].matrixWorld)

test('the toss leaves the open hand, rises and meets the moving strings overhead on either side', () => {
  for (const side of [-1, 1]) {
    const events = []
    const server = new Player(athlete, e => events.push(e))
    Object.assign(server.player, { x: side, z: 12.57 })
    athlete.reset(server.player)
    server.pose(0)
    server.startServe(side, .76)
    let apex = 0
    const before = {}
    while (!server.contact && server.t < .3) {
      server.advance()
      server.toss()
      if (server.t < -.7) assert.ok(server.ball.distanceTo(joint('middle_01_l')) < .065)
      apex = Math.max(apex, server.ball.y)
      for (const s of ['l', 'r']) {
        const name = 'lowerarm_' + s
        const elbow = joint(name)
        const wrist = joint('hand_' + s)
        const direction = joint('middle_01_' + s).sub(wrist)
        assert.ok(direction.angleTo(wrist.clone().sub(elbow)) < 1.4, 'folded wrist')
        const q = new Quaternion().setFromRotationMatrix(athlete.bones[name].matrixWorld)
        if (before[s]) {
          assert.ok(before[s].elbow.distanceTo(elbow) < .07, 'elbow step at ' + server.t)
          assert.ok(before[s].q.angleTo(q) < .31, 'elbow rotation at ' + server.t)
        }
        before[s] = { q, elbow }
      }
    }
    assert.ok(server.contact)
    assert.ok(server.ball.y > 2.4 && apex > server.ball.y + .05)
    assert.ok(server.contact.speed > 5)
    assert.ok(server.contact.offset < .05)
    const z = server.ball.clone().applyMatrix4(athlete.bed.clone().invert()).z
    assert.ok(Math.abs(Math.abs(z) - RADIUS) < .002)
    assert.deepEqual(events.filter(e => ['swing', 'contact'].includes(e)), ['swing', 'contact'])
    assert.ok(server.arc.origin.distanceTo(server.ball) < .0001)
    assert.ok(Math.abs(server.hitAt) < STEP)
  }
})

test('angled serves keep the toss and wrist on the same clock while contact is refined', () => {
  for (const side of [-1, 1]) for (let i = 0; i < 29; i++) {
    const p = new Player(athlete)
    Object.assign(p.player, { x: side * .98, z: 12.57 })
    athlete.reset(p.player)
    p.time = i * .198
    p.aim = { x: (i % 7 - 3) / 3, z: (i % 5 - 2) / 2 }
    p.startServe(side, .76)
    while (!p.contact && p.t < .12) {
      p.advance()
      p.toss()
      if (p.t > -.09) assert.ok(Math.abs(p.t - p.player.phase) < 1e-6, 'phase drift ' + (p.t - p.player.phase))
    }
    assert.ok(p.contact)
    const gap = Math.abs(p.ball.clone().applyMatrix4(athlete.bed.clone().invert()).z) - RADIUS
    assert.ok(Math.abs(gap) < .0005)
  }
})
