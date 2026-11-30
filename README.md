# Flight Log

Aditya Kumar's personal site: a flight from night to sunrise in 3D. Scrolling flies a glass paper plane
from a runway at IISc, up through the cloud deck, through a hologram for each project and the dark
stratosphere, to the Kármán line at 100 km, where the sun breaks over Earth's curve. The sky is a
physical model of sunlight in air, so the sunrise comes from the climb alone. There is also a
free-flight mode, ten achievements, and music made in the browser.

Live at **https://adityakr33.github.io**.

Inspired by activetheory.net, igloo.inc and bruno-simon.com, plus four Awwwards Sites of the Year.
What was taken from each site, and how it is used here, is in [docs/inspiration.md](docs/inspiration.md).

## Open it

Double-click **Start Flight Log.cmd**. It serves the folder and opens <http://localhost:5190>.

Or run `node tools/serve.mjs` and open <http://localhost:5190>. Opening `index.html` directly does not
work, because browsers do not run JavaScript modules from `file://` (the page says so if you try).

## Change the words, projects and links

Everything a visitor reads is in [`js/config.js`](js/config.js): name, intro, the four "climb" notes,
projects, flight-log numbers, the licence (from the résumé), contact and achievements.
Wrap a word in `*asterisks*` inside a statement to set it light, in the accent colour.

Project pictures go in `assets/shots/` at 16:10 (1440×900 works well). In 3D they are shown as blue
holograms; the full-colour picture appears when someone opens the flight card. A project without a
picture gets a drawn poster instead. Sona has no screenshot yet, because starting Sona locally sends
real alerts.

## Controls

| Where | Keys |
|---|---|
| Story | scroll, or the Work / Contact links; click a hologram or "Open flight card" |
| Free flight | `W`/`↑` climb, `S`/`↓` dive, `A`/`D` turn, `Shift` boost, `Space` air brake, `Q`/`E` barrel roll, `Enter` open the waypoint you just passed, `Esc` land |
| Phone | drag the stick, hold Boost, tap Roll |
| Gamepad | left stick, A boost, B brake, bumpers roll |

## Test it

- `node tools/shoot.mjs`: screenshots at 1280×650 along the flight, saved to `./shots`
- `node tools/shoot.mjs --mobile`: the same on a 390×844 touch phone
- `node tools/shoot.mjs --nogl --reduced`: no WebGL, reduced motion
- `node tools/shoot.mjs --open bgm-mode --panel --flight --fps`: a flight card, the pilot log, free flight and the frame rate
- `npm test`: the atmosphere, light, star and city-light models (Node, no browser)
- `npm run test:render`: the rendered sky, stars, exposure and night lights (needs the site on :5190)

It drives headless Chrome or Edge (muted), prints console errors and frame rate, and exits non-zero if
the page throws. URL switches for testing: `?skip` enters at once and leaves the sound off; `?still`
removes camera easing; `?debug` exposes the world as `window.__flightlog` for `tools/probes/`.

## Online

It is live at https://adityakr33.github.io, served by GitHub Pages from the repository
AdityaKr33/AdityaKr33.github.io, whose root is this folder. Any static host works as well (Netlify,
Vercel). three.js and Lenis load from jsDelivr and the fonts from Google Fonts, so visitors need to be
online. The contact card shows the IISc email address; change `person.email` in `js/config.js` to hide it.

A shared link shows `assets/share.jpg`, the hero at 1200×630. Retake it after changing the hero:
`node tools/shoot.mjs --plain --url "http://localhost:5190/?skip&still" --w 1200 --h 630 --wait 20000 --out assets/share.jpg`

## How it is built

```
index.html            page shell, loader, HUD, dialogs
css/style.css         night palette (one accent that follows altitude: teal, cyan, blue, amber), layout, phone rules
js/main.js            boot, frame loop, scroll → route, clicks, keys, free-flight switch
js/config.js          all content
js/ui/                content rendering, loader, cursor, HUD, sections, flight card, pilot log, toasts
js/gl/                three.js world: atmosphere tables and the physical sky (sun, moon, stars,
                      Earth's night side with the lights of real cities, highways and villages),
                      route, terrain, clouds, plane, holograms, airfield,
                      post-processing, story camera, free flight
js/core/              atmosphere model (single + multiple scattering, tone curve), light state from
                      altitude (sun, moon, key light, exposure), star field, the cities around
                      Bengaluru (night-lights.js), maths + noise, storage,
                      audio (Web Audio), altitude
tests/                unit tests (npm test) and render tests with the probes in tools/probes/
tools/serve.mjs       static server        tools/shoot.mjs   screenshot and check harness
```

Every mesh is generated in code; there are no 3D model files.
