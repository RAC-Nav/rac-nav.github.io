const GROUPS = [
  ['outdoor', 'Outdoor', '#5082ad', 1550003],
  ['indoor', 'Indoor', '#388a81', 56937],
  ['mixed', 'Mixed', '#bd803e', 94072],
]
// Each row has a wide shot. Stagger its position across the gallery.
const BANDS = {
  outdoor: [[5, 0, 'DowntownWest'], [6, 3, 'RussianWinterTownDemo01'], [6, 5, 'JapanTrainStation_Optimised']],
  indoor: [[4, 3, 'Brass_Gardens'], [4, 1, 'Hotel_Corridor'], [4, 2, 'SwimmingPool']],
  mixed: [[3, 0, 'Old_Factory_01']],
}
const fmt = (n, d = 0) => n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })

// Composition of the benchmark by scene type. Extents follow the paper figure.
export function sceneStats(root, scenes) {
  const rows = GROUPS.map(([key, name, color, area]) => {
    const group = Object.values(scenes).filter(s => s.type === key)
    const sum = prop => group.reduce((n, scene) => n + scene[prop], 0)
    return { name, color, values: [area, group.length, sum('routes'), sum('length') / 1000] }
  })
  const totals = rows[0].values.map((_, i) => rows.reduce((n, row) => n + row.values[i], 0))
  const metrics = ['Area (m²)','Scenes','Routes','Length (km)']
  function cells(values) {
    return values.map((v,k)=>`<div><small>${metrics[k]}</small>${fmt(v,k===3?1:0)}<i style="--share:${100*v/totals[k]}%"></i></div>`).join('')
  }
  root.innerHTML = `<div class="sceneRow sceneHeader"><span>Environment</span>${metrics.map(m=>`<span>${m}</span>`).join('')}<span>Route length · median</span></div>
    ${rows.map(({name,color,values},i)=>`<div class="sceneRow" style="--hue:${color}"><b>${['🌳','🛋️','🏡'][i]} ${name}</b>${cells(values)}<div class="ridge"></div></div>`).join('')}
    <div class="sceneRow sceneTotal"><b>Total</b>${cells(totals)}<div class="metres">${[0,30,60,90,120,150,180].map(v=>`<span>${v} m</span>`).join('')}</div></div>`
  routeSwarm(root, scenes)
}

async function routeSwarm(root, scenes) {
  const list = []
  await Promise.all(
    Object.keys(scenes).map(async (k) => {
      const [, , paths] = await (await fetch('assets/routes/' + k + '.json')).json()
      paths.forEach(([len], i) => list.push({ k, i, len, type: scenes[k].type }))
    }),
  )
  const W = 520, lane = 60, max = 180
  const x = v => W*v/max
  const axis = [0,30,60,90,120,150,180].map(v=>`<path d="M${x(v)} 4V60" class="grid"/>`).join('')
  const charts = root.querySelectorAll('.ridge')
  GROUPS.forEach(([type, name, color], j) => {
    const v = list.filter((d) => d.type === type).map((d) => d.len).sort((a, b) => a - b)
    const med = v.length % 2 ? v[(v.length - 1) / 2] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2
    const h = 7
    const pts = Array.from({ length: 91 }, (_, i) => {
      const t = (i * max) / 90
      return [t, v.reduce((n, y) => n + Math.exp(-((t - y) ** 2) / (2 * h * h)), 0)]
    })
    const peak = Math.max(...pts.map((p) => p[1]))
    const base = lane
    const line = pts.map(([t, d], i) => (i ? 'L' : 'M') + x(t).toFixed(1) + ' ' + (base - (d / peak) * (lane - 22)).toFixed(1)).join('')
    charts[j].innerHTML = `<svg viewBox="0 0 520 62" role="img" aria-label="${name} route lengths, median ${med.toFixed(0)} m">${axis}` +
      '<g class="lane" style="--d:' + j * 140 + 'ms;transform-origin:0 ' + base + 'px"><defs><linearGradient id="rg' + j + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + color + '" stop-opacity=".55"/><stop offset="1" stop-color="' + color + '" stop-opacity=".05"/></linearGradient></defs>' +
      '<path d="' + line + 'L' + x(max) + ' ' + base + 'L' + x(0) + ' ' + base + 'Z" fill="url(#rg' + j + ')"/>' +
      '<path d="' + line + '" fill="none" stroke="' + color + '" stroke-width="1.6"/>' +
      v.map((y) => '<path d="M' + x(y).toFixed(1) + ' ' + base + 'v-4" stroke="' + color + '" class="tick"/>').join('') +
      '<path d="M' + x(med) + ' ' + (base - lane + 17) + 'V' + base + '" class="med" stroke="' + color + '"/>' +
      '<text x="' + x(med) + '" y="' + (base - lane + 14) + '" class="medT" text-anchor="middle">' + med.toFixed(0) + ' m</text>' +
      '</g></svg><div class="mobileAxis"><span>0 m</span><span>60 m</span><span>120 m</span><span>180 m</span></div>'
  })
}

