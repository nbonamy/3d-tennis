import { EventEmitter } from 'node:events'
import { existsSync, readFileSync } from 'node:fs'
import { isBuiltin } from 'node:module'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

// Only the tennis Vite process uses this adapter. The game loads the
// existing same-origin client on demand. No database or external service.
export function localRooms() {
  const sibling = resolve('../3d-games-server')
  const client = resolve(sibling, 'public/3d-games/api/multiplayer.js')
  if (!isBuiltin('node:sqlite') || !existsSync(client) || !existsSync(resolve(sibling, 'node_modules/ws'))) return

  async function configure({ httpServer, middlewares }) {
    if (!httpServer) return
    const load = name => import(pathToFileURL(resolve(sibling, 'server', name)).href)
    const { attachRooms } = await load('rooms.mjs')
    const { games } = await load('records.mjs')
    // The sibling checks this process-local list on create, join and resume.
    games.splice(0, games.length, 'rally-bay')
    const upgrades = new EventEmitter()
    const stop = attachRooms(upgrades, {})
    httpServer.on('upgrade', (req, socket, head) => {
      if (req.url !== '/api/realtime') return
      if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(socket.remoteAddress)) return socket.destroy()
      upgrades.emit('upgrade', req, socket, head)
    })
    httpServer.once('close', stop)
    const source = readFileSync(client)
    middlewares.use('/api/multiplayer.js', (_, res) => {
      res.setHeader('Content-Type', 'text/javascript')
      res.end(source)
    })
  }
  return { name: 'rally-bay-local-rooms', configureServer: configure, configurePreviewServer: configure }
}
