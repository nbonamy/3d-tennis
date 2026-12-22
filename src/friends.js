import { online } from './online.js'

const get = id => document.getElementById(id)
const messages = {
  'not-found': 'No open room with that code.',
  full: 'That room already has two players.',
  locked: 'That match has started.',
}

export function friends(hooks) {
  const dialog = get('friends')
  const invite = get('invite')
  const start = get('playOnline')
  const error = get('roomError')
  let pending = 0, lobby, connection, busy = false

  function view(id) {
    for (const pane of ['choose', 'local', 'lobby']) get(pane).hidden = pane !== id
    error.hidden = true
  }
  function message(text) {
    error.hidden = false
    error.textContent = text
  }
  function enabled(on) {
    busy = !on
    for (const control of get('choose').querySelectorAll('button, input')) control.disabled = !on
  }
  function leave() {
    pending++
    lobby?.leave()
    lobby = connection = null
    enabled(true)
    view('choose')
  }
  async function lost(text) {
    if (!lobby) await hooks.menu()
    leave()
    if (!dialog.open) dialog.showModal()
    message(text)
  }

  function roster(room) {
    if (!lobby) return
    const ready = room.players.length === 2 && room.players.every(p => p.connected)
    get('roster').textContent = !room.connected ? 'Reconnecting…' : !ready ? 'Waiting for a friend…'
      : room.isHost ? 'Two players ready' : 'Waiting for the host to start…'
    start.disabled = !room.connected || !ready
  }

  async function enter(code) {
    if (busy) return
    if (code && !/^[A-Z2-9]{6}$/.test(code)) return message('Enter the six characters from the other window.')
    hooks.unlock()
    enabled(false)
    error.hidden = true
    const id = ++pending
    try {
      const url = '/api/multiplayer.js'
      const { multiplayer } = await import(/* @vite-ignore */ url)
      if (id !== pending) return
      const sessions = multiplayer('rally-bay')
      const room = code ? await sessions.join(code) : await sessions.create({ maxPlayers: 2 })
      if (id !== pending) return room.leave()
      view('lobby')
      get('roomCode').textContent = room.code
      get('inviteInfo').textContent = room.isHost ? 'Share this code with your opponent.' : 'You joined room'
      start.hidden = !room.isHost
      for (const event of ['players', 'reconnecting', 'reconnected']) room.addEventListener(event, () => roster(room))
      const link = online(room, {
        ...hooks, lost,
        play(mode, connection) {
          lobby = null
          hooks.play(mode, connection)
        },
        waiting(wait) {
          get('resume').disabled = wait
          get('pause-heading').textContent = wait ? 'Reconnecting…' : 'Paused'
        },
      })
      if (dialog.open) {
        lobby = link
        roster(room)
        get('roomCode').focus()
      }
      connection = link
    } catch (e) {
      if (id === pending) message(messages[e.message] || 'Rooms are unavailable. Try again or share the keyboard.')
    } finally {
      if (id === pending) enabled(true)
    }
  }

  get('friend').onclick = () => {
    invite.value = ''
    view('choose')
    dialog.showModal()
  }
  get('closeFriends').onclick = () => dialog.close()
  dialog.onclose = leave
  get('shared').onclick = () => { view('local'); get('playLocal').focus() }
  get('playLocal').onclick = () => hooks.play('shared')
  get('create').onclick = () => enter()
  get('join').onsubmit = e => {
    e.preventDefault()
    const code = invite.value.trim().toUpperCase()
    if (code) enter(code)
    else message('Enter the six-character room code.')
  }
  get('roomCode').onclick = async () => {
    try {
      await navigator.clipboard.writeText(get('roomCode').textContent)
      get('inviteInfo').textContent = 'Code copied'
    } catch { get('inviteInfo').textContent = 'Copy this code to share it.' }
  }
  start.onclick = () => connection?.restart()
  get('leave').onclick = leave
}