// Covers group by scene type. Every tile previews its replay while on screen.
export function atlas(root, scenes, names, inspect, reduce) {
  root.innerHTML = GROUPS.map(([key, title, color]) => {
    const ids = Object.keys(names).filter(k => scenes[k].type === key)
    const bands = BANDS[key]
    const others = ids.filter(k => !bands.some(([, , lead]) => lead === k))
    const rows = bands.map(([size, index, lead], i) => {
      const row = others.splice(0, i === bands.length - 1 ? others.length : size - 1)
      row.splice(index, 0, lead)
      return `<div class="filmBand" style="--siblings:${row.length - 1}">${row.map(k =>
        `<button class="tile${k === lead ? ' lead' : ''}" data-map="${k}">
          <img loading="lazy" decoding="async" src="assets/scenes/${k}.webp" alt="">
          <b>${names[k]}<small>${scenes[k].routes} routes · ${(scenes[k].length / 1000).toFixed(2)} km</small></b>
        </button>`).join('')}</div>`
    })
    const routes = ids.reduce((n, k) => n + scenes[k].routes, 0)
    const km = ids.reduce((n, k) => n + scenes[k].length / 1000, 0)
    return `<section class="shelf ${key}" style="--hue:${color}">
      <h3><i></i>${title}<b>${ids.length}</b><span>${routes} routes · ${km.toFixed(1)} km</span></h3>
      <div class="filmGrid">${rows.join('')}</div>
    </section>`
  }).join('')
  const entrance = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue
      entrance.unobserve(e.target)
      const band = e.target
      const tiles = [...band.children]
      const center = tiles.indexOf(band.querySelector('.lead'))
      tiles.forEach((tile, i) => {
        const d = i - center
        tile.animate([
          { opacity: 0, transform: `translate(${-d * 14}%, 15%) scale(.91)` },
          { opacity: 1, transform: 'none' },
        ], { duration: 640, delay: Math.abs(d) * 65, fill: 'backwards', easing: 'cubic-bezier(.18,.78,.22,1)' })
      })
    }
  })
  if (!reduce) root.querySelectorAll('.filmBand').forEach(row => entrance.observe(row))
  for (const tile of root.querySelectorAll('.tile')) {
    tile.onclick = () => inspect(tile.dataset.map)
  }
}

