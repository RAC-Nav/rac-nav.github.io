import { attach, camera, comparison, hud, player, stage, views } from '../media.js'

// The optional second preview supplies replacement takes and scene replays.
// Keep its origin out of production. A partial take never replaces a usable pair.
export async function previewReplays(replays, guards) {
  const config = await fetch('assets/review.local.json', { cache: 'no-store' }).then((r) => r.json())
  if (!Number.isInteger(config.port) || config.port < 1 || config.port > 65535) return {}
  const origin = 'http://127.0.0.1:' + config.port
  const { items } = await fetch(origin + '/list', { signal: AbortSignal.timeout(3000) }).then((r) => r.json())
  const expected = Object.fromEntries(Object.entries(replays).map(([map, v]) => [v.id, { map, ...v }]))
  for (const { scene, takes } of guards)
    for (const take of takes) expected[take.id] = { ...take, map: scene, duration: 8 }
  const found = {}
  for (const item of items) {
    const { id, map, links, timing, revision } = item
    if (timing !== 'aligned' || !revision) continue
    const take = expected[id]
    const replacement = config.replace?.[id]
    const replaces = replacement && item.original_id
    if (
      replacement &&
      (!replaces || id !== 'v2_' + replaces || replacement[0] !== item.start || replacement[1] !== item.duration)
    )
      continue
    if (
      !replaces &&
      (!take ||
        map !== take.map ||
        item.start !== take.start ||
        item.duration !== take.duration ||
        !item.paired32 ||
        item.crowd !== 'Moderate')
    )
      continue
    if (!/^[a-z0-9_]+$/.test(id)) continue
    const files = {}
    for (const [key, name] of Object.entries({ TPV: 'WebTPV', Ego: 'WebEgo', Poster: 'Poster', Track: 'Track' })) {
      const path = links?.[name]
      if (path?.startsWith('/' + id + '/') && /^\/[a-z0-9_]+\/[a-z0-9_]+\.(mp4|webp|json)$/.test(path))
        files[key] = origin + path + '?v=' + encodeURIComponent(revision)
    }
    if (files.TPV && files.Ego && (replaces || files.Track)) found[replaces || id] = files
  }
  return found
}

