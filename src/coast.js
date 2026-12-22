import { PlaneGeometry } from 'three'
import { cypress, garden } from './garden.js'

const stucco = [.95, .77, .52, 8], ochre = [.85, .445, .13, 8]
const tile = [.48, .097, .046, 8], shade = [.023, .08, .078, 8]
const stone = [.6, .48, .34, 8]
const chalk = [1, .95, .78, 8], gold = [1, .46, .026, 8]
const tau = Math.PI * 2

export const sky = /* glsl */ `
  vec3 atmosphere(vec3 d) {
    float h=max(0.,d.y);
    float glow=pow(max(0.,dot(d,solar)),8.);
    vec3 pearl=vec3(.91,1.25,1.39);
    vec3 blue=mix(vec3(.033,.32,.78),pearl,exp(-h*9.6));
    vec2 p=d.xz/(.12+h);
    float puff=noise(p*2.7)+.42*noise(p*6.)+.23*noise(p*17.)+.115*noise(p*36.);
    blue=mix(blue,vec3(2.,2.,1.82),smoothstep(.97,1.39,puff)*smoothstep(.025,.16,h));
    blue+=glow*vec3(1.5,1.13,.77);
    for(int i=0;i<3;i++){
      float layer=float(i);
      vec2 q=d.xz*4.9+layer*31.;
      float ridge=.02+.17*noise(q)+.062*noise(q*3.1)+.028*noise(q*10.)+.012*noise(q*21.)+.007*noise(q*51.);
      ridge=ridge*(.16+.94*smoothstep(.03,.54,abs(d.x+.12-layer*.084)))-layer*.028;
      vec3 hill=mix(vec3(.331,.64,.856),vec3(.025,.205,.226),layer*.5);
      vec2 face=q*vec2(8.,4.)+vec2(h*12.,h*18.+.4*noise(q*7.));
      hill*=.72+noise(face)*.35+noise(face*3.4)*.17+noise(face*9.)*.08;
      hill+=pearl*(.19-.052*layer)*(1.-smoothstep(.0,.104,h));
      hill+=vec3(.16,.118,.053)*smoothstep(.57,.93,noise(face*1.6))*smoothstep(.08,.22,h);
      blue=mix(blue,hill,1.-smoothstep(ridge-.0013,ridge+.0013,d.y));
    }
    return blue;
  }
`

function parasol(b, x, z, y = 0, color = gold) {
  b.cyl(x, y + 1.24, z, .028, 2.48, stucco)
  b.cyl(x, y + .04, z, .235, .09, stone)
  b.cyl(x, y + 2.65, z, .044, .155, gold)
  for (let i = 0; i < 16; i++) {
    const mat = i % 2 ? color : chalk
    function edge(u, r, h) {
      const a = (i + u) * tau / 16
      return [x + r * Math.cos(a), y + h, z + r * Math.sin(a)]
    }
    b.patch(2, 3, (u, v) => edge(u, v * 1.46, 2.62 - .47 * v ** 1.46), mat)
    b.patch(4, 1, (u, v) => edge(u, 1.46, 2.15 - v * (.106 + .065 * Math.sin(Math.PI * u))), mat)
  }
}

function sail(b, x, z, scale, flip) {
  b.group(x, -2.45, z, flip, () => {
    b.cyl(0, 3.9 * scale, 0, .036 * scale, 8 * scale, chalk)
    b.box(0, .31 * scale, 0, 5 * scale, .59 * scale, 1.4 * scale, chalk)
    for (const s of [-1, 1]) b.patch(5, 1, (u, v) => [
      s * (.1 + u * (1 - v) * 2.37) * scale, (.94 + v * (s < 0 ? 6.74 : 5.57) + u * .36) * scale,
      Math.sin(u * Math.PI) * .63 * (1 - v) * scale,
    ], [1, .95, .76, 20])
  })
}

function villa(b, x, y, z, width, color) {
  b.group(x, y, z, -.16 - b.random() * .52, () => {
    b.box(0, -2.35, 0, width, 9.7, 4, color)
    b.box(0, 2.54, 0, width + .43, .22, 4.42, tile)
    b.box(width * .32, 3.17, -.81, .5, 1.33, .57, stucco)
    for (const s of [-1, 1]) {
      b.patch(1, 1, (u, v) => [
        (u - .5) * (width + .39 - v * 1.34), 2.61 + v * .77, 2.16 * s * (1 - v),
      ], tile)
      b.patch(1, 1, (u, v) => [
        s * (width / 2 + .195 - v * .67), 2.61 + v * .77, (u - .5) * 4.32 * (1 - v),
      ], tile)
      for (const h of [1.16, -1.35]) {
        b.box(s * width * .245, h, 2.02, .91, 1.39, .061, shade)
        b.box(s * width * .245, h - .72, 2.04, 1.21, .11, .26, chalk)
        b.box(-width / 2, h, s, .056, 1.4, .72, shade)
      }
    }
  })
}