// Photographs are examples. The bars count every pedestrian in the release,
// including members of coordinated groups. Moderate is nested within High.
export function activities(root, data) {
  const categories = [
    ['mobile_journey', 'Moving', ['companion_walk', 'stop_resume', 'independent_flow']],
    ['stationary_activity', 'Stationary', ['conversation', 'phone', 'reading']],
  ]
  const labels = {
    companion_walk: 'Walking together',
    stop_resume: 'Pause and resume',
    independent_flow: 'Walking alone',
    conversation: 'Conversation',
    phone: 'Phone',
    reading: 'Reading',
    activity_then_leave: 'Talk, then leave',
    rendezvous_walk_split: 'Meet, walk, split',
    standing_wait: 'Standing',
    drinking: 'Drinking',
    photo: 'Photography',
    object_interaction: 'Holding objects',
    seated_rest: 'Sitting',
  }
  const emoji = {companion_walk:'👫',stop_resume:'⏯️',independent_flow:'🚶',conversation:'💬',phone:'📱',reading:'📖',activity_then_leave:'🗣️',rendezvous_walk_split:'🤝',standing_wait:'🧍',drinking:'☕',photo:'📷',object_interaction:'🛍️',seated_rest:'🪑'}
  const format = new Intl.NumberFormat('en-US').format
  const rows = Object.entries(data).map(([key, counts]) => {
    const [group, id] = key.split(':')
    return { group, id, ...counts }
  })
  const max = Math.max(...rows.map((r) => r.high))
  const all = rows.reduce((n, r) => n + r.high, 0)
  const share = categories.map(([g]) => rows.filter((r) => r.group === g).reduce((n, r) => n + r.high, 0) / all)
  root.innerHTML =
    `<header class="behHead"><h3>Pedestrian behavior</h3>
      <span class="behKey"><i class="baseKey"></i>Moderate<i class="addedKey"></i>Added at High</span></header><div class="behGroups">` +
    categories
      .map(([group, name, examples], i) => {
        const subset = rows.filter((r) => r.group === group).sort((a, b) => b.high - a.high)
        const photos = examples.map((id) => '<figure><img loading="lazy" src="assets/activities/' + id + '.webp" alt="' + labels[id] + '"><figcaption>' + labels[id] + '</figcaption></figure>').join('')
        const tiles = subset
          .map(
            (r) =>
              `<div class="beh"><span><span aria-hidden="true">${emoji[r.id]}</span> ${labels[r.id]}</span><i style="--m:${100*r.moderate/max}%;--h:${100*r.high/max}%"></i><span>${format(r.moderate)}</span><span>${format(r.high)}</span></div>`,
          )
          .join('')
        return `<article class="${group}"><h4 style="--share:${share[i]*100}%">${name}<span>${fmt(Math.round(share[i]*all))} <b>${(share[i]*100).toFixed(1)}%</b></span></h4>
          <div class="behaviorPhotos">${photos}</div>
          <div class="behData"><div class="beh legend"><span>Behavior</span><i></i><span>Moderate</span><span>High</span></div>${tiles}</div></article>`
      })
      .join('') +
    '</div>'
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const finish = new Map()
  const observer = new IntersectionObserver(entries => {
    for (const e of entries) {
      const complete = finish.get(e.target)
      if (complete) { complete(); continue }
      if (!e.isIntersecting) continue
      const bars = [...e.target.querySelectorAll('.beh:not(.legend)')].map(row => {
        const [base,total] = row.querySelectorAll(':scope > span:not(:first-child)')
        return {row,base,total,m:Number(base.textContent.replace(',', '')),h:Number(total.textContent.replace(',', ''))}
      })
      const start = performance.now()
      e.target.closest('article').classList.add('counting')
      const ease = t => 1-(1-Math.min(1,Math.max(0,t)))**3
      let raf
      const end = start + 1500 + bars.length * 55
      finish.set(e.target, () => {
        cancelAnimationFrame(raf)
        grow(end)
      })
      function grow(now) {
        bars.forEach(({row,base,total,m,h},j) => {
          const t = now-start-j*55
          const first = ease(t/660), extra = ease((t-760)/720)
          row.style.setProperty('--growth',first)
          row.style.setProperty('--extra',extra)
          base.textContent = format(Math.round(m*first))
          total.textContent = format(Math.round(m*first+(h-m)*extra))
        })
        if (now < end) raf = requestAnimationFrame(grow)
        else {
          observer.unobserve(e.target)
          finish.delete(e.target)
        }
      }
      raf = requestAnimationFrame(grow)
    }
  })
  root.querySelectorAll('.behData').forEach(el => observer.observe(el))
}

