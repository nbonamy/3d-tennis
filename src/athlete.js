import { Euler, Matrix4, Quaternion, Vector3 } from 'three'
import { createAnimator, createRig, solveTwoBoneIK } from '@nbonamy/3d'
import { RADIUS } from './ball.js'
import { footwork, orient, runYaw } from './footwork.js'
import { grip, SECOND_HAND } from './hands.js'
import { clamp, clips, contactFrame, gripAtStrike, HEAD, rad, READY, RECOVER, smooth, turn } from './stroke.js'

const v = (...args) => new Vector3(...args)
export function createAthlete(actor) {
  const bones = {}
  let sole
  actor.traverse(node => {
    if (node.isBone) bones[node.name] = node
    if (node.material?.name === 'Sole') sole = node
  })
  const j = bones
  const legs = footwork(j, sole)
  const grasp = grip(j, true), guide = grip(j, false)
  grasp.close(1)
  // Keep the sampled stroke separate from the additive footwork and
  // reach corrections, even during a long hold on a single clip sample.
  const torso = ['pelvis', 'spine_01', 'spine_02', 'spine_03']
  const controls = createRig([...torso, 'handle', 'support'].map(name => ({ name })))
  const handle = controls.bone('handle'), support = controls.bone('support')
  j.Root.rotation.y = Math.PI
  const animator = createAnimator(controls.root, clips())
  const racket = createRig([{ name: 'strings' }])
  const head = racket.bone('strings')
  j.hand_r.add(racket.root)
  racket.root.quaternion.copy(grasp.hand).invert()
  racket.root.position.set(HEAD, 0, 0).applyQuaternion(racket.root.quaternion).add(grasp.pivot)
  const reach = racket.root.position.length()

  let runningTurn = 0, gaze = 0, nod = 0
  function reset(p) {
    runningTurn = gaze = nod = 0
    legs.reset(p)
  }

  function pose(p, dt, motion) {
    const { x, z, side, phase, time, vx, vz, look } = p
    const overhead = p.serving || p.smash
    const name = overhead ? 'Serve' : p.volley ? side > 0 ? 'Punch' : 'Block'
      : side > 0 ? 'Forehand' : p.two ? 'Double' : 'Backhand'
    actor.position.set(x, 0, z)
    if (animator.current?.getClip().name !== name) animator.play(name, { loop: false })
    animator.seek(clamp(phase, READY, RECOVER) - READY)
    for (const key of torso) j[key].quaternion.copy(controls.bone(key).quaternion)
    j.pelvis.position.copy(controls.bone('pelvis').position)

    const wound = smooth(READY, -.22, phase) * smooth(.39, -.02, phase)
    const striking = smooth(-.24, 0, phase) * smooth(.235, 0, phase)
    const active = smooth(READY, -.25, phase) * smooth(.56, .26, phase)
    // Weight transfer within the stance. The actor stays where the
    // player planted, and IK keeps both arm lengths and planted soles.
    const extend = smooth(-.174, -.002, phase) * smooth(.29, .035, phase)
    const gripX = (p.reachX ?? 0) * extend, reachZ = (p.reachZ ?? 0) * extend
    const reachX = clamp(gripX, -.51, .51)
    const single = side < 0 && !p.two
    const low = smooth(.97, .48, p.height) * Math.max(wound * .72, striking)
    const speed = Math.hypot(vx, vz)
    const run = smooth(.1, 4.25, speed)
    const facing = runYaw(vx, vz) / rad
    let step
    if (motion) {
      runningTurn = motion.turn
      gaze = motion.gaze
      nod = motion.nod
      legs.feet.forEach((f, i) => {
        const [x, z, yaw, pitch, lift] = motion.feet[i]
        Object.assign(f, { x, z, yaw, pitch, lift })
      })
      step = legs.feet.find(f => f.lift > 0) ?? { side: 0, lift: 0 }
    } else {
      runningTurn += (facing * run * (1 - active * .9) - runningTurn) * (1 - Math.exp(-13 * dt))
      step = legs.plant(p, dt, runningTurn, wound, low)
    }
    const sway = .017 * Math.sin(time * 4.9) * (1 - active) - step.side * step.lift * .17
    const hop = p.split ?? 0
    const rise = .012 * Math.sin(time * 8) * (1 - active) + hop + step.lift * .22 - .055 * run
    const push = side * (.086 * wound - .052 * smooth(-.08, .2, phase) * active)
    const pelvis = j.pelvis
    pelvis.position.set(-sway - push, pelvis.position.y + rise - .151 * low, -.052 * wound + .066 * active)
    // Transfer the weight with the grip as the backhand is steered.
    const shift = side < 0 && p.face ? .41 * Math.sin(p.face) * striking : 0
    pelvis.position.x -= .67 * reachX
    pelvis.position.z += shift - .59 * reachZ
    pelvis.quaternion.premultiply(turn(5 * low - 35 * reachZ, runningTurn, clamp(-vx * 1.5, -8, 8) + 28 * reachX))
    j.spine_01.quaternion.multiply(turn(6 * low + 5 * run, -runningTurn * .28, side * low * 6))
    j.spine_02.quaternion.multiply(turn(3 * low, -runningTurn * .16, side * low * 4))
    legs.solve(hop)

    // Follow the incoming ball with the eyes and chin, independently of
    // shoulder turn. Ease back to the machine instead of looking behind.
    const distance = Math.max(.25, z - look.z)
    const target = clamp(-Math.atan2(look.x - x, distance) / rad, -66, 66)
    const pitch = clamp(Math.atan2(1.5 - look.y, Math.hypot(look.x - x, distance)) / rad, overhead ? -58 : -18, 38)
    const tracking = 1 - Math.exp(-13 * dt)
    gaze += (target - gaze) * tracking
    nod += (pitch - nod) * tracking
    const chest = j.spine_03.getWorldQuaternion(new Quaternion())
    const chestYaw = new Euler().setFromQuaternion(turn(0, -180, 0).multiply(chest), 'YXZ').y / rad
    const headYaw = chestYaw + clamp(gaze - chestYaw, -64, 64)
    j.neck_01.quaternion.copy(turn((nod - 15) * .4, (headYaw - chestYaw) * .5, 0))
    orient(j.head, turn(nod * .82 + 3, 180 + headYaw, 0))

    const rotation = handle.quaternion.clone()
    const hand = handle.position.clone()
    if (striking && !overhead) {
      const frame = contactFrame(p)
      const base = gripAtStrike(p)
      hand.addScaledVector(frame.p.sub(base), striking)
      const q0 = turn(side * 4, side > 0 ? 0 : 180, -6, 'YZX')
      rotation.premultiply(new Quaternion().slerp(frame.q.multiply(q0.invert()), striking))
    }
    let open = 0
    if (striking && (p.face || p.loft)) {
      // Pivot the grip about the planned point on the strings. The wrist
      // still has to get there under the same reach and timing limits.
      const weight = smooth(-.13, -.01, phase) * smooth(.105, .012, phase)
      open = p.loft * smooth(-.097, -.014, phase) * smooth(.128, .008, phase)
      const pivot = v(HEAD, 0, -side * RADIUS)
      hand.add(pivot.clone().applyQuaternion(rotation))
      rotation.premultiply(turn(0, p.face / rad * weight, 0))
      // Open the face about the shaft as the grip changes, even when
      // the racket is already pointing diagonally across the court.
      rotation.multiply(turn(open * side, 0, 0))
      hand.sub(pivot.applyQuaternion(rotation))
    }
    if (p.loft === 9) hand.y -= .067 * Math.sin(phase * 16) * smooth(-.23, -.09, phase) * smooth(.055, 0, phase)
    const cycle = step.side * step.lift
    hand.y += (rise - .11 * low) * (overhead ? 1 : 1 - striking)
    hand.z += cycle * .46 * (1 - active)
    // Let the racket travel with the shoulders when braking into a swing.
    // At impact the strings take their orientation from the stroke again.
    const carry = turn(0, runningTurn * .7 * active * (1 - striking), 0)
    hand.applyQuaternion(carry)
    rotation.premultiply(carry)
    hand.x += runningTurn * -.002 * (1 - active)
    // On a body ball, tuck the handle only as it passes in front of the
    // chest. Pulling it in throughout the loop folds the hitting wrist.
    hand.x += reachX + (gripX - reachX) * smooth(-.067, -.012, phase) * smooth(.07, .006, phase)
    hand.z += reachZ
    hand.add(actor.position)
    const left = support.position.clone().applyQuaternion(carry).add(actor.position)
    left.z -= cycle * .56 * (1 - active) + shift
    left.y += rise - low * .14
    left.x -= run * .11
    left.x += reachX * .68
    left.z += reachZ * .6

    j.clavicle_r.quaternion.copy(turn(0, 7 * wound * -side, active * -5))
    const rightQ = grasp.orientation(p, open)
    const rightHand = rotation.clone().multiply(rightQ)
    const leftHand = rotation.clone().multiply(guide.orientation(p, open))
    const offset = grasp.pivot.clone().applyQuaternion(rightHand)
    const throat = single ? .089 * smooth(-.6, -.38, phase) * smooth(.49, .29, phase) : 0
    const spacing = v(SECOND_HAND + throat, 0, 0).applyQuaternion(rotation).sub(guide.pivot.clone().applyQuaternion(leftHand))
    const joined = p.two ? 1 : side > 0 ? 1 - smooth(-.6, overhead ? -.5 : -.396, phase) : 1 - smooth(-.221, -.078, phase)
    const weight = Math.max(joined, smooth(.467, .64, phase))

    // Limit the grip to both arm spans while the trailing hand is on
    // the handle. Any reach lost to a lunge moves the actual strings too.
    if (weight) {
      const other = hand.clone().add(spacing)
      limitArm('l', other, p.two ? striking : 0)
      hand.lerp(other.sub(spacing), weight)
    }
    const targetWrist = hand.clone().sub(offset)
    limitArm('r', targetWrist, single ? striking : p.two ? .58 * striking : 0)
    const elbow = v(x + .71, .61 - .17 * low, z + .47)
    if (overhead) {
      const drop = smooth(-.104, .053, phase)
      elbow.lerp(v(x + .88 + .14 * drop, 1.09 + .26 * drop, z + .59 - drop * .55), active)
    }
    else if (side > 0) elbow.lerp(v(x + .49, .49, z + 1.15), wound)
    if (side < 0) elbow.lerp(v(x + .25, .48 - .17 * low, z - .67), active)
    if (single) elbow.lerp(v(x + .29, .45, z + .08), striking)
    if (p.two) {
      const high = smooth(.9, 1.43, p.height) * (1 - .35 * smooth(.03, .48, Math.abs(reachX)))
      elbow.lerp(v(x + .21 - .09 * high, .66 + .54 * high, z + .52 - .22 * high), striking)
    }
    elbow.x += .87 * reachX
    elbow.z += .87 * reachZ
    if (side > 0 && !overhead) elbow.z -= .63 * smooth(.007, .12, phase) * smooth(.34, .215, phase)
    reachArm('r', targetWrist, elbow)
    orient(j.hand_r, rightHand)
    racket.root.quaternion.copy(rightQ).invert()

    const freePole = v(x - .89, .58, z + .26)
    if (p.two) freePole.lerp(v(x - .18, .35, z + .58), active)
    if (single) freePole.lerp(v(x - .171, .4, z + 1.21), wound)
    freePole.x += .87 * reachX
    freePole.z += .87 * reachZ
    limitArm('l', left, single ? striking : 0)
    left.lerp(targetWrist.add(offset).add(spacing), weight)
    reachArm('l', left, freePole)
    const relaxed = j.lowerarm_l.getWorldQuaternion(new Quaternion()).multiply(turn(-5, -4, -4))
    orient(j.hand_l, relaxed.slerp(leftHand, weight))
    guide.close(weight)
    actor.updateMatrixWorld()
  }

  function limitArm(side, wrist, extension = 0) {
    const upper = j['upperarm_' + side]
    // Ease toward both limits. Keep some flex at extension and leave
    // room between wrist and shoulder when reversing out of a low shot.
    const shoulder = upper.getWorldPosition(v())
    const d = shoulder.distanceTo(wrist)
    const start = .5 + .026 * extension
    const margin = .044 - .023 * extension
    if (d > start) wrist.lerp(shoulder, 1 - (start + margin * (1 - Math.exp((start - d) / margin))) / d)
    else if (d < .2 && d > 0) wrist.lerp(shoulder, 1 - (.172 + .028 * Math.exp((d - .2) / .028)) / d)
  }

  function reachArm(side, wrist, pole) {
    const upper = j['upperarm_' + side], lower = j['lowerarm_' + side]
    upper.quaternion.identity()
    lower.quaternion.identity()
    solveTwoBoneIK(upper, lower, j['hand_' + side], wrist, pole)
  }

  function motion() {
    const feet = legs.feet.map(f => [f.x, f.z, f.yaw, f.pitch, f.lift])
    return { turn: runningTurn, gaze, nod, feet }
  }

  return { actor, bones, racket, bed: head.matrixWorld, feet: legs.feet, reach, reset, pose, motion }
}
