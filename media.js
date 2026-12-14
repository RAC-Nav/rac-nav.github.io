const svg = (id) => '<svg aria-hidden="true"><use href="#i-' + id + '"/></svg>'
const film = document.querySelector('#film')
const posters = new IntersectionObserver(
  (entries) => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) continue
      target.poster = target.dataset.poster
      posters.unobserve(target)
    }
  },
  { rootMargin: '600px 0px' },
)
posters.observe(film)

// Every visible synchronized group plays (up to four, most visible first), so
// side-by-side players never wait for a click. Explicit pauses survive scrolling.
const active = new Map()
// Decode the first frame shortly before the camera panels enter the viewport.
const warmCameras = new IntersectionObserver(entries => {
  for (const {target,isIntersecting} of entries) {
    if (!isIntersecting) continue
    warmCameras.unobserve(target)
    active.get(target)?.prime()
  }
}, {rootMargin:'350px 0px'})
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)')
let focusPlayer
const observe = new IntersectionObserver(
  (entries) => {
    for (const { target, intersectionRatio } of entries) {
      const p = active.get(target)
      if (!p) continue
      p.visible = intersectionRatio >= 0.35
      p.ratio = intersectionRatio
      if (intersectionRatio > 0) p.prime()
    }
    manage()
  },
  { threshold: [0, 0.1, 0.35, 0.5, 0.7, 0.9, 1], rootMargin: '0px 0px 0px 0px' },
)
let previewActive = false
export function galleryPlaying(on) {
  previewActive = on
  manage()
}
function manage() {
  const dialog = document.querySelector('dialog[open]')
  const available = [...active]
    .filter(([el, p]) => p.visible && (dialog ? dialog.contains(el) : !el.closest('dialog')))
    .map(([, p]) => p)
  if (!available.includes(focusPlayer)) focusPlayer = null
  const order = available.sort((a, b) => b.ratio - a.ratio)
  const playing = new Set(focusPlayer ? [focusPlayer, ...order.filter((p) => p !== focusPlayer)].slice(0, 4) : order.slice(0, 4))
  for (const p of active.values())
    p.run(playing.has(p) && !p.paused && !document.hidden && film.paused && !previewActive)
}
document.addEventListener('visibilitychange', manage)
for (const event of ['play', 'pause']) film.addEventListener(event, manage)
new MutationObserver(manage).observe(document.querySelector('dialog'), {
  attributes: true,
  attributeFilter: ['open'],
})
// Fit the actual controls, labels and plots as well as the camera grid.
// A single aspect ratio cannot account for the fixed-height telemetry.
function fitFullscreen() {
  const el = document.fullscreenElement
  if (!el?.classList.contains('theater')) return
  const views = el.querySelector('.views')
  const css = getComputedStyle(el)
  const space =
    el.clientHeight -
    parseFloat(css.paddingTop) -
    parseFloat(css.paddingBottom) -
    el.querySelector('.stage').offsetHeight -
    el.querySelector('.timeline').offsetHeight -
    (el.querySelector('.decisionKey')?.offsetHeight || 0) -
    2
  views.style.width = '100%'
  if (views.offsetHeight <= space) return
  let low = 0,
    high = views.offsetWidth
  while (high - low > 1) {
    const w = Math.floor((low + high) / 2)
    views.style.width = w + 'px'
    if (views.offsetHeight > space) high = w
    else low = w
  }
  views.style.width = Math.max(low, Math.min(260, el.clientWidth - 32)) + 'px'
}
document.addEventListener('fullscreenchange', () => {
  for (const grid of document.querySelectorAll('.theater:not(:fullscreen) .views[style]'))
    grid.style.removeProperty('width')
  fitFullscreen()
})
window.addEventListener('resize', fitFullscreen)

export function camera(kind, label, src, poster = '', tone = '') {
  const lead = kind === 'tpv'
  return (
    '<div class="cam ' +
    kind +
    '"><video muted playsinline preload="none" aria-label="' +
    (lead ? label + ' third-person view' : 'Robot camera') +
    '" data-poster="' +
    poster +
    '" data-src="' +
    src +
    '"></video>' +
    (lead
      ? '<span class="tag"><i style="--dot:' +
        (tone || '#8a99a3') +
        '"></i>' +
        label +
        '</span><span class="clock"></span><span class="flag"></span>'
      : '<span class="chip">Ego</span>') +
    '<span class="badge"></span></div>'
  )
}

