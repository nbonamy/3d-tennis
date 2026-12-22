import { Matrix4, Vector3 } from 'three'

export const RADIUS = 0.048
export const MACHINE = new Vector3(0, 1.14, -12.15)
export const OVERHEAD = new Vector3(.334, 2.519, -.289)
export const BED = { length: 0.17, width: 0.132 } // semi-axes, in metres
export const HALF_WIDTH = 4.115, BASELINE = 11.885
export const netHeight = x => 0.914 + 0.156 * (x / 6.4) ** 2
export const inCourt = p => Math.abs(p.x) <= HALF_WIDTH + RADIUS && Math.abs(p.z) <= BASELINE + RADIUS

const gravity = 9.81
const friction = 0.78

// Hit X and Z, seconds to bounce, seconds to strike, vertical restitution.
// The machine introduces both strokes before it asks for a full run.
const program = [
  [0.91, 10.77, 1.55, 0.43, 0.51],
  [-1.25, 10.65, 1.46, 0.4, 0.5],
  [2.4, 10, 1.43, 0.38, 0.59],
  [-2.9, 11.55, 1.39, 0.35, 0.49],
  [1.65, 8.52, 1.49, 0.39, 0.42],
  [-3.65, 10.5, 1.59, 0.39, 0.6],
  [4.42, 11.3, 1.29, 0.32, 0.42],
  [-2.1, 8.15, 1.31, 0.33, 0.45],
  [3.38, 12.21, 1.65, 0.41, 0.6],
  [-4.33, 11.84, 1.25, 0.3, 0.43],
  [0.95, 12.34, 1.29, 0.3, 0.69],
  [4.25, 8.78, 1.48, 0.35, 0.5],
  [-1.38, 12.25, 1.68, 0.41, 0.6],
  [2.7, 9.55, 1.2, 0.31, 0.53],
  [-4.4, 9.54, 1.39, 0.31, 0.46],
  [-0.71, 10.8, 1.2, 0.28, 0.74],
]

export function feed(index) {
  // Repeat the challenging drills in a new order after the first basket.
  const i = index < program.length ? index : 4 + ((index * 7 + Math.floor(index / 12) * 5) % 12)
  const [x, z, t, after, restitution] = program[i]
  const travel = t + after * friction
  const vy = (RADIUS - MACHINE.y) / t + gravity * t / 2
  const velocity = new Vector3(x / travel, vy, (z - MACHINE.z) / travel)
  const bounce = MACHINE.clone().addScaledVector(velocity, t).setY(RADIUS)
  const rebound = velocity.clone().multiplyScalar(friction).setY((gravity * t - vy) * restitution)
  const f = { velocity, bounce, bounceTime: t, rebound, hitTime: t + after }
  f.hit = sampleFeed(f, f.hitTime)
  return f
}

function position(origin, velocity, t, g, out) {
  out.copy(origin).addScaledVector(velocity, t)
  out.y -= g * t * t * 0.5
  return out
}

export function sampleFeed(f, t, out = new Vector3()) {
  return t < f.bounceTime
    ? position(f.origin ?? MACHINE, f.velocity, Math.max(0, t), f.gravity ?? gravity, out)
    : position(f.bounce, f.rebound, t - f.bounceTime, gravity, out)
}

export function sampleArc(arc, t, out = new Vector3()) {
  return position(arc.origin, arc.velocity, t, arc.gravity, out)
}

// The last fifth of the bar adds a much steeper kick. Keep a little
// separation between an almost full meter and the fully loaded stroke.
function kick(charge) {
  const top = Math.max(0, (charge - .8) * 5)
  return charge >= 1 ? 1 : .68 * top * top
}

export function aimPoint(aim, kind = 'drive', charge = .7) {
  const short = Math.max(0, aim.z)
  let z = -8.6 + aim.z * 2.5
  if (kind === 'slice') z += 2.75 * short
  if (kind === 'lob') z = -9.45 + aim.z * (aim.z < 0 ? 1.66 : 3.95) + Math.max(0, 1 - charge / .7) * 2.35
  // Keep the drop shot and short crosscourt angles. With neutral aim
  // a loaded stroke pushes the opponent back behind the baseline.
  z += (-11.55 - z) * .72 * kick(charge) * (1 - short)
  return { x: aim.x * 3.5, z }
}

export function shot(origin, aim, quality, speed, error, paceScale = 1, kind = 'drive', charge = .7) {
  const target = aimPoint(aim, kind, charge)
  const boost = kick(charge)
  // A block on the run floats back nearer the middle and sits up.
  target.x = target.x * (.61 + .39 * quality) + error * .84
  target.z += (1 - quality) * 1.48
  // Hold for pace on a drive or slice, and for carry on a lob. Accuracy
  // comes from spacing, contact and timing, even on a controlled tap.
  if (kind === 'lob') {
    const time = 1.63 + .37 * quality - .27 * Math.max(0, aim.z)
    return drive(origin, target, time, 10.1, kind)
  }
  const dx = target.x - origin.x, dz = target.z - origin.z
  const slice = kind === 'slice'
  const base = kind === 'smash' ? 23 : slice ? 11 : 12.5
  const power = slice ? 7.6 - 4.7 * Math.max(0, aim.z) : 11.6
  const pace = (base + quality * power + Math.min(slice ? 2 : 5, speed * .4)
    - (1 - charge) * (slice ? 3.4 : 5.6) + boost * (slice ? 7.5 : 13.5) * (.55 + .45 * quality)) * paceScale
  // Topspin brings a driven ball back down. Slow the flatter drives just
  // enough to clear the tape, except on a badly mistimed or off-centre hit.
  const g = slice ? 9.15 + 4 * boost : gravity + 6 * quality + 13.5 * boost * quality
  const u = -origin.z / dz
  const lift = netHeight(origin.x + dx * u) + RADIUS + (slice ? .14 : .24) - origin.y * (1 - u) - RADIUS * u
  const clearance = Math.sqrt(2 * Math.max(0, lift) / (g * u * (1 - u)))
  const duration = Math.max(Math.hypot(dx, dz) / pace, clearance * (1 - 0.3 * Math.max(0, 1 - quality * 4)))
  return drive(origin, target, duration, g, kind)
}

export function drive(origin, target, duration, g, kind = 'drive') {
  const dx = target.x - origin.x, dz = target.z - origin.z
  const vy = (RADIUS - origin.y) / duration + g * duration / 2
  return { origin: origin.clone(), velocity: new Vector3(dx / duration, vy, dz / duration), gravity: g, duration, kind }
}

const inverse = new Matrix4(), a = new Vector3(), b = new Vector3()
export const bedOffset = local => Math.hypot(local.x / BED.length, local.y / BED.width)

// Sweep the ball in the two instantaneous racket frames. The first face of
// the ball has to cross the oval itself on a forward-moving stroke.
export function sweepStrings(prev, current, from, to, dt) {
  a.copy(from).applyMatrix4(inverse.copy(prev).invert())
  b.copy(to).applyMatrix4(inverse.copy(current).invert())
  const face = Math.sign(a.z)
  const distance = Math.abs(a.z) - RADIUS
  if (distance < 0 || face * b.z > RADIUS || a.z === b.z) return null
  const approach = a.z - b.z
  const fraction = distance / (face * approach)
  const local = a.clone().lerp(b, fraction).setZ(0)
  const offset = bedOffset(local)
  if (offset > 1) return null
  const speed = (a.copy(local).applyMatrix4(prev).z - b.copy(local).applyMatrix4(current).z) / dt
  if (speed < 1.5) return null
  return { fraction, local, offset, approach, speed, point: from.clone().lerp(to, fraction) }
}
