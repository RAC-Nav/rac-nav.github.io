import { filmstrip, previewReplays, scenePlayer, transferPlayer } from './assets/gallery.js'
import { atlas, crowdField, activities, footprint, sceneStats } from './assets/atlas.js'
import { comparison, clockRace, player, canStream, retire, stage, previewSource } from './media.js'
import { leaderboard, modelMark } from './board.js'

const $ = (s, el = document) => el.querySelector(s)
const $$ = (s, el = document) => [...el.querySelectorAll(s)]
const icon = (id) => '<svg aria-hidden="true"><use href="#i-' + id + '"/></svg>'
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
const local = ['127.0.0.1', 'localhost'].includes(location.hostname)

// Release links. Empty entries stay hidden on the public site.
const release = { paper: 'assets/RAC-Nav.pdf', code: '', dataset: '' }
for (const a of $$('[data-release]')) {
  const url = release[a.dataset.release]
  if (url) {
    a.href = url
    a.target = '_blank'
    a.rel = 'noopener'
    a.hidden = false
  } else a.hidden = true
}

/** Segmented buttons. Returns activate(i). */
function tabs(el, labels, select, init = 0) {
  el.innerHTML = labels.map((name, i) => '<button data-i="' + i + '">' + name + '</button>').join('')
  const buttons = $$('button', el)
  function activate(i, quiet) {
    buttons.forEach((b, j) => b.setAttribute('aria-pressed', i === j))
    if (!quiet) select(i)
  }
  buttons.forEach((b, i) => (b.onclick = () => activate(i)))
  activate(init)
  return activate
}

// Dialog
const dlg = $('#viewer')
function show(markup) {
  $('#inside').innerHTML = markup
  dlg.showModal()
  dlg.scrollTop = 0
}
$('#close').onclick = () => dlg.close()
dlg.onclick = (e) => e.target === dlg && dlg.close()
dlg.onclose = () => {
  retire($('#inside .theater'))
  $('#inside').replaceChildren()
}

// Header -------------------------------------------------------------------
const bar = $('#bar')
const links = $$('#links a')
const targets = links.map((a) => $(a.hash))
const darks = [$('#realworld'), $('#cite')]
$('#menu').onclick = () => {
  const open = $('#links').classList.toggle('open')
  $('#menu').setAttribute('aria-expanded', open)
  $('#menu').setAttribute('aria-label', open ? 'Close menu' : 'Open menu')
  frame()
}
function closeMenu() {
  if ($('#links').classList.contains('open')) $('#menu').click()
}
$('#links').onclick = closeMenu
document.addEventListener('click', (e) => {
  if (!e.target.closest('#menu, #links')) closeMenu()
})
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && $('#links').classList.contains('open')) {
    closeMenu()
    $('#menu').focus()
  }
})
matchMedia('(max-width: 1080px)').addEventListener('change', closeMenu)
let queued = false, updateStage
function frame() {
  queued = false
  const y = scrollY
  const doc = document.documentElement.scrollHeight - innerHeight
  $('#progress').style.transform = 'scaleX(' + (doc > 0 ? y / doc : 0) + ')'
  const inHero = $('#benchmark').getBoundingClientRect().top > bar.offsetHeight
  const onDark = darks.some((el) => {
    const r = el.getBoundingClientRect()
    return r.top < 64 && r.bottom > 64
  })
  const menu = $('#links').classList.contains('open')
  const n = targets.findLastIndex((el) => el.getBoundingClientRect().top < innerHeight * 0.4)
  if (n !== active) {
    active = n
    links.forEach((el, i) => el.classList.toggle('on', n === i))
    ink()
  }
  // The robot film grows to full size as its section rises.
  const film = $('#realworld').getBoundingClientRect()
  const enter = reduce ? 1 : Math.min(1, Math.max(0, (innerHeight - film.top) / (innerHeight * 0.75)))
  if (enter !== lastEnter) $('#realworld').style.setProperty('--enter', (lastEnter = enter).toFixed(3))
  bar.classList.toggle('onDark', !menu && !inHero && onDark)
  bar.classList.toggle('solid', (!inHero && !onDark) || menu)
  updateStage?.()
}
let active = -2, lastEnter = -1
const inkBar = document.createElement('i')
inkBar.className = 'ink'
$('#links').append(inkBar)
function ink() {
  const a = links[active]
  inkBar.style.opacity = a ? 1 : 0
  if (a) inkBar.style.transform = `translateX(${a.offsetLeft}px) scaleX(${a.offsetWidth / 100})`
}
addEventListener('resize', ink)
document.fonts?.ready.then(ink)
// In-page links glide instead of jumping.
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href^="#"]')
  if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey) return
  const target = a.hash === '#top' ? document.body : document.getElementById(a.hash.slice(1))
  if (!target) return
  e.preventDefault()
  if (a.hash === '#top') scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' })
  else target.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' })
  history.replaceState(null, '', a.hash)
})
addEventListener('scroll', () => queued || ((queued = true), requestAnimationFrame(frame)), { passive: true })
addEventListener('resize', frame)
frame()