// The wall only decodes three-second local loops. HD is reserved for inspection.
export function filmstrip(root, replays, clips) {
  const quiet = matchMedia('(prefers-reduced-motion: reduce)')
  const dialog = document.querySelector('dialog')
  const film = document.querySelector('#film')
  const tiles = new Map()
  let preview, intent
  const available = () => !document.hidden && !dialog.open && film.paused
  const automatic = () => available() && !quiet.matches && !navigator.connection?.saveData
  function release(video) {
    video.pause()
    video.removeAttribute('src')
    video.load()
  }
  function schedule() {
    const play = automatic()
    for (const t of tiles.values()) {
      if (!play || !t.visible) {
        t.video.pause()
      } else if (t.video.paused) {
        if (!t.video.src) t.video.src = 'assets/loops/' + t.take.id + '.mp4'
        t.video.play().catch(() => {})
      }
    }
  }
  function close() {
    clearTimeout(intent)
    intent = null
    if (!preview) return
    const { panel, frame, tile } = preview
    preview = null
    cancelAnimationFrame(frame)
    tile.classList.remove('expanded')
    panel?.querySelectorAll('video').forEach(release)
    panel?.remove()
    schedule()
  }
  function open(t) {
    close()
    if (!available() || innerWidth < 760) return
    const { tile, clip, take } = t
    tile.classList.add('expanded')
    const active = preview = { tile }
    if (!clip?.TPV || !clip.Ego || (take.grid && !clip.Track)) return
    const { id, label, start, duration, grid, task } = take
    const name = tile.dataset.map
    const panel = document.createElement('span')
    panel.className = 'peek'
    panel.setAttribute('aria-hidden', 'true')
    const item = [id, label, start, take.still]
    panel.innerHTML = '<span class="peekHead"><strong>' + tile.querySelector('b').firstChild.textContent +
      '</strong><span>' + task + '</span><span>' + tile.querySelector('small').textContent + '</span>↗</span>' +
      (grid ? trackedViews(take, clip) : views(clips, item)) + '<i></i>'
    tile.append(panel)
    active.panel = panel
    const [main, ego] = panel.querySelectorAll('video')
    main.onloadeddata = () => panel.classList.add('ready')
    const draw = grid ? tracking(panel, name, clip, start, duration, grid) : attach(panel, [item])
    const bar = panel.querySelector(':scope > i')
    let last = -1
    function update() {
      if (preview !== active) return
      const time = main.currentTime
      if (Math.floor(time * 20) !== last) {
        last = Math.floor(time * 20)
        if (Math.abs(time - ego.currentTime) > 0.1) ego.currentTime = time
        draw(time)
        bar.style.transform = 'scaleX(' + time / duration + ')'
      }
      if (!main.paused) active.frame = requestAnimationFrame(update)
    }
    main.poster = clip.Poster || tile.querySelector('img').src
    for (const v of [main, ego]) {
      v.loop = true
      v.src = v.dataset.src
      v.currentTime = 1 + t.video.currentTime
      if (automatic()) v.play().catch(() => {})
    }
    update()
  }
  const watch = new IntersectionObserver(entries => {
    for (const e of entries) tiles.get(e.target).visible = e.isIntersecting
    schedule()
  })
  for (const tile of root.querySelectorAll('.tile')) {
    const take = replays[tile.dataset.map]
    const clip = clips[take?.id]
    if (!take) continue
    tile.dataset.replay = take.id
    const video = document.createElement('video')
    video.className = 'tileFilm'
    video.muted = video.loop = video.playsInline = true
    video.preload = 'none'
    video.onplaying = () => tile.classList.add('showing')
    tile.append(video)
    const t = { tile, take, clip, video }
    tiles.set(tile, t)
    const enter = () => {
      clearTimeout(intent)
      intent = null
      if (innerWidth >= 760 && preview?.tile !== tile) intent = setTimeout(() => open(t), 120)
    }
    tile.onpointerenter = e => e.pointerType === 'mouse' && enter()
    // Scrolling can place a new tile under a stationary cursor. Re-arm on motion.
    tile.onpointermove = e => {
      if (e.pointerType === 'mouse' && !preview && !intent) enter()
    }
    // Hold the row open across the gaps until the next shot takes focus.
    tile.onpointerleave = () => {
      clearTimeout(intent)
      intent = null
    }
    tile.onfocus = () => tile.matches(':focus-visible') && enter()
    tile.onblur = close
    tile.addEventListener('click', close, true)
    watch.observe(tile)
  }
  for (const band of root.querySelectorAll('.filmBand')) band.onpointerleave = close
  function reset() { close(); schedule() }
  document.addEventListener('keydown', e => { if (e.key === 'Escape') close() })
  window.addEventListener('scroll', close, { passive: true })
  window.addEventListener('resize', reset)
  document.addEventListener('visibilitychange', reset)
  quiet.addEventListener('change', reset)
  for (const event of ['play', 'pause']) film.addEventListener(event, reset)
  new MutationObserver(reset).observe(dialog, { attributes: true, attributeFilter: ['open'] })
}

