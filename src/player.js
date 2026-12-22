import { Matrix4, Vector3 } from 'three'
import { aimPoint, bedOffset, MACHINE, OVERHEAD, RADIUS, sampleFeed, shot, sweepStrings } from './ball.js'
import { clamp, LOADED, READY, RECOVER, smooth, stance } from './stroke.js'
import { intercept, serve, serviceBox } from './rally.js'

export const STEP = 1 / 120
export const HOME = { x: 0, z: 11.35 }
export const STILL = { x: 0, z: 0 }
const RUN = 5.65
const ADJUST = 2.08
const STOP = 32
const BLOCK = .168
const FULL_POWER = .7
const acceleration = 20
const TOSS = .7
const SERVE = 1.2
const WINDUP = -LOADED
const MAX_SWING = 1.62
const idle = { phase: READY, split: 0, face: 0, loft: 0, reachX: 0, reachZ: 0,
  side: 1, two: false, height: 1, serving: false, volley: false, smash: false }

// Keep the full stopping distance even if a key stays down at the fence.
function brake(position, velocity, min, max) {
  const room = velocity > 0 ? max - position : position - min
  const speed = Math.max(0, Math.sqrt(2 * acceleration * room) - acceleration * STEP * .5)
  return Math.sign(velocity) * Math.min(speed, Math.abs(velocity))
}

// One clock for footwork, ball flight and the racket. Only a sweep of
// the moving strings can change an incoming ball into an outgoing one.
export class Player {
  constructor(athlete, emit = () => {}, computer = false) {
    this.athlete = athlete
    this.emit = emit
    this.computer = computer
    this.time = this.t = this.freeze = 0
    this.home = HOME
    this.pace = 1
    this.ball = MACHINE.clone()
    this.previous = new Vector3()
    this.bed = new Matrix4()
    this.player = { ...HOME, vx: 0, vz: 0, time: 0, look: MACHINE, phase: READY }
    this.athlete.reset(this.player)
    this.resetStroke()
    this.athlete.pose(this.player, 0)
  }

  resetStroke() {
    this.stage = 'waiting'
    this.aim = { x: 0, z: 0 }
    this.preparing = this.aligned = this.charging = this.inRange = false
    this.kind = 'drive'
    this.planted = 0
    this.placement = 1
    this.release = this.contact = this.arc = this.result = this.feed = this.target = null
    this.speed = this.quality = this.hop = this.charge = 0
    this.pending = null
    Object.assign(this.player, idle)
  }

  receive(f, time = 0) {
    // At the net a reply can arrive before the last stroke has finished.
    // Start tracking the ball now, switch clips at the shared ready pose.
    const finishing = this.stage === 'return' && this.player.phase < RECOVER ? { ...this.player } : null
    const split = this.player.split
    this.resetStroke()
    this.stage = 'feed'
    this.t = time
    this.ball.copy(f.origin ?? MACHINE)
    if (finishing) Object.assign(this.player, finishing)
    else this.player.split = split
    this.lineUp(intercept(f, this.player))
  }

  lineUp(f, x = this.player.x) {
    this.flight = f
    this.feed = { ...f, hit: f.hit.clone() }
    this.target = stance(f, x)
    const { dx, dz, height, side, two } = this.target
    const next = { ...idle, dx, dz, height, side, two, look: this.ball, split: this.player.split,
      volley: !!f.volley, smash: !!f.smash }
    if (this.player.phase === READY) Object.assign(this.player, next)
    else this.pending = next
    if (!this.computer) this.readBall()
  }

  approach() {
    const p = this.player, f = this.feed
    if (this.pending || this.preparing || p.vz >= 0 || f.volley || f.smash) return
    // The run can start after the opponent hits. Keep the same flight
    // and only change strokes if there is time to prepare a real volley.
    const early = intercept(f, p)
    const reset = (p.phase - READY) / MAX_SWING
    const swing = -READY / MAX_SWING
    if (early !== f && early.hitTime - this.t > reset + swing) this.lineUp(early)
  }

  startServe(side, power) {
    this.stage = 'serving'
    this.t = -SERVE
    this.player.serving = true
    this.release = { error: 0, impact: 0, side, power }
    this.tossArc = null
    this.aimServe(this.aim)
  }

  aimServe(aim) {
    if (this.t >= -.13) return
    this.steer(aim)
    const box = serviceBox(this.release.side, this.aim)
    this.player.face = .78 * Math.atan2(this.player.x + OVERHEAD.x - box.x, this.player.z + OVERHEAD.z - box.z)
  }

  steer(input) {
    for (const k of ['x', 'z']) this.aim[k] += (clamp(input[k], -1, 1) - this.aim[k]) * .115
  }

