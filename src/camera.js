import { clamp, rad, smooth } from './stroke.js'

// Frame the player's shoes at a stable screen height. A phone needs extra
// room on both sides of the ball and clear space for the thumb controls.
export function gameCamera(camera) {
  let x = 0, depth = 11.35
  function reset() {
    x = 0
    depth = 11.35
  }
  function follow(g, dt, reduced, seat = 0) {
    const aspect = camera.aspect
    const portrait = smooth(1.12, .48, aspect)
    const p = g.player
    const anticipation = g.stage === 'feed' ? g.feed.hit.x * .21 * portrait : 0
    x += (p.x * (.72 + .08 * portrait) + anticipation - x) * (1 - Math.exp(-dt * 8))
    // At the net keep enough court behind the player to track a lob.
    // A close approach also needs room for a passing shot down the line.
    depth += (Math.max(7.5, p.z) - depth) * (1 - Math.exp(-dt * 6))
    const accent = reduced || !g.contact ? 0 : 1 - smooth(0, .45, g.t - g.hitAt)
    const h = 4.65 + 3.28 * portrait + 1.05 * smooth(10.5, 7.5, depth)
    const d = 8.25 + 2.25 * portrait - (g.charge >= 1 ? .35 : .12) * accent
    camera.fov = 43 + 20 * portrait + clamp((1.29 - aspect) * 7, 0, 3)
    const half = Math.tan(camera.fov * rad / 2)
    const baseline = .677 - .26 * portrait
    const pitch = Math.atan2(h, d) - Math.atan(half * baseline)
    const sign = seat ? -1 : 1
    camera.position.set(sign * x, h, sign * (depth + d))
    camera.rotation.set(-pitch, Math.atan2(x * .74, depth + d + 2) + seat * Math.PI, 0, 'YXZ')
    camera.updateProjectionMatrix()
  }
  function menu(p, time) {
    const portrait = camera.aspect <= .8
    const narrow = smooth(1.48, .81, camera.aspect)
    const short = smooth(846, 560, innerHeight)
    const fov = portrait ? 42 : 33
    const dist = portrait ? 5.55 + .96 * short : 4.07 + 2.65 * narrow
    const yaw = (portrait ? .28 : .423) + .061 * Math.cos(time * .21)
    const pitch = -.037 + .017 * Math.sin(time * .31)
    const shift = portrait ? -.17 : .304 + .075 * narrow
    const dx = shift * camera.aspect * Math.tan(fov * rad * .5) * dist
    const y = (portrait ? .995 - .077 * short : .95) + .01 * Math.sin(time * .4)
    camera.position.set(
      p.x + Math.sin(yaw) * dist - Math.cos(yaw) * dx,
      y + dist * Math.tan(pitch),
      p.z + Math.cos(yaw) * dist + Math.sin(yaw) * dx,
    )
    camera.rotation.set(-pitch, yaw, 0, 'YXZ')
    camera.fov = fov
    camera.updateProjectionMatrix()
  }
  return { reset, follow, menu }
}
