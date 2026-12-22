import test from 'node:test'
import assert from 'node:assert/strict'
import { Match } from '../src/match.js'
import { online } from '../src/online.js'
import { makeAthlete } from './athlete.js'
import { snapshot, validSnapshot, displayFrame } from '../src/snapshot.js'

test('two independent seats reconstruct the same strings during service and live returns', async () => {
  const rigs = await Promise.all(Array.from({ length: 4 }, () => makeAthlete()))
  let contact = false
  const host = new Match(rigs[0], rigs[1], type => { if (type === 'contact') contact = true }, 33)
  const guest = new Match(rigs[2], rigs[3], undefined, 33, false)
  let hits = 0, n = 0
  host.hold(true)
  while (host.points === 0 && host.time < 8) {
    if (host.near.stage === 'feed' && host.near.t >= host.near.feed.bounceTime) host.hold(false)
    host.step()
    if (!contact && ++n % 6) continue
    const json = JSON.stringify(snapshot(host))
    assert.ok(json.length < 12000)
    const frame = JSON.parse(json)
    assert.ok(validSnapshot(frame))
    displayFrame(guest, frame)
    assert.deepEqual(guest.score, host.score)
    assert.ok(guest.ball.distanceTo(host.ball) < 1e-7)
    for (let i = 0; i < 2; i++) {
      assert.equal(guest.players[i].charge, host.players[i].charge)
      assert.equal(guest.players[i].charging, host.players[i].charging)
      assert.equal(guest.players[i].inRange, host.players[i].inRange)
      const expected = host.players[i].athlete.bed.elements
      const actual = guest.players[i].athlete.bed.elements
      const err = Math.max(...actual.map((x, j) => Math.abs(x - expected[j])))
      assert.ok(err < .0001, 'string transform error ' + err + ' at ' + host.time)
    }
    if (contact) hits++
    contact = false
  }
  assert.equal(hits, 3)
  const frame = snapshot(host)
  frame.players[0].charge = 1.1
  assert.ok(!validSnapshot(frame))
  frame.players[0].charge = 0
  frame.players[0].pose.phase = NaN
  assert.ok(!validSnapshot(frame))
  assert.ok(!validSnapshot({}))
})

test('a guest that draws past impact still shows the exact strike once with its cue', async () => {
  const [a, b, c, d] = await Promise.all(Array.from({ length: 4 }, () => makeAthlete()))
  const host = new Match(a, b)
  const guest = new Match(c, d, undefined, 0, false)
  const room = Object.assign(new EventTarget(), {
    hostId: 1, connected: true, isHost: false, now: () => 190,
    players: [{ id: 1, connected: true }, { id: 2, connected: true }],
  })
  const cues = []
  const link = online(room, {
    play() {}, game: () => guest,
    event: (name, end) => cues.push([name, end, guest.ball.toArray()]),
  })
  while (host.phase !== 'rally' && host.time < 3) host.step()
  assert.ok(host.far.contact)
  const impact = { id: 1, frame: snapshot(host) }
  const bed = host.far.athlete.bed.clone()
  for (const time of [0, 60, 110, 160]) {
    const data = { round: 1, paused: false, events: [[1, 'contact', 1]], impact, frame: snapshot(host) }
    room.dispatchEvent(new CustomEvent('snapshot', { detail: { from: 1, time, data } }))
    for (let i = 0; i < 7; i++) host.step()
  }
  // The interpolation clock is 125 ms, between two post-impact packets.
  link.sample()
  assert.deepEqual(cues, [['contact', 1, impact.frame.ball]])
  assert.deepEqual(guest.ball.toArray(), impact.frame.ball)
  const gap = guest.far.athlete.bed.elements.map((n, i) => Math.abs(n - bed.elements[i]))
  assert.ok(Math.max(...gap) < .00001)
  link.sample()
  assert.equal(cues.length, 1)
  assert.ok(guest.ball.z > impact.frame.ball[2] + .5)
})
