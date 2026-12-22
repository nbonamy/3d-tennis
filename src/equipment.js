import { createModelBuilder } from '@nbonamy/3d'
import {
  CylinderGeometry, Float32BufferAttribute, PlaneGeometry, Quaternion, TorusGeometry, Uint16BufferAttribute, Vector3,
} from 'three'
import { BED, MACHINE, RADIUS, netHeight } from './ball.js'
import { HEAD } from './stroke.js'

const ivory = [.93, .895, .74, 8]
const carbon = [.01, .022, .026, 9]
const yellow = [1, .58, .015, 9]
const red = [.96, .09, .021, 9]

function racket(rig) {
  const b = createModelBuilder(32)
  const { length: a, width: r } = BED
  const rim = t => [a * Math.cos(t), r * Math.sin(t), 0]
  b.tube(Array.from({ length: 44 }, (_, i) => rim(2 * Math.PI * i / 44)), .012, carbon, true, 64)
  for (const side of [-1, 1]) {
    b.tube([[-.35, 0, 0], [-.262, side * .013, 0], [-.19, side * .047, 0], rim(side * 2.3)], .011, red)
    b.tube([rim(.24 * side), rim(.63 * side), rim(1.09 * side)], .0126, red)
    b.tube([rim(1.11 * side), rim(1.15 * side), rim(1.2 * side)], .0128, yellow)
  }
  const strings = [.76, .74, .51, 8]
  for (let i = -10; i <= 10; i++) {
    const x = a * i / 11, y = r * Math.sqrt(1 - (x / a) ** 2)
    b.rod([x, -y, 0], [x, y, 0], .00135, strings, .00135, 4)
  }
  for (let i = -8; i <= 8; i++) {
    const y = r * i / 9, x = a * Math.sqrt(1 - (y / r) ** 2)
    b.rod([-x, y, 0], [x, y, 0], .00135, strings, .00135, 4)
  }
  b.rod([-HEAD - .06, 0, 0], [-.274, 0, 0], .0195, ivory, .017)
  b.rod([-HEAD - .062, 0, 0], [-HEAD - .049, 0, 0], .023, carbon)
  b.rod([-.29, 0, 0], [-.273, 0, 0], .019, carbon)
  return rig.bind(b.finish().geometry, 'strings')
}

// Rigid cloth bands share the existing skeleton and bind pose.
function band(source, geometry, joint) {
  const mesh = source.clone()
  mesh.geometry = geometry
  const count = geometry.attributes.position.count
  const index = new Uint16BufferAttribute(count * 4, 4)
  const weight = new Float32BufferAttribute(count * 4, 4)
  for (let i = 0; i < count; i++) {
    index.setX(i, joint)
    weight.setX(i, 1)
  }
  geometry.setAttribute('skinIndex', index)
  geometry.setAttribute('skinWeight', weight)
  mesh.material = source.material.clone()
  mesh.material.name = 'Band'
  source.parent.add(mesh)
}

export function tennisKit(actor, away = false) {
  let frame
  actor.traverse(mesh => {
    if (mesh.material?.name === 'Frame') frame = mesh
    if (!away || mesh.material?.name !== 'Shorts') return
    const color = mesh.geometry.attributes.color
    for (let i = 0; i < color.count; i++) {
      const shade = color.getY(i)
      const white = .42 + 9 * shade
      if (shade < .06) color.setXYZ(i, white, white, white * .94)
      else color.setXYZ(i, .006, .07, .19)
    }
  })

  // The glasses and watch share a primitive. Keep the glasses and fit a
  // terry wristband just above the wrist, clear of the two-handed grip.
  const { bones, boneInverses } = frame.skeleton
  const id = name => bones.findIndex(b => b.name === name)
  const point = name => new Vector3().setFromMatrixPosition(boneInverses[id(name)].clone().invert())
  const arm = id('lowerarm_l')
  const { index, attributes } = frame.geometry
  frame.geometry.setIndex(Array.from(index.array).filter(i => attributes.skinIndex.getX(i) !== arm))
  const wrist = point('hand_l')
  const axis = point('lowerarm_l').sub(wrist).normalize()
  const cuff = new CylinderGeometry(.044, .038, .064, 24)
  cuff.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), axis))
  cuff.translate(...wrist.addScaledVector(axis, .058).toArray())
  band(frame, cuff, arm)

  if (away) {
    const headband = new TorusGeometry(1, .085, 10, 48)
      .rotateX(Math.PI / 2).scale(.084, .24, .112).rotateX(-.106).translate(0, 1.77, .048)
    band(frame, headband, id('head'))
  }
}