// The motion inset is a local crop of the benchmark map. Coordinates come
// from the recorded world poses, not from the replay camera or the video.
function nearField(canvas, { robot_cm: robot, people_cm: people, fps }, map, [xmin, ymax, cmPerCell], locator) {
  const ctx = canvas.getContext('2d')
  const { width: w, height: h } = canvas
  const xs = robot.map((p) => p[0]),
    ys = robot.map((p) => p[1])
  const x0 = Math.min(...xs),
    x1 = Math.max(...xs),
    y0 = Math.min(...ys),
    y1 = Math.max(...ys)
  const scale = Math.min(w / (x1 - x0 + 680), h / (y1 - y0 + 550), 0.58)
  const x = (v) => w / 2 + (v - (x0 + x1) / 2) * scale
  const y = (v) => h / 2 - (v - (y0 + y1) / 2) * scale
  const backdrop = document.createElement('canvas')
  backdrop.width = w
  backdrop.height = h
  const bg = backdrop.getContext('2d')
  bg.fillStyle = '#f2f6f7'
  bg.fillRect(0, 0, w, h)
  bg.drawImage(map, x(xmin), y(ymax), map.naturalWidth * cmPerCell * scale, map.naturalHeight * cmPerCell * scale)
  bg.fillStyle = 'rgba(255,255,255,.19)'
  bg.fillRect(0, 0, w, h)
  bg.fillStyle = '#243a4b'
  bg.fillRect(20, h - 22, 100 * scale, 4)
  bg.font = 'bold 19px sans-serif'
  bg.fillText('1 m', 20, h - 30)
  ctx.lineCap = ctx.lineJoin = 'round'
  const actors = Object.values(people)
  let last = -1
  function trail(path, first, n, tint, width) {
    ctx.beginPath()
    for (let j = first; j <= n; j++) {
      const p = path[j]
      if (!p) continue
      if (j === first || !path[j - 1]) ctx.moveTo(x(p[0]), y(p[1]))
      else ctx.lineTo(x(p[0]), y(p[1]))
    }
    ctx.strokeStyle = tint
    ctx.lineWidth = width
    ctx.stroke()
  }
  function marker(p, bot) {
    ctx.save()
    ctx.translate(x(p[0]), y(p[1]))
    ctx.rotate((-p[3] * Math.PI) / 180)
    ctx.beginPath()
    ctx.arc(0, 0, bot ? 19 : 11, 0, Math.PI * 2)
    ctx.fillStyle = bot ? '#123d70' : '#c67b19'
    ctx.fill()
    ctx.lineWidth = bot ? 4 : 3
    ctx.strokeStyle = '#fff'
    ctx.stroke()
    if (bot) {
      ctx.fillStyle = 'white'
      ctx.beginPath()
      ctx.moveTo(13, 0)
      ctx.lineTo(-9, -9)
      ctx.lineTo(-5, 0)
      ctx.lineTo(-9, 9)
      ctx.fill()
    }
    ctx.restore()
  }
  return (t) => {
    const n = Math.min(robot.length - 1, Math.floor(t * fps + 0.0001))
    if (n === last) return
    last = n
    ctx.drawImage(backdrop, 0, 0)
    const pose = robot[n]
    locator?.setAttribute('cx', (pose[0] - xmin) / cmPerCell)
    locator?.setAttribute('cy', (ymax - pose[1]) / cmPerCell)
    locator?.setAttribute('visibility', 'visible')
    for (const a of actors) {
      const p = a[n]
      if (
        !p ||
        Math.abs(p[2] - pose[2]) > 120 ||
        x(p[0]) < -24 ||
        x(p[0]) > w + 24 ||
        y(p[1]) < -24 ||
        y(p[1]) > h + 24
      )
        continue
      trail(a, Math.max(0, n - fps), n, '#c67b1999', 6)
      marker(p, false)
    }
    trail(robot, 0, n, 'white', 13)
    trail(robot, 0, n, '#2462a1', 7)
    marker(pose, true)
  }
}

function trackedViews(take, clip, paired = false) {
  const { id, label, tone } = take
  return (
    '<div class="vs' +
    (paired ? ' stack' : '') +
    '" data-window="' +
    id +
    '">' +
    camera('tpv', label, clip.TPV, clip.Poster, tone || '#3472ae') +
    camera('ego', 'Ego', clip.Ego) +
    '<div class="cam bev"><canvas width="640" height="360" aria-label="Local map. The arrow tracks the robot and amber dots track nearby pedestrians."></canvas><span class="chip">BEV</span></div></div>'
  )
}

function tracking(box, name, clip, start, duration, grid, locator) {
  let draw,
    last = 0
  const image = new Image()
  image.src = 'assets/routes/' + name + '.png'
  const canvas = box.querySelector('canvas')
  const clock = box.querySelector('.clock')
  Promise.all([fetch(clip.Track).then((r) => r.json()), image.decode()])
    .then(([data]) => {
      if (!canvas.isConnected) return
      if (data.start !== start || data.robot_cm.length !== Math.round(data.fps * duration))
        throw Error('Replay time mismatch')
      draw = nearField(canvas, data, image, grid, locator)
      draw(last)
    })
    .catch(() => {
      if (!canvas.isConnected) return
      canvas.replaceWith(image)
      box.querySelector('.bev .chip').textContent = 'Scene map'
    })
  return (t) => {
    last = t
    clock.textContent = 't = ' + (start + t).toFixed(1) + ' s'
    draw?.(t)
  }
}

