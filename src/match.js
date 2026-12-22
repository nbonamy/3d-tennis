import { rng } from '@nbonamy/3d/engine/geometry.js'
import { inCourt, MACHINE, netHeight, RADIUS, sampleFeed } from './ball.js'
import { HOME, Player, STEP, STILL } from './player.js'
import { otherEnd, receiveArc, serveAt, servePower, won } from './rally.js'
import { smooth } from './stroke.js'

// A return is a fresh incoming ball at the other end. The opponent makes
// movement, preparation, release and aiming decisions through the same
// controller as the human. Neither player gets a guaranteed hit.
export class Match {
  constructor(near, far, emit = () => {}, seed = Math.floor(Math.random() * 2 ** 31), computer = true) {
    this.emit = emit
    this.computer = computer
    this.random = rng(seed)
    this.players = [near, far].map((athlete, i) => new Player(athlete, event => {
      if (event === 'swing') this.emit(event, i)
    }, computer && i === 1))
    this.near = this.players[0]
    this.far = this.players[1]
    this.ball = this.near.ball
    this.score = [0, 0]
    this.points = this.time = this.freeze = 0
    this.winner = null
    this.setEnds()
    for (const p of this.players) {
      Object.assign(p.player, p.home)
      p.athlete.reset(p.player)
      p.pose(0)
    }
    this.ready()
  }

  setEnds() {
    this.server = serveAt(this.points)
    this.side = this.points % 2 ? -1 : 1
    for (const [i, p] of this.players.entries()) {
      p.home = i === this.server ? { x: this.side * .98, z: 12.57 } : { x: 1.56 * this.side, z: 11.35 }
    }
  }

  ready() {
    this.phase = 'ready'
    this.elapsed = this.rally = this.charge = 0
    this.reason = this.pointWinner = null
    this.held = [false, false]
    this.queued = [null, null]
    this.rush = this.locked = false
    for (const p of this.players) {
      p.resetStroke()
      p.ball.copy(MACHINE)
      p.pose(0)
    }
    this.players[this.server].carry()
    this.syncBall(this.server)
  }

  syncBall(end) {
    otherEnd(this.players[end].ball, this.players[1 - end].ball)
  }

  hold(down, end = 0, kind = 'drive') {
    if (this.phase === 'point' || this.phase === 'over') return
    const p = this.players[end]
    const pressed = down && !this.held[end]
    this.held[end] = down
    if (this.phase === 'ready' && this.server === end) {
      if (pressed) {
        this.beginServe(.39)
        p.kind = kind
      }
    } else if (this.phase === 'serve' && this.server === end) {
      if (!this.locked && (pressed || !down && this.elapsed >= .25)) {
        this.locked = true
        if (pressed) p.kind = kind
        p.release.power = .28 + .72 * this.charge
      }
    } else if (this.phase === 'rally' && end === this.receiver) p.hold(down, kind)
    else if (this.phase !== 'rally' || p.t - p.hitAt >= .31) {
      // Returning serve or anticipating the reply to a passing shot.
      if (down && !this.queued[end]) {
        p.charge = 0
        p.aim = { x: 0, z: 0 }
      }
      if (down) this.queued[end] = kind
      p.charging = down
    }
  }

  beginServe(power) {
    const p = this.players[this.server]
    this.phase = 'serve'
    this.elapsed = 0
    p.startServe(this.side, power)
    this.emit('toss', this.server)
  }

  // Read the flight once the opposing racket makes contact. Choose a
  // return at that moment and let reach, timing and contact settle it.
  planReturn() {
    const p = this.far
    const gentle = this.points === 0 && this.rally <= 2
    const settled = smooth(0, 6, this.points)
    const pressure = smooth(2, 6, this.rally) * (.35 + .65 * this.near.quality)
    const wide = this.near.player.x > 0 ? 1 : -1
    const width = .18 + .09 * settled + this.random() * (.48 + .21 * settled)
    const attack = this.rally > 5 && this.random() > .36
    const depth = (this.random() - .47) * (1.42 + .34 * settled)
    p.pace = gentle ? .67 : .69 + .04 * settled + this.random() * .17
    const lob = !gentle && this.near.player.z < 7 && this.random() < .61
    const slice = !gentle && !lob && this.random() < .21
    this.rush = !gentle && !lob && (p.target.z < 8.6 || (this.rally >= 4 && this.random() < .32))
    this.plan = {
      charge: attack || p.feed.smash ? 1 : .76,
      kind: p.player.smash ? 'drive' : lob ? 'lob' : slice ? 'slice' : 'drive',
      wait: .116 - .04 * settled + .076 * this.random(),
      aim: gentle ? { x: .235, z: .29 } : lob ? { x: wide * .48, z: -.68 }
        : slice && this.rally > 3 ? { x: wide * .64, z: .87 } : attack ? { x: wide * .94, z: -.77 }
        : { x: wide * width * (this.random() > .33 ? 1 : -1), z: depth },
      // Confidence builds over the tiebreak. Sustained hard hitting
      // makes the bounce harder to read, even down the middle.
      prepare: .79 + .18 * settled - this.random() * (.32 + .28 * pressure),
    }
  }

  chase() {
    const p = this.far
    if (p.t < this.plan.wait) return STILL
    const dx = p.target.x - p.player.x, dz = p.target.z - p.player.z
    const gap = Math.hypot(dx, dz)
    if (!p.preparing && gap < 2.35 && p.feed.hitTime - p.t <= this.plan.prepare) p.hold(true, this.plan.kind)
    if (p.charging && p.charge >= this.plan.charge) p.hold(false)
    if (p.preparing && !p.needsRun) return this.plan.aim
    const gain = Math.min(1, .95 / gap)
    return { x: dx * gain, z: dz * gain }
  }