// Hero ---------------------------------------------------------------------
// A pinned camera moves over the nested reels: the Tokyo replay fills the
// screen, widens to the four centre scenes and settles on all 32. The four
// tiles share crop and timing across reels, so each swap is a crossfade of
// the same pixels. The next section then rises over the pinned stage.
function hero() {
  const root = $('#top')
  const pin = $('.heroPin', root)
  const field = $('.sceneField', root)
  const [wall, four, lead] = $$('video', field)
  // Videos are shown directly. Copying three HD streams through a canvas on
  // every frame dropped frames and could paint an empty frame after a seek.
  // Instead each reel only starts, and so only seeks, while it is hidden
  // under another layer, and the wall always sits underneath.
  const mask = document.createElement('i')
  mask.className = 'fourMask'
  four.after(mask)
  const grid = $('svg', field)
  const outerLines = grid.lastElementChild
  const shade = $('.heroShade', root)
  const ambient = $('.heroAmbient', root)
  const text = $('.heroText', root)
  const facts = $('.heroFacts', root)
  const tags = $$('.tileTags span', root)
  const cue = $('.scrollCue', root)
  const toggle = $('#heroMotion')
  const W = 1536, H = 1152
  // Field rectangles [x, y, w, h]: the Tokyo replay (16:9 around its 4:3
  // tile), the centre four and the full wall.
  const keys = [[469.333, 384, 341.333, 192], [512, 384, 512, 384], [0, 0, W, H]]
  const tiles = [[512, 384], [768, 384], [512, 576], [768, 576]]
  const clamp = (v) => Math.min(1, Math.max(0, v))
  const smooth = (v) => ((v = clamp(v)), v * v * (3 - 2 * v))
  const still = reduce
  let paused = reduce || !!navigator.connection?.saveData
  let z = 0, goal = 0, raf, last, visible = true
  let vw, vh, nav, pinLength, overlap, frames, cover = 0
  // Scroll to zoom. Dwells hold each level; the wall stays uncovered until
  // the last dwell ends.
  const stops = [[0, 0], [.05, 0], [.52, 1], [.64, 1], [1.16, 2]]
  function zoomAt(y) {
    const t = y / vh
    for (let i = 1; i < stops.length; i++) {
      const [t0, z0] = stops[i - 1], [t1, z1] = stops[i]
      if (t < t1) return z0 + (z1 - z0) * smooth((t - t0) / (t1 - t0))
    }
    return 2
  }
  function fit(rect, box, k) {
    const cover = Math.max(box[2] / rect[2], box[3] / rect[3])
    const contain = Math.min(box[2] / rect[2], box[3] / rect[3])
    return Math.min(cover, contain * k)
  }
  function measure() {
    vw = innerWidth
    vh = innerHeight
    nav = bar.offsetHeight
    const phone = vw <= 700
    pinLength = (still ? 0 : 1.92) * vh
    overlap = still ? 0 : Math.round(.5 * vh)
    root.style.setProperty('--pin', pinLength + 'px')
    document.documentElement.style.setProperty('--overlap', overlap + 'px')
    // The card leaves room for the facts below it.
    // The card and the facts below it are centred as one group.
    facts.style.top = 'auto'
    const gap = phone ? 22 : 30, factsH = facts.offsetHeight, edge = phone ? 18 : 26
    const box = [phone ? 14 : 48, nav + edge, vw - (phone ? 28 : 96), vh - nav - factsH - gap - 2 * edge]
    const cardH = H * fit(keys[2], box, 1)
    const top = Math.max(nav + edge, (vh - cardH - gap - factsH) / 2)
    facts.style.top = top + cardH + gap + 'px'
    const view = [0, 0, vw, vh]
    // Leave the bottom of portrait screens for the publication details.
    const portrait = phone && vw < vh
    const leadH = portrait ? Math.min(vh * .74, Math.max(vw * 9 / 16, text.parentElement.offsetTop * 1.08)) : vh
    pin.style.setProperty('--lead-edge', leadH + 'px')
    const leadView = [0, 0, vw, leadH]
    frames = keys.map((rect, i) => {
      const s = i === 2 ? fit(rect, box, 1) : i === 1 ? fit(rect, view, vw < vh ? 1.26 : 1.4) : fit(rect, leadView, 99)
      const anchor = i === 2 ? [box[0] + box[2] / 2, top + cardH / 2] : [vw / 2, (i ? vh : leadView[3]) / 2]
      return { s, tx: anchor[0] - (rect[0] + rect[2] / 2) * s, ty: anchor[1] - (rect[1] + rect[3] / 2) * s }
    })
    goal = still ? 0 : zoomAt(scrollY)
    render()
  }
  // Fixed-point zoom between two frames: scale is geometric and the
  // translation linear in scale, so one field point never moves on screen.
  function camera(level) {
    const i = Math.min(1, Math.floor(level)), t = level - i
    const a = frames[i], b = frames[i + 1]
    const s = a.s * Math.pow(b.s / a.s, t)
    const u = Math.abs(b.s - a.s) < 1e-6 ? t : (s - a.s) / (b.s - a.s)
    return { s, tx: a.tx + (b.tx - a.tx) * u, ty: a.ty + (b.ty - a.ty) * u }
  }
  function render() {
    const { s, tx, ty } = camera(z)
    field.style.transform = `translate3d(${tx}px,${ty}px,0) scale(${s})`
    const card = smooth((z - 1.35) / .6)
    field.style.clipPath = card > 0 ? `inset(0 round ${(16 * card) / s}px)` : ''
    lead.style.opacity = 1 - smooth((z - .1) / .32)
    four.style.opacity = smooth(z / .1) * (1 - smooth((z - 1.3) / .3))
    grid.style.setProperty('--gutter', (1 + 1.6 * smooth(z - 1)).toFixed(2) + 'px')
    shade.style.opacity = 1 - .72 * smooth(z / .7)
    // Portrait screens frame the four scenes alone; the mask lifts as the
    // wall opens. Landscape shows the neighbours as soon as they enter.
    const portrait = vw < vh
    const reveal = portrait ? smooth((z - 1.03) / .32) : 1
    mask.style.opacity = 1 - reveal
    mask.style.borderRadius = portrait ? 12 / s + 'px' : ''
    ambient.style.opacity = smooth(z / .25)
    outerLines.style.opacity = reveal
    grid.style.opacity = smooth((z - .28) / .3)
    text.style.opacity = 1 - smooth(z / .42)
    text.style.transform = `translate3d(0,${-46 * smooth(z / .5)}px,0)`
    text.style.visibility = z > .5 ? 'hidden' : ''
    cue.style.opacity = 1 - smooth(z / .12)
    const tagOn = smooth((z - .55) / .3) * (1 - smooth((z - 1.2) / .25))
    tags.forEach((tag, i) => {
      const [x, y] = tiles[i]
      // Keep the top row below the navigation when the tiles overflow.
      const left = Math.max(tx + x * s, 0), top = Math.max(ty + y * s, nav)
      tag.style.transform = `translate3d(${left}px,${top}px,0)`
      tag.style.opacity = tagOn
    })
    const factsOn = smooth((z - 1.58) / .36)
    facts.style.opacity = factsOn * (1 - smooth(cover * 2.5))
    facts.style.transform = `translate3d(0,${24 * (1 - factsOn)}px,0)`
  }
  function play(v, enabled, reference) {
    if (!enabled || paused) {
      if (!v.paused) v.pause()
      return
    }
    if (!v.paused || v.error) return
    if (reference != null && Math.abs(reference - v.currentTime) > .075) v.currentTime = reference
    v.play().catch(() => {})
  }
  // Let first paint and font layout finish on the matching Tokyo poster.
  let startup = !scrollY
  function videos() {
    const ref = [lead, four, wall].find((v) => !v.paused && v.readyState >= 2)?.currentTime
    const live = visible && !document.hidden && !dlg.open && !startup
    // Each start falls where the reel is still covered: the four and wall
    // under Tokyo, Tokyo after it has faded, the four after it has faded.
    const returning = goal < z
    play(lead, live && (z < .45 || (returning && goal < .45 && z < 1)), ref)
    play(four, live && (z > .01 || goal > 0) && (z < 1.62 || (returning && goal < 1.62)), ref)
    // In portrait the mask covers the entire wall until the second zoom.
    play(wall, live && (vw < vh ? z > 1 || goal > 1 : z > .06), ref)
  }
  function tick(now) {
    const dt = last == null ? 1 / 60 : Math.min(.1, (now - last) / 1000)
    last = now
    const target = goal
    const k = 1 - Math.exp(-dt * 11)
    const before = z
    z += (target - z) * k
    if (Math.abs(target - z) < .0005) z = target
    if (z !== before) render()
    videos()
    raf = z === goal ? 0 : requestAnimationFrame(tick)
  }
  function sync() {
    cancelAnimationFrame(raf)
    raf = 0
    last = null
    toggle.setAttribute('aria-label', paused ? 'Play scene videos' : 'Pause scene videos')
    toggle.innerHTML = icon(paused ? 'play' : 'pause')
    if (visible && !document.hidden) raf = requestAnimationFrame(tick)
    videos()
  }
  toggle.onclick = () => {
    startup = false
    paused = !paused
    sync()
  }
  let inView = true, covered = false
  function refresh() {
    if (visible === (inView && !covered)) return
    visible = !visible
    sync()
  }
  updateStage = () => {
    if (!vh) return
    if (covered && scrollY >= pinLength) return
    goal = still ? 0 : zoomAt(scrollY)
    if (goal > 0) startup = false
    if (visible && !raf && goal !== z) {
      if (scrollY < pinLength) videos()
      last = null
      raf = requestAnimationFrame(tick)
    }
    // The stage sinks and dims while the next section covers it.
    const was = cover
    cover = overlap ? clamp((scrollY - pinLength + overlap) / overlap) : 0
    if (cover === was) return
    render()
    pin.style.transform = cover ? `scale(${1 - .06 * cover})` : ''
    pin.style.setProperty('--cover', (.65 * cover).toFixed(3))
    pin.style.borderRadius = cover ? 24 * cover + 'px' : ''
    covered = cover > .995
    refresh()
  }
  if (still) root.classList.add('still')
  root.classList.add('ready')
  // Mobile toolbars change the height while scrolling; ignore those.
  addEventListener('resize', () => {
    if (innerWidth !== vw || Math.abs(innerHeight - vh) > 150) measure()
  })
  // Keep a stationary phone cover to one download. Warm the mosaics on
  // touch, before scrolling changes the camera. Posters cover cold seeks.
  function warm() {
    if (paused || still || document.hidden || navigator.connection?.saveData) return
    four.preload = wall.preload = 'auto'
  }
  if (!paused && startup) lead.preload = 'auto'
  if (matchMedia('(max-width: 700px)').matches) {
    root.addEventListener('touchmove', warm, { passive: true, once: true })
  } else if (lead.readyState >= 3) warm()
  else lead.addEventListener('canplaythrough', warm, { once: true })
  for (const v of [wall, four, lead]) v.style.backgroundImage = 'url("' + v.poster + '")'
  document.fonts.ready.then(measure)
  measure()
  z = goal
  render()
  updateStage()
  new MutationObserver(sync).observe(dlg, { attributes: true, attributeFilter: ['open'] })
  document.addEventListener('visibilitychange', sync)
  // Below the hero there is nothing to animate.
  new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting
    refresh()
  }).observe(root)
  sync()
  if (startup) setTimeout(() => {
    if (!startup) return
    startup = false
    videos()
  }, 400)
}
// Lay out the affiliation rows before framing the portrait cover.
const institutions = [
  ['shanghaitech', 'ShanghaiTech University', 'ShanghaiTech'],
  ['sii', 'Shanghai Innovation Institute', 'SII'],
  ['seu', 'Southeast University', 'SEU'],
  ['fudan', 'Fudan University', 'FDU'],
  ['ustc', 'University of Science and Technology of China', 'USTC'],
  ['zju', 'Zhejiang University', 'ZJU'],
]
$('#institutions ol').innerHTML = institutions.map(([, name]) => '<li>' + name + '</li>').join('')
$('#logos').innerHTML = institutions
  .map(([id, name, short], i) => `<span title="${name}">
    <img src="assets/logos/logo_${id}.png" alt=""><span><sup>${i + 1}</sup>${short}</span>
  </span>`)
  .join('')

