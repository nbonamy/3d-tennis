# Local development

Use Node.js 22.12 or newer. Run `npm ci` here, then `npm run dev` for http://127.0.0.1:5199/. Keep Three.js at 0.187.0 and the same full GitHub commit for `@nbonamy/3d` in package.json and package-lock.json.

With the sibling ../3d checkout and its dependencies installed, use `npm run engine:local` to change only node_modules. Only that script should reference `file:../3d`. Check with `node -p "require.resolve('@nbonamy/3d')"` for the sibling's engine/index.js. During this override, `npm ls` can flag the symlink as invalid because both manifests retain the Git pin. Run `npm ci` here to restore the pin. Restart Vite after switching.

Run `npm test` for physics, tiebreaks, animation and contact checks. Use `npm run build` then `npm run preview` to serve the relative production build at http://127.0.0.1:4199/. Install the matching Chromium shell if needed with `npx playwright install chromium --only-shell`.

With the preview running, use these browser checks.

- `npm run smoke` navigates the menus by keyboard, plays a tiebreak against the computer, an eight-shot shared-keyboard rally with a volley, lob and smash, touch rallies and 16 ball-machine feeds. It checks the power meter, winners on keyboard and touch, the uploaded racket and ball poses at contact, misses and resets. Captures go to .check/screens/.
- `npm run multiplayer:test` uses two independent seats, including a transport interruption and resume. Set `RELAY=1` for WebSocket-only play. Captures go to .check/rooms/.
- `npm run perf` measures live game frames and audio. Set `WEBKIT=1` for an installed Playwright WebKit.
- `GAME_URL` selects a different running build. `CAPTURES` selects a different screenshot folder. Add `?basic` to the URL to exercise the lightweight renderer.

Vite proxies `/api/analytics.js` and `/api/analytics` to the optional local games server on `127.0.0.1:8787`. Play works without it. Browser tests intercept both routes. The smoke and multiplayer checks verify one attempt per playing screen for each match or practice session. Retries start a new attempt. Pauses and reconnects keep the current one.

For private rooms, use Node.js 24+ with the sibling ../3d-games-server checkout and its dependencies present. Vite loads its room library and browser client for loopback play. Each process has separate in-memory rooms scoped to `rally-bay`, so use the same local URL in both windows. The built client expects the same-origin `/api/multiplayer.js` and `/api/realtime` contract. The local adapter stays out of the bundle.
