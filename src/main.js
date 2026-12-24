import './style.css'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { createEngine } from '@nbonamy/3d'
import { createAthlete } from './athlete.js'
import { tennisKit } from './equipment.js'
import { court } from './world.js'
import { textures } from './textures.js'
import { gameCamera } from './camera.js'
import { controls } from './input.js'
import { hud } from './hud.js'
import { courtSound } from './sound.js'
import { effects } from './effects.js'
import { Match } from './match.js'
import { Practice } from './practice.js'
import { STEP } from './player.js'
import { friends } from './friends.js'

const get = id => document.getElementById(id)
const body = document.body

const analyticsUrl = '/api/analytics.js'
const tracking = import(/* @vite-ignore */ analyticsUrl)
  .then(({ analytics }) => analytics('rally-bay'))
  .catch(() => null)

// Queue transitions in order, even if the first match starts before the client loads.
function track(action, ...args) {
  tracking.then(client => client?.[action](...args)).catch(() => {})
}

async function start() {
  const canvas = get('scene')
  const engine = createEngine(canvas, { mode: new URLSearchParams(location.search).has('basic') ? 'basic' : 'auto' })
  const model = new URL('./athlete.glb', import.meta.url).href
  const loader = new GLTFLoader()
  const [a, b] = await Promise.all([
    loader.loadAsync(model), loader.loadAsync(model),
    document.fonts.load('italic 900 60px Barlow'),
    document.fonts.load('650 16px "Inter Variable"'),
  ])
  tennisKit(a.scene)
  tennisKit(b.scene, true)
  const athlete = createAthlete(a.scene)
  const opponent = createAthlete(b.scene)
  const maps = textures()
  const sound = courtSound()
  const display = hud()
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  const fx = effects(reduced)
  let scene, camera, venue, machine, game, mode, seat = 0, link
  let last, accumulator = 0, menuTime = 0, lastStep = 0, dirty = true

  function resize() {
    const ratio = Math.min(2, Math.max(1.25, devicePixelRatio), Math.sqrt(2320000 / (innerWidth * innerHeight)))
    scene?.resize(innerWidth, innerHeight, ratio)
    dirty = true
  }
  async function loadCourt(drill) {
    if (drill === machine) return
    change('loading')
    get('loading').hidden = false
    venue = court(athlete, engine, drill ? null : opponent, maps)
    scene = await engine.load(venue.world)
    camera = gameCamera(scene.camera)
    machine = drill
    resize()
    get('loading').hidden = true
  }
  function change(state) {
    body.dataset.state = state
    get('menu').hidden = state !== 'menu'
    get('hud').hidden = state !== 'playing'
    get('controls').hidden = state === 'loading'
    get('pause').hidden = state !== 'playing'
    get('retry').hidden = state !== 'playing' || !!seat
    input.reset()
    document.activeElement?.blur()
    last = undefined
    dirty = true
  }

  function event(type, end = 0) {
    display.event(game, type, end)
    const pan = game.ball.x / 5 * (seat ? -1 : 1)
    if (type === 'bounce' || type === 'contact') {
      const player = game.players?.[end] ?? game
      const full = type === 'contact' && player.charge >= 1
      fx.burst(game.ball, type, game.time, end, full)
      const power = player.player.serving ? 1 : .55 + .45 * player.charge
      sound.play(type, pan, type === 'contact' ? player.quality * power : 1, end !== seat, full)
    } else if (type === 'result') {
      if (game.result === 'In') {
        fx.burst(game.ball, 'bounce', game.time)
        sound.play('bounce', pan, .52)
        sound.play('point')
      } else sound.play('miss')
    } else if (type === 'point') {
      sound.play(end === seat || mode === 'shared' ? 'point' : 'miss')
    } else if (type === 'over') {
      track('finish')
      change('finished')
      get('rematch').hidden = !!seat
      get('finished').showModal()
    } else if (type === 'swing' || type === 'launch') sound.play(type, pan, 1, end !== seat)
    if (!seat) link?.event(type, end)
  }

  function reset() {
    game = machine ? new Practice(athlete, event) : new Match(athlete, opponent, event, undefined, mode === 'computer')
    accumulator = lastStep = 0
    camera.reset()
    display.clear(mode, seat)
    fx.clear()
    scene.reset()
  }

  function closeDialogs() {
    for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close()
  }
  async function menu() {
    if (body.dataset.state === 'playing' || body.dataset.state === 'paused') track('quit')
    closeDialogs()
    link?.leave()
    link = null
    if (mode === 'shared') input.touchMode()
    mode = 'computer'
    seat = 0
    get('resume').disabled = false
    get('pause-heading').textContent = 'Paused'
    await loadCourt(false)
    reset()
    change('menu')
  }

  async function play(choice, connection) {
    closeDialogs()
    mode = choice
    link = connection
    seat = link?.seat ?? 0
    if (mode === 'shared') input.touchMode(false)
    sound.unlock()
    sound.play('open')
    if ((mode === 'practice') !== machine) await loadCourt(mode === 'practice')
    reset()
    change('playing')
    // A new start also closes an unfinished attempt on retry.
    track('start', { mode, multiplayer: mode === 'shared' || mode === 'online' })
  }
  function restart() {
    if (link) link.restart()
    else play(mode)
  }
  function pause() {
    if (body.dataset.state !== 'playing') return
    // Pausing releases the controls. Keep the shot, bank its current power.
    for (const p of game.players ?? [game]) if (!p.computer) p.charging = false
    change('paused')
    track('pause')
    get('totals').textContent = machine
      ? game.count ? game.landed + ' of ' + game.count + ' returns in' : 'Practice'
      : 'Riva  ' + game.score.join(' – ') + '  Costa'
    get('again').hidden = !!seat
    get('paused').showModal()
  }
  function resume() {
    if (body.dataset.state !== 'paused') return
    closeDialogs()
    if (!machine) game.held.fill(false)
    change('playing')
    track('resume')
  }
  function askPause() {
    if (link) link.control('pause')
    else pause()
  }
  function askResume() {
    if (link) link.control('resume')
    else resume()
  }
  function setIcon(id, name, label, key) {
    const button = get(id)
    button.querySelector('use').setAttribute('href', '#' + name)
    button.setAttribute('aria-label', label)
    button.title = label + ' (' + key + ')'
    button.blur()
  }
  function toggleSound() {
    const on = sound.toggle()
    setIcon('sound', on ? 'audio' : 'quiet', on ? 'Mute sound' : 'Enable sound', 'M')
  }
  async function fullscreen() {
    if (!document.fullscreenEnabled) return
    get('full').blur()
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    } catch { get('full').hidden = true }
  }
  const input = controls({
    shared: () => mode === 'shared', online: () => !!link,
    start: () => play('computer'), restart,
    hold(down, end = 0, kind = 'drive') {
      if (seat) link.input(input.direction(), down, kind)
      else if (machine) game.hold(down, kind)
      else game.hold(down, end, kind)
    },
    pause: askPause, sound: toggleSound, fullscreen,
  })
  friends({ play, pause, resume, menu, event, unlock: sound.unlock, game: () => game })
  get('start').onclick = () => play('computer')
  get('practice').onclick = () => play('practice')
  get('retry').onclick = get('again').onclick = get('rematch').onclick = restart
  get('pause').onclick = askPause
  get('resume').onclick = askResume
  get('paused').oncancel = e => { e.preventDefault(); askResume() }
  get('finished').oncancel = e => { e.preventDefault(); menu() }
  get('how').onclick = get('guide').onclick = () => get('instructions').showModal()
  get('dismiss').onclick = () => get('instructions').close()
  get('back').onclick = get('exitMatch').onclick = menu
  get('sound').onclick = toggleSound
  get('full').hidden = !document.fullscreenEnabled
  get('full').onclick = fullscreen
  document.addEventListener('fullscreenchange', () => {
    const full = document.fullscreenElement
    setIcon('full', full ? 'exit' : 'enter', full ? 'Exit fullscreen' : 'Enter fullscreen', 'F')
  })
  addEventListener('resize', resize)

  function update(dt) {
    const direction = input.direction()
    const other = mode === 'shared' ? input.direction(1) : link?.other
    if (seat) {
      link.input(direction)
      link.sample(dt)
    } else {
      accumulator += dt
      while (accumulator >= STEP) {
        const frozen = game.freeze > 0
        game.step(direction, other)
        accumulator -= STEP
        if (!frozen && game.freeze > 0) break
      }
      link?.publish()
    }
    const local = game.players?.[seat] ?? game
    const speed = Math.hypot(local.player.vx, local.player.vz)
    if (speed > 1.15 && game.time - lastStep > .12 && local.athlete.feet.some(f => f.lift > 0 && f.lift < .035)) {
      sound.play('step', local.player.x / 5, Math.min(1, speed / 4))
      lastStep = game.time
    }
    camera.follow(local, dt, reduced, seat)
    fx.draw(scene, game, display.active(game))
    display.update(game, scene.camera, link?.delay)
  }
  function render(now) {
    const dt = Math.min(.09, Math.max(0, (now - (last ?? now)) / 1000))
    last = now
    const state = body.dataset.state
    if (state === 'loading' || (!dirty && (state === 'paused' || state === 'finished'))) return
    const local = game.players?.[seat] ?? game
    const p = local.player
    if (state === 'menu') {
      if (reduced && !dirty) return
      menuTime += reduced ? 0 : dt
      camera.menu(p, menuTime)
      p.time = menuTime
      p.phase = -.398 + .014 * Math.sin(menuTime * 2.8)
      athlete.pose(p, dt)
      for (const name of ['uAim', 'uBounce', 'uFeet']) scene.uniforms[name].value.x = 80
      scene.setSprites([])
    } else if (state === 'playing') update(dt)
    else camera.follow(local, 0, reduced, seat)
    venue.update(scene, game.ball, game.time)
    const sign = seat ? -1 : 1
    scene.focus.set(sign * p.x, 1, sign * p.z)
    scene.render(state === 'menu' ? menuTime : game.time)
    canvas.dataset.mode = scene.mode
    dirty = false
  }
  function frame(now) {
    render(now)
    requestAnimationFrame(frame)
  }
  await menu()
  render(performance.now())
  requestAnimationFrame(frame)
}
start().catch(e => {
  get('loading').querySelector('span').textContent = 'Could not open the court. Check WebGL 2 and reload.'
  console.error(e)
})
