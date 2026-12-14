// The animation expands a single logged decision into four illustrative stages.
const clamp = (x) => Math.min(1, Math.max(0, x))
function ease(x) {
  const u = clamp(x)
  return u * u * (3 - 2 * u)
}
const TAU = 2 * Math.PI
const frames = ['Observe', 'Plan ahead', 'Screen paths', 'Act']
const scenes = [
  ['RussianWinterTownDemo01', 'Russian Winter Town'],
  ['ModularBuilding', 'Modular Building'],
]
const icon = (id) => '<svg aria-hidden="true"><use href="#i-' + id + '"/></svg>'

// Orthographic projection of the measured local coordinates, in meters.
// Camera orbits the robot. Forward, left and height remain independent axes.
export function drawWorld(ctx, record, t, yaw, pitch) {
  const { people, paths, native, selected } = record
  const cool = '#4279bc',
    green = '#00856f',
    warm = '#d45138'
  const fallback = record.state === 'DWA'
  const enter = ease((t - 0.8) / 1.8)
  const screen = ease((t - 2.02) / 0.65)
  const commit = ease((t - 3.01) / 0.57)
  const phase = Math.sin((t * TAU) / 4)
  const azimuth = yaw + (fallback ? 0.28 : 0.75) + 0.19 * phase
  const tilt = pitch + 0.69 + 0.25 * ease((t - 1.3) / 1.5) - 0.25 * ease((t - 3.5) / 0.5)
  const cos = Math.cos(azimuth),
    sin = Math.sin(azimuth)
  const s = 94 + 5 * phase
  const project = ([f, l, z = 0]) => [
    356 + s * (f * sin - l * cos),
    386 - s * ((f * cos + l * sin) * Math.sin(tilt) + z * Math.cos(tilt)),
  ]
  ctx.clearRect(0, 0, 800, 490)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  function line(points, color, w = 1, alpha = 1, dash = []) {
    if (points.length < 2 || alpha <= 0) return
    ctx.beginPath()
    points.forEach((p, i) => (i ? ctx.lineTo(...project(p)) : ctx.moveTo(...project(p))))
    ctx.setLineDash(dash)
    ctx.strokeStyle = color
    ctx.lineWidth = w
    ctx.globalAlpha = clamp(alpha)
    ctx.stroke()
    ctx.globalAlpha = 1
    ctx.setLineDash([])
  }
  function disc(p, r, fill, alpha = 1) {
    ctx.beginPath()
    ctx.arc(...project(p), r, 0, TAU)
    ctx.fillStyle = fill
    ctx.globalAlpha = clamp(alpha)
    ctx.fill()
    ctx.globalAlpha = 1
  }
  function ring([f, l], r, color, alpha, w = 1, dash = []) {
    const points = Array.from({ length: 81 }, (_, i) => [
      f + r * Math.cos((TAU * i) / 80),
      l + r * Math.sin((TAU * i) / 80),
    ])
    line(points, color, w, alpha, dash)
  }
  function trace(path, progress, color, width, alpha) {
    const k = clamp(progress) * path.length
    const i = Math.floor(k),
      points = [[0, 0], ...path.slice(0, i)]
    if (i < path.length) points.push(points.at(-1).map((a, j) => a + (path[i][j] - a) * (k - i)))
    line(points, color, width, alpha)
    return points.at(-1)
  }
  for (let i = -12; i < 15; i++) {
    const v = i / 2
    line(
      [
        [v, -7],
        [v, 7],
      ],
      cool,
      1,
      i % 2 ? 0.07 : 0.13,
    )
    line(
      [
        [-5, v],
        [9, v],
      ],
      cool,
      1,
      i % 2 ? 0.07 : 0.13,
    )
  }
  for (let i = 1; i <= 5; i++) {
    ring([0, 0], i, cool, 0.3, 1.2, [5, 6])
    if (i < 4) {
      const [x, y] = project([0, i])
      ctx.fillStyle = '#647993'
      ctx.font = '14px ui-monospace,monospace'
      ctx.fillText(i + ' m', x - 12, y + 19)
    }
  }
  ring([0, 0], ((t * 1.7) % 1) * 5, cool, 0.35 * (1 - ((t * 1.7) % 1)), 2)
  for (const [f, l] of people) {
    const [x, y] = project([f, l])
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(1, Math.sin(tilt))
    const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, s * 0.85)
    grad.addColorStop(0, '#fc70470a')
    grad.addColorStop(1, '#ff874747')
    ctx.globalAlpha = screen
    ctx.fillStyle = grad
    ctx.beginPath()
    ctx.arc(0, 0, s * 0.85, 0, TAU)
    ctx.fill()
    ctx.restore()
    ring([f, l], 0.85, warm, screen * 0.95, 1.8, [7, 5])
    ring([f, l], 0.22, warm, 0.9, 2)
  }
  paths.forEach((p, i) => {
    const progress = 0.2 + 0.8 * ease((t - 1.08 - i * 0.025) / 0.62)
    const end = trace(p, progress, cool, 2.1, (0.24 + 0.43 * enter) * (1 - 0.62 * screen))
    disc(end, 2.7, cool, 0.7 * (1 - 0.65 * screen))
  })
  const proposed = trace(native, ease((t - 1.3) / 0.65), screen > 0.25 ? warm : cool, 4, 0.95)
  if (screen > 0.2) {
    const [f, l] = proposed
    line(
      [
        [f - 0.11, l - 0.11],
        [f + 0.11, l + 0.11],
      ],
      warm,
      3,
      screen,
    )
    line(
      [
        [f - 0.11, l + 0.11],
        [f + 0.11, l - 0.11],
      ],
      warm,
      3,
      screen,
    )
  }
  if (commit > 0) {
    const tip = trace(selected, commit, green, 14, 0.15)
    trace(selected, commit, green, 5, 1)
    disc(tip, 10, green, 0.25)
    disc(tip, 5, green)
  }
  // Upright pedestrian glyphs stand on replayed positions. The rings are metric.
  for (const [f, l] of people) {
    const [x, y] = project([f, l])
    ctx.save()
    ctx.translate(x, y)
    const h = 1 - 0.35 * screen
    ctx.scale(h, h)
    ctx.shadowColor = '#ff89549c'
    ctx.shadowBlur = 12
    ctx.fillStyle = '#ffaf82'
    ctx.beginPath()
    ctx.arc(0, -48, 7, 0, TAU)
    ctx.fill()
    ctx.strokeStyle = '#ffaf82'
    ctx.lineWidth = 5
    for (const u of [-1, 1]) {
      ctx.beginPath()
      ctx.moveTo(0, -36)
      ctx.lineTo(8 * u, -33)
      ctx.lineTo(10 * u, -21)
      ctx.moveTo(0, -22)
      ctx.lineTo(4 * u, -15)
      ctx.lineTo(6 * u, -3)
      ctx.stroke()
    }
    ctx.lineWidth = 12
    ctx.beginPath()
    ctx.moveTo(0, -34)
    ctx.lineTo(0, -23)
    ctx.stroke()
    ctx.restore()
  }
  // Four-legged base, oriented along the forward axis.
  ring([0, 0], 0.43, green, 0.6, 1.5)
  for (const f of [-0.19, 0.19])
    for (const l of [-0.15, 0.15]) {
      line(
        [
          [f, l, 0.35],
          [f - 0.08, l, 0.18],
          [f, l, 0],
        ],
        '#172937',
        9,
      )
      line(
        [
          [f, l, 0.35],
          [f - 0.08, l, 0.18],
          [f, l, 0],
        ],
        '#bed8e9',
        4,
      )
    }
  line(
    [
      [-0.22, 0, 0.33],
      [0.2, 0, 0.33],
    ],
    '#5b7286',
    23,
  )
  line(
    [
      [-0.22, 0, 0.41],
      [0.2, 0, 0.41],
    ],
    '#eff9ff',
    22,
  )
  disc([0.23, 0, 0.42], 6, '#152333')
  disc([0.25, 0, 0.42], 3, green)
}