  cross(end) {
    const hitter = this.players[end]
    this.syncBall(end)
    this.phase = 'rally'
    this.receiver = 1 - end
    this.rally++
    this.freeze = hitter.freeze
    const receiver = this.players[this.receiver]
    const { charge, aim } = receiver
    for (const p of this.players) p.home = HOME
    receiver.receive(receiveArc(hitter.arc))
    if (this.receiver && this.computer) this.planReturn()
    else if (this.queued[this.receiver]) {
      receiver.hold(true, this.queued[this.receiver])
      receiver.charge = charge
      receiver.aim = aim
      receiver.charging = this.held[this.receiver]
    }
    this.queued[this.receiver] = null
    this.emit('contact', end)
  }

  finish(end, reason, velocity) {
    this.phase = 'point'
    this.elapsed = 0
    this.pointWinner = end
    this.reason = reason
    this.score[end]++
    this.points++
    if (won(this.score[end], this.score[1-end])) this.winner = end
    this.loose = this.receiver ? otherEnd(velocity) : velocity
    this.held.fill(false)
    for (const p of this.players) {
      p.stage = 'result'
      p.preparing = p.charging = false
    }
    this.emit('point', end)
  }

  // Once a receiver commits ahead of the other player's contact, their
  // direction already controls aim and their feet brake in place.
  advancePlayer(end, input) {
    const p = this.players[end]
    if (this.queued[end]) p.steer(input)
    p.advance(this.queued[end] ? STILL : input)
  }

  rallyStep(input, other) {
    const p = this.players[this.receiver]
    this.advancePlayer(0, input)
    if (this.computer) {
      const closeIn = this.rush && this.far.player.z > 4.15
      other = this.receiver ? this.chase() : closeIn ? { x: 0, z: -1 } : STILL
    }
    this.advancePlayer(1, other)
    const f = p.feed
    const netTime = -f.origin.z / f.velocity.z
    if (p.t >= netTime && p.t - STEP < netTime) {
      const net = sampleFeed(f, netTime)
      if (net.y - RADIUS <= netHeight(net.x)) {
        p.ball.copy(net)
        this.syncBall(this.receiver)
        return this.finish(this.receiver, 'Net', f.velocity.clone().set(0, -.26, -1.6))
      }
    }
    if (p.t >= f.bounceTime && p.t - STEP < f.bounceTime) {
      if (!inCourt(f.bounce)) {
        p.ball.copy(f.bounce)
        this.syncBall(this.receiver)
        return this.finish(this.receiver, 'Out', f.rebound.clone())
      }
    }
    const miss = p.incoming()
    this.syncBall(this.receiver)
    if (p.t >= f.bounceTime && p.t - STEP < f.bounceTime) this.emit('bounce', this.receiver)
    if (p.contact) this.cross(this.receiver)
    else if (miss) this.finish(1 - this.receiver, miss.why, miss.velocity)
  }

  betweenPoints() {
    this.loose.y -= 9.81 * STEP
    this.ball.addScaledVector(this.loose, STEP)
    if (this.ball.y < RADIUS) {
      this.ball.y = RADIUS
      this.loose.multiplyScalar(.72)
      this.loose.y *= -.76
    }
    this.syncBall(0)
    if (this.elapsed >= .42 && this.elapsed - STEP < .42 && this.winner == null) this.setEnds()
    for (const p of this.players) p.advance(STILL, this.elapsed >= .42 && this.winner == null)
    if (this.elapsed < 1.23) return
    if (this.winner != null) {
      this.phase = 'over'
      this.emit('over', this.winner)
    } else if (this.players.every(p => Math.hypot(p.player.x - p.home.x, p.player.z - p.home.z) < .008)) {
      this.ready()
    }
  }

  step(input = STILL, other = STILL) {
    if (this.phase === 'over') return
    if (this.freeze > 0) {
      this.freeze = Math.max(0, this.freeze - STEP)
      return
    }
    this.time += STEP
    this.elapsed += STEP
    if (this.phase === 'point') return this.betweenPoints()
    if (this.phase === 'rally') return this.rallyStep(input, other)

    const p = this.players[this.server]
    const receiver = this.players[1 - this.server]
    if (this.phase === 'serve') receiver.hop = .044 * smooth(-.16, -.06, p.t) * smooth(.058, -.06, p.t)
    this.advancePlayer(0, this.server ? input : STILL)
    this.advancePlayer(1, this.server ? STILL : other)
    if (this.phase === 'ready') {
      p.carry()
      if (this.computer && this.server && this.elapsed >= .62) {
        if (this.points) p.aim = { x: this.random() * 1.68 - .84, z: this.random() * 1.4 - .7 }
        this.beginServe(this.points ? .5 + this.random() * .46 : .17)
      }
    } else {
      if (!this.locked && !(this.computer && this.server)) {
        this.charge = servePower(p.t)
        p.aimServe(this.server ? other : input)
      }
      p.toss()
      if (p.contact) return this.cross(this.server)
      if (p.t > .12) {
        this.receiver = this.server
        return this.finish(1 - this.server, 'Fault', p.tossArc.v.clone().setY(-1.5))
      }
    }
    this.syncBall(this.server)
  }
}