/**
 * One simulation clock drives each synchronized group.
 * Returns {jump, pause, play, ticks}.
 */
export function player(el, markup, length, update, offset = 0, onEnd = null) {
  const old = active.get(el)
  old?.run(false)
  if (old)
    el.querySelectorAll('video').forEach((v) => {
      posters.unobserve(v)
      v.removeAttribute('src')
      v.load()
    })
  observe.unobserve(el)
  warmCameras.unobserve(el)
  if (focusPlayer === old) focusPlayer = null
  el.innerHTML =
    markup +
    '<div class="timeline"><button class="toggle"></button><span class="time"></span><div class="track"><input type="range" value="0" min="0" max="' +
    length +
    '" step="0.05" aria-label="Playback position"><div class="ticks"></div></div><button class="rate" aria-label="Playback speed">1×</button><button class="full" aria-label="Fullscreen">' +
    svg('full') +
    '</button></div>'
  for (const box of el.querySelectorAll('.vs')) {
    const tpv = box.querySelector('.tpv')
    const still = !!tpv.querySelector('img')
    if (!still && !box.classList.contains('egoLead')) continue
    // Keep the street visible in the late snow window. A static fallback is
    // always the inset so the running clock only appears on moving footage.
    const ego = box.querySelector('.ego')
    const chip = ego.querySelector('.chip')
    chip.textContent = still ? 'TPV · Still' : 'TPV'
    tpv.append(chip)
    for (const badge of tpv.querySelectorAll('.tag,.clock,.flag')) ego.append(badge)
    box.prepend(ego)
  }
  const all = [...el.querySelectorAll('video')]
  for (const v of all) if (v.dataset.poster) posters.observe(v)
  const main = all[0]
  const $ = (s) => el.querySelector(s)
  const seek = $('input')
  const track = $('.track')
  let playing = false,
    initialized = false,
    raf = 0,
    rate = old?.rate || 1,
    scrubbing = false,
    generation = 0
  function draw(value) {
    if (!scrubbing) seek.value = value
    $('.time').textContent = (offset + value).toFixed(1) + ' s'
    update(value, el)
    track.style.setProperty('--progress', (100 * value) / length + '%')
  }
  function load() {
    if (initialized) return
    initialized = true
    for (const v of all) {
      v.muted = true
      v.preload = 'auto'
      v.addEventListener(
        'loadeddata',
        () => {
          posters.unobserve(v)
          v.removeAttribute('poster')
        },
        { once: true },
      )
      v.src = v.dataset.src
      v.playbackRate = rate
      v.addEventListener('error', () => {
        v.parentElement.querySelector('.badge').textContent = 'Video unavailable'
      })
    }
  }
  function step() {
    if (!playing) return
    if (!scrubbing) {
      const t = main.currentTime
      for (const v of all.slice(1))
        if (v.readyState > 1 && !v.seeking && Math.abs(v.currentTime - t) > 0.09) v.currentTime = t
      draw(t)
    }
    raf = requestAnimationFrame(step)
  }
  function jump(t) {
    load()
    all.forEach((v) => (v.currentTime = t))
    draw(t)
  }
  function icon() {
    $('.toggle').innerHTML = svg(playing ? 'pause' : 'play')
    $('.toggle').setAttribute('aria-label', playing ? 'Pause' : 'Play')
  }
  function start() {
    load()
    if (main.ended) jump(0)
    const ticket = ++generation
    // Wait for every angle before starting or resuming after a seek.
    const ready = (v) =>
      v.readyState >= 2 || v.error
        ? Promise.resolve()
        : new Promise((resolve) => {
            v.addEventListener('canplay', resolve, { once: true })
            v.addEventListener('error', resolve, { once: true })
          })
    Promise.all(all.map(ready))
      .then(() => {
        if (!playing || ticket !== generation || active.get(el) !== state) return
        return Promise.all(all.map((v) => v.play()))
      })
      .catch((e) => {
        if (e.name !== 'AbortError' && active.get(el) === state) {
          state.paused = true
          state.run(false)
        }
      })
  }
  const state = {
    get rate() {
      return rate
    },
    paused: old?.paused ?? reduceMotion.matches,
    prime: load,
    visible: false,
    ratio: 0,
    run(on) {
      if (playing === on) return
      playing = on
      cancelAnimationFrame(raf)
      if (on) {
        start()
        step()
      } else {
        generation++
        all.forEach((v) => v.pause())
      }
      icon()
    },
  }
  main.onended = () => {
    if (!playing) return
    // Hold the goal or STOP frame briefly before looping or continuing a tour.
    const ticket = generation
    draw(length)
    setTimeout(() => {
      if (!playing || ticket !== generation || !main.ended || active.get(el) !== state) return
      if (onEnd && onEnd()) return
      jump(0)
      start()
    }, 900)
  }
  function toggle() {
    state.paused = playing
    state.visible = true
    focusPlayer = state
    film.pause()
    manage()
  }
  $('.toggle').onclick = toggle
  all.forEach((v) => (v.onclick = toggle))
  seek.oninput = () => {
    scrubbing = true
    generation++
    all.forEach((v) => v.pause())
    jump(+seek.value)
  }
  seek.onchange = () => {
    scrubbing = false
    if (playing) start()
  }
  $('.rate').textContent = rate + '×'
  $('.rate').onclick = (e) => {
    rate = rate === 1 ? 2 : rate === 2 ? 0.5 : 1
    all.forEach((v) => (v.playbackRate = rate))
    e.currentTarget.textContent = rate + '×'
  }
  $('.full').onclick = () => (document.fullscreenElement ? document.exitFullscreen() : el.requestFullscreen?.())
  if (!el.requestFullscreen) $('.full').hidden = true
  draw(0)
  icon()
  active.set(el, state)
  if (old && !reduceMotion.matches)
    el.querySelector('.views')?.animate(
      [
        { opacity: 0.35, transform: 'translateY(6px)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 420, easing: 'cubic-bezier(.22,.7,.18,1)' },
    )
  observe.observe(el)
  if (el.closest('#harness') && !navigator.connection?.saveData) warmCameras.observe(el)
  return {
    jump,
    pause() {
      state.paused = true
      state.run(false)
    },
    play() {
      state.paused = false
      focusPlayer = state
      manage()
    },
    ticks(list) {
      // A replaced player may still have outstanding map requests.
      if (active.get(el) !== state) return
      const ticks = $('.ticks')
      for (const [t, kind, title] of list) {
        const btn = document.createElement('button')
        btn.type = 'button'
        btn.className = 'eventTick ' + kind
        btn.style.left = (100 * t) / length + '%'
        btn.setAttribute('aria-label', title)
        btn.dataset.title = title
        btn.onclick = () => {
          state.paused = true
          state.run(false)
          jump(t)
        }
        ticks.append(btn)
      }
    },
  }
}

// Camera poses and compliance masks share the top-down frame of the paper figures.
// One recorded route can supply several time windows.
const routes = new Map()
export const routeNames = {
  reach: 'flux',
  avoid: 'flux',
  comply: 'flux',
  paved: 'paved',
  trail: 'island',
  stop: 'island',
  sync1: 'sync',
  sync2: 'sync',
  rac1: 'rac',
  rac2: 'rac',
  russian_24: 'async',
  russian_55: 'async',
}
export function mapData(id) {
  if (!routes.has(id))
    routes.set(
      id,
      fetch('assets/bev/' + id + '.json').then((r) => r.json()),
    )
  return routes.get(id)
}
const stopAt = { island: 105.49 }
const goalAt = { flux: 102.39, paved: 105.5 }
// Top-down contact geometry for the 4–14 s scoring example. World +X is up,
// +Y is right. The robot stays at the origin while its heading changes.
function contactInset(ctx, [yaw, ...people], dot) {
  const x = 320, y = 210, scale = 1.27
  const nearest = Math.min(...people.map(([dx, dy]) => Math.hypot(dx, dy)))
  ctx.save()
  ctx.fillStyle = '#eaf0f5'
  ctx.fillRect(0, 0, 640, 360)
  for (let i = -3; i <= 3; i++) {
    ctx.fillStyle = '#d5e0e8'
    ctx.fillRect(x + i * 100 * scale, 0, 1.5, 360)
    ctx.fillRect(0, y + i * 100 * scale, 640, 1.5)
  }
  ctx.setLineDash([6, 7])
  dot(x, y, 75 * scale, '#c4d7e554', '#6d8598', 3)
  ctx.setLineDash([])
  dot(x, y, 45 * scale, '#2866a326', '#215e99', 4)
  for (const [dx, dy] of people) {
    const at = Math.hypot(dx, dy) <= 75
    const color = at ? '#c9492c' : '#ba7515'
    const px = x + dy * scale, py = y - dx * scale
    dot(px, py, 30 * scale, color + '4a', color, 4)
    dot(px, py, 9, color, 'white', 3)
  }
  dot(x, y, 23, '#145593')
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(yaw * Math.PI / 180)
  ctx.fillStyle = 'white'
  ctx.beginPath()
  ctx.moveTo(0, -15)
  ctx.lineTo(11, 10)
  ctx.lineTo(0, 6)
  ctx.lineTo(-11, 10)
  ctx.fill()
  ctx.restore()
  ctx.fillStyle = nearest <= 75 ? '#b74026' : '#163958'
  ctx.font = 'bold 39px sans-serif'
  ctx.lineWidth = 8
  ctx.strokeStyle = '#eaf0f5'
  const label = (nearest / 100).toFixed(2) + ' m'
  ctx.strokeText(label, 18, 46)
  ctx.fillText(label, 18, 46)
  ctx.restore()
}

function routeLayer(canvas, name, showEvent) {
  const ctx = canvas.getContext('2d')
  let lastTime = 0,
    data,
    sample = -1
  const avoid = canvas.closest('.vs').dataset.window === 'avoid'
  const proximity = avoid ? fetch('assets/data/proximity.json').then((r) => r.json()).catch(() => null) : null
  Promise.all([mapData(name), proximity])
    .then(([d, samples]) => {
      if (samples) canvas.setAttribute('aria-label', 'Scoring radii and distance to nearest pedestrian')
      data = { ...d, samples }
      render(lastTime)
    })
    .catch(() => {})
  function dot(x, y, r, fill, outline = '#fff', width = 5) {
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fillStyle = fill
    ctx.fill()
    ctx.lineWidth = width
    ctx.strokeStyle = outline
    ctx.stroke()
  }
  function draw(t) {
    lastTime = t
    if (!data) return
    const { track, contacts, goal } = data
    const n = Math.max(0, Math.min(track.length - 1, Math.floor(t * 10 + 1e-5)))
    if (sample === n) return
    sample = n
    if (data.samples) {
      const i = Math.max(0, Math.min(n - 40, data.samples.length - 1))
      return contactInset(ctx, data.samples[i], dot)
    }
    ctx.clearRect(0, 0, 640, 360)
    ctx.lineJoin = ctx.lineCap = 'round'
    function line(start, end, color, width) {
      ctx.beginPath()
      ctx.moveTo(track[start][0], track[start][1])
      for (let i = start + 1; i <= end; i++) ctx.lineTo(track[i][0], track[i][1])
      ctx.strokeStyle = color
      ctx.lineWidth = width
      ctx.stroke()
    }
    line(0, n, '#fffffff2', 16)
    let from = 0
    for (let i = 1; i <= n; i++) {
      const c = track[i][3]
      if (i === n || track[i + 1][3] !== c) {
        line(from, i, c === 1 ? '#1d8a72' : '#c4532f', 9)
        from = i
      }
    }
    const [x, y, angle] = track[n]
    dot(track[0][0], track[0][1], 15, 'white', '#1d8a72', 7)
    const [gx, gy] = goal
    ctx.beginPath()
    for (let i = 0; i < 10; i++) {
      const a = (i * Math.PI) / 5 - Math.PI / 2,
        r = i % 2 ? 10 : 24
      ctx.lineTo(gx + r * Math.cos(a), gy + r * Math.sin(a))
    }
    ctx.closePath()
    ctx.lineWidth = 5
    ctx.strokeStyle = '#182739'
    ctx.fillStyle = '#fff'
    ctx.fill()
    ctx.stroke()
    for (const when of contacts) {
      if (when > t + 0.0001) break
      const p = track[Math.round(when * 10)]
      dot(p[0], p[1], 12, '#c9492c')
    }
    if (stopAt[name] && t >= stopAt[name]) {
      ctx.fillStyle = '#c9492c'
      ctx.strokeStyle = 'white'
      ctx.lineWidth = 5
      ctx.fillRect(x - 14, y - 14, 28, 28)
      ctx.strokeRect(x - 14, y - 14, 28, 28)
    } else {
      if (contacts.some((s) => t >= s && t < s + 0.8)) dot(x, y, 31, 'transparent', '#c9492c', 7)
      dot(x, y, 21, '#16273a')
      ctx.save()
      ctx.translate(x, y)
      ctx.rotate((angle * Math.PI) / 180)
      ctx.beginPath()
      ctx.moveTo(14, 0)
      ctx.lineTo(-10, -10)
      ctx.lineTo(-5, 0)
      ctx.lineTo(-10, 10)
      ctx.fillStyle = 'white'
      ctx.fill()
      ctx.restore()
    }
  }
  function eventAt(t) {
    if (!data) return ['', '']
    if (data.contacts.some((s) => t >= s && t < s + 0.8)) return ['Contact', '']
    if (stopAt[name] && t >= stopAt[name]) return ['Early STOP', '']
    if (goalAt[name] && t >= goalAt[name]) return ['Goal reached', 'good']
    if (name === 'gym_guard' && t >= 26.1 && t < 26.9) return ['RESELECT', 'good']
    if (name === 'flux' && t >= 83 && t < 94.7) return ['On lawn', 'warn']
    return ['', '']
  }
  function render(t) {
    draw(t)
    showEvent(...eventAt(t))
  }
  return render
}

/** item: [id, label, t0, poster, tone] */
export function views(clips, [id, label, , poster, tone], layout = '') {
  const route = routeNames[id] || id
  const clip = clips[id] || {}
  const fallback = clip.Poster || (poster
    ? 'assets/cases/' + poster + '.webp'
    : id.startsWith('russian_')
      ? 'assets/scenes/RussianWinterTownDemo01.webp'
      : 'assets/media/' + id + '-tpv.webp')
  const tpv = clip.TPV
    ? camera('tpv', label, clip.TPV, fallback, tone)
    : '<div class="cam tpv"><img loading="lazy" src="' +
      fallback +
      '" alt=""><span class="tag"><i style="--dot:' +
      (tone || '#8a99a3') +
      '"></i>' +
      label +
      '</span><span class="clock"></span><span class="flag"></span><span class="badge"></span></div>'
  const egoSrc = clip.Ego || 'assets/media/' + id + '-ego.mp4'
  const egoPoster = clip.Ego && !/^(rac|sync)[12]$/.test(id) ? '' : 'assets/media/' + id + '-ego.webp'
  const ego = camera('ego', 'Ego', egoSrc, egoPoster)
  const bev =
    '<div class="cam bev"><img loading="lazy" alt="" src="assets/bev/' +
    route +
    '.png"><canvas width="640" height="360" aria-label="Bird’s-eye view: recorded path, heading and goal"></canvas><span class="chip">BEV</span></div>'
  return (
    '<div class="vs ' + layout + '" data-window="' + id + '" data-route="' + route + '">' + tpv + ego + bev + '</div>'
  )
}
export function attach(panel, items) {
  const layers = [...panel.querySelectorAll('.vs')].map((box, i) => {
    const stamp = box.querySelector('.clock')
    const flag = box.querySelector('.flag')
    const route = routeLayer(box.querySelector('canvas'), box.dataset.route, (event, kind) => {
      if (flag.dataset.e === event) return
      flag.dataset.e = event
      if (event) flag.textContent = event
      flag.className = 'flag' + (event ? ' show ' + kind : '')
    })
    return (time) => {
      const t = items[i][2] + time
      route(t)
      stamp.textContent = 't = ' + t.toFixed(1) + ' s'
    }
  })
  let sample = -1
  return (time) => {
    const step = Math.floor(time * 20 + 1e-5)
    if (sample === step) return
    sample = step
    layers.forEach((fn) => fn(time))
  }
}
function lazy(panel, items) {
  let update
  return (t) => {
    update ??= attach(panel, items)
    update(t)
  }
}
async function eventTicks(control, items, length) {
  const list = []
  for (const [id, label, t0] of items) {
    const name = routeNames[id] || id
    const prefix = items.length > 1 ? label + ' · ' : ''
    try {
      const d = await mapData(name)
      for (const c of d.contacts) list.push([c - t0, '', prefix + 'Contact · ' + c.toFixed(1) + ' s'])
    } catch {}
    if (goalAt[name]) list.push([goalAt[name] - t0, 'goal', prefix + 'Goal · ' + goalAt[name].toFixed(1) + ' s'])
    if (stopAt[name]) list.push([stopAt[name] - t0, 'stop', prefix + 'STOP · ' + stopAt[name].toFixed(1) + ' s'])
  }
  const moments = new Map()
  for (const item of list) {
    const [t, kind, title] = item
    if (t < 0 || t > length) continue
    const key = t.toFixed(2)
    if (moments.has(key)) moments.get(key)[2] += ' / ' + title
    else moments.set(key, [t, kind, title])
  }
  control.ticks(moments.values())
}

export function stage(title, meta = '', extra = '') {
  return (
    '<div class="stage"><strong>' +
    title +
    '</strong>' +
    (meta ? '<span class="meta">' + meta + '</span>' : '') +
    '<span class="grow"></span>' +
    extra +
    '</div>'
  )
}

export function comparison(panel, clips, items, length, { head = '', layout = '', onEnd = null, update } = {}) {
  const cls = items.length === 3 ? 'three' : items.length === 2 ? 'two' : 'one'
  const lay = layout || (items.length === 3 ? 'stack' : '')
  const markup = head + '<div class="views ' + cls + '">' + items.map((it) => views(clips, it, lay)).join('') + '</div>'
  const draw = lazy(panel, items)
  const control = player(
    panel,
    markup,
    length,
    (t, el) => {
      draw(t)
      update?.(t, el)
    },
    items.length === 1 ? items[0][2] : 0,
    onEnd,
  )
  eventTicks(control, items, length)
  return control
}

/** Real-time clock comparison with speed and thinking strips under each view. */
export function clockRace(el, index, clock, clips) {
  const asyncId = index ? 'russian_55' : 'russian_24'
  const start = index ? 55 : 24,
    duration = index ? 12 : 14
  const items = [['sync' + (index + 1), 'Blocking Sync', start, '', '#c9492c']]
  if (clips[asyncId]?.TPV && clips[asyncId]?.Ego) items.push([asyncId, 'Async', start, '', '#e39b4a'])
  items.push(['rac' + (index + 1), 'RAC-Harness', start, '', '#1d8a72'])
  const egoFirst = index && (!items.every(([id]) => clips[id]?.TPV) ||
    items.some(([id]) => clips[id]?.preferEgo))
  const body = items
    .map(
      (item) =>
        '<div class="col">' +
        views(clips, item, egoFirst ? 'stack egoLead' : 'stack') +
        '<div class="under"><span></span><span></span></div><div class="telemetry"><canvas width="720" height="92"></canvas></div></div>',
    )
    .join('')
  const draw = lazy(el, items)
  let meters
  const legend = '<span class="legendDark"><i style="--c:#8a77a8"></i>Waiting for the LLM</span>'
  const control = player(
    el,
    stage('Russian Winter Town', 'PointGoal · Moderate · GPT-6.2 Astra' + (egoFirst ? ' · Ego view' : ''), legend) +
      '<div class="views ' +
      (items.length === 3 ? 'three' : 'two') +
      '">' +
      body +
      '</div>',
    duration,
    (time) => {
      draw(time)
      meters ??= [...el.querySelectorAll('.col')].map((box, i) => {
        const id = routeNames[items[i][0]]
        const records = clock[id]
        const [stateEl, speedEl] = box.querySelectorAll('.under span')
        const c = box.querySelector('.telemetry canvas').getContext('2d')
        const show = hud(box.querySelector('.cam.tpv'), id === 'rac')
        const layer = document.createElement('canvas')
        layer.width = 720
        layer.height = 92
        const plot = layer.getContext('2d')
        const dx = 720 / (duration * 10)
        for (let j = 0; j <= duration * 10; j++) {
          const [, , pending] = records[start * 10 - 1 + j]
          if (pending) {
            plot.fillStyle = 'rgba(138,119,168,.38)'
            plot.fillRect(Math.floor(j * dx), 0, Math.ceil((j + 1) * dx) - Math.floor(j * dx), 92)
          }
        }
        plot.beginPath()
        for (let j = 0; j <= duration * 10; j++) {
          const [, v] = records[start * 10 - 1 + j]
          plot.lineTo(j * dx, 84 - Math.min(74, v * 66))
        }
        plot.lineWidth = 3
        plot.strokeStyle = id === 'rac' ? '#6fdcb8' : id === 'async' ? '#ffb66b' : '#ff8f73'
        plot.stroke()
        return (time) => {
          const at = Math.min(records.length - 1, Math.round((start + time) * 10) - 1)
          const [, speed, thinking, guard] = records[at]
          const action = speed ? 'Moving' : 'Stopped'
          const label = (g, v, k) => g || (v ? 'MOVE' : k ? 'WAIT' : 'STOP')
          show(label(guard, speed, thinking), {
            thinking: !!thinking,
            history: Array.from({ length: 20 }, (_, j) => {
              const r = records[at - 19 + j]
              return r ? label(r[3], r[1], r[2]) : ''
            }),
          })
          stateEl.textContent = action + (thinking ? ' · LLM thinking' : '')
          speedEl.textContent = speed.toFixed(2) + ' m/s'
          c.clearRect(0, 0, 720, 92)
          c.drawImage(layer, 0, 0)
          c.fillStyle = 'white'
          c.fillRect((time / duration) * 720 - 1, 0, 3, 92)
        }
      })
      meters.forEach((u) => u(time))
    },
    start,
  )
  eventTicks(control, items, duration)
  return control
}


// Guard and clock state overlay for a third-person view. States come from the
// recorded control log; MONITOR is a tick without intervention.
const HUD = {
  MONITOR: ['#5cf2c0', 'Guard monitoring'],
  RESELECT: ['#5cf2c0', 'Switched to a clear proposal'],
  DWA: ['#7fc4ff', 'Dynamic window arc'],
  HOLD: ['#c8a2ff', 'Braking until a path opens'],
  WAIT: ['#b9a6ff', 'Robot stopped for the LLM'],
  MOVE: ['#ffffff', 'Following waypoints'],
  STOP: ['#ffffff', 'Robot stopped'],
  PASS: ['#5cf2c0', 'Preferred proposal accepted'],
  OFF: ['#ff8f73', 'No guard'],
}
export function hud(cam, withHistory = true) {
  const el = document.createElement('div')
  el.className = 'hud2'
  el.innerHTML =
    '<span class="radar"><i></i></span><div><b></b><small></small></div>' +
    (withHistory ? '<span class="hist">' + '<i></i>'.repeat(20) + '</span>' : '') +
    '<em class="thinkingLabel">LLM thinking</em>'
  cam.append(el)
  const word = el.querySelector('b'),
    note = el.querySelector('small'),
    cells = [...el.querySelectorAll('.hist i')]
  let last = ''
  return (state, { thinking = false, history = [] } = {}) => {
    if (state !== last) {
      last = state
      const [c, n] = HUD[state] || HUD.MOVE
      el.style.setProperty('--c', c)
      word.textContent = state
      note.textContent = n
      el.dataset.state = state
      if (state === 'RESELECT' || state === 'DWA' || state === 'HOLD') {
        el.classList.remove('flash')
        void el.offsetWidth
        el.classList.add('flash')
      }
    }
    el.classList.toggle('thinking', thinking)
    cells.forEach((cell, i) => {
      const k = history[i]
      cell.style.background = k ? (HUD[k] || HUD.MOVE)[0] : ''
      cell.style.opacity = k && k !== 'MONITOR' && k !== 'MOVE' ? 1 : k ? 0.28 : 0.1
    })
  }
}

export function canStream(clips, ids) {
  return ids.every((id) => clips[id]?.TPV && clips[id]?.Ego)
}

export function retire(el) {
  if (!el) return
  active.get(el)?.run(false)
  if (focusPlayer === active.get(el)) focusPlayer = null
  observe.unobserve(el)
  warmCameras.unobserve(el)
  el.querySelectorAll('video').forEach((v) => {
    posters.unobserve(v)
    v.removeAttribute('src')
    v.load()
  })
  active.delete(el)
}
