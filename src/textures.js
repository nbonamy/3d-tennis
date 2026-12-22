import { rng } from '@nbonamy/3d/engine/geometry.js'
import { gardenAtlas } from './garden.js'
import { BASELINE, HALF_WIDTH } from './ball.js'

function paint(w, h, draw, format = 'png') {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  draw(c.getContext('2d'), w, h)
  return c.toDataURL('image/' + format, .93)
}

function clay(c, w, h) {
  const random = rng(391)
  c.translate(w / 2, h / 2)
  c.scale(w / 20, h / 42)
  c.fillStyle = '#af422a'
  c.fillRect(-10, -21, 20, 42)
  c.fillStyle = '#d55832'
  c.fillRect(-5.485, -BASELINE, 10.97, 2 * BASELINE)
  c.fillStyle = '#de582f'
  c.fillRect(-HALF_WIDTH, -BASELINE, 2 * HALF_WIDTH, 2 * BASELINE)
  // Wide drag-brush passes and the scuffs left at both baselines.
  for (let i = 0; i < 1400; i++) {
    c.fillStyle = random() < .5 ? '#ffe19c08' : '#98352b08'
    c.fillRect(random() * 20 - 10, random() * 40 - 20, .06 * random(), 2 + 15 * random())
  }
  for (let i = 0; i < 5500; i++) {
    const x = (random() + random() - 1) * 9.5
    const z = (i % 2 ? 1 : -1) * (11.8 + (random() + random() - 1) * 5.2)
    c.save()
    c.translate(x, z)
    c.rotate((random() - .5) * 2.8)
    c.strokeStyle = random() < .5 ? '#8a362613' : '#ffcc8f12'
    c.lineWidth = random() * .025 + .004
    c.beginPath()
    c.moveTo(-.08, 0)
    c.quadraticCurveTo(.12, -.04, random() * .36, 0)
    c.stroke()
    c.restore()
  }
  const pixels = c.getImageData(0, 0, w, h)
  const data = pixels.data
  for (let i = 0; i < data.length; i += 4) {
    const grain = (random() + random() - 1) * 31
    for (let j = 0; j < 3; j++) data[i+j] += grain
  }
  c.putImageData(pixels, 0, 0)
  c.fillStyle = '#fff6db'
  for (const s of [-1, 1]) {
    for (const x of [HALF_WIDTH, 5.485]) c.fillRect(x * s - .028, -BASELINE, .056, BASELINE * 2)
    c.fillRect(-5.51, BASELINE * s - .044, 11.02, .088)
    c.fillRect(-HALF_WIDTH, 6.4 * s - .028, HALF_WIDTH * 2, .056)
    c.fillRect(-.03, (BASELINE - .1) * s - .1, .06, .2)
  }
  c.fillRect(-.028, -6.4, .056, 12.8)
}

export function crest(c, x, y, r, color) {
  c.save()
  c.translate(x, y)
  c.scale(r, r)
  c.fillStyle = color
  c.beginPath()
  c.arc(0, -.13, .78, Math.PI, 2 * Math.PI)
  c.fill()
  c.lineWidth = .16
  c.strokeStyle = color
  for (const h of [.11, .43, .75]) {
    c.beginPath()
    c.moveTo(-1, h)
    c.bezierCurveTo(-.4, h + .42, .4, h - .42, 1, h)
    c.stroke()
  }
  c.restore()
}

function kit(c, w, h, away = false) {
  c.translate(0, h)
  c.scale(1, -1)
  c.fillStyle = away ? '#077adb' : '#fffae7'
  c.fillRect(0, 0, w, h)
  for (const x of [256, 768]) {
    c.save()
    c.translate(x, 0)
    c.save()
    c.transform(1, -.28, 0, 1, 0, 0)
    c.fillStyle = away ? '#0abce5' : '#083f49'
    c.fillRect(-256, 726, 512, 130)
    c.fillStyle = away ? '#fff1be' : '#ff5232'
    c.fillRect(-256, 861, 512, 58)
    c.fillStyle = '#ffbe37'
    c.fillRect(-256, 924, 512, 30)
    c.restore()
    for (const s of [-1, 1]) {
      c.fillStyle = '#0c363f'
      c.fillRect(s * 232 - 25, 0, 50, 1024)
    }
    c.scale(.72, 1)
    if (x === 256) {
      crest(c, 140, 361, 58, away ? '#ffeb78' : '#0f4450')
    } else {
      crest(c, 0, 245, 50, away ? '#ffeb78' : '#0e4653')
      c.textAlign = 'center'
      c.fillStyle = away ? '#fffdeb' : '#123b4a'
      c.font = 'italic 900 78px Barlow, sans-serif'
      c.fillText(away ? 'COSTA' : 'RIVA', 0, 405)
    }
    c.restore()
  }
}

function banner(c, w, h) {
  c.fillStyle = '#073f43'
  c.fillRect(0, 0, w, h)
  c.fillStyle = '#fff2ce'
  c.textAlign = 'left'
  c.font = 'italic 900 102px Barlow, sans-serif'
  crest(c, 235, 128, 60, '#ffdc50')
  c.fillText('RALLY BAY', 330, 165)
  for (let i = 0; i < 6; i++) {
    c.beginPath()
    c.moveTo(0, 355 + i * 12)
    c.bezierCurveTo(264, 470 + i * 3, 760, 282 + i * 20, w, 355 + i * 12)
    c.strokeStyle = '#196157'
    c.lineWidth = 5
    c.stroke()
  }
  c.textAlign = 'center'
  c.fillStyle = '#ffe199'
  c.font = '730 73px "Inter Variable", sans-serif'
  c.letterSpacing = '11px'
  c.fillText('PORTO LUME', w / 2, 666)
}

export function textures() {
  return {
    clay: paint(2048, 4096, clay, 'jpeg'),
    cutout: paint(1536, 1024, gardenAtlas),
    kit: paint(1024, 1024, kit),
    away: paint(1024, 1024, (c, w, h) => kit(c, w, h, true)),
    banner: paint(1024, 768, banner),
    sprite: paint(128, 128, c => {
      c.fillStyle = '#fff'
      c.beginPath()
      c.arc(64, 64, 59, 0, Math.PI * 2)
      c.fill()
    }),
    net: paint(128, 128, c => {
      c.fillStyle = '#ffffff'
      c.fillRect(0, 51, 128, 26)
      c.fillRect(51, 0, 26, 128)
    }),
  }
}