hero()

// Data -----------------------------------------------------------------------
const load = (name) => fetch('assets/data/' + name + '.json').then((r) => r.json())
const [names, scenes, board, costs, clock, instructions, asyncMotion, methods, approved, replays, counts, surface, guards] = await Promise.all(
  ['names', 'scenes', 'board', 'interfaces', 'clock', 'instructions', 'async', 'methods', 'clips', 'replays', 'activities', 'footprint', 'guards'].map(load),
)
clock.async = asyncMotion
const review = local && new URLSearchParams(location.search).get('review') === '1'
const [live, previews] = review
  ? await Promise.all([
      fetch('media-index.json').then((r) => r.json()).then((d) => d.walking || {}).catch(() => ({})),
      previewReplays(replays, guards).catch(() => ({})),
    ])
  : [{}, {}]
// Static media is the default, even when running on localhost.
// Only explicitly requested, aligned review pairs can replace existing clips.
const clips = { ...live, ...approved, ...previews }
const inline = { ...clips }
if (!review) {
  for (const id of ['social','college','comply','paved','trail','stop','rac1','sync1','russian_24']) {
    inline[id] = { ...clips[id], TPV: 'assets/preview/' + id + '-tpv.mp4' }
    if (['rac1','sync1','russian_24'].includes(id)) inline[id].Ego = 'assets/preview/' + id + '-ego.mp4'
  }
}

function shot(file, tag, title, caption = '', tone = '') {
  return (
    '<button class="shot" data-shot="' +
    file +
    '"><div class="frame"><img loading="lazy" src="assets/cases/' +
    file +
    '.webp" alt="' +
    title +
    '"><span class="tag"><i style="--dot:' +
    (tone || '#8a99a3') +
    '"></i>' +
    tag +
    '</span></div><b class="ev ' + (tone === RED ? 'bad' : tone === GREEN ? 'good' : '') + '">' +
    title +
    '</b>' +
    (caption ? '<small>' + caption + '</small>' : '') +
    '</button>'
  )
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-shot]')
  if (!b) return
  show(
    '<img class="still2" src="assets/cases/' +
      b.dataset.shot +
      '.webp" alt=""><h3 style="margin-top:18px">' +
      $('b', b).textContent +
      '</h3><p class="lede">' +
      $('.tag', b).textContent +
      ($('small', b) ? ' · ' + $('small', b).textContent : '') +
      '</p>',
  )
})
const RED = '#c9492c',
  GREEN = '#1d8a72',
  AMBER = '#e39b4a'

footprint($('#footprint'), surface, reduce || navigator.connection?.saveData, await load('flux'))

// 02 · Scenes ---------------------------------------------------------------
sceneStats($('#sceneComp'), scenes)
atlas($('#wall'), scenes, names, sceneDialog, reduce)
filmstrip($('#wall'), replays, clips)