export function scenePlayer(el, name, take, clips) {
  const { id, label, task, start, duration, still, grid } = take
  if (!grid) {
    comparison(el, clips, [[id, label, start, still, '#3472ae']], duration, { head: stage(task) })
    return
  }
  const locator = document.createElementNS('http://www.w3.org/2000/svg', 'circle')
  locator.setAttribute('fill', '#267ac1')
  locator.setAttribute('stroke', 'white')
  locator.setAttribute('pointer-events', 'none')
  locator.setAttribute('visibility', 'hidden')
  const html =
    stage(
      task,
      'Moderate crowd',
      '<span class="legendDark"><i style="--c:#2462a1"></i>Robot<i style="--c:#c67b19"></i>Pedestrians</span>',
    ) +
    '<div class="views one">' +
    trackedViews(take, clips[id]) +
    '</div>'
  let update
  player(
    el,
    html,
    duration,
    (t) => {
      update ??= tracking(el, name, clips[id], start, duration, grid, locator)
      update(t)
    },
    start,
  )
  return locator
}

// Contact is a physical event. A guard decision belongs to a different lane:
// a person can still approach while the robot holds its position.
export function transferPlayer(el, { scene, policy, takes }, grid, clips) {
  const length = 8
  const colors = { Contact: '#cf502b', RESELECT: '#128368', DWA: '#3873c1', HOLD: '#9260b1' }
  const key = Object.entries(colors)
    .map(([k, c]) => '<span><i style="--c:' + c + '"></i>' + k + '</span>')
    .join('')
  const items = takes.map(({ id, start }, i) => [
    id,
    policy + (i ? ' + Guard' : ''),
    start,
    'guard__' + scene + '__' + i,
    i ? '#1d8a72' : '#c9492c',
  ])
  const body = takes
    .map(({ id, start, contacts, states = [] }, i) => {
      const segments = [...states, ...contacts]
        .map(
          ([a, b, k = 'Contact']) =>
            '<i class="' +
            (i && k === 'Contact' ? 'contact' : '') +
            '" title="' +
            k +
            ' · ' +
            a +
            '–' +
            b +
            ' s" style="left:' +
            (100 * (a - start)) / length +
            '%;width:' +
            (100 * (b - a)) / length +
            '%;--c:' +
            colors[k] +
            '"></i>',
        )
        .join('')
      const cam = grid
        ? trackedViews({ id, label: items[i][1], tone: items[i][4] }, clips[id], true)
        : views(clips, items[i], 'stack')
      return '<div>' + cam + '<div class="decisionLane">' + segments + '</div></div>'
    })
    .join('')
  const html =
    stage('PointGoal · Moderate', 'Independent clocks') +
    '<div class="views two">' +
    body +
    '</div><div class="decisionKey">' +
    key +
    '</div>'
  let tracks
  const control = player(el, html, length, (t) => {
    if (!tracks) {
      const boxes = [...el.querySelectorAll('.vs')]
      const draw = grid
        ? boxes.map((box, i) => tracking(box, scene, clips[takes[i].id], takes[i].start, length, grid))
        : [attach(el, items)]
      const stamps = boxes.map((box) => box.querySelector('.flag'))
      const huds = boxes.map((box, i) => hud(box.querySelector('.cam.tpv'), i === 1))
      const stateAt = (i, now) => {
        if (!i) return 'OFF'
        const hit = (takes[i].states || []).find(([a, b]) => a <= now && now < b + 0.05)
        return hit ? hit[2] : 'MONITOR'
      }
      tracks = (time) => {
        el.style.setProperty('--playhead', (100 * time) / length + '%')
        draw.forEach((fn) => fn(time))
        takes.forEach(({ start, contacts }, i) => {
          const now = start + Math.min(time, length - 0.05) + 1e-6
          const flag = stamps[i]
          if (flag.textContent !== 'Contact') flag.textContent = 'Contact'
          flag.classList.toggle(
            'show',
            contacts.some(([a, b]) => a <= now && now < b),
          )
          huds[i](stateAt(i, now), {
            history: Array.from({ length: 20 }, (_, j) => (now - (19 - j) * 0.1 >= start ? stateAt(i, now - (19 - j) * 0.1) : '')),
          })
        })
      }
    }
    tracks(t)
  })
  const marks = new Map()
  for (const { start, contacts, when, states } of takes) {
    function note(time, kind, label) {
      const at = +(time - start).toFixed(2)
      const text = label + ' · ' + time.toFixed(1) + ' s'
      if (marks.has(at)) marks.get(at)[2] += ' / ' + text
      else marks.set(at, [at, kind, text])
    }
    for (const [a] of contacts) note(a, '', 'Contact')
    if (states) note(when, 'goal', 'RESELECT')
  }
  control.ticks(marks.values())
  return control
}