export async function harness(root, reduce) {
  const $ = (s) => root.querySelector(s)
  const ticks = await fetch('assets/harness/ticks.json').then((r) => r.json())
  root.innerHTML = `
    <div class="labHead"><div class="seg small" role="group" aria-label="Guard example">${scenes.map(([, s]) => '<button>' + s + '</button>').join('')}</div><span class="instant"></span></div>
    <div class="labWorld">
      <div class="signals">
        <div class="snapshots">
          <div class="snapshot reverse"><img alt="Robot and pedestrians at the decision"/></div>
          <div class="snapshot front"><img alt="Forward RGB view"/><svg viewBox="0 0 1920 1080" aria-hidden="true"></svg><i></i></div>
        </div>
        <div class="refill">
          <div class="unit"><b>System 2</b> Frozen LLM</div>
          <div class="queue" aria-hidden="true"><i></i><b>w₁</b><b>w₂</b><b>w₃</b></div>
          <div class="unit"><b>System 1</b> FLUX · 10 Hz</div>
        </div>
      </div>
      <div class="orbit">
        <canvas width="1440" height="882" aria-label="Rotate the 3D trajectory plot by dragging or using arrow keys" tabindex="0"></canvas>
        <div class="labLegend"><span>FLUX</span><span>Conflict</span><span>Selected</span></div>
        <button class="recenter" title="Reset viewpoint" aria-label="Reset viewpoint">⟲</button>
        <strong class="decision"></strong>
      </div>
    </div>
    <div class="labFoot">
      <button class="motion"></button>
      <div class="labWords"><b></b><p></p></div>
      <div class="beats">
        <input type="range" min="0" max="3.999" step=".001" aria-label="Decision walkthrough">
        <div>${frames.map((l) => '<button>' + l + '</button>').join('')}</div>
      </div>
    </div>`
  const canvas = $('canvas'),
    ctx = canvas.getContext('2d')
  ctx.scale(1.8, 1.8)
  const choices = [...root.querySelectorAll('.labHead button')]
  const buttons = [...root.querySelectorAll('.beats button')]
  const slider = $('input')
  let record,
    t = reduce ? 3.8 : 0,
    play = !reduce,
    visible = false,
    raf = 0,
    prev = 0,
    yaw = 0,
    pitch = 0,
    drag = null
  function render() {
    const phase = Math.floor(t),
      which = record.state === 'DWA'
    const descriptions = [
      'The robot observes the scene with RGB-D and odometry. Pedestrian tracks feed the guard.',
      'The LLM refills 1–3 waypoints asynchronously. FLUX proposes 16 paths at each 10 Hz tick.',
      'The guard checks 3.5 s ahead. The preferred path enters a pedestrian’s 0.85 m margin.',
      which
        ? 'All 16 candidates fail the check. A dynamic window search finds a turning arc.'
        : 'A different FLUX candidate clears the pedestrian margin. The guard switches paths.',
    ]
    if (root.dataset.phase !== String(phase)) {
      root.dataset.phase = phase
      $('.labWords b').textContent =
        '0' +
        (phase + 1) +
        '   ' +
        ['Onboard perception', 'Two clocks', 'Predictive guard', which ? 'DWA fallback' : 'Reselect'][phase]
      $('.labWords p').textContent = descriptions[phase]
      buttons.forEach((b, i) => b.setAttribute('aria-pressed', i === phase))
    }
    slider.value = t
    slider.setAttribute('aria-valuetext', frames[phase])
    root.style.setProperty('--time', (t / 4) * 100 + '%')
    root.style.setProperty('--scan', clamp(t * 1.6) * 100 + '%')
    root.style.setProperty('--arrive', ease((t - 0.1) * 2))
    root.style.setProperty('--beam', ((t * 2) % 1) * 100 + '%')
    root.style.setProperty('--turn', ease((t - 2.85) * 2.1) - ease((t - 3.8) * 5))
    drawWorld(ctx, record, t, yaw, pitch)
  }
  function tick(now) {
    if (prev && now - prev < 30) {
      raf = requestAnimationFrame(tick)
      return
    }
    if (prev) t = (t + Math.min(80, now - prev) / 4300) % 4
    prev = now
    render()
    raf = requestAnimationFrame(tick)
  }
  function run() {
    cancelAnimationFrame(raf)
    prev = 0
    if (visible && play && !document.hidden && !document.querySelector('dialog[open]'))
      raf = requestAnimationFrame(tick)
    $('.motion').innerHTML = icon(play ? 'pause' : 'play')
    $('.motion').setAttribute('aria-label', play ? 'Pause walkthrough' : 'Play walkthrough')
  }
  function choose(i) {
    const key = scenes[i][0]
    record = ticks[key]
    choices.forEach((b, k) => b.setAttribute('aria-pressed', i === k))
    $('.instant').textContent = 'PointGoal · t = ' + record.time.toFixed(1) + ' s'
    $('.snapshot.front img').src = 'assets/harness/' + key + '_ego.webp'
    $('.snapshot.reverse img').src = 'assets/harness/' + key + '_lo.webp'
    $('.snapshot svg').innerHTML = record.boxes
      .map(([x, y, r, b]) => `<rect x="${x}" y="${y}" width="${r - x}" height="${b - y}" rx="12"/>`)
      .join('')
    $('.decision').textContent = record.state
    delete root.dataset.phase
    yaw = pitch = 0
    render()
  }
  choose(0)
  choices.forEach((b, i) => (b.onclick = () => choose(i)))
  buttons.forEach(
    (b, i) =>
      (b.onclick = () => {
        t = i + 0.79
        play = false
        run()
        render()
      }),
  )
  slider.oninput = () => {
    t = Number(slider.value)
    play = false
    run()
    render()
  }
  $('.motion').onclick = () => {
    play = !play
    run()
  }
  $('.recenter').onclick = () => {
    yaw = pitch = 0
    render()
  }
  function orbit(dx, dy) {
    yaw += dx
    pitch = Math.min(0.42, Math.max(-0.28, pitch + dy))
    render()
  }
  canvas.onpointerdown = (e) => {
    drag = e
    canvas.setPointerCapture(e.pointerId)
  }
  canvas.onpointermove = (e) => {
    if (drag) {
      orbit((e.clientX - drag.clientX) * 0.007, (e.clientY - drag.clientY) * 0.005)
      drag = e
    }
  }
  canvas.onlostpointercapture = () => {
    drag = null
  }
  canvas.onkeydown = (e) => {
    const d = { ArrowRight: [0.12, 0], ArrowLeft: [-0.12, 0], ArrowUp: [0, 0.06], ArrowDown: [0, -0.06] }[
      e.key
    ]
    if (d) {
      e.preventDefault()
      orbit(...d)
    }
  }
  new IntersectionObserver(
    ([e]) => {
      visible = e.isIntersecting && e.intersectionRatio >= 0.24
      run()
    },
    { threshold: 0.24 },
  ).observe(root)
  document.addEventListener('visibilitychange', run)
  new MutationObserver(run).observe(document.querySelector('dialog'), {
    attributes: true,
    attributeFilter: ['open'],
  })
  run()
}
