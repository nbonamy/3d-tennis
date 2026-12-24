import { clamp } from './stroke.js'
import { displayFrame, snapshot, validSnapshot } from './snapshot.js'

const effects = new Set(['swing', 'bounce', 'contact', 'point', 'over'])
const validEvent = e => Array.isArray(e) && Number.isSafeInteger(e[0]) && effects.has(e[1]) && (e[2] === 0 || e[2] === 1)
const axis = n => Number.isFinite(n) && Math.abs(n) <= 1

// Only the host advances the score, racket sweeps and ball. The guest sends
// controls and displays a short, time-ordered buffer of host poses.
export function online(room, hooks) {
  const guest = !room.isHost
  const delay = guest ? .065 : 0
  const other = { x: 0, z: 0 }
  let round = 0, running = false, left = false, paused = false
  let seq, lastInput, down, controls, lastSend, lastFrame, eventId, heard, dirty, impact
  const history = [], queue = []

  const available = () => room.connected && room.players.length === 2 && room.players.every(p => p.connected)
  function send(fn) {
    if (!room.connected || left) return false
    try {
      fn()
      return true
    } catch (e) {
      if (!['backpressure', 'unavailable', 'disconnected'].includes(e.message)) throw e
      return false
    }
  }

  function resetInput() {
    other.x = other.z = 0
    controls = { x: 0, z: 0, down: false, kind: 'drive' }
    down = false
    lastSend = -Infinity
  }

  function start(n) {
    running = true
    round = n
    seq = lastInput = eventId = heard = 0
    lastFrame = -Infinity
    queue.length = history.length = 0
    impact = null
    paused = false
    resetInput()
    hooks.play('online', link)
  }

  function restart() {
    if (guest || !available()) return
    if (!running) room.lock()
    start(round + 1)
    publish(true)
  }

  function pause(value) {
    if (value === paused) return
    paused = value
    resetInput()
    if (paused) hooks.pause()
    else hooks.resume()
  }

  function control(action) {
    if (!running || !available()) return
    if (guest) send(() => room.send({ action, round, seq: ++seq }, room.hostId))
    else {
      pause(action === 'pause')
      publish(true)
    }
  }

  function input(direction, held = controls.down, kind = controls.kind) {
    const now = performance.now()
    const changed = held !== controls.down || kind !== controls.kind
    const moving = controls.x !== direction.x || controls.z !== direction.z
    if (!changed && now - lastSend < (moving ? 34 : 180)) return
    controls = { ...direction, down: held, kind }
    if (send(() => room.send({ action: 'input', round, seq: ++seq, ...controls }, room.hostId))) lastSend = now
  }

  function command({ detail: { data, from } }) {
    if (!running || guest || !available() || !data || data.round !== round || !Number.isSafeInteger(data.seq) ||
        data.seq <= lastInput || from === room.hostId || !room.players.some(p => p.connected && p.id === from)) return
    lastInput = data.seq
    if (data.action === 'pause' || data.action === 'resume') return control(data.action)
    if (data.action !== 'input' || paused || !axis(data.x) || !axis(data.z) || typeof data.down !== 'boolean' ||
        !['drive', 'lob', 'slice'].includes(data.kind)) return
    other.x = data.x
    other.z = data.z
    if (down !== data.down || controls.kind !== data.kind) {
      down = data.down
      controls.kind = data.kind
      hooks.game().hold(down, 1, data.kind)
    }
  }

  function event(type, end) {
    if (!effects.has(type)) return
    history.push([++eventId, type, end])
    if (type === 'contact') impact = { id: eventId, frame: snapshot(hooks.game()) }
    if (history.length > 6) history.shift()
    dirty = true
  }

  function publish(force = false) {
    const now = performance.now()
    if (guest || !running || (!force && !dirty && now - lastFrame < 48)) return
    const frame = snapshot(hooks.game())
    if (impact && frame.time - impact.frame.time > .24) impact = null
    if (send(() => room.publish({ round, paused, frame, events: history, impact }))) {
      dirty = false
      lastFrame = now
    }
  }

  function receive(packet) {
    if (!guest || left || !packet || packet.from !== room.hostId) return
    const data = packet.data
    if (!data || !Number.isSafeInteger(data.round) || data.round < Math.max(round, 1) ||
        typeof data.paused !== 'boolean' || !validSnapshot(data.frame) ||
        !Array.isArray(data.events) || data.events.length > 6 || !data.events.every(validEvent) ||
        (data.impact && (!Number.isSafeInteger(data.impact.id) || !validSnapshot(data.impact.frame)))) return
    if (data.round > round) start(data.round)
    if (data.paused || paused) queue.length = 0
    queue.push({ at: packet.time, ...data })
    if (queue.length > 8) queue.shift()
    if (data.paused) displayFrame(hooks.game(), data.frame)
    if (available()) pause(data.paused)
  }

  function sample() {
    if (!queue.length) return
    const time = room.now() - delay * 1000
    while (queue.length > 1 && queue[1].at <= time) queue.shift()
    const [a, b = a] = queue
    const fraction = clamp((time - a.at) / Math.max(1, b.at - a.at), 0, 1)
    // The clock can cross an entire impact packet between draws. Show
    // the exact swept pose once, on the same frame as the contact cue.
    if (a.impact && a.impact.id > heard) displayFrame(hooks.game(), a.impact.frame)
    else displayFrame(hooks.game(), a.frame, b.frame, fraction)
    for (const [id, type, end] of a.events) {
      if (id <= heard) continue
      heard = id
      hooks.event(type, end)
    }
  }

  function roster() {
    if (!running || left) return
    if (room.connected && room.players.length < 2) return hooks.lost('Your friend left the court.')
    const ready = available()
    if (!ready) pause(true)
    hooks.waiting(!ready)
    if (ready && !guest && paused) publish(true)
  }

  function leave() {
    if (left) return
    left = true
    room.leave()
  }

  const link = { seat: guest ? 1 : 0, delay, other, input, sample, publish, event, control, restart, leave }
  room.addEventListener('message', command)
  room.addEventListener('snapshot', e => receive(e.detail))
  room.addEventListener('players', roster)
  room.addEventListener('reconnecting', roster)
  room.addEventListener('reconnected', () => {
    roster()
    // The cached frame can predate the pause. For an active match the
    // host publishes its current state when both players reconnect.
    if (guest && !running) receive(room.snapshot)
  })
  room.addEventListener('close', () => {
    if (!left) hooks.lost('Room closed. Create or join another room to play again.')
  })
  receive(room.snapshot)
  return link
}
