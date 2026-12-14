import { filmstrip, previewReplays, scenePlayer, transferPlayer } from './assets/gallery.js'
import { atlas, crowdField, activities, footprint, sceneStats } from './assets/atlas.js'
import { comparison, clockRace, player, canStream, retire, stage } from './media.js'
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
const darks = []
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
  const heroEnd = $('#top').offsetHeight - bar.offsetHeight
  const onDark = darks.some((el) => {
    const r = el.getBoundingClientRect()
    return r.top < 64 && r.bottom > 64
  })
  const menu = $('#links').classList.contains('open')
  bar.classList.toggle('solid', (y > heroEnd && !onDark) || menu)
  bar.classList.toggle('onDark', !menu && y > 24 && (y <= heroEnd || onDark))
  const n = targets.findLastIndex((el) => el.getBoundingClientRect().top < innerHeight * 0.4)
  links.forEach((el, i) => el.classList.toggle('on', n === i))
  updateStage?.()
}
addEventListener('scroll', () => queued || ((queued = true), requestAnimationFrame(frame)), { passive: true })
addEventListener('resize', frame)
frame()

// Hero ---------------------------------------------------------------------
// The same three recordings move from the full-width stage into their own columns.
function hero() {
  const root = $('#top')
  const story = $('#story')
  const media = $('.heroMedia')
  const shots = [
    ['Reach', 'Arrive at the goal', 'Venice', 'reach'],
    ['Avoid', 'Pass without contact', 'Russian Winter Town', 'avoid'],
    ['Comply', 'Use the crosswalk', 'Modular Building', 'crossing'],
  ]
  media.innerHTML = shots.map(([, , , file]) =>
    `<div class="shotFrame"><video muted playsinline preload="none" poster="assets/hero/${file}.webp" src="assets/hero/${file}.mp4"></video></div>`).join('')
  story.innerHTML = shots.map(([title, caption, place]) =>
    `<button class="pane" style="--tone:var(--${title.toLowerCase()}L)">
      <strong>${icon(title.toLowerCase())}${title}</strong><span>${caption}</span>
      <small>${place}</small><i></i></button>`).join('')
  const cards = $$('.pane', story)
  const frames = $$('.shotFrame', media)
  const videos = $$('video', media)
  const toggle = $('#heroMotion')
  let current = 1, split = false, visible = false, paused = reduce || !!navigator.connection?.saveData
  let next, raf, hover
  function sync() {
    clearTimeout(next)
    cancelAnimationFrame(raf)
    const playing = visible && !paused && !document.hidden && !dlg.open
    toggle.setAttribute('aria-label', paused ? 'Play demos' : 'Pause demos')
    toggle.innerHTML = icon(paused ? 'play' : 'pause')
    videos.forEach((v, i) => {
      const selected = i === current
      cards[i].setAttribute('aria-pressed', selected)
      frames[i].classList.toggle('selected', selected)
      v.loop = split
      if (!playing || !(selected || split)) v.pause()
      else if (v.paused && !v.error) v.play().catch(() => {})
    })
    function progress() {
      videos.forEach((v,i) => {
        if (v.duration && (split || i === current)) cards[i].style.setProperty('--progress', v.currentTime/v.duration)
      })
      if (playing) raf = requestAnimationFrame(progress)
    }
    progress()
  }
  function select(i) {
    if (!reduce && !paused && !split && i !== current) {
      frames[i].animate([{opacity:0,scale:1.035},{opacity:1,scale:1}], {duration:550,easing:'ease-out'})
    }
    current = i
    lastFold = null
    if (!split && videos[i].readyState) videos[i].currentTime = 0
    sync()
    fly()
  }
  cards.forEach((card,i) => {
    card.onpointerenter = e => {
      if (e.pointerType === 'mouse' && !paused && !split && i !== current) hover = setTimeout(() => select(i), 180)
    }
    card.onpointerleave = () => clearTimeout(hover)
    card.onclick = () => {
      clearTimeout(hover)
      select(i)
      if (split) root.scrollIntoView({behavior:'smooth'})
    }
    videos[i].onended = videos[i].onerror = () => {
      if (!split && !paused && current === i) next = setTimeout(() => select((i+1)%3), 650)
    }
  })
  toggle.onclick = () => { paused = !paused; sync() }
  let width, height, slots, lastFold
  function measure() {
    lastFold = null
    width = root.clientWidth
    height = root.clientHeight
    const top = root.getBoundingClientRect().top
    slots = cards.map(card => {
      const r = card.getBoundingClientRect()
      return { x:r.left, y:r.top-top, w:r.width, h:r.height }
    })
    fly()
  }
  function fly() {
    const t = reduce || width < 760 ? 0 : Math.min(1, Math.max(0, scrollY / (height * .54)))
    if (lastFold === t) return
    lastFold = t
    // Keep the film in place while the credits lift, then meet the moving slots.
    const lift = Math.min(1, t / .38)
    const phase = Math.max(0, (t - .32) / .68)
    const u = phase*phase*(3-2*phase)
    root.style.setProperty('--lift', lift)
    story.inert = lift > .7 && u < .82
    // Anchor the lower edge to the caption while the shots split.
    const offset = t * height * .54
    const liftY = offset * (1-u)
    media.style.transform = 'translateY(' + liftY + 'px)'
    if (split !== (u > 0)) {
      clearTimeout(hover)
      split = u > 0
      sync()
    }
    root.classList.toggle('wideShot', u === 0)
    root.style.setProperty('--fold', u)
    $('.heroText').inert = lift >= .9
    frames.forEach((frame, i) => {
      const slot = slots[i]
      // Wipe the adjacent shots in from the edges without superimposing frames.
      const origin = i > current && u > 0 ? width : 0
      const w = i === current || u === 0 ? width + (slot.w - width)*u : slot.w*u
      const gap = Math.max(0, slot.y*u + liftY - offset - 80)
      cards[i].style.setProperty('--pane-shift', (liftY - slot.y*(1-u) - gap) + 'px')
      const h = height + (slot.h - height)*u + gap - liftY
      frame.style.transform = `translate3d(${origin + (slot.x-origin)*u}px,${slot.y*u-gap}px,0)`
      frame.style.width = w + 'px'
      frame.style.height = h + 'px'
    })
  }
  new ResizeObserver(measure).observe(root)
  new ResizeObserver(measure).observe(story)
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; sync() }).observe(root)
  new MutationObserver(sync).observe(dlg, {attributes:true,attributeFilter:['open']})
  document.addEventListener('visibilitychange', sync)
  updateStage = fly
  measure()
  sync()
}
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
    '</span></div><b>' +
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
    raf = requestAnimationFrame(tick)
  }
  function sync() {
    cancelAnimationFrame(raf)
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
      <button class="trioV" aria-label="Enlarge ${title}" aria-haspopup="dialog"><video muted playsinline loop preload="none" poster="assets/crowd/${id}.webp" data-src="assets/crowd/${id}.mp4"></video></button>
      <div class="densityLabels"><span>Static</span><span>Moderate</span><span>High</span></div></article>`).join('')
  const videos = [...grid.querySelectorAll('video')]
  const control = $('#densityToggle')
  let paused = reduce || navigator.connection?.saveData, visible = false
  function sync() {
    control.textContent = paused ? '▶ Play all' : 'Ⅱ Pause all'
    for (const v of videos) {
      if (visible && !v.src) v.src = v.dataset.src
      if (paused || !visible || document.hidden || dlg.open) v.pause()
      else v.play().catch(e => { if (e.name === 'NotAllowedError') { paused=true; sync() } })
    }
  }
  videos.forEach((v,i) => {
    v.preload = 'metadata'
    v.parentElement.onclick = () => {
      const [id,title,task] = trios[i]
      const results = id === 'brass' ? ['Safe arrival','3 contacts','6 contacts, stalled'] : []
      const levels = ['Static','Moderate','High'].map((name,j) =>
        `<span>${name}${results[j] ? '<small>'+results[j]+'</small>' : ''}</span>`).join('')
      show(`<div class="densityZoom"><h3 id="densityTitle">${title}</h3><p>${task}</p>
        <div class="densityLabels">${levels}</div>
        <video muted loop playsinline controls poster="${v.poster}" src="${v.dataset.src}" aria-label="${title} across three crowd densities"></video></div>`)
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
  new IntersectionObserver(([e])=>{ visible = e.isIntersecting; sync() },{threshold:0}).observe(grid)
  document.addEventListener('visibilitychange',sync)
  const [, distance, text] = instructions.DowntownWest
  $('#goalDistance').textContent = distance.toFixed(1)
  $('#instruction').textContent = text
})()

// 04 · Leaderboard -----------------------------------------------------------
leaderboard($('#board'), board, methods)

// 05 · Findings --------------------------------------------------------------
const groupColor = { Reference: '#9aa8ae', Policy: '#3d6f9e', 'Open VLM': '#8a63c4', 'Frontier LLM': '#d0801f' }
;(function scatter() {
  // One chart per task. x is crowd size; for each family the dashed line is the
  // mean SR and the solid line the mean SafeSR. The band between them is the
  // share of arrivals that touched someone first.
  const W = 600, H = 212, L = 35, R = 156, T = 14, B = 30
  const xs = [0, 1, 2].map((i) => L + (i * (W - L - R)) / 2)
  const y = (v) => H - B - ((H - B - T) * v) / 100
  const levels = ['static', 'moderate', 'high']
  const fams = [['Frontier LLM', 'Frontier LLMs'], ['Policy', 'Policies'], ['Open VLM', 'Open VLMs']]
  const rows = board.filter((r) => r.mode === 'paired' && r.group !== 'Reference')
  const mean = (t, g, lv, k) => {
    const rs = rows.filter((r) => r.task === t && r.group === g && r.level === lv)
    return rs.reduce((n, r) => n + r[k], 0) / rs.length
  }
  const line = (vals) => vals.map((v, i) => (i ? 'L' : 'M') + xs[i] + ' ' + y(v).toFixed(1)).join('')
  const chart = (t, title) => {
    let grid = ''
    for (let v = 0; v <= 100; v += 50)
      grid += '<line class="ax" x1="' + L + '" x2="' + xs[2] + '" y1="' + y(v) + '" y2="' + y(v) + '"/><text class="tk" x="' + (L - 8) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + v + '</text>'
    grid += ['No crowd', '3,900', '7,800 ped.'].map((n, i) => '<text class="tk" x="' + xs[i] + '" y="' + (H - 10) + '" text-anchor="' + (i ? (i === 2 ? 'end' : 'middle') : 'start') + '">' + n + '</text>').join('')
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
          (j === 0 ? '<text class="srT" x="' + (xs[1]) + '" y="' + (y(sr[1]) - 10) + '" text-anchor="middle" fill="' + c + '">SR ' + sr[1].toFixed(1) + '</text>' : '')
        )
      })
      .join('')
    // A fixed High column keeps nearly coincident endpoints readable.
    const ends = '<text class="tk" x="452" y="52">High · SafeSR %</text>' + labels
      .map(([gname, c, safe], i) => `<g class="end" transform="translate(452 ${80+i*27})"><text class="g">${gname}</text><text class="v" fill="${c}" text-anchor="end" x="147">${safe.toFixed(1)}</text></g>`)
      .join('')
    const llm = levels.map((lv) => [mean(t, 'Frontier LLM', lv, 'sr'), mean(t, 'Frontier LLM', lv, 'safe')])
    return (
      '<div class="slope"><div class="slopeHead"><b>' + title + '</b><span><em>' + Math.round((100 * llm[2][1]) / llm[2][0]) + '%</em> of frontier LLM arrivals are contact-free at High</span></div>' +
      '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + title + ': SR and SafeSR by crowd size">' + grid + bold + ends + '</svg></div>'
    )
  }
  $('#scatter').innerHTML =
    '<div class="slopeKey"><span><i class="k sr"></i>SR</span><span><i class="k safe"></i>SafeSR</span><span><i class="k band"></i>Frontier LLM contact gap</span>' +
    fams.map(([g, n]) => '<span><i style="--c:' + groupColor[g] + '"></i>' + n + '</span>').join('') +
    '</div><div class="slopes">' + chart('pg', 'PointGoal') + chart('vln', 'VLN') + '</div>'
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
  panels.forEach((panel,i) => comparison($('.theater',panel), clips, list[i][2], list[i][3]))
})()

;(function cost() {
  const models = [...new Set(costs.map((r) => r.model))]
  function task(key,title) {
    return `<section><h4>${title}</h4><div class="costRow"><span>Model</span><span>💵 Cost / episode</span><span>🛡️ SafeSR</span></div>${models.map((m,i) => {
      const get = setting => costs.find(r => r.model === m && r.setting === setting)
      const before = get('Discrete'), after = get('+ FLUX')
      const pair = (field, money) => {
        const x = +before[key+field], y = +after[key+field]
        const format = n => money ? '$'+n.toFixed(2) : n.toFixed(1)+'%'
        const delta = money ? Math.round(100*(y/x-1))+'%' : (y>x?'+':'')+(y-x).toFixed(1)+' pp'
        return `<div><span>${format(x)}</span> → <b>${format(y)}</b><em class="${money || y>x ? 'gain':'loss'}">${delta}</em></div>`
      }
      return `<div class="costRow" style="--delay:${i*100}ms"><b>${modelMark(m)}${m}</b>${pair('_cost_usd',true)}${pair('_SafeSR_pct',false)}</div>`
    }).join('')}</section>`
  }
  $('#costPlot').innerHTML = `<div class="costLegend"><span>🎮 Direct actions</span> <i aria-hidden="true">⟶</i> <b>📍 Waypoints + FLUX</b><small>Paired-32 · Moderate · Paused inference</small></div>
    <div class="costPair">${task('pg','PointGoal')}${task('vln','VLN')}</div>
    <small>Changes in SafeSR are in percentage points (pp). Only GPT-6.2 Astra on VLN improves, from 6.3% to 12.5%.</small>`
})()

// Pooled SafeSR for GPT-6.2 Astra on Paired-32 Moderate, PointGoal and VLN marked.
$('#clockFig').innerHTML =
  '<div class="bars">' +
  [
    ['Sync · paused', 17.2, 25.0, 9.4, ''],
    ['Sync · real time', 6.3, 9.4, 3.1, 'bad'],
    ['RAC-Harness · real time', 32.8, 37.5, 28.1, 'good'],
  ]
    .map(
      ([l, v, pg, vln, c], i) =>
        '<div class="bar ' + c + '" style="--v:' + v * 2 + '%;--pg:' + pg * 2 + '%;--vln:' + vln * 2 + '%;--d:' + i * 0.18 + 's"><span class="bl">' + l + '</span>' +
        '<div class="bt"><i class="bf"></i><i class="mk pg" title="PointGoal ' + pg + '%"></i><i class="mk vln" title="VLN ' + vln + '%"></i></div><b>' + v.toFixed(1) + '%</b></div>',
    )
    .join('') +
  '<div class="barAxis"><span>0</span><span>10</span><span>20</span><span>30</span><span>40</span><span>50% SafeSR</span></div>' +
  '<p class="barKey"><span><i class="mk pg"></i> PointGoal</span><span><i class="mk vln"></i> VLN</span><span>Pooled over 64 episodes · Paired-32 Moderate</span></p></div>'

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
  '<p class="barKey"><span><i class="dk0"></i> Without harness</span><span><i class="dk1"></i> RAC-Harness</span><span>GPT-6.2 Astra · Paired-32 Moderate</span></p></div>'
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

clockRace($('#clockPlayer'), 0, clock, clips)
;(function guard() {
  const results = board.filter(r => r.mode === 'guard')
  const root = $('#guardMedia')
  const paired = guards.map(({takes}) => canStream(clips, takes.map(t => t.id)))
  const metric = (policy, group, key, label) => {
    const value = name => results.find(r => r.name === name && r.group === group)[key]
    const a = value(policy), b = value(policy + ' + Guard')
    const tone = b > a ? 'gain' : b < a ? 'loss' : 'flat'
    // Both SafeSR plots use the same 0–50% scale, including the Oracle condition.
    return `<div class="guardMetric ${tone}">
      <small>${label}</small>
      <span>${a.toFixed(1)} <i>→</i> <b>${b.toFixed(1)}</b></span>
      ${key === 'safe' ? `<div class="guardScale" style="--from:${2*a}%;--to:${2*b}%"><i></i></div>` : ''}
    </div>`
  }
  const rows = guards.map(({policy, scene, takes}, i) => {
    const frames = takes.map(({id}, j) => {
      const still = 'assets/cases/guard__' + scene + '__' + j + '.webp'
      const label = j ? 'With guard' : 'Planner alone'
      const clip = clips[id]
      return `<span class="guardFrame">
        ${paired[i] ? `<video muted playsinline preload="none" data-src="${clip.TPV}" data-poster="${clip.Poster || still}"></video>` : `<img loading="lazy" src="${still}" alt="${label}">`}
        <span class="badge"></span><span class="event"></span><small>${label}</small>
      </span>`
    }).join('')
    return `<article class="guardLine" style="--delay:${i*110}ms">
      <header><h4>${policy}</h4><span>${names[scene]}</span></header>
      <button class="guardShots" aria-label="Enlarge ${policy} comparison in ${names[scene]}">${frames}<span class="enlarge">${icon('full')}</span></button>
      <div class="guardFigures">
        ${metric(policy,'Standalone','safe','SafeSR · Standalone (%)')}
        ${metric(policy,'Oracle 10 m','safe','SafeSR · Oracle 10 m (%)')}
        <div class="guardOther">
          <span>Standalone</span>
          ${metric(policy,'Standalone','sr','SR')}
          ${metric(policy,'Standalone','dcr','DCR')}
        </div>
      </div>
    </article>`
  }).join('')
  const markup = `<div class="guardHeading"><span>Planner</span><div><span>Planner alone</span><span>With guard</span></div>
    <div><span>SafeSR · Standalone (%)</span><span>SafeSR · Oracle 10 m (%)</span></div></div>${rows}`
  let overview
  if (paired.some(Boolean)) {
    const events = guards.flatMap(({takes}, i) => paired[i] ? takes : [])
    let labels
    overview = player(root, markup, 8, time => {
      labels ??= $$('.guardFrame video',root).map(v=>$('.event',v.parentElement))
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
const chapters = [
  [0, 'Overview'],
  [10, 'Local planners'],
  [50, 'Guard'],
  [124, 'Go2 outdoors'],
  [256, 'Go2 indoors'],
  [285, 'G1'],
]
$('#chapters').innerHTML = chapters
  .map(([t, l]) => '<button><small>' + Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0') + '</small>' + l + '</button>')
  .join('')
$$('#chapters button').forEach(
  (b, i) =>
    (b.onclick = () => {
      film.currentTime = chapters[i][0]
      film.play().catch(() => {})
    }),
)
film.ontimeupdate = () => {
  const k = chapters.findLastIndex(([t]) => t <= film.currentTime)
  $$('#chapters button').forEach((el, i) => el.classList.toggle('on', i === k))
}

// Citation & affiliations -------------------------------------------------------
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
const institutions = [
  ['shanghaitech', 'ShanghaiTech University'],
  ['sii', 'Shanghai Innovation Institute'],
  ['seu', 'Southeast University'],
  ['fudan', 'Fudan University'],
  ['ustc', 'University of Science and Technology of China'],
  ['zju', 'Zhejiang University'],
]
$('#institutions ol').innerHTML = institutions.map(([, name]) => '<li>' + name + '</li>').join('')
$('#logos').innerHTML = institutions
  .map(([id, n]) => '<img src="assets/logos/logo_' + id + '.png" alt="' + n + '" title="' + n + '">')
  .join('')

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
}
if (location.hash && document.getElementById(location.hash.slice(1)))
  document.getElementById(location.hash.slice(1)).scrollIntoView({ behavior: 'instant' })
