import { Quaternion, Vector3 } from 'three'
import { solveTwoBoneIK } from '@nbonamy/3d'
import { clamp, rad, smooth, turn } from './stroke.js'

export function runYaw(vx, vz) {
  const retreat = smooth(.18, .8, vz / Math.max(1, Math.hypot(vx, vz)))
  return -Math.atan2(vx, Math.abs(vz) + .1) * (1 - 2 * retreat)
}

export function orient(bone, q) {
  bone.quaternion.copy(bone.parent.getWorldQuaternion(new Quaternion()).invert()).multiply(q)
}

function foot(side, joints) {
  const name = side > 0 ? '_r' : '_l'
  const hip = joints['thigh' + name], calf = joints['calf' + name], ankle = joints['foot' + name]
  const reach = calf.position.length() + ankle.position.length() - 0.006
  return { side, hip, calf, ankle, reach, toe: joints['ball' + name] }
}

// Measure the outsole at each degree of ankle pitch once. Both feet share
// a profile. Vertices across the toe bend use the shoe's own skin weights.
function shoeProfile(shoe, { ankle, toe }) {
  const { position, skinWeight, skinIndex } = shoe.geometry.attributes
  const origin = ankle.getWorldPosition(new Vector3())
  const id = shoe.skeleton.bones.indexOf(toe)
  const samples = []
  for (let i = 0; i < position.count; i++) {
    if (position.getX(i) < 0 || position.getY(i) > .025) continue
    let weight = 0
    for (let k = 0; k < 4; k++) {
      if (skinIndex.getComponent(i, k) === id) weight += skinWeight.getComponent(i, k)
    }
    const z = position.getZ(i) - origin.z
    const y = position.getY(i) - origin.y
    samples.push({ z, y, dz: (z - toe.position.z) * weight, dy: (y - toe.position.y) * weight })
  }
  const heights = []
  for (let i = -20; i <= 70; i++) {
    const pitch = i * rad, bend = .82 * Math.max(pitch, 0)
    const s = Math.sin(bend), c = Math.cos(bend) - 1
    let height = 0
    for (const p of samples) {
      const z = p.z + p.dz * c - p.dy * s
      const y = p.y + p.dy * c + p.dz * s
      height = Math.max(height, z * Math.sin(pitch) - y * Math.cos(pitch))
    }
    heights.push(height)
  }
  return pitch => {
    const a = pitch + 20, i = Math.floor(a)
    return heights[i] + (heights[i + 1] - heights[i]) * (a - i)
  }
}

