// Short filtered noise bursts model the felt, string pop and sliding sand.
// Resonances decay independently, with a quiet slap back from the side wall.
export function courtSound() {
  let context, output, noise, enabled = true
  function unlock() {
    if (!enabled || !window.AudioContext) return
    if (!context) {
      context = new AudioContext()
      output = context.createGain()
      output.gain.value = .77
      output.connect(context.destination)
      const echo = context.createDelay()
      const reflection = context.createGain()
      echo.delayTime.value = .067
      reflection.gain.value = .105
      output.connect(echo).connect(reflection).connect(context.destination)
      noise = context.createBuffer(1, context.sampleRate * .5, context.sampleRate)
      const data = noise.getChannelData(0)
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
    }
    if (context.state === 'suspended') context.resume().catch(() => {})
  }
  function toggle() {
    enabled = !enabled
    unlock()
    if (context) output.gain.setTargetAtTime(enabled ? .77 : 0, context.currentTime, .009)
    if (enabled) play('open')
    return enabled
  }
  function play(event, pan = 0, power = 1, distant = false, full = false) {
    if (!context || !enabled) return
    const location = context.createStereoPanner()
    location.pan.value = Math.max(-1, Math.min(1, pan * .72))
    if (distant) {
      const air = context.createBiquadFilter()
      air.type = 'highshelf'
      air.frequency.value = 2400
      air.gain.value = -5
      location.connect(air).connect(output)
    } else location.connect(output)
    function voice(hz, end, volume, length, delay = 0, noisy = false, attack = .002) {
      const t = context.currentTime + delay
      const source = noisy ? context.createBufferSource() : context.createOscillator()
      const resonator = noisy ? context.createBiquadFilter() : source
      if (noisy) {
        source.buffer = noise
        resonator.type = 'bandpass'
        resonator.Q.value = .92
        source.connect(resonator)
      }
      resonator.frequency.setValueAtTime(hz, t)
      resonator.frequency.exponentialRampToValueAtTime(end, t + length)
      const gain = context.createGain()
      gain.gain.setValueAtTime(.0001, t)
      gain.gain.linearRampToValueAtTime(distant ? volume * .68 : volume, t + attack)
      gain.gain.exponentialRampToValueAtTime(.0001, t + length)
      resonator.connect(gain).connect(location)
      source.start(t)
      source.stop(t + length + .01)
    }
    if (event === 'contact') {
      const tune = .92 + power * .17
      const pop = full ? 1 : .53 + .34 * power
      voice(225, 85, .44 * pop, .145)
      voice(850, 408, .68 * pop, .081, 0, true)
      voice(4050, 1800, .53 * pop, .061, 0, true)
      voice(545 * tune, 460 * tune, .185, .231)
      voice(951 * tune, 856 * tune, .067, .163)
      if (power > .86) voice(1398, 1180, .071, .24, .012)
      if (full) {
        voice(137, 54, .36, .19, .013)
        voice(6700, 1950, .64, .076, .006, true)
        voice(1820, 390, .35, .29, .035, true, .022)
      }
    } else if (event === 'bounce') {
      voice(190, 94, .36 * power, .12)
      voice(460, 270, .19 * power, .1)
      voice(2140, 1150, .35 * power, .096, 0, true)
    } else if (event === 'launch') {
      voice(141, 211, .13, .102)
      voice(830, 2300, .21, .22, 0, true)
    } else if (event === 'swing') {
      voice(335, 1595, .22, .187, 0, true, .069)
    } else if (event === 'step') {
      voice(3760, 1580, .127 * power, .136, 0, true, .012)
      voice(133, 77, .086 * power, .112)
    } else if (event === 'miss') {
      voice(225, 155, .084, .2)
      voice(175, 118, .068, .18, .067)
    } else {
      const notes = event === 'point' ? [784, 988, 1175] : [659, 880]
      notes.forEach((hz, i) => voice(hz, hz, .051, .19, i * .052, false, .007))
    }
  }
  return { unlock, toggle, play }
}
