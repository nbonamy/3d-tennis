import { Matrix4, Quaternion, Vector3 } from 'three'
import { rad, smooth, turn } from './stroke.js'

export const SECOND_HAND = .101

// Angles around the shaft follow pronation through the loop. The grip
// centre is fixed in each palm while the fingers close around the wrap.
const fore = [[-.6, 32], [-.44, 91], [-.26, 130], [-.08, 79], [0, 72], [.1, 60], [.21, 138], [.37, 166], [.51, 294], [.64, 392]]
const serve = [[-.6, 32], [-.45, 70], [-.385, 65], [-.237, 201], [-.164, 232], [-.062, 234], [.022, 128], [.122, 91], [.244, 98], [.413, 12], [.64, 32]]
const back = [[ -.6, 32], [-.44, -15], [-.27, -35], [-.16, -100], [0, -94], [.13, -62], [.21, -48], [.335, 24], [.45, 59], [.64, 32]]
const drive = [[-.6, 32], [-.37, 14], [-.22, -9], [-.105, -94], [-.025, -69], [.083, 63], [.21, 136], [.333, 141], [.49, 75], [.64, 32]]
const left = [[-.6, -45], [-.44, -83], [-.25, -127], [-.14, -116], [0, -87], [.083, -60], [.195, 59], [.29, 138], [.47, -12], [.64, -45]]
const punch = [[-.6, 32], [-.44, 71], [-.24, 93], [-.1, 84], [0, 72], [.125, 57], [.33, 44], [.48, 32]]
const block = [[-.6, 32], [-.44, -12], [-.24, -45], [-.1, -92], [0, -94], [.12, -38], [.25, 24], [.49, 32]]

function roll(keys, t) {
  let i = 1
  while (i < keys.length - 1 && t > keys[i][0]) i++
  const [a, u] = keys[i-1], [b, w] = keys[i]
  return u + (w - u) * smooth(a, b, t)
}

export function grip(bones, right) {
  const bone = key => bones[key + (right ? '_r' : '_l')]
  const long = bone('middle_01').position.clone().normalize()
  const across = bone('index_01').position.clone().sub(bone('pinky_01').position).projectOnPlane(long).normalize()
  const palm = new Vector3().crossVectors(across, long)
  const frame = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(across, long, palm))
  if (!right) palm.negate()
  const hand = turn(0, 0, right ? 39 : 30).multiply(turn(180, 0, 0)).multiply(frame.invert())
  const pivot = long.clone().multiplyScalar(.086).addScaledVector(palm, .026)
  const fingers = []
  const shaft = hand.clone().invert()
  const s = right ? 1 : -1
  for (const name of ['index', 'middle', 'ring', 'pinky']) {
    const joints = [1, 2, 3].map(i => bone(name + '_0' + i))
    // Work in the handle frame. Each knuckle starts a different distance
    // away, so curl each segment tangent to the grip plus a finger pad.
    const p = joints[0].position.clone().sub(pivot).applyQuaternion(hand)
    let previous, relaxed
    for (let i = 0; i < 3; i++) {
      const segment = joints[Math.min(i + 1, 2)].position
      const axis = segment.clone().normalize()
      const distance = Math.hypot(p.y, p.z)
      const tangent = Math.min(1, .026 / distance)
      const inward = Math.sqrt(1 - tangent * tangent)
      const direction = new Vector3(name === 'index' && !i ? .19 : -.09,
        (-inward * p.y - s * tangent * p.z) / distance,
        (-inward * p.z + s * tangent * p.y) / distance).normalize()
      p.addScaledVector(direction, segment.length())
      const closed = new Quaternion().setFromUnitVectors(axis, direction.applyQuaternion(shaft))
      const angle = (14 + i * 18) * rad
      const open = new Quaternion().setFromUnitVectors(axis,
        long.clone().multiplyScalar(Math.cos(angle)).addScaledVector(palm, Math.sin(angle)))
      fingers.push({
        joint: joints[i],
        closed: previous ? previous.invert().multiply(closed) : closed,
        open: relaxed ? relaxed.invert().multiply(open) : open,
      })
      previous = closed.clone()
      relaxed = open.clone()
    }
  }
  bone('thumb_01').quaternion.copy(turn(16, 8 * s, 0))
  bone('thumb_02').quaternion.copy(turn(12, -38 * s, -7 * s))
  bone('thumb_03').quaternion.copy(turn(12, -24 * s, -2 * s))
  function close(weight) {
    for (const {joint, open, closed} of fingers) joint.quaternion.copy(open).slerp(closed, weight)
  }
  function orientation(p, open) {
    const stroke = p.volley ? (p.side > 0 ? punch : block) : p.side > 0 ? fore
      : p.two ? drive : back
    const twist = roll(!right ? left : p.serving || p.smash ? serve : stroke, p.phase) - open * p.side
    return turn(twist, 0, 0).multiply(hand)
  }
  return { hand, pivot, close, orientation }
}