export function outfit(b, athlete, away = false) {
  const materials = {
    Singlet: [1, 1, 1, away ? 21 : 11],
    Skin: [1, 1, 1, 12],
    Visor: [1, 1, 1, 13],
    Shorts: away ? [1, 1, 1, 8] : [.64, 1.31, 1.15, 8],
    Hair: away ? [15, 9, 3.5, 8] : [1, 1, 1, 8],
    Band: ivory,
  }
  athlete.actor.traverse(node => {
    if (node.isSkinnedMesh) b.skinned(node, materials[node.material.name] ?? [1, 1, 1, 8])
  })
  b.skinned(racket(athlete.racket))
}

function cords(b) {
  const mesh = [.055, .074, .076, 8]
  for (let i = 0; i <= 14; i++) {
    b.patch(32, 1, (u, v) => {
      const x = (u - .5) * 12.8
      return [x, .045 + (netHeight(x) - .087) * i / 14 + .014 * v, 0]
    }, mesh)
  }
  for (let i = -92; i <= 92; i++) {
    b.patch(1, 1, (u, v) => {
      const x = i * 6.4 / 92 + .013 * u
      return [x, .045 + (netHeight(x) - .06) * v, 0]
    }, mesh)
  }
}

export function net(b, blend) {
  if (blend) {
    const sheet = new PlaneGeometry(12.8, 1, 48, 1)
    const { position, uv } = sheet.attributes
    for (let i = 0; i < position.count; i++) {
      const top = netHeight(position.getX(i)) - .035
      position.setY(i, uv.getY(i) ? top : .04)
      uv.setXY(i, uv.getX(i) * 248, uv.getY(i) * 17)
    }
    b.emit(sheet, [.013, .022, .027, 19])
  } else {
    cords(b)
  }
  b.patch(48, 1, (u, v) => {
    const x = (u - .5) * 12.8
    return [x, netHeight(x) - .063 * v, .004]
  }, ivory)
  b.box(0, .45, .012, .053, .92, .025, ivory)
  for (const s of [-1, 1]) {
    b.cyl(s * 6.4, .557, 0, .055, 1.114, carbon)
    b.cyl(s * 6.4, 1.11, 0, .059, .023, yellow)
    b.cyl(s * 6.4, .03, 0, .104, .06, carbon)
  }
}

export function machine(b) {
  const blue = [.008, .053, .062, 9]
  const z = MACHINE.z - .39
  for (const s of [-1, 1]) {
    b.cyl(.34 * s, .152, z, .15, .12, carbon, .15, [0, 0, 1.57])
    b.cyl(.34 * s, .152, z, .067, .13, yellow, .067, [0, 0, 1.57])
  }
  b.round(0, .52, z, .68, .68, .68, .085, blue)
  b.round(0, 1.025, z, .78, .68, .72, .11, ivory)
  b.cyl(0, MACHINE.y, z + .324, .175, .14, carbon, .175, [1.57, 0, 0])
  b.ring(0, MACHINE.y, MACHINE.z, .16, .026, yellow, [0, 0, 0])
  b.cyl(0, 1.49, z, .33, .34, blue, .54, null, 8)
  for (let i = -2; i <= 2; i++) b.box(0, .39 + i * .048, z + .345, .33, .019, .01, carbon)
  for (let i = 0; i < 18; i++) {
    b.oval((b.random() - .5) * .75, 1.67 + b.random() * .062, z + (b.random() - .5) * .55, .058, .058, .058, [.76, .95, .04, 8], null, 8)
  }
}

export function ball(b, key) {
  b.movable(key, () => b.oval(0, 0, 0, RADIUS, RADIUS, RADIUS, [.84, 1, .03, 14], null, 24))
}