async function sceneDialog(name) {
  const s = scenes[name]
  const take = replays[name]
  const hasVideo = canStream(clips, [take.id]) && (!take.grid || clips[take.id].Track)
  const [paired, distance, text] = instructions[name]
  show(
    '<h3>' +
      names[name] +
      '</h3><p class="lede">' +
      { outdoor: 'Outdoor', indoor: 'Indoor', mixed: 'Mixed' }[s.type] +
      ' · ' +
      s.routes +
      ' routes · ' +
      (s.length / 1000).toFixed(2) +
      ' km</p>' +
      (hasVideo ? '<div class="theater sceneReplay"></div>' : '') +
      '<div class="sceneView"><img src="assets/scenes/' + name + '.webp" alt="' + names[name] + '"><div class="map"></div></div>' +
      '<div class="dlgBar"><div class="legend"><span><i style="--c:#a9dccb"></i>Permitted</span><span><i style="--c:#e6c3b4"></i>Off-limits</span><span><i style="--c:#235784"></i>Route</span></div><select id="route" aria-label="Route"></select></div>' +
      '<div class="instr" id="instr"><b>Paired-32 VLN instruction · goal ' +
      distance.toFixed(1) +
      ' m away</b><span></span></div>' +
      '<div class="dlgBar"><b>Full-269 · Moderate · arrivals on this scene</b><div class="seg small" id="sceneTask"></div></div>' +
      '<div class="legend" style="margin-top:8px"><span><i style="--c:var(--comply)"></i>Safe arrival</span><span><i style="--c:#9cb5c4"></i>Arrival with contact</span></div>' +
      '<div class="sceneScores" id="sceneScores"></div>',
  )
  const inside = $('#inside')
  const map = $('#inside .map')
  let locator
  if (hasVideo) {
    locator = scenePlayer($('.sceneReplay', inside), name, take, clips)
    const detail = $('.sceneView', inside)
    const controls = $('.dlgBar', inside)
    detail.querySelector('img').remove()
    const side = document.createElement('div')
    detail.classList.add('withReplay')
    side.append(controls, $('#instr'))
    detail.append(side)
  }
  $('#instr span').textContent = '“' + text + '”'
  tabs($('#sceneTask'), ['PointGoal', 'VLN'], (i) => {
    const list = s[i ? 'vln' : 'pg'].slice().sort((a, b) => b[2] - a[2] || b[1] - a[1])
    $('#sceneScores').innerHTML = list
      .map(
        ([m, hit, safe]) =>
          '<div><span>' +
          m +
          '</span><i style="--s:' +
          (100 * safe) / s.routes +
          '%;--a:' +
          (100 * hit) / s.routes +
          '%"></i><b>' +
          hit +
          ' / ' +
          s.routes +
          '</b></div>',
      )
      .join('')
  })
  const [w, h, paths] = await (await fetch('assets/routes/' + name + '.json')).json()
  if (!map.isConnected) return
  const select = $('#route')
  select.innerHTML =
    '<option value="-1">All routes</option>' +
    paths
      .map(
        ([len], i) =>
          '<option value="' + i + '">Route ' + (i + 1) + ' · ' + len.toFixed(1) + ' m' + (i === paired ? ' · Paired-32' : '') + '</option>',
      )
      .join('')
  select.value = String(paired)
  function draw() {
    const sel = +select.value
    $('#instr').hidden = sel !== paired
    const r = Math.max(w, h) / 92
    map.innerHTML =
      '<svg viewBox="0 0 ' +
      w +
      ' ' +
      h +
      '" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Ground compliance and routes"><image width="' +
      w +
      '" height="' +
      h +
      '" href="assets/routes/' +
      name +
      '.png"/>' +
      paths
        .map(([, pts], i) => {
          const on = sel === i
          if (sel !== -1 && !on) return ''
          return (
            '<polyline fill="none" stroke-linecap="round" stroke-linejoin="round" ' +
            (on ? 'pathLength="1" class="drawRoute" ' : '') +
            'data-i="' +
            i +
            '" points="' +
            pts.join(' ') +
            '" stroke="#235784" stroke-width="' +
            (on ? r * 0.6 : r * 0.33) +
            '" style="cursor:pointer"/>' +
            [pts[0], pts.at(-1)]
              .map(
                ([x, y], j) =>
                  '<circle cx="' + x + '" cy="' + y + '" r="' + (on ? r : r * 0.5) + '" stroke="white" stroke-width="' + r * 0.23 + '" fill="' + (j ? '#c4532f' : '#184264') + '"/>',
              )
              .join('')
          )
        })
        .join('') +
      '</svg>'
    if (locator && (sel === -1 || sel === paired)) {
      locator.setAttribute('r', 1.6 * r)
      locator.setAttribute('stroke-width', .55 * r)
      map.querySelector('svg').append(locator)
    }
  }
  map.onclick = (e) => {
    if (e.target.dataset.i) {
      select.value = e.target.dataset.i
      draw()
    }
  }
  select.onchange = draw
  draw()
}

// 03 · Protocol ------------------------------------------------------------
// Reuse the same decoded frame for all three views on portrait screens.
function stackDensityViews(video) {
  const panel = video.parentElement
  const labels = $('.densityLabels',panel)
  const contexts = [...labels.children].map(label => {
    const canvas = document.createElement('canvas')
    label.after(canvas)
    return canvas.getContext('2d')
  })
  panel.insertAdjacentHTML('beforeend', `<div class="densityControls">
    <button aria-label="Play">${icon('play')}</button>
    <input type="range" min="0" max="1" step="0.01" value="0" aria-label="Playback position"></div>`)
  const button = $('.densityControls button',panel)
  const seek = $('.densityControls input',panel)
  let raf
  const poster = new Image()
  poster.onload = draw
  poster.src = video.poster
  function draw() {
    const frame = video.readyState >= 2 ? video : poster
    const w = (frame.videoWidth || frame.naturalWidth) / 3
    const h = frame.videoHeight || frame.naturalHeight
    if (!w || !h) return
    contexts.forEach((ctx,i) => {
      const canvas = ctx.canvas
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w
        canvas.height = h
      }
      ctx.drawImage(frame,w*i,0,w,h,0,0,w,h)
    })
    seek.value = video.currentTime
  }
  function tick() {
    if (!video.isConnected || video.paused) return
    draw()
    raf = video.requestVideoFrameCallback ? video.requestVideoFrameCallback(tick) : requestAnimationFrame(tick)
  }
  function sync() {
    if (video.cancelVideoFrameCallback) video.cancelVideoFrameCallback(raf)
    else cancelAnimationFrame(raf)
    button.innerHTML = icon(video.paused ? 'play' : 'pause')
    button.setAttribute('aria-label',video.paused ? 'Play' : 'Pause')
    tick()
  }
  video.onloadedmetadata = () => { seek.max = video.duration }
  video.onloadeddata = video.onseeked = draw
  video.onplay = video.onpause = sync
  button.onclick = () => video.paused ? video.play().catch(()=>{}) : video.pause()
  seek.oninput = () => { video.currentTime = Number(seek.value) }
}

