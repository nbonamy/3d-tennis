import { Vector3 } from 'three'
import { servePower } from './rally.js'

const get = id => document.getElementById(id)
const say = text => { get('announce').textContent = text }
const names = ['Riva', 'Costa']
const advice = {
  'Out of reach': 'Follow the arrow a little sooner',
  'No swing': 'Press a shot for each return',
  'Too late': 'Try pressing before the bounce',
  Net: 'Catch the middle of the strings',
  Out: 'Aim inside the lines',
  Fault: 'Try a gentler serve',
}

export function hud() {
  const hint = get('hint')
  const hintText = hint.querySelector('span')
  const key = hint.querySelector('kbd')
  const direction = get('direction')
  const swing = get('swing')
  const feedback = get('feedback')
  const meter = get('serveMeter')
  const shotMeter = get('shotMeter')
  const readout = get('readout')
  const shots = [...document.querySelectorAll('[data-shot]')]
  const projected = new Vector3()
  const grade = feedback.querySelector('strong')
  const detail = feedback.querySelector('span')
  const scores = [get('nearScore'), get('farScore')]
  const tags = [get('riva'), get('costa')]
  let best = 0, until = 0, speedUntil = 0, shared, seat
  try { best = Number(localStorage.getItem('rally-bay-best')) || 0 } catch {}
  get('best').textContent = best

  function clear(mode, end) {
    shared = mode === 'shared'
    seat = end
    const practice = mode === 'practice'
    document.body.classList.toggle('practice', practice)
    const label = practice ? 'Restart practice' : 'Restart match'
    get('again').querySelector('span').textContent = label
    get('retry').title = label + ' (R)'
    get('retry').setAttribute('aria-label', label)
    get('scene').setAttribute('aria-label', practice ? 'Luca Riva faces a ball machine on a clay tennis court'
      : 'Luca Riva in white faces Enzo Costa in blue on a clay tennis court')
    tags.forEach((tag, i) => { tag.querySelector('span').textContent = shared || seat !== i ? names[i] : 'You' })
    get('moveKeys').textContent = shared ? 'WASD for Riva or arrows for Costa' : 'WASD or the arrow keys'
    get('shotKey').textContent = shared ? 'Space for Riva or Enter for Costa' : 'Space'
    get('sliceKey').textContent = shared ? 'Left Shift for Riva or Right Shift for Costa' : 'Shift'
    get('retryShortcut').hidden = !!seat
    get('hostRematch').hidden = !seat
    speedUntil = until = 0
    say('')
    meter.hidden = shotMeter.hidden = readout.hidden = feedback.hidden = hint.hidden = true
    hint.classList.remove('now', 'charging')
    get('streak').textContent = '0'
  }

  function show(game, text, small, quality) {
    feedback.hidden = false
    feedback.dataset.quality = quality
    grade.textContent = text
    detail.textContent = small
    feedback.classList.remove('pop')
    void feedback.offsetWidth
    feedback.classList.add('pop')
    until = game.time + (game.phase === 'rally' ? .61 : 1.18)
    say(text + (text.endsWith('!') ? ' ' : '. ') + small)
  }

  function event(game, type, end) {
    const g = game.players?.[end] ?? game
    if (type === 'point') {
      speedUntil = 0
      const won = end === seat
      const title = shared ? names[end] + ' scores' : won ? 'Your point!' : game.reason
      const tip = !shared && !won ? advice[game.reason] : game.score.join(' – ')
      show(game, title, tip, shared || won ? 'perfect' : 'miss')
    }
    if (type === 'over') {
      get('outcome').textContent = shared ? names[end] + ' wins!' : end === seat ? 'You win!' : names[end] + ' wins'
      get('finalScore').textContent = 'Riva  ' + game.score.join(' – ') + '  Costa'
    }
    if (type === 'launch') {
      say(g.target.side > 0 ? 'Forehand' : g.target.two ? 'Two-handed backhand' : 'One-handed backhand')
    }
    if (type === 'contact') {
      if (game.score) {
        const label = g.player.serving ? 'Serve' : g.player.smash ? 'Smash' : g.player.volley ? 'Volley'
          : g.kind === 'lob' ? 'Lob' : g.kind === 'slice' ? g.aim.z > .8 ? 'Drop shot' : 'Slice'
            : g.player.side > 0 ? 'Forehand' : 'Backhand'
        readout.querySelector('span').textContent = label
        readout.querySelector('b').textContent = g.speed
        readout.classList.toggle('power', g.charge >= 1)
        speedUntil = game.time + .87
      } else {
        const grade = g.quality >= .86 ? 'Perfect!' : g.quality >= .58 ? 'Good' : 'Block'
        const full = g.charge >= 1
        show(game, full ? 'Power!' : grade, g.speed + ' km/h', full ? 'power' : g.quality >= .86 ? 'perfect' : 'good')
      }
    }
    if (type === 'result') {
      get('streak').textContent = g.streak
      if (g.streak > best) {
        best = g.streak
        get('best').textContent = best
        try { localStorage.setItem('rally-bay-best', String(best)) } catch {}
      }
      if (g.result === 'In') {
        say('In. Streak ' + g.streak)
        until = g.time + .45
      } else show(game, g.result, advice[g.result], 'miss')
    }
  }

  function active(game) {
    if (!shared) return seat
    if (game.phase === 'rally') return game.receiver
    return game.phase === 'serve' && game.locked ? 1 - game.server : game.server
  }

  function update(game, camera, delay = 0) {
    const end = active(game)
    const g = game.players?.[end] ?? game
    if (game.score) {
      scores.forEach((tag, i) => {
        if (+tag.textContent !== game.score[i]) tag.textContent = game.score[i]
        tags[i].classList.toggle('server', game.server === i)
      })
    }
    feedback.hidden = game.time >= until
    readout.hidden = game.time >= speedUntil
    const isTouch = document.body.classList.contains('touch')
    const serving = game.phase === 'ready' && game.server === end
    const toss = game.phase === 'serve' && game.server === end
    const waiting = (game.phase === 'ready' || game.phase === 'serve') && game.server !== end
    const preparing = game.queued?.[end] || (g.preparing ? g.kind : null)
    const incoming = g.stage === 'feed'
    const left = incoming ? g.feed.hitTime - g.t - delay : 0
    const run = incoming && left > .08 && g.needsRun
    const hit = incoming && !preparing && !run && left <= .65 && left > .08
    const power = toss && !game.locked ? servePower(g.t + delay) : game.charge
    const now = toss && power >= .94
    meter.hidden = !toss
    if (toss) {
      camera.updateMatrixWorld()
      const sign = end ? -1 : 1
      projected.set((g.player.x - 1.24) * sign, 1.53, g.player.z * sign).project(camera)
      meter.style.left = (projected.x + 1) * 50 + '%'
      meter.style.top = (1 - projected.y) * 50 + '%'
      meter.style.setProperty('--charge', power)
      meter.classList.toggle('now', now)
      meter.setAttribute('aria-valuenow', Math.round(power * 100))
    }
    shotMeter.hidden = !preparing || (!g.charging && g.charge < .05) || game.phase === 'point'
    if (!shotMeter.hidden) {
      camera.updateMatrixWorld()
      const sign = end ? -1 : 1
      projected.set(g.player.x * sign, 0, g.player.z * sign).project(camera)
      shotMeter.style.left = `clamp(54px, ${(projected.x + 1) * 50}%, 100% - 54px)`
      shotMeter.style.top = `min(${(1 - projected.y) * 50}%, 100% - 40px)`
      shotMeter.style.setProperty('--charge', g.charge)
      shotMeter.classList.toggle('full', g.charge >= 1)
      shotMeter.setAttribute('aria-valuenow', Math.round(g.charge * 100))
    }
    hint.classList.toggle('now', now || hit)
    swing.classList.toggle('now', now || hit)
    for (const control of shots) control.classList.toggle('armed', preparing === control.dataset.shot)
    get('lob').hidden = serving || toss
    const button = serving ? 'Toss' : toss ? 'Serve' : 'Hit'
    if (button !== swing.textContent) swing.textContent = button
    const learning = !game.score || game.score[0] + game.score[1] < 2
    hint.hidden = !(serving || (toss && !game.locked) || run || hit ||
      (waiting || left > .65) && !preparing && (learning || shared))
    if (hint.hidden) return
    direction.toggleAttribute('hidden', !run)
    if (run) {
      const angle = Math.atan2(g.target.z - g.player.z, g.target.x - g.player.x)
      direction.style.transform = 'rotate(' + (angle + (shared && end ? Math.PI : 0)) + 'rad)'
    }
    key.hidden = isTouch || run
    const shot = shared && end ? 'Enter' : 'Space'
    if (key.textContent !== shot) key.textContent = shot
    let text
    if (serving) text = 'Toss to serve'
    else if (toss) text = now ? 'Serve!' : 'Hit near the top'
    else if (run) text = 'Move to the ball'
    else if (hit) text = 'Hit now'
    else text = isTouch ? 'Hold Hit for power' : 'Hold for power'
    if (shared) text = names[end] + ' · ' + text
    if (hintText.textContent !== text) hintText.textContent = text
  }
  return { clear, event, update, active }
}
