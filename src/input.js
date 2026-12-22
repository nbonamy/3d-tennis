const moves = {
  KeyA: [-1, 0], ArrowLeft: [-1, 0],
  KeyD: [1, 0], ArrowRight: [1, 0],
  KeyW: [0, -1], ArrowUp: [0, -1],
  KeyS: [0, 1], ArrowDown: [0, 1],
}

export function controls({ start, pause, restart, hold, sound, fullscreen, shared, online }) {
  const keys = new Set()
  const stick = document.getElementById('stick')
  const thumb = stick.querySelector('b')
  const button = document.getElementById('swing')
  const touch = { x: 0, z: 0 }
  const playing = () => document.body.dataset.state === 'playing'
  const defaultTouch = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0
  const touchMode = (on = defaultTouch) => document.body.classList.toggle('touch', on)
  let finger, press
  const shots = new Map()
  touchMode()

  function direction(end = 0) {
    let { x, z } = end ? { x: 0, z: 0 } : touch
    for (const key of keys) {
      if (shared() && key.startsWith('Arrow') !== !!end) continue
      x += moves[key][0]
      z += moves[key][1]
    }
    const sign = end ? -1 : 1
    return { x: sign * Math.max(-1, Math.min(1, x)), z: sign * Math.max(-1, Math.min(1, z)) }
  }
  function clearStick() {
    finger = null
    thumb.style.transform = ''
    touch.x = touch.z = 0
  }
  function reset() {
    keys.clear()
    shots.clear()
    clearStick()
    press = null
  }
  function drag(e) {
    if (finger !== e.pointerId) return
    const box = stick.getBoundingClientRect()
    const dx = (e.clientX - box.left) / box.width - .5
    const dz = (e.clientY - box.top) / box.height - .5
    const d = Math.hypot(dx, dz)
    const length = Math.max(.31, d)
    touch.x = d < .061 ? 0 : dx / length
    touch.z = d < .061 ? 0 : dz / length
    thumb.style.transform = `translate(${touch.x * 68}%, ${touch.z * 68}%)`
  }
  stick.onpointerdown = e => {
    if (finger != null || !playing()) return
    stick.setPointerCapture(e.pointerId)
    finger = e.pointerId
    drag(e)
  }
  stick.onpointermove = drag
  stick.onlostpointercapture = e => { if (finger === e.pointerId) clearStick() }
  for (const control of document.querySelectorAll('[data-shot]')) {
    control.onpointerdown = e => {
      if (press != null || !playing()) return
      e.preventDefault()
      press = e.pointerId
      control.setPointerCapture(e.pointerId)
      hold(true, 0, control.dataset.shot)
    }
    control.onpointerup = e => {
      if (e.pointerId === press) {
        hold(false)
        press = null
      }
    }
    control.onlostpointercapture = e => { if (e.pointerId === press) pause() }
  }
  addEventListener('contextmenu', e => { if (playing()) e.preventDefault() })
  addEventListener('pointerdown', e => {
    if (e.pointerType === 'touch' && !shared()) touchMode(true)
  }, { capture: true })

  addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open]')) return
    const key = e.code
    if ((key === 'Space' || key === 'Enter') && e.target.closest('button') && e.target !== button) return
    if (key === 'KeyM' && !e.repeat) sound()
    else if (key === 'KeyF' && !e.repeat) fullscreen()
    else if (document.body.dataset.state === 'menu' && (key === 'Enter' || key === 'Space') && !e.repeat) start()
    else if (!playing()) return
    else if (key in moves) keys.add(key)
    else if (key === 'Space' || key === 'ShiftLeft' || key === 'ShiftRight' || key === 'KeyL' || (shared() && key === 'Enter')) {
      if (!e.repeat) {
        const end = shared() && ['Enter', 'ShiftRight', 'KeyL'].includes(key) ? 1 : 0
        const chord = [...shots.values()].includes(end)
        shots.set(key, end)
        hold(true, end, chord || key === 'KeyL' ? 'lob' : key.startsWith('Shift') ? 'slice' : 'drive')
      }
    } else if (key === 'Escape' && !e.repeat) pause()
    else if (key === 'KeyR' && !e.repeat) restart()
    else return
    e.preventDefault()
    if (key in moves || shots.has(key)) touchMode(false)
  })
  addEventListener('keyup', e => {
    keys.delete(e.code)
    const end = shots.get(e.code)
    if (shots.delete(e.code) && playing() && ![...shots.values()].includes(end)) hold(false, end)
  })
  addEventListener('blur', () => {
    if (!playing()) return
    if (!online()) pause()
    else {
      if (shots.size || press != null) hold(false)
      reset()
    }
  })
  document.addEventListener('visibilitychange', () => { if (document.hidden && playing()) pause() })
  return { direction, reset, touchMode }
}
