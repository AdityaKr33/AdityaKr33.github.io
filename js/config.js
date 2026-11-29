// Everything a visitor reads lives here. Edit this file to change the site's words, projects and links.
// Wrap a word in *asterisks* inside a statement to set it in gold italic.

export const config = {
  person: {
    name: 'Aditya Kumar',
    first: 'Aditya',
    last: 'Kumar',
    initials: 'AK',
    kicker: 'B.Tech Aerospace Engineering · IISc Bengaluru',
    batch: 'First batch · 2026–30',
    intro: 'I study how things fly, and I build software that people use every day.',
    email: 'adityakumar3@iisc.ac.in',
    github: 'https://github.com/AdityaKr33',
    location: { code: 'BLR', city: 'Bengaluru', lat: '13.02° N', lon: '77.57° E', timeZone: 'Asia/Kolkata', tzLabel: 'IST' },
  },

  about: {
    kicker: 'Climb · 01',
    statement: "I'm in the *first batch* of IISc's B.Tech in Aerospace. Aero is my *core*. Software is how I *build*.",
    // The four things this student does, pinned to parts of the plane as it climbs.
    callouts: [
      { id: '01', title: 'Core aero subjects', text: 'The Science of Flight, analysis and linear algebra, physics, chemistry.', anchor: 'nose' },
      { id: '02', title: 'Learning DSA', text: 'Data structures and algorithms in C++, theory first.', anchor: 'leftTip' },
      { id: '03', title: 'Solving problems', text: 'LeetCode, Codeforces and CSES, most days.', anchor: 'rightTip' },
      { id: '04', title: 'Building projects', text: 'Web, desktop and phone apps that real people use.', anchor: 'tail' },
    ],
  },

  work: {
    kicker: 'Waypoints',
    heading: "Things I've built",
  },

  projects: [
    {
      slug: 'bgm-mode',
      name: 'BGM Mode',
      pitch: 'Hear any Spotify song without its vocals, live.',
      summary: [
        'Log in with Spotify and play any song. BGM Mode first looks for the artist’s official instrumental and, if there is one, switches to it at the same point in the song. If there isn’t, a deep-learning source-separation model takes over and strips the vocals as the music plays.',
        'The model, MDX-Net from the Ultimate Vocal Remover project, listens in 6-second windows and runs on your own graphics card through WebGPU, about 1.4 seconds behind the player. In testing it cut the vocals to about 2% of their original level, against roughly 45% for classic signal-processing methods. No audio is uploaded or recorded, and it installs as a desktop app.',
      ],
      status: 'built',
      year: '2026',
      stack: ['JavaScript', 'Node.js', 'WebGPU', 'MDX-Net', 'Spotify', 'PWA'],
      numbers: ['~2% vocals left', '1.4 s behind live', '62 automated tests'],
      links: [],
      image: 'assets/shots/bgm-mode.jpg',
    },
    {
      slug: 'road-to-sem-5',
      name: 'Road to Sem 5',
      pitch: 'A study planner from Sem 1 to internship season.',
      summary: [
        'Log what you studied each day, time your sessions and see how a seven-phase plan from Sem 1 to placements is going. LeetCode, Codeforces and GitHub fill in what you did there on their own.',
        'One log stays in sync across a Windows and Mac app, an Android app and the web. It has grown a LeetCode coach that picks a few problems a day at your level, a live internship search, an AI-engineer roadmap, and a cockpit of aviation-themed tools.',
      ],
      status: 'v1.0.24 · shipped',
      year: '2026',
      stack: ['JavaScript', 'Node.js', 'Electron', 'Capacitor', 'Supabase', 'GitHub Actions'],
      numbers: ['24 releases', '217 automated tests', '3 platforms, one codebase'],
      links: [],
      image: 'assets/shots/road-to-sem-5.jpg',
    },
    {
      slug: 'sona',
      name: 'Sona',
      pitch: 'Live digital-gold prices, alerts and an honest forecast.',
      summary: [
        'Follows 24K digital gold the way apps like FamPay show it, matched to your app’s buy and sell prices. It tells you when gold reaches your limits or when selling turns a profit, and estimates where the price may go next, with its own track record.',
        'It runs around the clock in the cloud: a job checks the price every 30 seconds and sends alerts to Telegram and email.',
      ],
      status: 'running 24/7',
      year: '2026',
      stack: ['Node.js', 'Supabase', 'pg_cron', 'Telegram bot'],
      numbers: ['30 s price checks', '24/7 alerts', '2 alert channels'],
      links: [],
      // No screenshot yet (starting Sona locally would send real alerts), so a drawn poster stands in.
      // Drop a 16:10 image at assets/shots/sona.jpg and set this to that path.
      image: '',
    },
    {
      // Planned, not built yet: the copy says what it will do, and the picture is its roadmap
      // (from transvahan-tracker/ROADMAP.md). Swap in a screenshot once Stage 1 is live.
      slug: 'transvahan-tracker',
      name: 'Transvahan Tracker',
      pitch: 'Which campus e-rickshaw goes where, and when the next one reaches your stop.',
      summary: [
        'IISc’s free Transvahan e-rickshaws run five colour lines across about 50 stops, but riders can’t tell when the next one will come, and newcomers don’t know which colour goes where. This app is planned to answer both.',
        'It starts as a schedule app that needs no hardware or permission: every route on a campus map, the next arrivals at your stop from the timetable, an A-to-B planner, and offline use. Rider sightings come next, then live GPS from a phone in each vehicle once the institute agrees.',
      ],
      status: 'in planning',
      year: '2026',
      stack: ['JavaScript', 'Leaflet', 'OpenStreetMap', 'PWA', 'Firebase'],
      numbers: ['5 colour lines', '~50 stops', '4 stages'],
      links: [],
      image: 'assets/shots/transvahan-tracker.jpg',
    },
    {
      slug: 'seat-tracker',
      name: 'IISc Library Seat Tracker',
      pitch: 'A live map of free seats, floor by floor.',
      summary: [
        'Students lose time walking floor to floor looking for a seat. Here they check in by scanning a QR code on the table, take breaks, and can ask “Is this seat free?”. A live floor map shows what is open, and staff get a page of their own.',
        'QR stickers print straight from the app, and ESP32 sensors will confirm occupancy on a few pilot seats.',
      ],
      status: 'in progress',
      year: '2026',
      stack: ['Python', 'FastAPI', 'SQLite', 'QR codes', 'ESP32'],
      numbers: ['QR check-in', 'live floor map', 'printable stickers'],
      links: [],
      image: 'assets/shots/seat-tracker.jpg',
    },
  ],

  log: {
    kicker: 'Flight log',
    heading: 'Hours on the clock',
    stats: [
      { value: 5, pad: 2, label: 'projects built this year' },
      { value: 24, pad: 2, label: 'releases of Road to Sem 5' },
      { value: 279, pad: 3, label: 'automated tests in Road to Sem 5 and BGM Mode' },
      { value: 30, pad: 2, suffix: 's', label: 'between Sona’s gold checks, 24/7' },
    ],
    stack: ['C++', 'C', 'Python', 'JavaScript', 'Node.js', 'WebGPU', 'Electron', 'Capacitor', 'Supabase', 'FastAPI', 'SQL', 'Git', 'GitHub Actions', 'Three.js'],
    // From the résumé: shown as a pilot's licence with its ratings.
    licence: {
      title: 'Pilot licence',
      number: 'IISc · AE · 2030',
      holder: 'Aditya Kumar',
      school: 'B.Tech Aerospace Engineering, IISc Bengaluru · 2026–30',
      before: 'Ursuline Convent Sr. Sec. School, Greater Noida',
      ratings: [
        { label: 'JEE Advanced 2026', value: 'AIR 3310', note: 'Common rank list' },
        { label: 'JEE Main 2026', value: '99.75', unit: 'percentile', note: '100 percentile in Physics' },
        { label: 'CBSE Class XII', value: '97.8', unit: '%' },
        { label: 'CBSE Class X', value: '98.2', unit: '%' },
      ],
      languages: 'English · Hindi',
    },
  },

  contact: {
    kicker: '100 km · Kármán line',
    heading: "Let's build something that *flies*.",
    sub: 'Internships, projects, or a good problem to think about. My inbox is open.',
    pass: {
      from: 'BLR',
      fromName: 'IISc Bengaluru',
      to: 'YOU',
      toName: 'Your team',
      flight: 'AK 2030',
      seat: '1A',
      gate: 'Email',
      status: 'Open to internships',
    },
  },

  achievements: [
    { id: 'takeoff', title: 'Wheels up', text: 'Leave the runway.' },
    { id: 'clouds', title: 'Above the clouds', text: 'Climb through the cloud deck.' },
    { id: 'karman', title: 'Kármán line', text: 'Reach the edge of space.' },
    { id: 'explorer', title: 'Flight cards', text: 'Open every project.' },
    { id: 'freeflight', title: 'Hands on the stick', text: 'Start free flight.' },
    { id: 'rings', title: 'Ring master', text: 'Fly through every ring.' },
    { id: 'roll', title: 'Barrel roll', text: 'Roll all the way round (Q or E).' },
    { id: 'lowpass', title: 'Low pass', text: 'Skim the ground for three seconds.' },
    { id: 'crash', title: 'Lithobraking', text: 'Meet the ground. Hard.' },
    { id: 'konami', title: 'Up, up, down, down', text: 'You know the rest.' },
  ],
};
