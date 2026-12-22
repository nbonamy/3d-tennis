import { PlaneGeometry } from 'three'
import { rng } from '@nbonamy/3d/engine/geometry.js'

// Hand-painted silhouettes assembled from sprays of needles, leaves and
// petals. The same cutouts cast the dappled shadows on the edge of the clay.
const cells = {
  cypress: [0, 0, 256, 1024],
  spire: [256, 0, 256, 1024],
  pine: [512, 0, 1024, 640],
  myrtle: [512, 640, 512, 384],
  flowers: [1024, 640, 512, 384],
}
const forest = ['#0e3834', '#164939', '#225937', '#3e6e38', '#668840', '#90a854']
const needles = ['#0d3335', '#164539', '#245339', '#396936', '#517932', '#83943e']
const blossom = ['#722347', '#ad184c', '#d92362', '#fb397e', '#fc6191', '#ffafb2']

export function gardenAtlas(c) {
  const rand = rng(548)
  function leaf(x, y, a, b, angle, color) {
    c.fillStyle = color
    c.beginPath()
    c.ellipse(x, y, a, b, angle, 0, Math.PI * 2)
    c.fill()
  }
  function spray(x, y, w, h, palette, count, level = 0) {
    leaf(x, y, w * .72, h * .65, 0, palette[level])
    for (let i = 0; i < count; i++) {
      const t = rand() * Math.PI * 2
      const r = Math.sqrt(rand())
      const u = r * Math.cos(t), v = r * Math.sin(t)
      const tone = Math.floor(1.15 + level - u - v * 1.6 + rand() * 1.5)
      const size = .087 + rand() * .187
      leaf(x + u * w, y + v * h, size * w, size * h, u * .49, palette[Math.min(5, Math.max(0, tone))])
    }
  }
  for (const [name, [x, y, w, h]] of Object.entries(cells)) {
    c.save()
    c.translate(x, y)
    c.beginPath()
    c.rect(4, 4, w - 8, h - 8)
    c.clip()
    if (name === 'pine') {
      c.lineCap = 'round'
      c.lineWidth = 34
      c.strokeStyle = '#533627'
      c.beginPath()
      c.moveTo(500, 624)
      c.quadraticCurveTo(479, 420, 540, 226)
      c.stroke()
      for (let i = 0; i < 21; i++) {
        const u = rand() * 2 - 1
        const base = 417 + rand() * 121
        c.beginPath()
        c.moveTo(497, base)
        c.quadraticCurveTo(511 + 218 * u, base - rand() * 132, 514 + 355 * u, 166 + 72 * u * u)
        c.lineWidth = 6 + rand() * 15
        c.stroke()
      }
      for (let i = 0; i < 88; i++) {
        const u = (rand() * 2 - 1)
        const height = 308 - 195 * (i / 88) + u * u * i * 1.23
        spray(518 + 397 * u, height + (rand() - .5) * 55, 60 + rand() * 45, 37 + rand() * 27, forest, 144, i > 71 ? 1 : 0)
      }
    } else if (name === 'myrtle' || name === 'flowers') {
      for (let i = 0; i < 92; i++) {
        const u = rand() * 2 - 1
        const t = i / 92
        const flower = name === 'flowers' && t > .32 && rand() > .33
        spray(256 + 188 * u, 302 - 198 * t + u * u * 75 + (rand() - .5) * 99,
          33 + rand() * 38, 21 + rand() * 37, flower ? blossom : forest, 105)
      }
    } else {
      const slim = name === 'spire'
      c.fillStyle = '#4c3626'
      c.fillRect(117, 641, 20, 370)
      for (let i = 0; i < 194; i++) {
        const t = i / 194
        const size = Math.pow(1 - t, slim ? .44 : .56) * Math.min(1, .61 + t * 3)
        const u = rand() * 2 - 1
        const drift = Math.sin(t * (slim ? 11 : 7)) * 6
        spray(w / 2 + drift + size * u * (slim ? 43 : 75), 905 - 864 * t,
          8 + size * 33, 22 + rand() * 46 * size, needles, 68, u < -.49 ? 1 : 0)
      }
    }
    c.restore()
  }
}

function tree(b, species, x, y, z, width, height, angle, color = 1) {
  const [u, v, w, h] = cells[species]
  const panel = new PlaneGeometry(width, height)
  const { uv } = panel.attributes
  for (let i = 0; i < 4; i++) {
    uv.setXY(i, (u + uv.getX(i) * w) / 1536, 1 - (v + (1 - uv.getY(i)) * h) / 1024)
  }
  panel.rotateY(angle).translate(x, y + height / 2, z)
  b.emit(panel, [color, color, color, 17])
}

export function cypress(b, x, y, z, height) {
  const angle = b.random() * Math.PI / 2
  const type = b.random() > .54 ? 'spire' : 'cypress'
  const color = .72 + b.random() * .38
  for (const a of [angle, angle - Math.PI / 2]) tree(b, type, x, y, z, height * .255, height, a, color)
}

export function garden(b, side) {
  for (const z of [-18, -1, 13]) {
    const x = side * (17.7 + b.random() * 2.4)
    const h = 6.1 + b.random() * 3
    tree(b, 'pine', x, -.53, z, h * 1.51, h, side * -.81)
  }
  for (let i = 0; i < 13; i++) {
    const x = side * (12.9 + b.random() * 4.1)
    const z = -21 + i * 2.84 + b.random()
    cypress(b, x, -1.5, z, b.random() * 5 + 5.2)
  }
  for (let i = 0; i < 27; i++) {
    const x = side * (12.8 + b.random() * 1.8)
    const z = -19 + i * 1.5
    const h = 2.25 + .8 * b.random()
    tree(b, i % 4 === 1 ? 'myrtle' : 'flowers', x, -.43, z, 3.9, h, -side * (1 + b.random() * .44))
    tree(b, 'myrtle', x - side * .56, -.33, z, 3.17, h * .82, -side * (.2 + b.random()))
  }
}