// Each support stays in court coordinates until the next transfer. Swing
// toward the next plant, estimating where the hips will be at mid-support.
export function footwork(bones, sole) {
  const feet = [foot(1, bones), foot(-1, bones)]
  const clearance = shoeProfile(sole, feet[1])
  let moving
  function reset({ x, z }) {
    moving = null
    for (const f of feet) Object.assign(f, {
      x: x + f.side * .305, z, yaw: -f.side * 14, pitch: 0, lift: 0,
    })
  }
  function plant(p, dt, turnBody, windup, low) {
    const speed = Math.hypot(p.vx, p.vz)
    const run = smooth(.2, 4.5, speed)
    const stride = .163
    const turn = p.side === 1 ? -24 : p.two || p.volley ? 43 : 73
    const yaw = (turnBody + windup * turn) * rad
    const width = (.305 + .076 * windup + .066 * low) * (1 - run) + .125 * run
    const lane = yaw + (runYaw(p.vx, p.vz) - yaw) * smooth(.9, 3.2, speed)
    const wanted = (f, t) => ({
      x: p.x + p.vx * t + f.side * width * Math.cos(lane),
      z: p.z + p.vz * t - f.side * width * Math.sin(lane),
      yaw: lane / rad - f.side * (14 + 8 * low) * (1 - .7 * run),
    })
    if (!moving) {
      let priority = 0
      for (const f of feet) {
        const to = wanted(f, stride * .52)
        const distance = Math.hypot(to.x - f.x, to.z - f.z)
        const delta = distance + Math.abs(to.yaw - f.yaw) * .0017
        if (delta > priority && (delta > .1 || speed > .65)) {
          moving = f
          priority = delta
        }
      }
      if (moving) {
        const { x, z, yaw, pitch } = moving
        Object.assign(moving, { from: { x, z, yaw, pitch }, age: 0, landing: null, bearing: null })
      }
    }
    const f = moving
    if (f) {
      const support = feet[f.side > 0 ? 1 : 0]
      const lag = (p.x - support.x) * p.vx + (p.z - support.z) * p.vz
      f.age += dt * (1 + .68 * smooth(.28, .61, lag / Math.max(1, speed)))
      const t = Math.min(1, f.age / stride)
      const reach = f.landing ?? wanted(f, stride * (1.505 - t))
      if (!f.landing) {
        // On a change of direction, leave a lane for the supporting shoe.
        // Commit to the landing for the last few centimetres of descent.
        const dx = reach.x - support.x, dz = reach.z - support.z
        const bearing = Math.atan2(dz, dx)
        if (f.bearing == null) f.bearing = bearing
        const delta = bearing - f.bearing
        f.bearing += clamp(Math.atan2(Math.sin(delta), Math.cos(delta)), -26 * dt, 26 * dt)
        const radius = Math.max(.236, Math.hypot(dx, dz))
        reach.x = support.x + Math.cos(f.bearing) * radius
        reach.z = support.z + Math.sin(f.bearing) * radius
        if (t >= .91) f.landing = reach
      }
      // Bring the heel through at nearly constant speed in mid-stride.
      // Leave both ends flat so the planted foot starts and stops at rest.
      const weight = smooth(0, 1, t) + 1.95 * (1 - 2 * t) * (t * (1 - t)) ** 2
      for (const k of ['x', 'z', 'yaw']) f[k] = f.from[k] + (reach[k] - f.from[k]) * weight
      const air = t === 1 ? 0 : Math.sin(Math.PI * t)
      const crossing = smooth(.44, .14, Math.hypot(f.x - support.x, f.z - support.z))
      f.lift = (.055 + .108 * run) * air ** 1.25 + .062 * crossing * smooth(0, .52, air)
      const high = 5 + 42 * run
      f.pitch = f.from.pitch + (high - f.from.pitch) * smooth(0, .29, t)
        - (high + run * 9) * smooth(.29, .83, t) + run * 9 * smooth(.83, 1, t)
      if (t === 1) moving = null
    }
    for (const foot of feet) {
      if (foot === f) continue
      const yaw = foot.yaw * rad
      const behind = (foot.x - p.x) * Math.sin(yaw) + (foot.z - p.z) * Math.cos(yaw)
      const push = 55 * smooth(.03, .57, behind) * run
      foot.pitch += clamp(push - foot.pitch, -750 * dt, 750 * dt)
    }
    return moving ? { lift: f.lift, side: f.side } : { lift: 0, side: 0 }
  }

  function solve(hop) {
    const hip = new Vector3()
    for (const f of feet) {
      f.hip.quaternion.identity()
      f.calf.quaternion.identity()
      f.hip.getWorldPosition(hip)
      const pitch = f.pitch * rad
      // Roll around the ball of the foot without moving the planted toe.
      const pivot = f.toe.position
      const travel = pitch > 0 ? pivot.z * (1 - Math.cos(pitch)) - pivot.y * Math.sin(pitch) : 0
      f.ax = f.x - travel * Math.sin(f.yaw * rad)
      f.az = f.z - travel * Math.cos(f.yaw * rad)
      f.hop = hop
      f.y = clearance(f.pitch) + f.lift + hop
      const dx = f.ax - hip.x, dz = f.az - hip.z
      const rise = Math.sqrt(Math.max(0, f.reach ** 2 - dx * dx - dz * dz))
      bones.pelvis.position.y -= Math.max(0, hip.y - f.y - rise)
    }
    for (const f of feet) {
      f.hip.getWorldPosition(hip)
      const a = (f.yaw - f.side * 6) * rad
      const knee = new Vector3(hip.x - Math.sin(a), .49, hip.z - Math.cos(a))
      solveTwoBoneIK(f.hip, f.calf, f.ankle, new Vector3(f.ax, f.y, f.az), knee)
      orient(f.ankle, turn(f.pitch, 180 + f.yaw, 0))
      f.toe.rotation.x = -.82 * Math.max(0, f.pitch) * rad
    }
  }
  return { feet, reset, plant, solve }
}
