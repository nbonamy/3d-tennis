# Rally Bay

Play a sunny clay-court tiebreak at Porto Lume. Luca Riva wears white, Enzo Costa wears blue. The first player to reach seven with a two-point lead wins.

**Play computer** to face Costa. **Play a friend** lets two people share the keyboard or join a private room in separate browser windows. In **Practice**, return feeds from the ball machine to build a streak.

| Action | Keyboard | Touch |
| --- | --- | --- |
| Move | WASD or arrows | Left stick |
| Drive | Space | Hit |
| Build power | Hold a shot key | Hold a shot button |
| Slice | Shift | Slice |
| Lob | Space + Shift | Lob |
| Aim after choosing a shot | Movement keys | Left stick |
| Serve | Space to toss, then Space near the top of the meter | Tap Toss, then Serve near the top of the meter |
| Pause or leave | Esc | Pause button |
| Restart | R | Restart button |
| Sound | M | Speaker button |

**Move, hold, aim.** Move toward the white brackets and press a shot to plant your feet. Tap for a controlled return or hold until the bar reads **MAX** for a fast, deep drive. Release to keep your current charge or hold through contact. The racket swings as the ball arrives.

Steer left or right, up for deep, down for short. Aim a slice short for a drop shot. A late setup or a stretch costs pace and control. Move back into position yourself between shots.

Close in after a deep drive to volley the reply. Get under a lob to smash it. Riva and Costa use two hands on compact backhands and one hand for low or wide reaches.

With a shared keyboard, Riva uses WASD, Space and left Shift. Costa uses the arrows, Enter and right Shift. Both move and aim in screen directions. Each player can press both shot keys together to lob.

For two windows, open the same local preview in both. Choose **Play a friend** in each, then **Create room** in one and enter the six-character code in the other. The host starts the match and can restart it. Both players can pause.

## Run locally

Use Node.js 22.12 or later and run `npm ci`, then `npm run dev`. Open [the local court](http://127.0.0.1:5199/). Rooms use the sibling games library on Node.js 24+. [Local setup and checks](AGENTS.md) cover the engine override, production preview and browser tests.

## Credits

The court, coastal village, plants, racket, ball machine, club graphics, kits, strokes, footwork and synthesized sounds are made for Rally Bay. The players are fictional.

Both players use the [Stride athlete](https://github.com/nbonamy/3d/tree/14e14fc10b7ba93fee6ff4031df88bb6f9faf3b6/motion) in `src/athlete.glb`. The body, morphs, skeleton and skin weights derive from [MakeHuman assets in MPFB2](https://github.com/makehumancommunity/mpfb2/tree/30c159e4632ce72a6c0c6ec9650987cf432608cc/src/mpfb/data) under [CC0](https://github.com/makehumancommunity/mpfb2/blob/30c159e4632ce72a6c0c6ec9650987cf432608cc/LICENSE.md). Stride supplied the base clothing, shoes, hair and eyewear. Its sole measurements and leg animation informed the tennis footwork. The tennis kits add wristbands and a headband.

The game uses the shared [3D engine](https://github.com/nbonamy/3d) and [Three.js](public/licenses/three.txt). [Barlow](public/licenses/barlow.txt) and [Inter](public/licenses/inter.txt) are bundled through Fontsource under the SIL Open Font License.
