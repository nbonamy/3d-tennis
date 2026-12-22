import { Vector3 } from 'three'
import { aimPoint } from './ball.js'
import { serviceBox } from './rally.js'
import { clamp, rad, smooth } from './stroke.js'

export function courtMarks() {
  const hidden = () => ({ value: new Vector3(80, 80, 0) })
  return { uBounce: hidden(), uAim: hidden(), uFeet: hidden() }
}

// The rings live on the clay, so the net, player and ball occlude them.
export const markShader = /* glsl */ `
  uniform vec3 uBounce, uAim, uFeet;
  bool mark(vec2 p, out vec3 rgb) {
    vec2 b=p-uBounce.xy;
    float d=length(b);
    float t=uBounce.z;
    vec3 lime=vec3(1.34,2.4,.011);
    vec3 paper=vec3(2.2,2.1,1.88);
    vec3 ink=vec3(.012,.036,.042);
    if(d<1.44){
      float ring=.375+smoothstep(.0,1.24,t)*.95;
      if(t<0.)ring=.375-t*1.35;
      if(abs(d-ring)<.064){
        rgb=abs(d-ring)<.039?(t<.12?lime:paper):ink;
        return true;
      }
      if(abs(d-.375)<.064||d<.088){
        rgb=d<.074||abs(d-.375)<.041?lime:ink;
        return true;
      }
    }
    vec2 a=(p-uAim.xy)/vec2(1.,1.55);
    d=length(a);
    if(d<1.){
      float crosshair=min(abs(a.x),abs(a.y));
      if(d<.2||(crosshair<.085&&d>.45)||abs(d-.64)<.11){
        rgb=d<.14||crosshair<.053||abs(d-.64)<.062?vec3(.035,2.1,1.41):ink;
        return true;
      }
    }
    vec2 feet=p-uFeet.xy;
    float r=length(feet);
    if(abs(r-.57)<.024&&abs(feet.y)<.38){
      rgb=paper;
      return true;
    }
    return false;
  }
`

export function effects(reduced) {
  const sparks = [], trail = []
  let powerAt = -1
  function clear() {
    powerAt = -1
    sparks.length = trail.length = 0
  }
  function burst(pos, type, time, end = 0, power = false) {
    const hit = type === 'contact'
    if (reduced) return
    if (hit) {
      powerAt = power ? time : -1
      if (power) trail.length = 0
    }
    for (let i = 0; i < (power ? 24 : hit ? 16 : 11); i++) {
      const a = i * 2.4
      const speed = (.65 + (i % 5) * .19) * (power ? 5.4 : hit ? 3.1 : 1.6)
      const velocity = new Vector3(Math.sin(a), hit ? Math.cos(a) : .55, hit ? (end ? .67 : -.67) : Math.cos(a))
      sparks.push({
        start: time, life: power ? .21 : hit ? .16 : .23, pos: pos.clone(),
        v: velocity.multiplyScalar(speed), hit, power,
      })
    }
  }
  function draw(scene, game, seat = 0) {
    const g = game.players?.[seat] ?? game
    const sign = seat ? -1 : 1
    const { uBounce, uAim, uFeet } = scene.uniforms
    const f = g.feed
    const incoming = g.stage === 'feed'
    const delta = incoming ? f.bounceTime - g.t : 0
    const serving = game.server === seat && (game.phase === 'ready' || game.phase === 'serve')
    const target = serving ? serviceBox(game.side, g.aim) : aimPoint(g.aim, g.kind, g.charge)
    const gap = incoming ? Math.hypot(g.target.x - g.player.x, g.target.z - g.player.z) : 0
    if (incoming && !g.player.volley && !g.player.smash && delta >= -.16) uBounce.value.set(f.bounce.x * sign, f.bounce.z * sign, delta)
    else uBounce.value.x = 80
    if (serving || (incoming && !g.needsRun && g.preparing && (!game.score || game.rally < 2))) uAim.value.set(target.x * sign, target.z * sign, 1)
    else uAim.value.x = 80
    if (incoming && !g.preparing && gap > .32) uFeet.value.set(g.target.x * sign, g.target.z * sign, 1)
    else uFeet.value.x = 80

    const sprites = []
    const ball = game.ball
    const toCamera = ball.distanceTo(scene.camera.position)
    // Keep a small, depth-tested silhouette even when the real sphere is
    // only a few pixels wide. Its centre and shadow follow the ball.
    const metresPerPixel = 2 * toCamera * Math.tan(scene.camera.fov * rad / 2) / innerHeight
    const size = clamp(metresPerPixel * 14, .135, .76)
    const flying = game.phase ? game.phase === 'rally' : g.t > 0 && g.stage !== 'result'
    if (!reduced && flying) {
      const power = game.time - powerAt < .48
      const length = power ? .13 : .09
      const color = power ? [.13, 2.3, 1.55] : g.contact ? [1.86, 1.59, .25] : [1.1, 1.5, .012]
      if (!trail.length || trail[0].time < game.time) {
        trail.unshift({ p: ball.clone(), time: game.time })
        while (trail.length > 2 && trail.at(-2).time < game.time - length) trail.pop()
      }
      for (let i = trail.length - 1; i > 0; i--) {
        const from = trail[i], to = trail[i - 1]
        const samples = Math.ceil((to.time - from.time) * (power ? 370 : 240))
        for (let j = 0; j < samples; j++) {
          const age = game.time - from.time - (to.time - from.time) * j / samples
          if (age >= length) continue
          const p = from.p.clone().lerp(to.p, j / samples)
          const strength = 1 - age / length
          sprites.push({ ...p, size: size * (.18 + strength * (power ? .97 : .69)), opacity: strength * (power ? .92 : .65), color, textured: false })
        }
      }
    } else trail.length = 0
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i], elapsed = game.time - s.start
      if (elapsed > s.life) {
        sparks.splice(i, 1)
        continue
      }
      // Start a loaded shot with an open ring of glints. The strings
      // and the ball stay visible during the brief impact hold.
      const p = s.pos.clone().addScaledVector(s.v, elapsed + (s.power ? .046 : 0))
      p.y -= 4.9 * elapsed ** 2
      sprites.push({
        ...p, size: s.power ? .34 : s.hit ? .142 : .16, opacity: 1 - smooth(0, s.life, elapsed),
        aspect: s.power ? .22 : s.hit ? .38 : .79,
        color: s.power ? i % 3 ? [.28, 2.6, 1.71] : [3, 2.6, .75] : s.hit ? [2, 1.5, .15] : [.88, .29, .062],
        rotation: Math.atan2(s.v.y, s.v.x * Math.sign(scene.camera.position.z)) - Math.PI / 2, textured: false,
      })
    }
    if (game.phase || g.t > 0) {
      sprites.push({ ...ball, size, opacity: .96, color: [.008, .034, .018] })
      sprites.push({ ...ball, size: size * .77, opacity: 1, color: [.88, 1, .005] })
    }
    scene.setSprites(sprites)
  }
  return { burst, clear, draw }
}