  carry() {
    this.ball.setFromMatrixPosition(this.athlete.bones.middle_01_l.matrixWorld)
    this.ball.y += .051
  }

  toss() {
    if (!this.tossArc) {
      this.carry()
      if (this.t < -TOSS - 1e-6) return
      const { x, z } = this.player
      // The service clip drives up through this point. Only the toss is
      // targeted. The ball still has to intersect the moving string bed.
      const v = new Vector3(x, 0, z).add(OVERHEAD).sub(this.ball).divideScalar(TOSS)
      v.y += 4.905 * TOSS
      this.tossArc = { origin: this.ball.clone(), v }
    }
    this.sampleToss()
    if (Math.abs(this.t) < .06) this.checkStrike()
  }

  sampleToss() {
    const elapsed = this.t + TOSS
    this.ball.copy(this.tossArc.origin).addScaledVector(this.tossArc.v, elapsed)
    this.ball.y -= 4.905 * elapsed * elapsed
  }

  // The player chooses the plant. Find the ball at that depth along its
  // real flight, including the remaining momentum of a running stop.
  readBall() {
    const p = this.player, f = this.feed, flight = this.flight
    const stop = Math.max(0, Math.hypot(p.vx, p.vz) / STOP - STEP) / 2
    const x = p.x + p.vx * stop, z = p.z + p.vz * stop
    const pose = this.pending ?? p
    if (!f.volley && !f.smash) {
      const after = (z + this.target.dz - f.bounce.z) / f.rebound.z
      f.hitTime = clamp(f.bounceTime + Math.max(.105, after), flight.hitTime - .23, flight.hitTime + .24)
      sampleFeed(f, f.hitTime, f.hit)
    }
    const contact = stance(f, x, pose)
    pose.dx = contact.dx
    pose.dz = contact.dz
    const gap = contact.x - x, depth = contact.z - z
    // A lateral lean lowers the shoulder. Keep the high ball near the
    // top of the strings instead of folding a wrist back under it.
    pose.height = clamp(contact.height, .36, 1.49 - .11 * smooth(.22, .58, Math.abs(gap)))
    const across = gap * pose.side
    this.inRange = across <= .61 && across >= -Math.abs(contact.dx) && Math.abs(depth) < .35 &&
      (f.smash || Math.abs(f.hit.y - pose.height) < .12)
    if (!this.preparing) return
    pose.reachX = pose.side * clamp(across * .88, -Math.abs(contact.dx) * .84, .51)
    pose.reachZ = clamp(depth, -.32, .32)
    const spacing = smooth(.05, .69, Math.abs(gap))
    const depthError = smooth(.06, 1.9, Math.abs(this.target.z - z))
    this.placement = 1 - .4 * spacing - .32 * depthError
  }

  get needsRun() {
    if (!this.target || this.aligned) return false
    if (!this.computer) return !this.inRange
    const p = this.player
    const dx = this.target.x - p.x, dz = this.target.z - p.z
    const distance = Math.hypot(dx, dz)
    const closing = (dx * p.vx + dz * p.vz) / Math.max(distance, .01)
    return distance > 1.75 + .5 * smooth(1, RUN, closing)
  }

  // Press to commit. Releasing banks the charge without changing the
  // contact time, including after the forward swing has started.
  hold(down, kind = 'drive') {
    if (this.stage !== 'feed') return
    this.charging = down
    if (!down || this.release || (this.preparing && kind === this.kind)) return
    if (!this.preparing) this.started = this.t
    this.preparing = true
    if (!this.computer) {
      this.readBall()
      this.aligned = true
    }
    this.kind = kind
    const pose = this.pending ?? this.player
    pose.loft = kind === 'lob' ? 19 : kind === 'slice' ? 9 : 0
  }

  turnToAim() {
    const { hit, hitTime, rebound, velocity, bounceTime } = this.feed
    const target = aimPoint(this.aim, this.kind, this.charge)
    const incoming = hitTime < bounceTime ? velocity : rebound
    const outgoing = Math.atan2(hit.x - target.x, hit.z - target.z)
    this.player.face = clamp(.65 * outgoing + .35 * Math.atan2(incoming.x, incoming.z), -.23, .23)
  }

  swing() {
    const { hitTime } = this.feed
    this.turnToAim()
    const from = Math.max(LOADED, this.player.phase)
    const loaded = this.t + (from - this.player.phase) / MAX_SWING
    const impact = Math.max(loaded - from / MAX_SWING, hitTime)
    this.release = { error: impact - hitTime, impact, from, start: Math.max(loaded, impact + from) }
  }

