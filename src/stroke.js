import { AnimationClip, Euler, Quaternion, QuaternionKeyframeTrack, Vector3, VectorKeyframeTrack } from 'three'
import { OVERHEAD, RADIUS } from './ball.js'

export const rad = Math.PI / 180
export const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x))
export function smooth(a, b, t) {
  const x = clamp((t - a) / (b - a), 0, 1)
  return x * x * (3 - 2 * x)
}
export const turn = (pitch, yaw, roll, order = 'YXZ') =>
  new Quaternion().setFromEuler(new Euler(pitch * rad, yaw * rad, roll * rad, order))

export const READY = -0.6
export const LOADED = -0.24
export const RECOVER = 0.64
export const HEAD = 0.45 // distance along the shaft from the palm to the middle of the strings

export function stance(f, playerX = 0, stroke) {
  if (f.smash) return {
    side: 1, two: false, height: 1, dx: OVERHEAD.x, dz: OVERHEAD.z,
    x: f.hit.x - OVERHEAD.x, z: f.hit.z - OVERHEAD.z,
  }
  const side = stroke?.side ?? (f.hit.x < playerX ? -1 : 1)
  const height = f.hit.y
  const low = smooth(0.94, 0.48, height)
  const two = stroke?.two ?? (!f.volley && side < 0 && height >= .72 && Math.abs(f.hit.x) < 3.35)
  // The one-hander meets the ball well out in front of the lead foot.
  // Leave room for an extended arm and an angle between shaft and wrist.
  const dx = side > 0 ? 0.91 - 0.08 * low : two ? -.774 + .026 * low : -.766 - .02 * low
  const dz = side > 0 ? -.58 + .075 * low : two ? -.626 - .069 * smooth(.88, 1.19, height) : -.844 - .067 * smooth(.84, 1.28, height)
  return { side, height, two, dx, dz, x: f.hit.x - dx, z: f.hit.z - dz }
}

// The grip passes through a different point and angle for a knee-high scoop
// and a shoulder-high drive. Keep the centre of the strings on the same line.
export function contactFrame(s) {
  const low = smooth(0.94, 0.48, s.height)
  const high = smooth(0.91, 1.45, s.height)
  const q = turn(4 * s.side, s.side > 0 ? 0 : 180, -6 - 24 * low + 28 * high, 'YZX')
  const p = new Vector3(-HEAD, 0, RADIUS * s.side).applyQuaternion(q)
  p.add(new Vector3(s.dx, s.height, s.dz))
  return { p, q }
}

