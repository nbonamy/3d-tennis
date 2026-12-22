import test from 'node:test'
import assert from 'node:assert/strict'
import { rng } from '@nbonamy/3d/engine/geometry.js'
import { Vector3 } from 'three'
import { Practice } from '../src/practice.js'
import { STEP } from '../src/player.js'
import { makeAthlete } from './athlete.js'

const player = await makeAthlete()
let sole
player.actor.traverse(node => { if (node.material?.name === 'Sole') sole = node })
const { position } = sole.geometry.attributes
const samples = [[], []]
for (let i = 0; i < position.count; i++) {
  if (position.getY(i) < .024) samples[Number(position.getX(i) > 0)].push(i)
}

test('sprint, brake at the sideline and recover without sliding or stretching', () => {
  const g = new Practice(player)
  const directions = [[-1, 0], [1, 0], [1, 1], [0, 1], [0, -1], [-1, -1], [1, 0], [0, 0]]
  const planted = [], previous = []
  let rolls = 0
  for (const [x, z] of directions) {
    for (let n = 0; n < 156; n++) {
      g.step({ x, z })
      for (const [i, f] of player.feet.entries()) {
        const ankle = f.ankle.getWorldPosition(new Vector3())
        const hip = f.hip.getWorldPosition(new Vector3())
        assert.ok(ankle.distanceTo(hip) < f.reach + .001)
        if (previous[i]) assert.ok(ankle.distanceTo(previous[i]) < 22 * STEP, 'shoe jumped')
        previous[i] = ankle
        if (f.lift < .00001 && !g.player.split) {
          if (planted[i]) {
            const shift = Math.hypot(f.x - planted[i].x, f.z - planted[i].z)
            assert.ok(shift < .0001, 'planted foot slid ' + shift)
          }
          planted[i] = { x: f.x, z: f.z }
          if (f.pitch > 20) rolls++
        } else planted[i] = null
        if (n % 11 === 0) {
          let y = Infinity
          const v = new Vector3()
          for (const k of samples[i]) {
            sole.getVertexPosition(k, v).applyMatrix4(sole.matrixWorld)
            y = Math.min(y, v.y)
          }
          assert.ok(Math.abs(y - f.lift - g.player.split) < .001, 'ground clearance ' + y)
        }
      }
    }
  }
  assert.ok(rolls > 10, 'missing toe-off')
})

test('braking, reversing and swinging on the run keep the wrists and shoes clear', () => {
  const g = new Practice(player)
  const pos = name => new Vector3().setFromMatrixPosition(player.bones[name].matrixWorld)
  let sharpest = 0, fold = 0, speed = 0, nearest = Infinity
  const previous = []
  const random = rng(391)
  for (let i = 0; i < 150; i++) {
    const yaw = random() * Math.PI * 2
    const direction = { x: Math.sin(yaw), z: Math.cos(yaw) }
    const length = Math.round(random() * 56) + 18
    for (let n = 0; n < length; n++) {
      if (g.stage === 'feed' && g.t > .7 && g.index % 2 === 0) g.hold(g.t < g.feed.bounceTime)
      g.step(direction)
      const feet = [pos('foot_r'), pos('foot_l')]
      nearest = Math.min(nearest, feet[0].distanceTo(feet[1]))
      for (const [j, side] of ['r', 'l'].entries()) {
        const wrist = pos('hand_' + side)
        const palm = pos('middle_01_' + side).sub(wrist)
        const elbow = pos('lowerarm_' + side)
        const forearm = wrist.sub(elbow)
        fold = Math.max(fold, forearm.angleTo(elbow.sub(pos('upperarm_' + side))))
        sharpest = Math.max(sharpest, forearm.angleTo(palm))
        if (previous[j]) speed = Math.max(speed, previous[j].distanceTo(feet[j]) / STEP)
        previous[j] = feet[j]
      }
    }
  }
  assert.ok(speed < 20, 'jerk in the stride at ' + speed + ' m/s')
  assert.ok(nearest > .12, 'shoes crossed at ' + nearest)
  assert.ok(sharpest < 80 * Math.PI / 180, 'wrist folded on the run')
  assert.ok(fold < 145 * Math.PI / 180, 'elbow folded on the run by ' + fold * 180 / Math.PI)
})