  move(input, betweenPoints) {
    const p = this.player
    const magnitude = Math.hypot(input.x, input.z)
    const manual = magnitude > .05
    let x = input.x * RUN / Math.max(1, magnitude), z = input.z * RUN / Math.max(1, magnitude)
    const following = this.release && this.t < this.release.impact + .29
    const liningUp = this.stage === 'feed' && this.preparing && !this.needsRun
    let destination, limit
    if (liningUp) {
      this.aligned = true
      const left = this.feed.hitTime - this.t
      const gap = Math.hypot(this.target.x - p.x, this.target.z - p.z)
      if (this.computer) {
        destination = this.target
        limit = Math.min(RUN, Math.max(ADJUST, gap / Math.max(.16, left - .12)))
      }
      if (left > .075 && (manual || !this.release)) {
        this.steer(input)
        if (this.release) this.turnToAim()
      }
      if (this.computer ? gap < .24 : Math.hypot(p.vx, p.vz) < .65) this.planted += STEP
    } else if (betweenPoints || this.computer && !manual && this.stage !== 'feed' && !following) {
      destination = this.stage === 'return' && p.z < 7.9 ? { x: 0, z: p.z } : this.home
      limit = 4.65
    }
    if (destination) {
      const dx = destination.x - p.x, dz = destination.z - p.z
      const gain = Math.min(12, limit / Math.max(.001, Math.hypot(dx, dz)))
      x = dx * gain
      z = dz * gain
    } else if (liningUp || following) {
      // The shot buttons switch the stick from running to aiming. The
      // only travel left is braking from the player's own movement.
      x = z = 0
    }

    const rate = !this.computer && !destination && x === 0 && z === 0 ? STOP : acceleration
    const gain = Math.min(1, rate * STEP / Math.max(.001, Math.hypot(x - p.vx, z - p.vz)))
    p.vx = brake(p.x, p.vx + (x - p.vx) * gain, -5.8, 5.8)
    p.vz = brake(p.z, p.vz + (z - p.vz) * gain, 1.38, 14)
    p.x = clamp(p.x + p.vx * STEP, -5.8, 5.8)
    p.z = clamp(p.z + p.vz * STEP, 1.38, 14)
  }

  pose(dt = STEP) {
    const p = this.player
    const r = this.release
    p.time = this.time
    const split = this.stage === 'feed' ? smooth(-.16, -.06, this.t) * smooth(.058, -.06, this.t) : 0
    p.split = .044 * split + this.hop
    if (this.pending) {
      p.phase = p.phase < 0 ? Math.max(READY, p.phase - dt * MAX_SWING) : Math.min(RECOVER, p.phase + dt * 1.17)
    } else if (p.serving || p.smash && (r || this.preparing)) {
      const t = p.serving ? this.t : this.t - (r ? r.impact : this.feed.hitTime)
      const phase = t < -.18 ? -.18 + (t + .18) * (-READY - .18) / (SERVE - .18)
        : Math.min(RECOVER, t)
      // Re-sampling either side of the impact is independent of the
      // previous refinement. Only a late overhead needs a bounded wind-up.
      p.phase = clamp(phase, READY, p.serving || !dt ? RECOVER : p.phase + MAX_SWING * dt)
    } else if (r && this.t >= r.start) {
      p.phase = this.t >= r.impact
        ? Math.min(RECOVER, this.t - r.impact)
        : r.from * (r.impact - this.t) / (r.impact - r.start)
    } else if (r || this.preparing) {
      const limit = r ? r.from : this.aligned && this.t > .025 ? LOADED : -.45
      p.phase += clamp(limit - p.phase, -dt, dt * (r ? MAX_SWING : 1.34))
    } else {
      const react = this.stage === 'feed' ? smooth(.08, .31, this.t) * .112 : 0
      // Anticipate the bounce, but stop before the forward stroke. A
      // late tap can block from here. No button still means no swing.
      let phase = READY + react
      if (!this.computer && this.stage === 'feed' && !p.smash && (this.inRange ||
          Math.hypot(this.target.x - p.x, this.target.z - p.z) < 2)) {
        const until = Math.max(BLOCK, this.feed.hitTime - this.t, Math.hypot(p.vx, p.vz) * .07)
        phase = Math.max(phase, -until)
      }
      p.phase += clamp(phase - p.phase, -dt, dt)
    }
    if (p.serving || p.smash) p.split = .086 * smooth(-.124, .007, p.phase) * smooth(.138, .034, p.phase)
    p.look = this.stage === 'result' || this.ball.z > p.z ? MACHINE : this.ball
    this.athlete.pose(p, dt)
  }

