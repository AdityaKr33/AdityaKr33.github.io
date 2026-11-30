# Inspiration breakdown

Studied end to end in Chrome on 29 Nov 2026: the three sites you named (activetheory.net, igloo.inc,
bruno-simon.com) and four Awwwards Sites of the Year picked from the official list (landonorris.com,
messenger.abeto.co, lusion.co, dontboardme.com). chungiyoo.com was also on the list but returned a
server error.

---

## 1. Igloo Inc. (igloo.inc), by abeto, Site of the Year 2024

**Concept.** One frozen world, explored as a cinematic scroll journey.

- **Loader.** An ASCII progress bar `+===----=+` in the middle of flat grey. Nothing else.
- **Intro.** The igloo first appears as a glowing wireframe constellation with numbered vertices, then
  resolves into a photoreal igloo on snowy mountains.
- **Hero.** Igloo blocks lift off and settle as you scroll; thin leader lines join numbered blocks.
  Corner layout: logo + copyright top-left, `////// Manifesto` paragraph right-aligned top-right,
  "Scroll down to discover" and "Sound: Off" bottom-left.
- **Transitions.** A rainbow chromatic-aberration smear plus pixel/datamosh glitch, then a fly-through of
  fog to the next scene. The logo and text glitch too, because every piece of UI text is drawn inside
  WebGL (the DOM text is empty).
- **Portfolio.** Each company is frozen inside a slowly turning ice crystal. HUD callouts on leader lines:
  `PORTFOLIO_CO_01 / PUDGY PENGUINS`, `TEMP 34.06 / +01.14`, `D 01.02.2020 CLICK TO EXPLORE`, all
  decoding from random characters. Behind: a dot grid and giant blurred mono words.
- **Detail view.** Its own URL (`/portfolio/overpass`). The scene dims to deep blue, a centred mono column
  decodes in (`/0//// Summary`, `/// Discover [X] ↗`, `/// Visit [website] ↗`), `[ Close ]` sits in
  corner brackets.
- **Ending.** Broken ice rings assemble around a glowing snow core; the camera flies into the ring tunnel
  and lands on a podium with a point-cloud penguin under a halo; socials on a bracketed carousel
  (`Medium [ LinkedIn ] X`).
- **Loop.** Keep scrolling and it returns to the start: blocks rain down and rebuild the igloo, and the
  copyright line decodes again.
- **Tech.** Virtual scroll (page height = viewport), one Vite bundle, IBM Plex Mono only, sound design.
- **Palette.** Monochrome blue-grey with white glow; rainbow fringes only during transitions.

## 2. Active Theory (activetheory.net)

**Concept.** A deep-sea particle world that shows off the studio's own toolset.

- **Loader.** A small ASCII shape of slashes in teal on black, then the glass ring logo.
- **Hero.** A refractive glass ring with iridescent edges around the logo, a figure-8 ribbon below,
  particle fields with depth-of-field bokeh, drifting glass jellyfish, light streaks. Colours change
  with each music track (teal, red, purple), so the scene reacts to the audio.
- **Navigation.** One glass pill top-right: `WORK ——— CONTACT`; the line between the words animates into
  a squiggle. Under it a music player: `<< 1. Downtown Binary – Other Worlds >>`.
- **Scroll.** The camera dives through particle streams to the statement `CREATIVE DIGITAL EXPERIENCES`
  set in a wide geometric face (NB Architekt). The glass ring turns in front and refracts the type. Side
  column: `FOUNDED IN 2012 / WE BLEND STORY, ART & TECHNOLOGY…`.
- **Work (`/work`).** Glass cards playing video previews orbit a crystalline sculpture; scrolling turns
  the carousel; titles RGB-split as they change. Filters `→ WEBSITES / INSTALLATIONS / XR·VR·AI /
  MULTIPLAYER / GAMES`, and an `ASK ME ANYTHING…` AI field.
- **Case study (`/work/bubbles`).** The card grows into a bevelled video frame over a motion-blurred
  backdrop. The left column has title, year/client/type, description, "Medium case study", `← Close`.
  `SCROLL TO CLOSE`: scrolling shrinks it back with a jelly wobble.
- **Contact.** `✦ CONTACT US ✦`, the offices written as a flight route `LAX → NYC → AMS` over a wireframe
  globe, email, socials, and a QR code labelled `MOBILE SYNC` that pairs your phone.
- **Tech.** Their own Hydra framework (Theatre camera timelines, Antimatter GPU particles, UIL scene
  editor, worker threads), virtual scroll, push-state router.

## 3. Bruno Simon (bruno-simon.com), 2025 folio

**Concept.** The portfolio is a game: you drive a toy off-roader around an island.