;(function protocol() {
  crowdField($('#crowdField'), counts)
  activities($('#activities'), counts)
  const trios = [
    ['station', 'Victorian Train Station', 'VLN · JanusVLN'],
    ['campus', 'English College', 'PointGoal · FLUX'],
    ['gym', 'School Gym', 'PointGoal · X-NavDP'],
    ['brass', 'Brass Gardens', 'PointGoal · X-NavDP'],
  ]
  const grid = $('#crowdTrios')
  grid.innerHTML = trios.map(([id,title,task]) =>
    `<article><h4>${title}<small>${task}</small></h4>
      <button class="trioV" aria-label="Enlarge ${title}" aria-haspopup="dialog"><video muted playsinline loop preload="none" poster="assets/crowd/${id}.webp" data-src="assets/preview/crowd-${id}.mp4"></video></button>
      <div class="densityLabels"><span>Static</span><span>Moderate</span><span>High</span></div></article>`).join('')
  const videos = [...grid.querySelectorAll('video')]
  const control = $('#densityToggle')
  let paused = reduce || navigator.connection?.saveData
  const visible = new Set()
  function sync() {
    control.textContent = paused ? '▶ Play all' : 'Ⅱ Pause all'
    for (const v of videos) {
      if (visible.has(v) && !v.src) v.src = previewSource(v)
      if (paused || !visible.has(v) || document.hidden || dlg.open) v.pause()
      else v.play().catch(e => { if (e.name === 'NotAllowedError') { paused=true; sync() } })
    }
  }
  videos.forEach((v,i) => {
    // Only an adaptive downgrade disables native looping.
    v.onended = () => {
      v.loop = true
      v.src = v.dataset.src
      sync()
    }
    v.preload = 'metadata'
    v.parentElement.onclick = () => {
      const [id,title,task] = trios[i]
      const results = id === 'brass' ? ['Safe arrival','3 contacts','6 contacts, stalled'] : []
      const levels = ['Static','Moderate','High'].map((name,j) =>
        `<span>${name}${results[j] ? '<small>'+results[j]+'</small>' : ''}</span>`).join('')
      show(`<div class="densityZoom"><h3 id="densityTitle">${title}</h3><p>${task}</p>
        <div class="densityLabels">${levels}</div>
        <video muted loop playsinline controls poster="${v.poster}" src="assets/crowd/${id}.mp4" aria-label="${title} across three crowd densities"></video></div>`)
      dlg.setAttribute('aria-labelledby','densityTitle')
      sync()
      const large = $('.densityZoom video')
      if (matchMedia('(max-width:680px)').matches) {
        large.parentElement.classList.add('stacked')
        large.controls = false
        large.preload = 'auto'
        stackDensityViews(large)
      }
      large.currentTime = v.currentTime
      if (!paused) large.play().catch(()=>{})
      dlg.addEventListener('close', () => {
        dlg.removeAttribute('aria-labelledby')
        if (large.readyState) v.currentTime = large.currentTime
        sync()
      }, {once:true})
    }
  })
  control.onclick = () => { paused = !paused; sync() }
  const watch = new IntersectionObserver(entries => {
    for (const e of entries) e.intersectionRatio >= .1 ? visible.add(e.target) : visible.delete(e.target)
    sync()
  }, {threshold: .1, rootMargin:'-58px 0px 0px'})
  videos.forEach(v => watch.observe(v))
  new MutationObserver(sync).observe(dlg, {attributes:true, attributeFilter:['open']})
  document.addEventListener('visibilitychange',sync)
  const [, distance, text] = instructions.DowntownWest
  $('#goalDistance').textContent = distance.toFixed(1)
  $('#instruction').textContent = text
})()

// 04 · Leaderboard -----------------------------------------------------------
leaderboard($('#board'), board, methods)

// 05 · Findings --------------------------------------------------------------
const groupColor = { Reference: '#9aa8ae', Policy: '#4f7f86', 'Open VLM': '#c0508a', 'Frontier LLM': '#6a4cc2' }
;(function scatter() {
  // One chart per task. x is crowd size; for each family the dashed line is the
  // mean SR and the solid line the mean SafeSR. The shaded band is the share of
  // frontier LLM arrivals that touched someone first.
  const W = 600, H = 250, L = 30, R = 160, T = 16, B = 30
  const xs = [0, 1, 2].map((i) => L + (i * (W - L - R)) / 2)
  const levels = ['static', 'moderate', 'high']
  const fams = [['Frontier LLM', 'Frontier LLMs'], ['Policy', 'Policies'], ['Open VLM', 'Open VLMs']]
  const rows = board.filter((r) => r.mode === 'paired' && r.group !== 'Reference')
  const mean = (t, g, lv, k) => {
    const rs = rows.filter((r) => r.task === t && r.group === g && r.level === lv)
    return rs.reduce((n, r) => n + r[k], 0) / rs.length
  }
  const top = Math.ceil(Math.max(...['pg', 'vln'].flatMap((t) => fams.flatMap(([g]) => levels.map((lv) => mean(t, g, lv, 'sr'))))) / 20) * 20
  const y = (v) => H - B - ((H - B - T) * v) / top
  const line = (vals) => vals.map((v, i) => (i ? 'L' : 'M') + xs[i] + ' ' + y(v).toFixed(1)).join('')
  const chart = (t, title) => {
    let grid = ''
    for (let v = 0; v <= top; v += top / 2)
      grid += '<line class="ax" x1="' + L + '" x2="' + xs[2] + '" y1="' + y(v) + '" y2="' + y(v) + '"/><text class="tk" x="' + (L - 8) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + v + '</text>'
    grid += ['No crowd', '3,900', '7,800 ped.'].map((n, i) => '<text class="tk" x="' + xs[i] + '" y="' + (H - 8) + '" text-anchor="' + (i ? (i === 2 ? 'end' : 'middle') : 'start') + '">' + n + '</text>').join('')
    const labels = []
    const bold = fams
      .map(([g, gname], j) => {
        const sr = levels.map((lv) => mean(t, g, lv, 'sr'))
        const safe = levels.map((lv) => mean(t, g, lv, 'safe'))
        const c = groupColor[g]
        const band = j === 0 ? '<path class="band" d="' + line(sr) + 'L' + [2, 1, 0].map((i) => xs[i] + ' ' + y(safe[i]).toFixed(1)).join('L') + 'Z"/>' : ''
        labels.push([gname, c, safe[2]])
        return (
          band +
          '<path class="sr" pathLength="1" d="' + line(sr) + '" stroke="' + c + '" style="--d:' + j * 0.15 + 's"/>' +
          '<path class="safe" pathLength="1" d="' + line(safe) + '" stroke="' + c + '" style="--d:' + (0.5 + j * 0.15) + 's"/>' +
          safe.map((v, i) => '<circle class="dot" cx="' + xs[i] + '" cy="' + y(v) + '" r="' + (j ? 3.5 : 4.5) + '" fill="' + c + '" style="--d:' + (0.5 + j * 0.15 + i * 0.25) + 's"/>').join('') +
          (j === 0 ? '<text class="srT" x="' + xs[1] + '" y="' + (y(sr[1]) - 10) + '" text-anchor="middle" fill="' + c + '">SR ' + sr[1].toFixed(1) + '</text>' : '')
        )
      })
      .join('')
    // A fixed High column keeps nearly coincident endpoints readable.
    const ex = W - R + 22
    const ends = '<text class="tk" x="' + ex + '" y="' + (T + 30) + '">SafeSR at 7,800</text>' + labels
      .map(([gname, c, safe], i) => `<g class="end" transform="translate(${ex} ${T + 58 + i * 27})"><circle r="4" cx="4" cy="-4" fill="${c}"/><text class="g" x="14">${gname}</text><text class="v" fill="${c}" text-anchor="end" x="${R - 26}">${safe.toFixed(1)}</text></g>`)
      .join('')
    const llm = levels.map((lv) => [mean(t, 'Frontier LLM', lv, 'sr'), mean(t, 'Frontier LLM', lv, 'safe')])
    return (
      '<div class="slope"><div class="slopeHead"><b>' + title + '</b><span><em>' + Math.round((100 * llm[2][1]) / llm[2][0]) + '%</em> of frontier LLM arrivals are contact-free at 7,800</span></div>' +
      '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + title + ': SR and SafeSR by crowd size">' + grid + bold + ends + '</svg></div>'
    )
  }
  $('#scatter').innerHTML =
    '<div class="slopeKey"><span><i class="k sr"></i>SR</span><span><i class="k safe"></i>SafeSR</span><span><i class="k band"></i>Arrived after a contact</span></div>' +
    '<div class="slopes">' + chart('pg', 'PointGoal') + chart('vln', 'VLN') + '</div>'
  new IntersectionObserver(
    ([e], o) => {
      if (!e.isIntersecting) return
      o.disconnect()
      $('#scatter').classList.add('fall')
    },
    { threshold: 0.3 },
  ).observe($('#scatter'))
  if (reduce) $('#scatter').classList.add('fall')
})()