// Replay positions use the same fixed aerial crop as the two paths.
export function footprint(root, model, reduce, run) {
  const { flux, astra, start, goal } = model
  root.innerHTML = `
    <figcaption>
      <div class="scoreSteps" role="group" aria-label="Scoring steps">
        ${['reach','avoid','comply'].map(k => `<button class="${k}"><svg aria-hidden="true"><use href="#i-${k}"/></svg>${k[0].toUpperCase() + k.slice(1)}</button>`).join('')}
      </div>
      <div class="traceKey">
        <span><i></i>FLUX</span>
        <span><i></i>GPT-6.2 Astra + FLUX</span>
      </div>
    </figcaption>
    <div class="scrim"><div class="scoreMap">
      <img src="assets/hero/fountain.webp" loading="lazy" alt="Two runs through the same park in Downtown West. FLUX takes a shortcut over the lawn. The delegated route follows more of the walkway.">
      <svg class="paths" viewBox="0 0 1920 640" aria-hidden="true">
        <g fill="none" stroke-linejoin="round" stroke-linecap="round">
          <path stroke="var(--flux-route)" d="${flux}"/>
          <path stroke="var(--astra-route)" d="${astra}"/>
        </g>
        <circle class="position" r="15" fill="var(--flux-route)" stroke="white" stroke-width="4"/>
        <g transform="translate(${start.join(' ')})"><g class="routeMarker">
          <title>Start</title>
          <circle r="29" fill="#fff"/>
          <circle r="23" fill="#24465e"/>
          <path fill="white" stroke="none" d="M-16 0L12 -12L6 0L12 12Z"/>
        </g></g>
        <g transform="translate(${goal.join(' ')})"><g class="routeMarker">
          <title>Goal</title>
          <path fill="#24465e" stroke="white" stroke-width="5" d="M0 0Q-30 -28 -30 -46A30 30 0 1 1 30 -46Q30 -28 0 0Z"/>
          <path fill="white" stroke="none" d="M-11 -30V-61H-8V-59H14L8 -51L14 -43H-8V-30Z"/>
        </g></g>
      </svg>

    </div></div>`
  const stage = root.closest('.scoreStage')
  const scrim = root.querySelector('.scrim')
  const steps = [...root.querySelectorAll('.scoreSteps button')]
  const paths = root.querySelectorAll('.paths > g:first-child > path')
  const chapters = [
    ['avoid', 6, 1, 'First contact at 8.6 s', 'FLUX initiates four contacts. Astra + FLUX initiates two.'],
    ['comply', 85, 2, 'Shortcut across the lawn', 'Only Astra + FLUX clears the 80% threshold.'],
    ['reach', 97.4, 0, 'Arrival at 102.4 s', 'Both arrive. Neither passes the contact check.'],
  ]
  scrim.insertAdjacentHTML('beforeend', `<div class="replayPair">
    ${chapters.map(([id,,,label])=>`<video muted playsinline preload="auto" data-src="assets/media/park-${id}.mp4" aria-label="${label}"></video>`).join('')}
    <span>Third person</span><span>First person</span></div>`)
  root.insertAdjacentHTML('beforeend', `<div class="parkBar"><button></button><strong></strong><span></span><time></time></div><div class="parkProgress"></div>`)
  const videos = [...scrim.querySelectorAll('video')]
  const control = root.querySelector('.parkBar button')
  const time = root.querySelector('time')
  const progress = root.querySelector('.parkProgress')
  const label = root.querySelector('.parkBar strong')
  const caption = root.querySelector('.parkBar span')
  const dot = root.querySelector('.position')
  // The recorded crop is 220 px taller above the route than the web figure.
  const point = t => run.track[Math.min(run.track.length-1,Math.round(t*10))]
  function locate(t) {
    const [,x,y] = point(t)
    dot.setAttribute('cx', x)
    dot.setAttribute('cy', y + start[1] - run.track[0][2])
  }
  paths.forEach(path => path.setAttribute('pathLength', 1))
  let index = -1, paused = !!reduce, done = false, visible = false, elapsed = 0, last, raf, stalled = 0, closing = 0
  function scene(i) {
    videos.forEach(v => { v.pause(); v.hidden = true })
    index = i
    elapsed = stalled = closing = 0
    const chapter = chapters[i]
    const step = chapter?.[2] ?? -1
    stage.dataset.step = step
    steps.forEach((b,j) => b.setAttribute('aria-pressed',j===step))
    label.textContent = chapter?.[3] ?? (done ? 'Neither run qualifies' : 'Downtown West')
    caption.textContent = chapter?.[4] ?? (done ? 'Both arrive, but both initiate contact.' : '')
    time.textContent = chapter ? 'FLUX · '+chapter[1].toFixed(1)+' s' : ''
    paths.forEach(path=>path.style.strokeDasharray='none')
    scrim.classList.remove('playing')
    dot.classList.remove('contact')
    dot.style.display = chapter ? '' : 'none'
    if (chapter) {
      locate(chapter[1])
      const [,x,y] = point(chapter[1])
      const pair = scrim.querySelector('.replayPair')
      pair.classList.toggle('west', x > 960)
      // Measure the popup in the map frame, before applying the zoom.
      const map = dot.ownerSVGElement
      pair.style.transformOrigin = `${x/1920*map.clientWidth-pair.offsetLeft}px ${(y-run.track[0][2]+start[1])/640*map.clientHeight-pair.offsetTop}px`
      const v = videos[i]
      v.hidden = false
      if (!v.src) v.src = v.dataset.src
      else v.currentTime = 0
    }
    sync()
  }
  function tick(now) {
    const delta = last ? Math.min(100,now-last) : 0
    last = now
    elapsed += delta
    if (index < 0) {
      paths.forEach(p => p.style.strokeDasharray = Math.min(1,elapsed/2100)+' 1')
      progress.style.setProperty('--pct',Math.min(1,elapsed/2700)/4)
      if (elapsed >= 2700) return scene(0)
    } else {
      const v = videos[index]
      const t = chapters[index][1] + v.currentTime
      locate(t)
      const contact = index===0 && Math.abs(t-run.contacts[0][0]) < .32
      dot.classList.toggle('contact',contact)
      time.textContent = 'FLUX · '+t.toFixed(1)+' s'
      progress.style.setProperty('--pct',(1+index+v.currentTime/5)/4)
      if (!closing && elapsed >= 420 && v.readyState >= 2 && !scrim.classList.contains('playing')) {
        scrim.classList.add('playing')
        v.playbackRate = 1.25
        v.play().catch(e=>{ if(e.name==='NotAllowedError') {paused=true; sync()} })
      }
      if (v.paused || v.readyState < 3) stalled += delta
      else stalled = 0
      if (v.ended || v.error || stalled > 6500) {
        closing += delta
        if (closing >= 240) scrim.classList.remove('playing')
      }
      if (closing >= 640) {
        if (index < 2) return scene(index+1)
        done = true
        progress.style.setProperty('--pct',1)
        return scene(-1)
      }
    }
    raf = requestAnimationFrame(tick)
  }
  function sync() {
    cancelAnimationFrame(raf)
    last = null
    const finished = index < 0 && done
    scrim.classList.toggle('summary', finished || (index < 0 && paused && !elapsed))
    control.textContent = finished ? '↻ Replay' : paused ? '▶ Play' : 'Ⅱ Pause'
    const active = visible && !document.hidden && !document.querySelector('dialog[open]') && !paused && !finished
    if (active) {
      if (!closing && scrim.classList.contains('playing')) videos[index].play().catch(()=>{})
      raf = requestAnimationFrame(tick)
    } else videos[index]?.pause()
  }
  control.onclick = () => {
    if (index < 0 && done) { done=false; paused=false; scene(-1) }
    else { paused=!paused; sync() }
  }
  steps.forEach((button,j)=>button.onclick=()=>{
    paused=false
    scene(chapters.findIndex(c=>c[2]===j))
  })
  scene(-1)
  new IntersectionObserver(([e])=>{
    visible = e.intersectionRatio >= .55
    sync()
  },{threshold:.55}).observe(scrim)
  document.addEventListener('visibilitychange',sync)
  new MutationObserver(sync).observe(document.querySelector('dialog'),{attributes:true,attributeFilter:['open']})
}

// The counts are totals across the benchmark, not people in one frame.
export function crowdField(root, counts) {
  const total = level => Object.values(counts).reduce((n,r) => n + r[level],0)
  root.innerHTML = ['Static','Moderate','High'].map((label,i) =>
    `<div><b>${label}</b><span>${fmt(i ? total(label.toLowerCase()) : 0)}</span><i style="--fill:${i*50}%"></i></div>`
  ).join('')
}
