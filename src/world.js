import { Matrix4, PlaneGeometry } from 'three'
import { createModelBuilder } from '@nbonamy/3d'
import { ball, machine, net, outfit } from './equipment.js'
import { coastline, sky } from './coast.js'
import { courtMarks, markShader } from './effects.js'

const fragment = /* glsl */ `
  ${markShader}
  bool shadeSurface(float id, vec3 p, vec3 n, vec3 v, vec3 tint, vec2 uv, out vec3 rgb) {
    if(id==20.){
      rgb=tint*(1.12+.92*abs(dot(n,sun)));
      return true;
    }
    if(id==18.){
      if(mark(p.xz,rgb))return true;
      discard;
    }
    if(id==16.){
      vec2 q=p.xz*vec2(.21,1.8);
      float wave=noise(q+time*.15)+.43*noise(q*4.-time*.23);
      float glint=smoothstep(.98,1.27,wave);
      rgb=mix(vec3(.008,.37,.45),vec3(.034,.225,.45),smoothstep(27.,165.,-p.z));
      rgb*=.71+.48*wave;
      rgb+=vec3(.83,.96,1.)*glint*.65;
      return true;
    }
    if(id==14.){
      float seam=abs(uv.y-.5-.22*sin(uv.x*12.566));
      vec3 felt=mix(vec3(1.7,2.1,.017),vec3(2.),1.-smoothstep(.012,.029,seam));
      rgb=felt*(.69+.44*dot(n,sun))*(.45+.55*smoothstep(.06,.45,dot(v,n)));
      return true;
    }
    if(id==13.){
      vec3 r=reflect(-v,n);
      rgb=mix(vec3(.09,.025,.013),vec3(.026,.38,.53),smoothstep(.07,.53,r.y));
      return true;
    }
#ifdef SURFACE_HDR
    if(id==12.){
      float key=visible(p,n);
      float lit=smoothstep(-.31,.86,dot(n,sun))*key;
      vec3 fill=vec3(.65,.62,.68)*(.91+.24*n.y);
      fill+=vec3(.29,.167,.089)*max(0.,dot(n,-sun));
      float sheen=pow(max(0.,dot(n,normalize(sun+v))),23.)*key;
      rgb=tint*(fill+sunlight*.43*lit)+sunlight*.067*sheen;
      rgb+=vec3(.11,.072,.054)*pow(1.-clamp(dot(n,v),0.,1.),4.);
      return true;
    }
#endif
    return false;
  }
`

export function court(athlete, engine, opponent, textures) {
  const blend = engine.supportsSurfaceAlpha === true
  const orb = { x: 0, z: 0 }
  const players = opponent ? [athlete, opponent] : [athlete]
  const world = {
    build() {
      const b = createModelBuilder(64, { seed: 382 })
      b.emit(new PlaneGeometry(20, 42).rotateX(-Math.PI / 2), [1, 1, 1, 10])
      b.emit(new PlaneGeometry(14, 32).rotateX(-Math.PI / 2).translate(0, .012, 0), [1, 1, 1, 18])
      coastline(b)
      if (!opponent) machine(b)
      net(b, blend)
      outfit(b, athlete)
      if (opponent) b.group(0, 0, 0, Math.PI, () => outfit(b, opponent, true))
      ball(b, orb)
      return b.finish()
    },
    sky,
    textures,
    focus: [0, 1, 10],
    aperture: 0,
    lighting: {
      sun: [-1, .77, -.43],
      sunlight: [3.8, 3.09, 2.21],
      ambient: .51,
      skyTint: [.79, .936, 1.17],
      exposure: .78,
      shadowRadius: 19,
      shadowCenter: [0, 0, 1],
    },
    rendering: {
      shadow: { size: 2048 },
      hemisphere: .52,
      camera: { near: .06, far: 270, fov: 40 },
      temporal: false,
      volumetrics: false,
      reflections: false,
      environmentReflections: false,
      basicSky: true,
      occlusion: { strength: 0 },
      haze: { color: [.39, .595, .69], density: .0021 },
      sections: { nonCasters: [16, 18] },
      materials: {
        types: { cutout: 17 },
        surfaces: [
          { id: 10, texture: 'clay', roughness: .92, relief: .0018 },
          { id: 11, texture: 'kit', roughness: .9 },
          ...(opponent ? [{ id: 21, texture: 'away', roughness: .88 }] : []),
          { id: 15, texture: 'banner', roughness: .84 },
          ...(blend ? [{ id: 19, texture: 'net', alphaMode: 'blend' }] : []),
        ],
        shader: { fragment, uniforms: courtMarks() },
      },
      groundShadows: [
        ...players.flatMap(a => a.feet.map(() => ({ size: [.21, .35], opacity: .94 }))),
        { size: [.194, .194], opacity: .96 },
      ],
      sprites: { capacity: 160, sharp: true, color: [1, .87, .34] },
    },
  }
  const matrix = new Matrix4()
  function update(scene, p, time) {
    const shadows = scene.uniforms.groundTransforms.value
    players.forEach((player, index) => player.feet.forEach((f, i) => {
      const sign = index ? -1 : 1
      const yaw = f.yaw * Math.PI / 180 + index * Math.PI
      const center = .054 + Math.sin(f.pitch * Math.PI / 180) * .096
      shadows[index * 2 + i].makeRotationY(yaw).setPosition(
        sign * f.x - Math.sin(yaw) * center, -.035 - f.lift - f.hop, sign * f.z - Math.cos(yaw) * center,
      )
    }))
    shadows.at(-1).makeTranslation(p.x, -.02 - p.y * .04, p.z)
    scene.model.updateTransform(orb, matrix.makeRotationX(time * 16).setPosition(p))
  }
  return { world, update }
}
