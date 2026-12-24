import assert from 'node:assert/strict'
import { webkit } from 'playwright'
import { launch } from './browser.js'
import { stubAnalytics } from './analytics.js'

// Use the browser's real display clock and listen to the game's mixer.
// Count a frame when the engine uploads its skin palette during play.
function measure() {
  const gl = WebGL2RenderingContext.prototype
  const upload = gl.texSubImage2D
  const times = []
  let analyser, peak = 0, last = -Infinity
  const samples = new Float32Array(512)
  const connect = AudioNode.prototype.connect
  AudioNode.prototype.connect = function (...args) {
    if (!analyser && args[0] === this.context.destination) {
      analyser = this.context.createAnalyser()
      analyser.fftSize = samples.length
      connect.call(this, analyser)
    }
    return connect.apply(this, args)
  }
  gl.texSubImage2D = function (...args) {
    if (args.at(-1) instanceof Float32Array && document.body.dataset.state === 'playing') {
      const t = performance.now()
      if (t - last > 1) times.push(t)
      last = t
      if (analyser) {
        analyser.getFloatTimeDomainData(samples)
        for (const sample of samples) peak = Math.max(peak, Math.abs(sample))
      }
    }
    return upload.apply(this, args)
  }
  window.stats = () => {
    const canvas = document.getElementById('scene')
    const gl = canvas.getContext('webgl2')
    const info = gl.getExtension('WEBGL_debug_renderer_info')
    return {
      times, peak, renderer: canvas.dataset.mode, pixels: [canvas.width, canvas.height],
      gpu: info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL),
    }
  }
}

const browser = process.env.WEBKIT ? await webkit.launch() : await launch()
const errors = []
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })
  await stubAnalytics(page)
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', e => { if (e.type() === 'error') errors.push(e.text().slice(-320)) })
  page.setDefaultTimeout(11000)
  await page.addInitScript(measure)
  const begin = Date.now()
  await page.goto(process.env.GAME_URL || 'http://127.0.0.1:4199/')
  await page.waitForSelector('#start')
  const load = Date.now() - begin
  await page.keyboard.press('Enter')
  await page.keyboard.down('Space')
  await page.waitForSelector('#shotMeter.full')
  await page.waitForFunction(() => document.querySelector('#readout span').textContent === 'Forehand')
  await page.keyboard.up('Space')
  await page.waitForFunction(() => document.getElementById('farScore').textContent === '1')
  await page.waitForFunction(() => document.querySelector('#hint span').textContent === 'Toss to serve')
  await page.keyboard.down('Space')
  await page.keyboard.down('a')
  await page.waitForFunction(() => document.getElementById('hint').classList.contains('now'))
  await page.keyboard.up('a')
  await page.keyboard.up('Space')
  await page.waitForTimeout(1700)
  const { times, peak, ...details } = await page.evaluate(() => window.stats())
  assert.ok(times.length > 2, 'missing WebGL samples')
  const ms = times.at(-1) - times[0]
  const dt = times.slice(1).map((t, i) => t - times[i]).sort((a, b) => a - b)
  const percentile = percent => dt[Math.floor(dt.length * percent)].toFixed(2)
  console.log(process.env.WEBKIT ? 'WebKit' : 'Chromium', browser.version(), details)
  console.log('Load', load, 'ms. In play', times.length, 'frames over', (ms / 1000).toFixed(2), 's,',
    (1000 * dt.length / ms).toFixed(1), 'fps, median', percentile(.5), 'ms, p95', percentile(.95), 'ms,',
    dt.filter(n => n > 34).length, 'over 34ms. Audio peak', peak.toFixed(3))
  assert.ok(peak > .08 && peak < 1, 'sound recorded below clipping')
  assert.deepEqual(errors, [])
} finally {
  if (errors.length) console.log(errors)
  await browser.close()
}