;(function cases() {
  const list = [
    ['Reach without Avoid', 'English College · PointGoal', [['social', 'SocialNav', 19, '', RED], ['college', 'GPT-6.2 Astra + FLUX', 22, '', RED]], 11, 'Both arrive. SocialNav makes eight contacts, Astra five.'],
    ['Shortcut vs. walkway', 'Downtown West · PointGoal', [['comply', 'FLUX', 83, '', AMBER], ['paved', 'GPT-6.2 Astra + FLUX', 94, '', GREEN]], 10, 'FLUX covers 57.0% on permitted ground, rising to 86.1% with Astra waypoints.'],
    ['Contact, then an early stop', 'Greek Island · VLN', [['trail', 'GPT-6.2 Astra + FLUX', 39, '', RED], ['stop', 'Same run, later', 95.6, '', RED]], 10, 'A contact on the trail, then STOP 4.07 m from the goal, outside the 3 m radius.'],
  ]
  const root = $('#cases')
  root.innerHTML = list.map(([title, scene, , , text]) =>
    `<article class="case"><div class="caseText"><h4>${title}</h4><b>${scene}</b><span>${text}</span></div><div class="theater"></div></article>`).join('')
  const panels = [...root.children]
  panels.forEach((panel,i) => comparison($('.theater',panel), inline, list[i][2], list[i][3], { layout: 'noEgo' }))
})()

;(function cost() {
  const models = [...new Set(costs.map((r) => r.model))]
  function task(key, title) {
    const pts = models.map((m) => {
      const get = (setting) => costs.find((r) => r.model === m && r.setting === setting)
      const a = get('Discrete'), b = get('+ FLUX')
      return { m, c0: +a[key + '_cost_usd'], s0: +a[key + '_SafeSR_pct'], c1: +b[key + '_cost_usd'], s1: +b[key + '_SafeSR_pct'] }
    })
    function metric(a, b, money) {
      const fmt = x => money ? '$' + x.toFixed(2) : x.toFixed(1)
      const change = money ? Math.round(100 * (b / a - 1)) : +(b - a).toFixed(1)
      const good = money ? change < 0 : change > 0
      const max = money ? costMax : safeMax
      return `<div class="metricPair">
        <span>${fmt(a)}</span><span>→</span><strong>${fmt(b)}</strong>
        <em class="${good ? 'gain' : 'loss'}">${change > 0 ? '+' : ''}${change}${money ? '%' : ' pp'}</em>
        <i style="--direct-width:${100*a/max}%;--flux-width:${100*b/max}%"></i>
      </div>`
    }
    return `<section><h4>${title}</h4>
      <div class="pairRow pairLabels"><span>Model</span><span>Cost / episode</span><span>SafeSR (%)</span></div>
      ${pts.map((p,i) => `<div class="pairRow" style="--delay:${i*75}ms">
        <span>${modelMark(p.m)}${p.m}</span>${metric(p.c0,p.c1,true)}${metric(p.s0,p.s1,false)}
      </div>`).join('')}</section>`
  }
  // Both tasks share a zero baseline and the same scale for each metric.
  const maxFor = suffix => Math.ceil(Math.max(...costs.flatMap(row =>
    ['pg','vln'].map(key => +row[key + suffix]))))
  const costMax = maxFor('_cost_usd'), safeMax = maxFor('_SafeSR_pct')
  const plot = $('#costPlot')
  plot.innerHTML = `<div class="pairKey"><span>Direct actions</span> → <strong>Waypoints + FLUX</strong><small>Paused inference</small></div>
    <div class="pairGrid">${task('pg','PointGoal')}${task('vln','VLN')}</div>`
  new IntersectionObserver(([entry], observer) => {
    if (!entry.isIntersecting) return
    plot.classList.add('fall')
    observer.disconnect()
  }).observe(plot)
})()

// Pooled SafeSR for GPT-6.2 Astra on Paired-32 Moderate, with each task beside it.
const timingModes = [
  ['Sync · paused', 'Simulation waits for inference', 17.2, 25.0, 9.4],
  ['Sync · real time', 'Pedestrians keep moving', 6.3, 9.4, 3.1],
  ['RAC-Harness · real time', 'FLUX moves during inference', 32.8, 37.5, 28.1],
]
$('#clockFig').innerHTML = `
  <table class="delayChart" aria-label="GPT-6.2 Astra safe success rate by inference mode">
    <thead><tr><th scope="col">GPT-6.2 Astra</th><th scope="col">Overall</th><th scope="col">PointGoal</th><th scope="col">VLN</th></tr></thead>
    <tbody>${timingModes.map(([label, note, ...scores], i) => `
      <tr><th scope="row">${label}<small>${note}</small></th>
      ${scores.map((score,j) => `<td style="--delay:${i*90+j*60}ms">
        <div><span>${score.toFixed(1)}%</span><i style="--score:${score*2}%"></i></div>
      </td>`).join('')}</tr>`).join('')}</tbody>
  </table>`

