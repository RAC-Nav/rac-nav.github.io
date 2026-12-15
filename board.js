const metrics = {
  sr: ['SR', 'Arrival rate (%)', 1],
  safe: ['SafeSR', 'Arrival without robot-initiated contact (%)', 1],
  dcr: ['DCR', 'Distance on permitted ground (%) · — when no run succeeds', 1],
  rac: ['RAC-SR@80', 'Safe arrivals with ≥80% of distance on permitted ground (%)', 1],
  ped: ['Ped.', 'All pedestrian contacts per episode', 2],
  rc: ['RC', 'Route completion (%)', 1],
  spl: ['SPL', 'Success weighted by path length (%)', 1],
  latency: ['Latency', 'Median model latency (s)', 3],
}
const cols = ['sr', 'safe', 'dcr', 'rac']
const fmt = (v, m) => (v == null ? '—' : v.toFixed(metrics[m][2]))
const tasks = { pg: 'PointGoal', vln: 'VLN' }
const crowd = { static: 'Static', moderate: 'Moderate', high: 'High' }
const icon = (id) => '<svg aria-hidden="true"><use href="#i-' + id + '"/></svg>'
const esc = (s) =>
  String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const csvCell = (s) => '"' + String(s).replaceAll('"', '""') + '"'

// Use a project or one documented affiliation for each method. See logos/NOTICE.txt.
const marksByMethod = {
  iPlanner: 'sair',
  ViPlanner: 'eth',
  Falcon: 'hkust',
  'SocialNav-Map': 'tsinghua',
  CityWalker: 'nyu',
  LiMo: 'eth',
  LoGoPlanner: 'tsinghua',
  NavDP: 'shlab',
  NavOL: 'fudan',
  'X-NavDP': 'fudan',
  FLUX: 'hkust',
  SocialNav: 'alibaba',
  'FlowPilot-DST': 'ucla',
  NaVid: 'pku',
  'Uni-NaVid': 'pku',
  NaVILA: 'ucsd',
  StreamVLN: 'shlab',
  'InternVLA-N1': 'shlab',
  DualVLN: 'shlab',
  'LightNav-0': 'light',
  'NavGPT VLA': 'metacog',
  NaVIDA: 'sustech',
  AwareVLN: 'tsinghua',
  JanusVLN: 'alibaba',
  OmniNav: 'alibaba',
  'RynnBrain 1.1-9B': 'rynnbrain',
  'Human teleoperation': 'game-console',
  'Oracle + FLUX': 'waypoint',
}
export function modelMark(name) {
  const file =
    marksByMethod[name] ||
    (name.startsWith('Claude ')
      ? 'logo-claude'
      : name.startsWith('GPT-')
        ? 'logo-openai'
        : name.startsWith('Qwen')
          ? 'qwen'
          : '')
  if (!file) return ''
  return `<img class="modelLogo ${file}" src="assets/logos/${file}.svg" alt="">`
}
const LEVELS = [
  ['static', 'Static', '0'],
  ['moderate', 'Moderate', '3,900'],
  ['high', 'High', '7,800'],
]
export function leaderboard(root, data, methods) {
  const paired = data.filter((r) => r.mode === 'paired')
  let sort = 'moderate', metric = 'safe'
  const isRef = (r) => r.group === 'Reference'
  function source(row) {
    if (row.name === 'Oracle + FLUX') return ['—', methods.FLUX?.[1] || '']
    if (row.name === 'Human teleoperation') return ['—', '']
    return methods[label(row)[0]] || ['—', '']
  }
  function label(row) {
    const n = row.name
    if (row.group === 'Frontier LLM' && n.endsWith(' + FLUX')) return [n.slice(0, -7), '+ FLUX']
    return [n, '']
  }
  root.innerHTML = `<div class="metricBar"><div role="group" aria-label="Ranking metric">
    ${['safe','sr','rac','dcr'].map(k => `<button data-metric="${k}">${metrics[k][0]}</button>`).join('')}
    </div><p aria-live="polite"></p></div>
    <div class="boards" id="lbBoards"></div>
    <div class="lbFoot"><p>REF = unranked reference. One route per scene. Simulation paused during inference.</p>
      <button id="lbCsv" aria-label="Download all metrics as CSV">${icon('down')} CSV</button></div>`
  const $ = (s) => root.querySelector(s)
  const entries = (task) => {
    const names = [...new Set(paired.filter((r) => r.task === task && r.name !== 'Human teleoperation').map((r) => r.name))]
    return names.map((name) => {
      const by = Object.fromEntries(LEVELS.map(([lv]) => [lv, paired.find((r) => r.task === task && r.name === name && r.level === lv)]))
      return { name, group: (by.moderate || by.static || by.high).group, task, by }
    })
  }
  const value = (r) => metric === 'dcr' && !r?.sr ? null : r?.[metric]
  const key = (e) => value(e.by[sort])
  function nameCell(e, rank) {
    const r = e.by.moderate || e.by.static
    const [venue, url] = source(r)
    const [name, sub] = label(r)
    const title = url
      ? '<a href="' + url + '"' + (url.startsWith('#') ? '' : ' target="_blank" rel="noopener noreferrer"') + '>' + esc(name) + '</a>'
      : '<span>' + esc(name) + '</span>'
    return `<td class="m"><div class="who" title="${esc(venue)}"><span class="rk">${rank}</span>${modelMark(name)}
      <div class="nm">${title}${sub ? `<small>${esc(sub)}</small>` : ''}</div>${venue && venue !== '—' ? `<em class="venue">${esc(venue)}</em>` : ''}</div></td>`
  }
  // Three crowd levels on a fixed 0–100 scale, so the drop reads across rows.
  function trend(e) {
    const vals = LEVELS.map(([lv]) => value(e.by[lv]))
    if (vals.some((v) => v == null)) return '<td class="trend"></td>'
    const pts = vals.map((v, i) => [6 + i * 26, 31 - v * 0.28])
    return `<td class="trend"><svg viewBox="0 0 64 34" aria-label="${vals.map((v) => fmt(v, metric)).join(' → ')}"><polyline points="${pts.map((p) => p.join(' ')).join(' ')}"/>${pts.map(([x, y], i) => `<circle class="l${i}" cx="${x}" cy="${y}" r="2.6"/>`).join('')}</svg></td>`
  }
  function panel(task, title) {
    const list = entries(task).sort((a, b) => (key(b) ?? -1) - (key(a) ?? -1) || (b.by.moderate?.sr ?? 0) - (a.by.moderate?.sr ?? 0) || a.name.localeCompare(b.name))
    const top = Object.fromEntries(LEVELS.map(([lv]) => [lv,
      Math.max(...list.filter(e => !isRef(e)).map(e => value(e.by[lv]) ?? -1))]))
    let rank = 0,
      seen = 0,
      prev
    const body = list
      .map((e) => {
        let rk = 'REF'
        if (key(e) == null) rk = '—'
        else if (!isRef(e)) {
          seen++
          if (key(e) !== prev) rank = seen
          prev = key(e)
          rk = rank
        }

        return (
          '<tr class="' + [isRef(e) ? 'ref' : '', !isRef(e) && rk <= 3 ? 'r' + rk : ''].join(' ') + '">' +
          nameCell(e, rk) +
          LEVELS.map(([lv]) => {
            const v = value(e.by[lv])
            const best = !isRef(e) && v > 0 && v === top[lv]
            return `<td class="${lv === sort ? 'sorted' : ''} ${best ? 'best' : ''}">${fmt(v, metric)}</td>`
          }).join('') +
          trend(e) +
          '</tr>'
        )
      })
      .join('')
    const head = '<tr><th class="m" scope="col">Method</th>' +
      LEVELS.map(([lv, name, ped]) =>
        `<th scope="col" aria-sort="${sort === lv ? 'descending' : 'none'}"><button data-key="${lv}">${name}${sort === lv ? ' ↓' : ''}<small>${ped}</small></button></th>`
      ).join('') + '<th class="trend" scope="col"><span class="lvKey" aria-label="Static to High"><i class="l0"></i><i class="l1"></i><i class="l2"></i></span></th></tr>'
    return (
      '<section class="panel" data-panel="' + task + '"><header><h3>' + title + '</h3><span>' + list.filter((e) => !isRef(e)).length + ' systems · ' + metrics[metric][0] + ' (%)</span></header>' +
      '<div class="scroller" tabindex="0" aria-label="' + title + ' table"><table class="lb lb3"><colgroup><col class="method"><col span="3" class="density"><col class="trend"></colgroup><thead>' + head + '</thead><tbody>' + body + '</tbody></table></div></section>'
    )
  }
  function render() {
    root.querySelectorAll('[data-metric]').forEach(b => b.setAttribute('aria-pressed', b.dataset.metric === metric))
    $('.metricBar p').textContent = metrics[metric][1]
    $('#lbBoards').innerHTML = Object.entries(tasks)
      .map(([k, t]) => panel(k, t))
      .join('')
  }
  root.addEventListener('click', (ev) => {
    const b = ev.target.closest('button')
    if (!b) return
    if (b.id === 'lbCsv') return csv()
    if (b.dataset.metric) { metric = b.dataset.metric; render() }
    if (b.dataset.key) {
      sort = b.dataset.key
      const panelKey = b.closest('[data-panel]').dataset.panel
      const offsets = Array.from(root.querySelectorAll('.scroller'), el => el.scrollLeft)
      render()
      root.querySelectorAll('.scroller').forEach((el,i) => { el.scrollLeft = offsets[i] })
      root.querySelector(`[data-panel="${panelKey}"] [data-key="${sort}"]`)?.focus({ preventScroll: true })
    }
  })
  function csv() {
    const fields = [...cols, 'ped']
    const out = [
      ['Protocol', 'Task', 'Crowd', 'Method', 'Family', 'Venue', 'Link', ...fields.map((m) => metrics[m][0])],
      ...paired.map((r) => ['Paired-32', tasks[r.task], r.level, r.name, r.group, ...source(r), ...fields.map((m) => r[m] ?? '')]),
    ]
      .map((row) => row.map(csvCell).join(','))
      .join('\r\n')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([out], { type: 'text/csv;charset=utf-8' }))
    a.download = 'RAC-Nav-paired-32.csv'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1500)
  }
  render()
}