// Time relative to contact, pelvis height, hips, chest, lean, grip XYZ,
// racket yaw/elevation/roll and the balancing hand's XYZ. Metres and degrees.
const ready = [READY, .865, 0, 0, 16, .115, 1.052, -.492, 52, 48, -4, -.05, 1.12, -.565]
const home = [RECOVER, ...ready.slice(1)]
const forehand = [
  ready,
  [-.44, .84, -19, -36, 16, .39, 1.08, -.36, 14, 53, -4, -.035, 1.18, -.69],
  [LOADED, .78, -41, -72, 17, .526, 1.14, .14, -58, 46, -21, .24, 1.15, -.62],
  [-.14, .773, -34, -60, 19, .54, .962, .22, -85, 8, -31, .12, 1.18, -.67],
  [-.069, .795, -18, -38, 17, .566, .91, -.113, -52, -13, -16, -.29, 1.15, -.59],
  [0, .84, 5, -6, 14, .462, .997, -.532, 0, -6, 4, -.44, 1.14, -.34],
  [.08, .89, 29, 32, 12, .23, 1.212, -.62, 60, 11, 37, -.42, 1.21, -.18],
  [.194, .919, 38, 64, 10, -.268, 1.419, -.525, 144, 37, 73, -.35, 1.15, -.26],
  [.31, .902, 32, 67, 10, -.443, 1.48, -.284, 208, 21, 97, -.377, 1.058, -.25],
  [.451, .854, 16, 25, 16, -.196, 1.246, -.49, 157, 36, 43, -.29, 1.035, -.41],
  home,
]
const backhand = [
  ready,
  [-.44, .839, 28, 53, 14, -.279, 1.105, -.491, 155, 55, 8, -.372, 1.28, -.57],
  [LOADED, .779, 56, 95, 16, -.552, 1.093, -.141, 227, 47, 21, -.528, 1.263, .013],
  [-.137, .753, 54, 103, 19, -.555, .993, -.131, 251, 17, 16, -.59, .956, .169],
  [-.073, .76, 51, 98, 18, -.547, .879, -.48, 234, -10, 11, -.562, .895, .375],
  [0, .804, 45, 80, 14, -.392, .997, -.833, 180, -6, -4, -.51, .924, .604],
  [.091, .862, 32, 54, 12, .163, 1.279, -.974, 143, 28, -29, -.584, 1.084, .611],
  [.219, .92, 3, 21, 10, .651, 1.609, -.632, 76, 63, -51, -.76, 1.327, .384],
  [.317, .908, -4, -5, 10, .731, 1.567, -.33, 13, 71, -47, -.78, 1.302, .131],
  [.478, .851, -1, -8, 15, .34, 1.182, -.397, 45, 54, -13, -.34, 1.025, -.334],
  home,
]
// A shorter, more open drive leaves room for both hands on the handle.
const double = [
  ready,
  [-.44, .823, 20, 43, 17, -.22, .998, -.402, 149, 50, 5, -.36, 1.12, -.46],
  [LOADED, .76, 42, 83, 17, -.456, 1.03, -.08, 222, 39, 14, -.54, 1.14, -.01],
  [-.13, .77, 36, 68, 16, -.46, .95, -.169, 239, 2, 20, -.57, 1.01, -.11],
  [-.065, .776, 19, 44, 17, -.414, .916, -.467, 225, -12, 8, -.45, .96, -.31],
  [0, .772, 6, 15, 17, -.326, .997, -.578, 180, -6, -4, -.33, 1.08, -.401],
  [.078, .866, -13, -20, 14, .04, 1.19, -.644, 112, 22, -34, -.02, 1.21, -.61],
  [.18, .91, -33, -59, 10, .455, 1.43, -.365, 36, 47, -70, .419, 1.46, -.44],
  [.29, .908, -36, -74, 10, .409, 1.428, -.22, -14, 51, -72, .454, 1.49, -.21],
  [.46, .857, -20, -34, 14, .316, 1.19, -.389, 48, 53, -29, .34, 1.25, -.44],
  home,
]

// Keep the hands in front of the chest at the net. A short punch meets
// the same contact point, leaving the racket up for the next ball.
const punch = [
  ready,
  [-.44, .845, -11, -25, 16, .316, 1.095, -.423, 22, 46, -4, -.033, 1.175, -.63],
  [LOADED, .81, -19, -36, 18, .466, 1.057, -.321, -10, 28, -10, .032, 1.16, -.582],
  [-.12, .801, -17, -34, 17, .5, 1.014, -.305, -18, 19, -12, -.125, 1.12, -.554],
  [-.055, .819, -10, -27, 16, .504, .973, -.376, -15, 2, -8, -.324, 1.108, -.431],
  forehand[5],
  [.085, .874, 15, 15, 13, .315, 1.089, -.621, 33, 5, 22, -.454, 1.178, -.239],
  [.198, .893, 21, 28, 12, .114, 1.204, -.605, 65, 27, 22, -.392, 1.174, -.315],
  [.324, .868, 8, 15, 14, .086, 1.106, -.555, 73, 42, 4, -.207, 1.096, -.482],
  [.486, ...ready.slice(1)],
  home,
]
const block = [
  ready,
  [-.44, .841, 20, 42, 16, -.212, 1.087, -.505, 128, 50, 5, -.328, 1.193, -.594],
  [LOADED, .818, 34, 70, 17, -.423, 1.108, -.361, 183, 41, 12, -.522, 1.191, -.344],
  [-.12, .806, 39, 81, 18, -.455, 1.074, -.463, 206, 26, 13, -.68, 1.117, .123],
  [-.056, .812, 42, 76, 17, -.419, 1.001, -.642, 201, 4, 7, -.575, 1.084, .506],
  backhand[5],
  [.087, .86, 21, 41, 15, -.112, 1.125, -.775, 141, 15, -20, -.594, 1.134, .354],
  [.205, .883, 14, 21, 13, .066, 1.226, -.618, 95, 29, -26, -.569, 1.151, -.09],
  [.33, .87, 5, 11, 14, .097, 1.091, -.561, 69, 42, -8, -.273, 1.086, -.428],
  [.49, ...ready.slice(1)],
  home,
]