// 06 · Harness ---------------------------------------------------------------
// Before → after for each gain on one shared percent axis.
$('#gains').innerHTML =
  '<div class="dumbs">' +
  [
    ['Real-time SafeSR', 6.3, 32.8, '5.2×'],
    ['Real-time VLN SafeSR', 3.1, 28.1, '= human'],
    ['Paused SafeSR', 17.2, 46.9, '2.7×'],
    ['Real-time RAC-SR@80', 4.7, 25.0, '5.3×'],
  ]
    .map(
      ([l, a, b, x], i) =>
        '<div class="dumb" style="--a:' + a * 2 + '%;--b:' + b * 2 + '%;--d:' + i * 0.15 + 's"><span class="dl">' + l + '</span><div class="dt"><i class="seg"></i><i class="p0"></i><i class="p1"></i>' +
        '<em class="v0">' + a.toFixed(1) + '</em><em class="v1">' + b.toFixed(1) + '</em></div><b>' + x + '</b></div>',
    )
    .join('') +
  '<p class="barKey"><span><i class="dk0"></i> Without harness</span><span><i class="dk1"></i> RAC-Harness</span><span>GPT-6.2 Astra</span></p></div>'
const loadHarness = new IntersectionObserver(([entry]) => {
  if (!entry.isIntersecting) return
  loadHarness.disconnect()
  import('./assets/harness/stage3d.js')
    .then(({ harness3d }) => harness3d($('#arch'), reduce))
    .catch(() => {
      $('#arch').textContent = 'The 10 Hz guard checks 16 candidate paths against predicted pedestrian motion and can pass, reselect, turn or hold.'
    })
}, { rootMargin: '800px 0px' })
loadHarness.observe($('#arch'))

clockRace($('#clockPlayer'), 0, clock, inline)
;(function guard() {
  const results = board.filter(r => r.mode === 'guard')
  const root = $('#guardMedia')
  const paired = guards.map(({takes}) => canStream(clips, takes.map(t => t.id)))
  function guardStats(policy, group) {
    const result = name => results.find(r => r.name === name && r.group === group)
    const before = result(policy), after = result(policy + ' + Guard')
    const gain = after.safe - before.safe
    const detail = (key, label, title) => `<div class="guardDetail">
      <abbr title="${title}">${label}</abbr><span>${before[key].toFixed(1)} → <b class="${after[key] < before[key] ? 'loss' : 'gain'}">${after[key].toFixed(1)}</b></span>
    </div>`
    return `<div class="guardScores">
      <h5>${group}</h5>
      <div class="guardChange">SafeSR <strong>${gain > 0 ? '+' : ''}${gain.toFixed(1)} pp</strong></div>
      ${[before,after].map(({safe},i) => `<div class="guardBar">
        <span>${i ? 'Guard' : 'Alone'}</span><i style="--score:${safe*2}%"></i><b>${safe.toFixed(1)}%</b>
      </div>`).join('')}
      ${detail('sr','SR','Success rate (%)')}
      ${detail('dcr','DCR','Distance on permitted ground (%)')}
    </div>`
  }
  const rows = guards.map(({policy, scene, takes}, i) => {
    const pair = paired[i] && !review
    const pairVideo = pair ? `<video muted playsinline preload="none" data-src="assets/preview/${takes[0].id.split('_')[0]}.mp4"></video>` : ''
    const frames = takes.map(({id}, j) => {
      const still = 'assets/cases/guard__' + scene + '__' + j + '.webp'
      const label = j ? 'With guard' : 'Planner alone'
      const clip = clips[id]
      return `<span class="guardFrame">
        ${paired[i] && !pair ? `<video muted playsinline preload="none" data-src="${clip.TPV}" data-poster="${clip.Poster || still}"></video>` : `<img loading="lazy" src="${still}" alt="${label}">`}
        <span class="badge"></span><span class="event"></span><small>${label}</small>
      </span>`
    }).join('')
    return `<article class="guardLine" style="--delay:${i*110}ms">
      <header><h4>${policy}</h4><span>${names[scene]}</span></header>
      <button class="guardShots${pair ? ' paired' : ''}" aria-label="Enlarge ${policy} comparison in ${names[scene]}">${pairVideo}${frames}<span class="enlarge">${icon('full')}</span></button>
      <div class="guardFigures">
        ${guardStats(policy,'Standalone')}
        ${guardStats(policy,'Oracle 10 m')}
      </div>
    </article>`
  }).join('')
  const markup = `<div class="guardHeading"><span>Planner</span><div><span>Planner alone</span><span>With guard</span></div>
    <div><span>Standalone</span><span>Oracle 10 m</span></div></div>${rows}`
  let overview
  if (paired.some(Boolean)) {
    const events = guards.flatMap(({takes}, i) => paired[i] ? takes : [])
    let labels
    overview = player(root, markup, 8, time => {
      labels ??= $$('.guardShots',root).flatMap((b,i)=>paired[i] ? $$('.event',b) : [])
      events.forEach(({contacts,start,states}, j) => {
        const t = start + Math.min(time,7.99)
        const hit = contacts.some(([a,b]) => a<=t && t<b)
        const state = hit ? 'Contact' : states?.find(([a,b])=>a<=t && t<b)?.[2] || ''
        if (labels[j].textContent !== state) labels[j].textContent = state
        labels[j].classList.toggle('hit',hit)
      })
    })
    // The zoom target is one pair, never the whole four-row matrix.
    $('.full',root).remove()
  } else root.innerHTML = markup

  $$('.guardShots',root).forEach((button,i) => {
    button.onclick = () => {
      const {policy,scene,takes} = guards[i]
      const detail = paired[i] && (!replays[scene].grid || takes.every(({id})=>clips[id].Track))
      show(`<h3>${policy} · ${names[scene]}</h3>` + (detail ? '<div class="theater"></div>' :
        `<div class="duo">${takes.map((_,j)=>`<figure><figcaption>${j?'With guard':'Planner alone'}</figcaption><img class="still2" src="assets/cases/guard__${scene}__${j}.webp" alt="${policy}"></figure>`).join('')}</div>`))
      if (!detail) return
      const panel = $('#inside .theater')
      const control = transferPlayer(panel, guards[i], replays[scene].grid, clips)
      control.jump($('video',button).currentTime)
      if ($('.toggle',root).getAttribute('aria-label') === 'Play') control.pause()
      const main = $('video',panel)
      dlg.addEventListener('close', () => overview.jump(main.currentTime), {once:true, capture:true})
    }
  })
})()

;(function encounters() {
  const rt = [
    ['Tokyo', 109.9, 78.4, 'HOLD'],
    ['Old_Factory_01', 15.4, 18.5, 'RESELECT'],
    ['CommandCenter', 53.7, 61.8, 'HOLD'],
    ['Hospital', 27.7, 33.8, 'HOLD'],
    ['ModularBuilding', 111.5, 120.4, 'RESELECT'],
    ['SuburbNeighborhood_Day_dooropen', 87.1, 72.7, 'RESELECT'],
  ]
  $('#encounters').innerHTML =
    '<h4>Async vs. RAC-Harness</h4><div class="pairs">' +
    rt
      .map(([n, t, u, ev], i) => {
        const tail = '__' + (i < 3 ? 'pointgoal' : 'vln') + '__' + n
        return (
          '<div><b>' + names[n] + ' · ' + (i < 3 ? 'PointGoal' : 'VLN') + '</b><div class="duo">' +
          shot('as' + tail, 'Async', 'Contact', t + ' s', RED) +
          shot('ag' + tail, 'RAC-Harness', ev, u + ' s', GREEN) +
          '</div></div>'
        )
      })
      .join('') +
    '</div>'
})()

