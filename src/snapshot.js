import { otherEnd } from './rally.js'

// Send animation controls and the foot plants, never skin matrices. The
// guest samples the same clips and solves IK while the host owns physics.
const poseKeys = ['x', 'z', 'vx', 'vz', 'phase', 'time', 'split', 'face', 'loft', 'reachX', 'reachZ']
const position = v => ({ x: v.x, y: v.y, z: v.z })
const feedInfo = f => f && { hit: position(f.hit), bounce: position(f.bounce), bounceTime: f.bounceTime, hitTime: f.hitTime }

export function snapshot(game) {
  const { phase, server, side, receiver, time, winner, reason, rally, score, held, charge } = game
  const players = game.players.map(p => {
    const { look, ...pose } = p.player
    return {
      pose, motion: p.athlete.motion(), stage: p.stage, t: p.t,
      target: p.target, feed: feedInfo(p.feed), aim: { ...p.aim },
      preparing: p.preparing, aligned: p.aligned, inRange: p.inRange,
      charging: p.charging, charge: p.charge, speed: p.speed, quality: p.quality, kind: p.kind,
      release: p.release && { error: p.release.error }, hitAt: p.contact ? p.hitAt : null,
    }
  })
  return { phase, server, side, receiver: receiver ?? 0, time, winner, reason, rally, charge,
    score: [...score], held: [...held], queued: [...game.queued], locked: game.locked,
    ball: game.ball.toArray(), players }
}

const num = n => Number.isFinite(n) && Math.abs(n) < 1e6
const both = (v, fn) => Array.isArray(v) && v.length === 2 && v.every(fn)
const vector = (v, length) => Array.isArray(v) && v.length === length && v.every(num)
const xz = p => p && num(p.x) && num(p.z)
const bool = v => typeof v === 'boolean'
const end = i => i === 0 || i === 1
const shot = s => ['drive', 'slice', 'lob'].includes(s)

function validPlayer(p) {
  if (!p || !p.pose || !p.motion) return false
  const { pose: b, motion: m, stage, feed: f } = p
  return ['feed', 'return', 'result', 'waiting', 'serving'].includes(stage) &&
    poseKeys.every(k => num(b[k])) && Math.abs(b.side) === 1 && num(b.height) && bool(b.serving) && bool(b.two) &&
    bool(b.volley) && bool(b.smash) && shot(p.kind) &&
    num(m.turn) && num(m.gaze) && num(m.nod) && both(m.feet, foot => vector(foot, 5) && foot[3] >= -15 && foot[3] <= 65) &&
    num(p.t) && num(p.quality) && num(p.speed) && bool(p.preparing) && bool(p.aligned) && bool(p.inRange) && xz(p.aim) &&
    bool(p.charging) && num(p.charge) && p.charge >= 0 && p.charge <= 1 &&
    (p.release === null || num(p.release?.error)) && (p.hitAt === null || num(p.hitAt)) &&
    (stage !== 'feed' || (xz(p.target) && xz(f?.hit) && xz(f.bounce) && num(f.bounceTime) && num(f.hitTime) && num(b.dx) && num(b.dz)))
}

export function validSnapshot(s) {
  return !!s && ['ready', 'serve', 'rally', 'point', 'over'].includes(s.phase) &&
    end(s.server) && end(s.receiver) && num(s.time) && num(s.charge) && Math.abs(s.side) === 1 &&
    (s.winner === null || end(s.winner)) && (s.reason === null || typeof s.reason === 'string') &&
    both(s.score, Number.isSafeInteger) && bool(s.locked) && both(s.held, bool) && both(s.queued, v => v === null || shot(v)) &&
    vector(s.ball, 3) && both(s.players, validPlayer)
}

export function displayFrame(game, a, b = a, fraction = 0) {
  const mix = (x, y) => x + (y - x) * fraction
  const elements = (u, v) => u.map((x, i) => mix(x, v[i]))
  for (const k of ['phase', 'server', 'side', 'receiver', 'winner', 'reason', 'rally']) game[k] = a[k]
  game.score = [...a.score]
  game.held = [...a.held]
  game.queued = [...a.queued]
  game.locked = a.locked
  game.time = mix(a.time, b.time)
  game.charge = mix(a.charge, b.charge)
  game.ball.fromArray(a.phase === 'point' && b.phase === 'ready' ? a.ball : elements(a.ball, b.ball))
  otherEnd(game.ball, game.far.ball)
  for (const [i, p] of game.players.entries()) {
    const u = a.players[i], v = b.players[i]
    for (const k of ['stage', 'target', 'feed', 'preparing', 'aligned', 'inRange', 'charging', 'speed', 'quality', 'release', 'hitAt', 'kind']) p[k] = u[k]
    p.charge = u.charging && v.charge >= u.charge ? mix(u.charge, v.charge) : u.charge
    p.t = u.stage === v.stage ? mix(u.t, v.t) : u.t
    p.aim = { x: mix(u.aim.x, v.aim.x), z: mix(u.aim.z, v.aim.z) }
    p.contact = u.hitAt !== null
    const pose = p.player
    for (const k of ['serving', 'smash', 'volley', 'two', 'height', 'dx', 'dz', 'side']) pose[k] = u.pose[k]
    for (const k of poseKeys) pose[k] = mix(u.pose[k], v.pose[k])
    // The end and start of a clip are both ready positions. Never
    // interpolate that transition through another forward stroke.
    if (Math.abs(u.pose.phase - v.pose.phase) > .4) pose.phase = u.pose.phase
    pose.look = p.ball
    const from = u.motion, to = v.motion
    p.athlete.pose(pose, 0, {
      turn: mix(from.turn, to.turn), gaze: mix(from.gaze, to.gaze), nod: mix(from.nod, to.nod),
      feet: from.feet.map((foot, j) => elements(foot, to.feet[j])),
    })
  }
}
