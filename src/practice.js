import { Vector3 } from 'three'
import { feed, inCourt, netHeight, RADIUS, sampleArc } from './ball.js'
import { Player, STEP } from './player.js'

export class Practice extends Player {
  constructor(athlete, emit) {
    super(athlete, emit)
    this.count = this.streak = this.landed = 0
    this.next()
    this.athlete.pose(this.player, 0)
  }

  next() {
    this.index = this.landed < 3 ? this.count % 4 : this.count
    this.receive(feed(this.index), this.count ? -.32 : -.94)
  }

  finish(result, velocity) {
    this.stage = 'result'
    this.result = result
    this.after = this.t
    this.loose = velocity
    this.preparing = this.charging = false
    this.count++
    if (result === 'In') {
      this.streak++
      this.landed++
    } else {
      this.streak = 0
    }
    this.emit('result')
  }

  outgoing() {
    const elapsed = this.t - this.hitAt
    const arc = this.arc
    sampleArc(arc, Math.min(arc.duration, elapsed), this.ball)
    const netTime = -arc.origin.z / arc.velocity.z
    if (elapsed >= netTime && elapsed - STEP < netTime) {
      const net = sampleArc(arc, netTime)
      if (net.y - RADIUS <= netHeight(net.x)) {
        this.ball.copy(net)
        this.finish('Net', new Vector3(arc.velocity.x * .27, -.4, 1.3))
        return
      }
    }
    if (elapsed >= arc.duration) {
      const v = arc.velocity.clone()
      v.y -= arc.gravity * arc.duration
      this.finish(inCourt(this.ball) ? 'In' : 'Out', v)
    }
  }

  coast() {
    this.loose.y -= 9.81 * STEP
    this.ball.addScaledVector(this.loose, STEP)
    if (this.ball.y < RADIUS) {
      this.ball.y = RADIUS
      this.loose.multiplyScalar(.72)
      this.loose.y *= -.76
    }
    if (this.t - this.after >= (this.contact ? .77 : 1.14)) this.next()
  }

  step(input) {
    if (this.freeze > 0) {
      this.freeze = Math.max(0, this.freeze - STEP)
      return
    }
    this.advance(input)
    if (this.stage === 'feed') {
      const miss = this.incoming()
      if (miss) this.finish(miss.why, miss.velocity)
    } else if (this.stage === 'return') this.outgoing()
    else this.coast()
  }
}