- **Intro.** A dark void with a purple cross grid. A glowing disc shows one slice of the world (the car
  under pink trees) with a hand-lettered "Click to start", an arrow and a sound icon. On click the circle
  expands to reveal the whole island.
- **World.** A race circuit, lakes, painterly pink and orange foliage, instanced grass, lanterns, crates,
  a day/night cycle (purple night, glowing lanterns), rain, snow and lightning.
- **Controls.** WASD/arrows, Shift boost, Ctrl/B brake, Space jump, Enter interact, M map, L mute,
  T whisper, R respawn, numpad hydraulics, drag to orbit, H honk. Touch and gamepad too, with Xbox and
  PlayStation glyphs.
- **Content inside the world.** 13 areas: Landing, Projects (a wooden billboard with screenshots, page
  dots, prev/next signposts and a `NEXT / PREV / OPEN / EXIT` sandwich board), Career (a neon line on the
  ground per job, with year tiles), Lab (13 experiments), Social, Time machine, Cookie, Bowling, Circuit,
  Altar, Achievements, Behind the scene.
- **Map (M).** A top-down render with diamond markers; labels on hover; click to teleport.
- **Menu.** A tabbed dark panel (Home, Options, Controls, Achievements, Circuit leaderboard, Whisper,
  Behind the scene). Each tab has a 3D-rendered illustration on the left.
- **Game layer.** 38 achievements with reward tiers at 8/15/23/30/38, a daily race leaderboard,
  multiplayer "whispers" (30 characters plus a flag), a cookie joke, the Konami code, a debug UI.
- **Tech.** Three.js WebGPU renderer with TSL (WebGL fallback), physics, a small server for whispers and
  the leaderboard. Fonts: Amatic SC (hand-lettered) and Nunito.

## 4. Lando Norris (landonorris.com), by OFF+BRAND, latest Site of the Year

- **Hero.** His head with a 3D helmet visor that follows the cursor; off-white page with faint
  topographic contour lines; lime `STORE` button; a `NEXT RACE` card with the track outline.
- **Scroll.** The page turns dark olive. A quote runs as two giant opposing marquees (lime serif and
  white condensed sans) around a portrait while his signature draws itself stroke by stroke.
- **Manifesto.** A huge centred statement in which key words switch to the lime serif (`WINS`, `LEGACY`),
  revealed word by word.
- **Gallery.** Scattered photos with place/year captions (`MONACO, 2023`), lime tabs, greyscale turning
  to colour; the background moves from olive to cream; contour lines everywhere.
- **Details.** Pixel-block reveals; a helmet collection grid with chamfered-corner cards; curved section
  edges; an arc carousel of phone-shaped videos; a footer card `ALWAYS BRINGING THE FIGHT.` with the
  signature.
- **Tech.** Webflow, Lenis smooth scroll, Rive. Fonts: Brier (serif) and Mona Sans (variable).

## 5. Messenger (messenger.abeto.co), by abeto

- A tiny planet floating in teal space; a maze-like custom title over the turning planet; a yellow pixel
  `BEGIN` button.
- Loading: a hand-drawn wobbling envelope with "LOADING" on white.
- Then a third-person walk as a messenger through an illustrated town: toon shading with ink outlines,
  painted sky, letterboxed frame.

## 6. Lusion (lusion.co), Lusion v3, Site of the Year

- **Loader.** On black, a bar fills, breaks into Tetris-like blocks that snap into an "L", and a large
  rolling counter runs 000 → 100.
- **Hero.** A rounded panel holding a pile of glossy 3D jacks you push around with the cursor (physics).
  The tagline reveals line by line; `LET'S TALK` dark pill and `MENU` pill; registration `+` marks along
  the panel edge with `SCROLL TO EXPLORE`.
- **The tube.** A thick blue 3D tube draws itself through the whole page as you scroll, sweeping behind
  the headline "Bold Ideas, Brought to Life" and linking every section.
- **Cards.** Blue duotone video cards bend in 3D and grow into the full `PLAY ▶ REEL` frame; project
  titles roll letter by letter on hover.
- **Tech.** Virtual scroll. Fonts: Aeonik, IBM Plex Mono, LusionMono.

## 7. Don't Board Me (dontboardme.com)

- **Gate.** "BOUNCE A BALL TO GET TO THE SITE": you throw the ball to get in.
- Cream page, red condensed type, a hand-drawn shaggy dog whose red leash becomes one continuous line
  running down through the sections.
- Circle clip-path reveals into pink sections, an arc wheel of service icons, tilted process cards that
  fan in on scroll, a tilted sticky `BOOK NOW`.

---

## What the winners have in common