  checkStrike() {
    const contact = sweepStrings(this.bed, this.athlete.bed, this.previous, this.ball, STEP)
    if (!contact) return
    // The wrist accelerates through impact. Refine the linear sweep on the
    // actual animation curve, keeping ball, grip and feet on the same clock.
    const { t, time, player: p } = this
    const { x, z } = p
    const sample = remaining => {
      this.t = t - remaining
      this.time = time - remaining
      p.x = x - p.vx * remaining
      p.z = z - p.vz * remaining
      if (p.serving) this.sampleToss()
      else sampleFeed(this.feed, this.t, this.ball)
      this.pose(0)
    }
    const face = Math.sign(contact.approach)
    const inverse = new Matrix4()
    let remaining, gap
    for (let i = 0; i < 5; i++) {
      remaining = STEP * (1 - contact.fraction)
      sample(remaining)
      contact.local.copy(this.ball).applyMatrix4(inverse.copy(this.athlete.bed).invert())
      gap = contact.local.z - face * RADIUS
      if (Math.abs(gap) < .00004 || i === 4) break
      contact.fraction = clamp(contact.fraction + gap / contact.approach, 0, 1)
    }
    contact.offset = bedOffset(contact.local.setZ(0))
    if (contact.offset > 1 || Math.abs(gap) > .0005) return sample(0)
    contact.point.copy(this.ball)
    this.contact = contact
    this.stage = 'return'
    this.hitAt = this.t
    this.preparing = this.charging = false
    if (this.player.serving) {
      this.quality = this.release.power
      this.arc = serve(this.ball, this.release.side, this.aim, this.quality, this.kind === 'slice')
    } else {
      const set = smooth(.025, .28, this.planted)
      const preparation = smooth(.29, this.player.volley ? .56 : .85, this.t - this.started)
      this.quality = clamp((.34 + .45 * preparation + .21 * set) * (.72 + .28 * set) * this.placement - .36 * contact.offset, .12, 1)
      const angle = contact.local.x / .17
      const kind = this.player.smash && this.kind === 'drive' ? 'smash' : this.kind
      this.arc = shot(this.ball, this.aim, this.quality, contact.speed, angle * (1 - this.quality), this.pace, kind, this.charge)
    }
    this.speed = Math.round(this.arc.velocity.length() * 3.6)
    this.freeze = (this.charge >= 1 ? .07 : this.quality > .86 ? .05 : .025) - remaining
    this.emit('contact')
  }

  incoming() {
    const f = this.feed
    if (this.t >= 0 && this.t - STEP < 0) this.emit('launch')
    sampleFeed(f, this.t, this.ball)
    if (this.t >= f.bounceTime && this.t - STEP < f.bounceTime) this.emit('bounce')
    const r = this.release
    if (r && Math.abs(this.player.phase) < .113) this.checkStrike()
    if (this.contact || this.t < f.bounceTime) return
    if (this.t > f.hitTime + .17 || this.ball.y < RADIUS) {
      const why = !this.preparing ? 'No swing' : r && r.error > .016 && this.aligned ? 'Too late' : 'Out of reach'
      const v = f.rebound.clone()
      v.y -= 9.81 * (this.t - f.bounceTime)
      return { why, velocity: v }
    }
  }

  advance(input = STILL, betweenPoints = false) {
    this.time += STEP
    this.t += STEP
    if (this.charging) {
      this.charge += STEP / (this.preparing && this.feed.volley ? .4 : FULL_POWER)
      // Exactly 84 ticks is a full drive, including a release on that tick.
      if (this.charge >= 1 - 1e-8) this.charge = 1
    }
    this.bed.copy(this.athlete.bed)
    this.previous.copy(this.ball)
    if (this.pending && (this.player.phase >= RECOVER || this.player.phase === READY)) {
      Object.assign(this.player, this.pending)
      this.pending = null
    }
    this.move(input, betweenPoints)
    if (this.stage === 'feed' && !this.preparing) {
      if (input.z < -.05) this.approach()
      if (!this.computer) {
        const x = this.player.x
        if (!this.feed.smash && !this.pending && this.feed.hitTime - this.t > .45 &&
            this.target.side * (this.flight.hit.x - x) < -.12) this.lineUp(this.flight, x)
        this.readBall()
      }
    }
    if (this.stage === 'feed' && this.preparing && !this.pending && !this.release && this.t >= this.feed.hitTime - WINDUP) {
      this.swing()
    }
    const previousPhase = this.player.phase
    this.pose()
    if (previousPhase < -.105 && this.player.phase >= -.105) this.emit('swing')
  }
}