function town(b) {
  // A terraced fishing village drops to the water on the eastern headland.
  for (let i = 0; i < 7; i++) {
    const x = 25 + i * 10
    const z = -88 + i * 6
    const y = 2.2 * i
    b.oval(x, -6.6, z, 15, y + 6.7, 16, [.073, .16, .052, 8], null, 15)
    for (let j = 0; j < 3; j++) {
      const xx = x + j * 2.9 - 5, zz = z + 11 - j * 4.2
      const yy = y * (.27 + j * .36) + j * 1.74
      b.box(xx, yy - 3.7, zz, 12, 6.9, 8.6, stone)
      cypress(b, xx - 4.1, yy - 1.9, zz + 1, 7 + b.random() * 5)
      villa(b, xx, yy + 1.1 + b.random() * 1.3, zz, 4 + b.random() * 2, [stucco, [.94, .36, .15, 8], ochre, chalk][(i+j)%4])
    }
    for (let j = 0; j < 17; j++) {
      const r = 1.4 + b.random() * 2.3
      b.oval(x - 15 + b.random() * 12, -3, z + 8 + b.random() * 7, r, r * .8, r, j % 3 ? stone : [.27, .23, .153, 8], null, 7)
    }
  }
  b.group(29, -3.2, -86, -.34, () => {
    b.box(0, 6, 0, 3.4, 14, 3.4, ochre)
    b.box(0, 13, 0, 3.86, .51, 3.86, chalk)
    b.box(0, 16.4, 0, 3.86, .58, 3.86, chalk)
    for (const x of [-1.4, 1.4]) {
      for (const z of [-1.4, 1.4]) b.box(x, 14.7, z, .6, 3.5, .6, stucco)
    }
    b.cyl(0, 15.15, 0, .74, 1.88, shade)
    b.cyl(0, 18.28, 0, 2.53, 3.36, tile, .1, [0, Math.PI / 4, 0], 4)
    b.cyl(0, 20.25, 0, .082, 1.28, gold)
  })
}

function panel(b, x, y, z, width, height, style) {
  const plane = new PlaneGeometry(width, height)
  const { uv } = plane.attributes
  for (let i = 0; i < 4; i++) uv.setY(i, (2 - style + uv.getY(i)) / 3)
  b.emit(plane.translate(x, y, z), [.72, .72, .72, 15])
}

function fence(b) {
  for (const side of [-1, 1]) {
    const along = side > 0 ? -1 : 1
    b.group(side * 9.35, 0, 0, along * Math.PI / 2, () => {
      b.box(0, .63, -.14, 41.4, 1.26, .19, shade)
      b.box(0, 1.29, -.14, 41.5, .09, .25, stucco)
      for (let i = -5; i <= 5; i++) {
        panel(b, i * 3.76, .65, -.03, 3.76, 1.16, Math.abs(i % 4) === 2 ? 2 : Math.abs(i % 2))
        b.box(i * 3.76 - 1.88, .65, -.029, .042, 1.28, .04, shade)
      }
    })
  }
  for (const yaw of [0, Math.PI]) b.group(0, 0, 0, yaw, () => {
    b.box(0, .565, -20.68, 19, 1.13, .36, shade)
    b.box(0, 1.17, -20.68, 19, .08, .45, stucco)
    for (let i = -2; i <= 2; i++) {
      panel(b, i * 3.77, .57, -20.49, 3.77, 1.056, Math.abs(i) === 1 ? 0 : 1)
    }
  })
}

export function coastline(b) {
  b.emit(new PlaneGeometry(360, 480).rotateX(-Math.PI / 2).translate(0, -2.52, 0), [1, 1, 1, 16])
  for (const [x, z, scale, yaw] of [[-18, -81, .95, .4], [6, -102, .83, -.3], [-38, -66, 1.2, -.8], [-12, -145, .7, .6]]) sail(b, x, z, scale, yaw)
  town(b)
  sail(b, 23, 106, 1.28, 2.8)
  sail(b, -8, 84, .83, 3.6)
  sail(b, -17, 137, .83, 2.1)
  fence(b)
  for (const s of [-1, 1]) {
    b.box(s * 13.35, -.28, 1, 7.1, .54, 38, stone)
    for (const z of [-14, -5, 6, 12]) parasol(b, s * (10.45 + b.random()), z, 0, gold)
    garden(b, s)
  }
}