// Toss, coil, racket drop, upward drive and a finish across the left hip.
const service = [
  ready,
  [-.484, .878, -21, -28, 12, .311, .905, -.315, 29, -17, -11, -.145, 1.032, -.58],
  [-.363, .844, -35, -56, 6, .49, 1.105, .192, -49, -19, -21, .021, 1.532, -.609],
  [-.26, .781, -39, -74, 0, .471, 1.48, .32, -98, 36, -39, .061, 1.864, -.393],
  [-.163, .832, -31, -62, -6, .273, 1.659, .376, -123, -1, -45, -.263, 1.773, -.371],
  [-.102, .9, -15, -39, -5, .297, 1.682, .327, -115, -43, -30, -.352, 1.423, -.52],
  [-.05, .947, 0, -17, 0, .321, 1.889, .029, -77, 12, -20, -.314, 1.255, -.49],
  [0, .949, 9, 7, 7, .254, 2.036, -.254, 0, 79, 3, -.245, 1.154, -.47],
  [.074, .927, 17, 27, 16, .08, 1.686, -.63, 41, 21, 21, -.316, 1.133, -.29],
  [.181, .843, 24, 55, 27, -.356, 1.184, -.641, 115, -29, 48, -.475, 1.28, .054],
  [.306, .861, 29, 58, 25, -.534, .94, -.325, 177, -33, 75, -.536, 1.277, .146],
  [.439, .894, 17, 32, 19, -.19, 1.021, -.397, 131, 16, 29, -.464, 1.08, -.334],
  home,
]

export function gripAtStrike(s) {
  const k = s.side > 0 ? forehand[5] : s.two ? double[5] : backhand[5]
  return new Vector3(k[5], k[6], k[7])
}

// Sample the guide curves once. The engine clips rotate the real spine and
// supply the two hand targets. IK then solves against the planted feet.
function stroke(keys, name) {
  const times = []
  const rotations = { pelvis: [], spine_01: [], spine_02: [], spine_03: [], handle: [] }
  const positions = { pelvis: [], handle: [], support: [] }
  for (let i = 1; i < keys.length; i++) {
    const a = keys[i - 1], b = keys[i]
    const before = keys[i - 2] ?? a, after = keys[i + 1] ?? b
    const d = b[0] - a[0], frames = Math.ceil(90 * d)
    for (let j = i === 1 ? 0 : 1; j <= frames; j++) {
      const t = j / frames
      const [, h, hip, chest, lean, x, y, z, yaw, up, roll, lx, ly, lz] = a.map((v, k) => {
        const m = (b[k] - before[k]) / (b[0] - before[0])
        const n = (after[k] - v) / (after[0] - a[0])
        return v + (b[k] - v) * t * t * (3 - 2 * t) + d * t * (1 - t) * (m * (1 - t) - n * t)
      })
      times.push(a[0] + t * d - READY)
      positions.pelvis.push(0, h, 0)
      positions.handle.push(x, y, z)
      positions.support.push(lx, ly, lz)
      rotations.pelvis.push(...turn(lean * .42, hip, 0).toArray())
      for (const [k, w] of [.4, .35, .25].entries()) {
        rotations['spine_0' + (k + 1)].push(...turn(lean * .58 * w, (chest - hip) * w, 0).toArray())
      }
      rotations.handle.push(...turn(roll, yaw, up, 'YZX').toArray())
    }
  }
  return new AnimationClip(name, RECOVER - READY, [
    ...Object.entries(positions).map(([key, data]) => new VectorKeyframeTrack(key + '.position', times, data)),
    ...Object.entries(rotations).map(([key, data]) => new QuaternionKeyframeTrack(key + '.quaternion', times, data)),
  ])
}

export function clips() {
  return [
    stroke(forehand, 'Forehand'), stroke(backhand, 'Backhand'), stroke(double, 'Double'),
    stroke(service, 'Serve'), stroke(punch, 'Punch'), stroke(block, 'Block'),
  ]
}
