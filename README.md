# SHIFT

> *Gravity is just a suggestion.*

A neon gravity-flipping platformer made for **GitHub Game Off 2026** (theme: **SHIFT**).

You can't jump. You can only **shift gravity**. Floors become ceilings, ceilings become floors. When you flip, the whole universe flips with you: the starfield reverses, the colors shift from cyan to magenta, and the music jumps an octave.

## Play

Open `index.html` in any modern browser. There is nothing to install and no build step.

| Action | Keys |
|---|---|
| Move | ← → / A D |
| Shift gravity | Space / W / ↑ / Z |
| Restart level | R |
| Pause | P / Esc |
| Mute | M |

Touch controls appear automatically on phones and tablets.

## Features

- 8 handcrafted levels, from a tutorial up to "Leap of Faith"
- 8 hidden ◆ shards for players who want to go back and collect everything
- S / A / B / C ranking, plus a best time saved in your browser
- Procedural chiptune soundtrack and sound effects (WebAudio, no audio files)
- Glitch, screen shake, particles, squash & stretch, and afterimage trails
- Every level is checked by a headless solver to make sure it can be completed

## Tech

Vanilla JavaScript, Canvas 2D and WebAudio. No libraries and no assets: everything is drawn and synthesized in code.

- `index.html`: the page and canvas
- `game.js`: levels, physics, rendering, audio and input

### Level format

Levels are 32×18 character grids at the top of `game.js`:

```
#  wall        ^  spike (points away from the wall it touches)
P  start       E  exit
*  shard       .  empty
```

Dev shortcut: open `index.html#level=5` to jump straight to a level.

## License

MIT