1. **One world and one motif, carried everywhere.** Ice (Igloo), deep-sea particles (Active Theory), a
   toy island (Bruno), contour lines and lime (Lando), a blue tube (Lusion), a red leash (Don't Board Me).
2. **A loader that is a moment of its own.** ASCII bar, Tetris "L", wobbling envelope.
3. **Scroll drives a camera or a timeline,** not just a page.
4. **Mono HUD microcopy that decodes from random characters,** corner layouts, leader lines, dot grids,
   registration marks.
5. **Something to touch:** physics objects, a vehicle, a ball gate, a hero that follows the cursor.
6. **Sound with a visible toggle;** sometimes a music player.
7. **Transitions that hide scene changes:** glitch and chromatic aberration, fog fly-throughs, circle and
   pixel-block reveals.
8. **Discovery:** achievements, easter eggs, a map, an ending that loops.
9. **Detail views with their own URL** and an obvious way back.

## How this site takes it further

The world here is yours, not theirs: an aerospace student's night flight from a runway at IISc to the
Kármán line, drawn like a glowing aeronautical chart. At your request the colours come from Active
Theory, kept to one accent at a time: a teal-black ground and an accent that follows altitude (teal on
the runway, cyan in the climb, blue at cruise, amber at the Kármán line). Only the surname keeps the
iridescent gradient.

| Idea | Seen on | How this site uses it |
|---|---|---|
| One motif everywhere | Lusion's tube, Don't Board Me's leash | A **glowing flight path**: the loader line, the 3D contrail that draws itself as you scroll (teal → cyan → blue → amber as you climb), the dashed route ahead, leader lines, the nav line, the cursor trail, the free-flight wisps |
| Scroll as a camera journey | Igloo, Active Theory | Scrolling flies the paper plane from takeoff, through the cloud deck, past project waypoints, into the stratosphere and out to space |
| Blueprint resolving into a solid | Igloo's wireframe intro | The plane first appears as an engineering drawing with numbered vertices and dimension lines (span, sweep, dihedral), then the paper "prints" in |
| Topographic lines | Lando Norris | A real 3D terrain with glowing contour lines drawn by a shader, like a sectional chart at night |
| ASCII / counter loader | Igloo, Active Theory, Lusion | A pre-flight checklist that decodes line by line and an altimeter-drum counter 000 → 100, then "Cleared for takeoff" |
| Click-to-start gate | Bruno, Don't Board Me | Left out on purpose: the site enters by itself at 100, and the music starts at the visitor's first click or key press, the gesture browsers need before playing audio |
| Decoding HUD text and corner layout | Igloo | Live HUD readouts (altitude, speed, heading, local time in Bengaluru), labels that decode, corner registration marks, a faint dot grid |
| Projects as objects in the world | Igloo's crystals, Bruno's billboards, Active Theory's glass cards, Lusion's duotone cards | Each project is a blue hologram of its real screenshot framed by a ring on the route: it appears far ahead, grows, and you fly through it as the card switches, with a small glitch; the flight card gets its own URL (`#/work/<slug>`) |
| Playable mode | Bruno Simon | **Free flight**: fly the plane over the chart with keyboard, touch stick or gamepad; rings for each project; a minimap; crash and respawn |
| Achievements and easter eggs | Bruno Simon | Ten achievements (Takeoff, Above the clouds, Kármán line, Ring master, Barrel roll, Low pass, Lithobraking, Konami…), saved in the browser |
| Contact as a route | Active Theory's `LAX → NYC → AMS` | A boarding pass: `BLR → YOUR TEAM`, gate = email, seat 1A |
| Word-by-word statements with emphasis | Lando Norris | Big statements that light up word by word, the key words set light in the accent colour (Hubot Sans) |
| Rolling counters | Lusion | The flight log stats count up on altimeter drums |
| Glitch and aberration transitions | Igloo | Marks entering and leaving free flight, and each pass through a hologram (the flight itself is one continuous world, so there is no cut to hide) |
| Glass, iridescence, corner glow | Active Theory | The plane is dark iridescent glass; panels are frosted glass; a teal glow creeps in from the screen corners |
| Colour that changes with the scene | Active Theory (per music track) | The page accent and the waypoint rings shift teal → cyan → blue → amber with altitude, and the sky itself goes from twilight to sunrise because the climb drops the horizon under a fixed sun |
| Loop at the end | Igloo | "Fly again" sends you back to the runway |
| Sound with a toggle | All three | A generative score made in the browser (D major, 84 BPM: pads, a plucked arpeggio, bass and drums mixed per part; no audio files), UI ticks, an achievement chime |

**Deliberately not copied:** no ice, no car, no jellyfish, no copied text or models. Every mesh is
generated in code. The palette borrows Active Theory's colours because you asked for them.