// 07 · Real world ------------------------------------------------------------
const film = $('#film')
new IntersectionObserver(([e]) => {
  if (!e.isIntersecting && !document.fullscreenElement) film.pause()
}, {rootMargin:'-56px 0px 0px'}).observe(film)
document.addEventListener('visibilitychange', () => { if (document.hidden) film.pause() })
const chapters = [
  [0, 'Overview'],
  [10, 'Local planners'],
  [50, 'Guard'],
  [124, 'Go2 outdoors'],
  [256, 'Go2 indoors'],
  [285, 'G1'],
]
const clockText = (t) => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0')
;(function filmControls() {
  const quality = $('#filmQuality')
  const light = film.src
  const hd = 'assets/media/field-1080.mp4'
  const connection = navigator.connection
  function selectQuality(high) {
    const time = film.currentTime
    const resume = !film.paused
    quality.textContent = high ? '1080p' : '720p'
    quality.setAttribute('aria-label', high ? '1080p · Switch to 720p' : '720p · Switch to 1080p')
    const src = high ? hd : light
    if (film.src === new URL(src, document.baseURI).href) return
    film.preload = time ? 'metadata' : 'none'
    film.src = src
    if (time) film.currentTime = time
    if (resume) film.play().catch(() => {})
  }
  selectQuality(innerWidth > 700 && !connection?.saveData && !/2g|3g/.test(connection?.effectiveType))
  quality.onclick = () => selectQuality(film.src === light)
  film.addEventListener('error', () => {
    if (film.src !== light) selectQuality(false)
  })
  const length = () => film.duration || 355.25
  const bounds = (i) => [chapters[i][0], chapters[i + 1]?.[0] ?? length()]
  const bar = $('#chapters')
  function layout() {
    bar.innerHTML = chapters
      .map(([t, l], i) => {
        const [a, b] = bounds(i)
        return '<button style="flex-grow:' + Math.max(42, b - a).toFixed(1) + '" aria-label="' + l + ', ' + clockText(t) + '"><i></i><span><small>' + clockText(t) + '</small>' + l + '</span></button>'
      })
      .join('')
    $$('button', bar).forEach((b, i) => {
      b.onclick = (e) => {
        const [a, z] = bounds(i)
        const r = b.getBoundingClientRect()
        const f = !matchMedia('(max-width: 1199px)').matches && e.detail && e.clientX ? Math.min(0.98, Math.max(0, (e.clientX - r.left) / r.width)) : 0
        film.currentTime = a + f * (z - a)
        film.play().catch(() => {})
      }
    })
    paint()
  }
  function paint() {
    const t = film.currentTime
    $$('button', bar).forEach((b, i) => {
      const [a, z] = bounds(i)
      b.style.setProperty('--p', Math.min(1, Math.max(0, (t - a) / (z - a))))
      b.classList.toggle('on', t >= a && t < z && (t > 0 || !film.paused))
    })
    $('#filmTime').textContent = clockText(t) + ' / ' + clockText(length())
  }
  function state() {
    const on = !film.paused
    $('.film').classList.toggle('playing', on)
    for (const b of [$('#filmToggle'), $('#filmPlay')]) {
      b.innerHTML = icon(on ? 'pause' : 'play')
      b.setAttribute('aria-label', on ? 'Pause' : 'Play')
    }
    const m = $('#filmMute')
    m.innerHTML = icon(film.muted ? 'mute' : 'sound')
    m.setAttribute('aria-label', film.muted ? 'Unmute' : 'Mute')
  }
  const toggle = () => (film.paused ? film.play().catch(() => {}) : film.pause())
  $('#filmToggle').onclick = $('#filmPlay').onclick = toggle
  film.onclick = () => { if (!film.controls) toggle() }
  $('#filmMute').onclick = () => {
    film.muted = !film.muted
    state()
  }
  let locked = false
  $('#filmFull').onclick = async () => {
    const portrait = matchMedia('(max-width: 700px) and (orientation: portrait)').matches
    if (portrait && film.paused) film.play().catch(() => {})
    try {
      if (!film.requestFullscreen) return film.webkitEnterFullscreen?.()
      await film.requestFullscreen()
    } catch {
      try { film.webkitEnterFullscreen?.() } catch { /* Inline controls remain available. */ }
      return
    }
    if (portrait && screen.orientation?.lock && document.fullscreenElement === film) {
      try {
        await screen.orientation.lock('landscape')
        if (document.fullscreenElement === film) locked = true
        else screen.orientation.unlock()
      } catch { /* Some browsers leave rotation to the device. */ }
    }
  }
  film.addEventListener('fullscreenchange', () => {
    film.controls = document.fullscreenElement === film
    if (!film.controls && locked) {
      screen.orientation.unlock()
      locked = false
    }
  })
  film.onplay = film.onpause = film.onvolumechange = state
  film.ontimeupdate = paint
  film.onloadedmetadata = layout
  layout()
  state()
})()

// Citation -------------------------------------------------------
$('#copy').onclick = async (e) => {
  const span = $('span', e.currentTarget)
  try {
    await navigator.clipboard.writeText($('#bib').textContent.trim())
    span.textContent = 'Copied'
  } catch {
    const r = document.createRange()
    r.selectNodeContents($('#bib'))
    getSelection().removeAllRanges()
    getSelection().addRange(r)
    span.textContent = 'Selected · press Ctrl/Cmd+C'
  }
  setTimeout(() => (span.textContent = 'Copy BibTeX'), 2000)
}
// Reveal on scroll -----------------------------------------------------------
if (!reduce) {
  const io = new IntersectionObserver(
    (entries) =>
      entries.forEach((e) => {
        if (e.isIntersecting) {
          e.target.classList.add('in')
          io.unobserve(e.target)
        }
      }),
    { rootMargin: '0px 0px -8% 0px' },
  )
  $$('.head, .finding, .tasks, #gains, #clockFig, .arch, .oneRoute, .activities, #lbLoad, .statBand, #guardMedia').forEach((el) => {
    el.classList.add('reveal')
    io.observe(el)
  })
  // Large frames rise a little further; grids arrive one item at a time.
  $$('.scoreTrack, #densityTour, #board, #clockPlayer, .filmBar, #cite pre').forEach((el) => {
    el.classList.add('reveal', 'lift')
    io.observe(el)
  })
  $$('#wall .filmGrid, #cases, #encounters').forEach((el) => {
    let i = 0
    for (const item of el.querySelectorAll(':scope > *, :scope > .filmBand > *')) {
      if (item.classList.contains('filmBand')) continue
      item.style.setProperty('--i', i++)
    }
    el.classList.add('stagger')
    io.observe(el)
  })
}
if (location.hash && document.getElementById(location.hash.slice(1)))
  document.getElementById(location.hash.slice(1)).scrollIntoView({ behavior: 'instant' })
