import { Vector3 } from 'three'
import { drive, OVERHEAD, sampleArc, sampleFeed } from './ball.js'
import { clamp, smooth } from './stroke.js'

// Both players see the net in front of them at z = 0. Switching ends is
// the same 180 degree rotation as the far athlete's model placement.
export function otherEnd(v, out = new Vector3()) {
  return out.set(-v.x, v.y, -v.z)
}

export const serveAt = points => Math.floor((points + 1) / 2) % 2 === 0 ? 1 : 0
export const won = (score, other) => score >= 7 && score >= other + 2
export const servePower = t => smooth(-1.155, -.32, t) * smooth(-.04, -.29, t)
export const serviceBox = (side, aim) => ({ x: -side * 1.72 + 1.31 * aim.x, z: -5.48 + .69 * aim.z })

export function serve(origin, side, aim, power, slice = false) {
  const box = serviceBox(side, aim)
  if (slice) box.x -= .52 * side
  return drive(origin, box, 1.15 - .46 * power + (slice ? .1 : 0), 10.1, slice ? 'sliceServe' : 'serve')
}

// The receiver chases the actual trajectory after its first bounce. Pick
// a comfortable interception depth on that arc, preserving the incoming
// pace and angle. Fast deep balls have to be taken early on the rise.
export function receiveArc(arc) {
  const { duration, gravity } = arc
  const origin = otherEnd(arc.origin)
  const velocity = otherEnd(arc.velocity)
  const bounce = otherEnd(sampleArc(arc, duration))
  const service = arc.kind === 'serve' || arc.kind === 'sliceServe'
  const slice = arc.kind === 'slice' || arc.kind === 'sliceServe'
  const travel = service ? 5.16 : 3.42 - .37 * Math.max(0, bounce.z - 8.6)
  // Leave room to plant behind the farthest one-handed backhand.
  const depth = Math.min(13.08, bounce.z + travel)
  // Clay takes more pace off a deep drive. Keep a playable rise even
  // against the back fence and preserve the horizontal angle of the kick.
  const friction = Math.min(service ? .652 : slice ? .69 : .57, (depth - bounce.z) / (velocity.z * .285))
  const rebound = velocity.clone().multiplyScalar(friction)
  const fall = duration * gravity - velocity.y
  rebound.y = slice ? clamp(fall * .45, 2.91, 3.46) : Math.min(5.41, fall * (arc.kind === 'lob' ? .455 : .59))
  const after = Math.min(slice ? .35 : .473, (depth - bounce.z) / rebound.z)
  const f = { origin, velocity, gravity, rebound, bounce, bounceTime: duration, hitTime: duration + after, service }
  f.hit = sampleFeed(f, f.hitTime)
  return f
}

// Pick a point on the live incoming arc. A serve has to bounce, a high
// ball has to descend into reach, and a volley has to clear the tape.
export function intercept(f, player) {
  const approach = Math.min(0, player.vz)
  if (!f.origin || f.service || player.z + approach * .24 > 8.6) return f
  const { origin, velocity, gravity } = f
  const down = height => (velocity.y + Math.sqrt(velocity.y ** 2 + 2 * gravity * (origin.y - height))) / gravity
  const overhead = down(OVERHEAD.y)
  const high = origin.z + velocity.z * overhead
  if (high > 1 && high < 10.5 && high > player.z - 2.3) {
    return { ...f, smash: true, hitTime: overhead, hit: sampleFeed(f, overhead) }
  }
  const depth = Math.max(.94, player.z - .59 + approach * .12)
  if (depth > f.bounce.z + .42) return f
  let t = Math.min(down(.49), (depth - origin.z) / velocity.z)
  if (sampleFeed(f, t).y > 1.45) t = down(1.45)
  const hit = sampleFeed(f, t)
  if (hit.z < .64 || hit.z > player.z + 1.4 || hit.y < .45) return f
  return { ...f, volley: true, hitTime: t, hit }
}
