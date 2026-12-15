// RAC-Harness walkthrough in 3D. One recorded guard decision per scene:
// pedestrian positions, the 16 FLUX proposals, the preferred path and the
// executed path are measured in the robot frame (meters). Camera motion, the
// waypoint queue and the pacing of the five chapters are illustrative.
import * as THREE from '../vendor/three.module.min.js'

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
const ease = (x) => {
  const u = clamp(x)
  return u * u * (3 - 2 * u)
}
const icon = (id) => '<svg aria-hidden="true"><use href="#i-' + id + '"/></svg>'
const COOL = new THREE.Color('#64c4ee')
const GREEN = new THREE.Color('#48e5b2')
const RED = new THREE.Color('#ff7869')
const cases = [
  ['ModularBuilding', 'Modular Building'],
  ['RussianWinterTownDemo01', 'Russian Winter Town'],
]
const CH = [
  ['Observe', 3.2],
  ['Plan', 3.6],
  ['Propose', 2.8],
  ['Guard', 3.4],
  ['Act', 4.2],
]
const TOTAL = CH.reduce((n, c) => n + c[1], 0)
const START = CH.map((_, i) => CH.slice(0, i).reduce((n, c) => n + c[1], 0))

// Robot frame: forward f, left l. Three.js: x right, y up, z toward viewer.
const P = (f, l, y = 0) => new THREE.Vector3(-l, y, -f)

function holoMaterial(color, opacity = 0.9) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    uniforms: { uColor: { value: new THREE.Color(color) }, uOpacity: { value: opacity }, uTime: { value: 0 } },
    vertexShader: `varying vec3 vN; varying vec3 vV; varying float vY;
      void main(){ vec4 wp = modelMatrix*vec4(position,1.); vY = position.y; vN = normalize(normalMatrix*normal);
      vec4 mv = viewMatrix*wp; vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `uniform vec3 uColor; uniform float uOpacity; uniform float uTime; varying vec3 vN; varying vec3 vV; varying float vY;
      void main(){ float rim = pow(1.-abs(dot(vN,vV)),2.2); float scan = .55+.45*sin(vY*60.-uTime*6.);
      float a = (0.18+rim*1.1)*(.92+.08*scan)*uOpacity; gl_FragColor = vec4(uColor*(0.7+rim), a); }`,
  })
}

function gridMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uTime: { value: 0 }, uPulse: { value: 0 } },
    vertexShader: `varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `varying vec2 vP; uniform float uTime; uniform float uPulse;
      float line(vec2 p, float s){ vec2 g = abs(fract(p/s-.5)-.5)/fwidth(p/s); return 1.-min(min(g.x,g.y),1.); }
      void main(){ float d = length(vP); float fade = 1.-smoothstep(1.5,9.,d);
        float l = line(vP,.5)*.35 + line(vP,1.)*.55;
        float ring = (1.-smoothstep(0.,.06,abs(d-mod(uTime*1.6,6.))))*(1.-mod(uTime*1.6,6.)/6.)*uPulse;
        vec3 c = vec3(.36,.48,.56);
        gl_FragColor = vec4(c, (l*.32+ring*.5)*fade); }`,
  })
}

function tube(points, radius, color, opacity = 1) {
  const curve = new THREE.CatmullRomCurve3(points)
  const geo = new THREE.TubeGeometry(curve, Math.max(24, points.length * 3), radius, 8, false)
  const mat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity,
    depthWrite: false,
    blending: THREE.NormalBlending,
  })
  const mesh = new THREE.Mesh(geo, mat)
  mesh.userData.count = geo.index.count
  mesh.userData.curve = curve
  return mesh
}
function grow(mesh, p) {
  const n = mesh.userData.count
  // Indices are ordered along the tube: 6 per radial face, 8 faces per ring.
  const step = 6 * 8
  mesh.geometry.setDrawRange(0, Math.floor((n / step) * clamp(p)) * step)
  mesh.visible = p > 0.001
}

function ring(r0, r1, color, opacity) {
  const m = new THREE.Mesh(
    new THREE.RingGeometry(r0, r1, 96),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, blending: THREE.NormalBlending }),
  )
  m.rotation.x = -Math.PI / 2
  return m
}
function dashed(r, color, opacity, dash = 0.12) {
  const pts = Array.from({ length: 129 }, (_, i) => new THREE.Vector3(r * Math.cos((i / 128) * Math.PI * 2), 0, r * Math.sin((i / 128) * Math.PI * 2)))
  const line = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(pts),
    new THREE.LineDashedMaterial({ color, dashSize: dash, gapSize: dash * 0.8, transparent: true, opacity }),
  )
  line.computeLineDistances()
  return line
}


// A pair of fixed snapshots shares one WebGL context, camera choreography and clock.
function worldFor(rec) {
  const scene = new THREE.Scene()
  scene.fog = new THREE.Fog(0x102133, 9, 22)
  const camera = new THREE.PerspectiveCamera(38, 2, 0.05, 80)
  scene.add(new THREE.HemisphereLight(0xbfdcff, 0x0b1626, 1.4))
  const sun = new THREE.DirectionalLight(0xffffff, 1.2)
  sun.position.set(3, 6, 4)
  scene.add(sun)

  // Ground grid, distance rings and the 10 Hz pulse.
  const grid = new THREE.Mesh(new THREE.PlaneGeometry(26, 26), gridMaterial())
  grid.rotation.x = -Math.PI / 2
  scene.add(grid)
  const rings = new THREE.Group()
  for (const r of [1, 2, 3]) rings.add(dashed(r, 0x75b6d6, 0.32, 0.08))
  scene.add(rings)

  // Robot: footprint, heading chevron and a light column. No body model.
  const robot = new THREE.Group()
  robot.add(ring(0.4, 0.45, 0x43dbb5, 0.95))
  robot.add(ring(0, 0.4, 0x43dbb5, 0.1))
  const chev = new THREE.Shape()
  chev.moveTo(0, 0.3)
  chev.lineTo(0.2, -0.16)
  chev.lineTo(0, -0.06)
  chev.lineTo(-0.2, -0.16)
  chev.closePath()
  const arrow = new THREE.Mesh(new THREE.ShapeGeometry(chev), new THREE.MeshBasicMaterial({ color: 0xeefffa, side: THREE.DoubleSide }))
  arrow.rotation.x = -Math.PI / 2
  arrow.position.y = 0.01
  robot.add(arrow)
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.42, 0.45, 1.3, 40, 1, true),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.NormalBlending,
      vertexShader: 'varying float vY; void main(){ vY = position.y; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: 'varying float vY; void main(){ float a = smoothstep(.65,-.65,vY)*.32; gl_FragColor = vec4(.04,.6,.5,a); }',
    }),
  )
  beam.position.y = 0.65
  robot.add(beam)
  scene.add(robot)
  const dynamic = new THREE.Group()
  scene.add(dynamic)
  const isDWA = rec.state === 'DWA'
  // Neutral human silhouettes indicate tracked positions only. The recording
  // does not supply a gait or joint angles for this decision.
  const people = rec.people.map(([f, l]) => {
    const g = new THREE.Group()
    g.position.copy(P(f, l))
    g.rotation.y = Math.atan2(l, f)
    const material = holoMaterial('#c3dbee')
    function limb(a, b, r1, r2) {
      const start = new THREE.Vector3(...a)
      const end = new THREE.Vector3(...b)
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r2, r1, start.distanceTo(end), 10), material)
      m.position.lerpVectors(start, end, 0.5)
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), end.sub(start).normalize())
      g.add(m)
    }
    const head = new THREE.Mesh(new THREE.SphereGeometry(.12, 16, 12), material)
    head.position.y = 1.61
    head.scale.y = 1.17
    g.add(head)
    limb([0,1.35,0], [0,1.52,0], .085, .065)
    const torso = new THREE.Mesh(new THREE.LatheGeometry(
      [[.02,.79],[.17,.84],[.18,.93],[.15,1.06],[.21,1.3],[.21,1.37],[.08,1.44]].map(p => new THREE.Vector2(...p)), 16), material)
    torso.scale.z = .66
    g.add(torso)
    for (const side of [-1, 1]) {
      const knee = [.115*side,.47,.055*side+.04], elbow = [.255*side,1.07,-.05*side]
      limb([.09*side,.87,0], knee, .096,.066)
      limb(knee, [.14*side,.065,.12*side], .068,.043)
      limb([.14*side,.06,.12*side-.035],[.14*side,.045,.12*side+.14],.055,.045)
      limb([.17*side,1.36,0], elbow, .078,.05)
      limb(elbow, [.26*side,.74,.06-.12*side], .055,.035)
    }
    const foot = ring(0.24, 0.3, 0xabc8dd, 0.9)
    foot.position.y = 0.012
    g.add(foot)
    const margin = ring(0, 0.85, 0xa2bed4, 0.16)
    margin.position.y = 0.008
    g.add(margin)
    const edge = dashed(0.85, 0xabc8dd, 0.9, 0.09)
    edge.position.y = 0.014
    g.add(edge)
    dynamic.add(g)
    return { g, material, foot, margin, edge }
  })
  const paths = rec.paths.map((p) => tube([P(0, 0, 0.03), ...p.map(([f, l]) => P(f, l, 0.03))], 0.011, COOL, 0.75))
  paths.forEach((m) => dynamic.add(m))
  const nat = tube([P(0, 0, 0.04), ...rec.native.map(([f, l]) => P(f, l, 0.04))], 0.035, COOL, 1)
  dynamic.add(nat)
  const sel = tube([P(0, 0, 0.05), ...rec.selected.map(([f, l]) => P(f, l, 0.05))], 0.05, GREEN, 1)
  const selGlow = tube([P(0, 0, 0.05), ...rec.selected.map(([f, l]) => P(f, l, 0.05))], 0.11, GREEN, 0.20)
  dynamic.add(sel, selGlow)
  // First point of the preferred path inside a pedestrian margin.
  let hit = rec.native.at(-1)
  for (const q of rec.native) if (rec.people.some(([f, l]) => Math.hypot(q[0] - f, q[1] - l) < 0.85)) { hit = q; break }
  const cross = new THREE.Group()
  for (const s of [1, -1]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.02, 0.06), new THREE.MeshBasicMaterial({ color: RED }))
    bar.rotation.y = (s * Math.PI) / 4
    cross.add(bar)
  }
  cross.position.copy(P(hit[0], hit[1], 0.08))
  const alarm = ring(0.2, 0.26, 0xff7869, 0.9)
  alarm.position.copy(P(hit[0], hit[1], 0.02))
  dynamic.add(cross, alarm)
  // Illustrative waypoint queue ahead of the executed direction.
  const end = rec.selected.at(-1)
  const dir = new THREE.Vector2(end[0], end[1]).normalize()
  const way = [3.2, 5.0, 6.8].map((d, i) => {
    const g = new THREE.Group()
    const pos = P(dir.x * d, dir.y * d)
    g.position.copy(pos)
    const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.105), new THREE.MeshBasicMaterial({ color: 0xb1a2ff }))
    const halo = new THREE.Mesh(new THREE.SphereGeometry(0.24, 24, 16), new THREE.MeshBasicMaterial({ color: 0x83adce, transparent: true, opacity: 0.25, blending: THREE.NormalBlending, depthWrite: false }))
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1, 6), new THREE.MeshBasicMaterial({ color: 0x9fb8fa, transparent: true, opacity: 0.6 }))
    const base = ring(0.12, 0.17, 0x9fb8fa, 0.9)
    base.position.y = 0.01
    g.add(orb, halo, stem, base)
    dynamic.add(g)
    return { g, orb, halo, stem, base, pos }
  })
  // Scene center for camera framing.
  const pts = [...rec.people, ...rec.native, ...rec.selected]
  const cf = pts.reduce((s, p) => s + p[0], 0) / pts.length
  const cl = pts.reduce((s, p) => s + p[1], 0) / pts.length
  const center = P(cf * 0.8, cl * 0.8)

  const world = { people, paths, nat, sel, selGlow, cross, alarm, way, isDWA }
  // Orbit keys per chapter: azimuth and elevation in degrees, distance, target lift.
  const keys = [
    [32, 26, 8.2, [0, 0.8, 0]],
    [-14, 30, 10.5, [0, 1.3, -0.6]],
    [8, 56, 8.2, [0, 0, -0.2]],
    [26, 38, 7.4, [0, 0.3, 0]],
    [-24, 34, 7.8, [0, 0.3, -0.2]],
  ]
  const camPos = new THREE.Vector3(),
    camAt = new THREE.Vector3(),
    tmpA = new THREE.Vector3(),
    tmpB = new THREE.Vector3()

  return (t, ch, u, aspect) => {
    camera.aspect = aspect
    camera.fov = aspect < 1.25 ? 49 : 43
    camera.updateProjectionMatrix()
    const g = (i, a = 0, b = 1) => (ch > i ? 1 : ch < i ? 0 : ease((u - a) / (b - a)))
    const time = t
    // Camera glides between chapter key views.
    const k0 = keys[ch],
      k1 = keys[Math.min(keys.length - 1, ch + 1)]
    const blend = ch < 4 ? ease((u - 0.54) / 0.46) : 0
    const side = center.x >= 0 ? 1 : -1
    const mix = (a, b) => a + (b - a) * blend
    const az = THREE.MathUtils.degToRad(mix(k0[0], k1[0]) * side + Math.sin(time * 0.22) * 4)
    const el = THREE.MathUtils.degToRad(mix(k0[1], k1[1]))
    const dist = mix(k0[2], k1[2]) * (camera.aspect < 1.25 ? 1.08 : 1)
    tmpA.set(...k0[3]).lerp(tmpB.set(...k1[3]), blend)
    camAt.copy(center).add(tmpA)
    camPos.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(dist).add(camAt)
    camera.position.copy(camPos)
    camera.lookAt(camAt)
    camera.updateMatrixWorld()
    grid.material.uniforms.uTime.value = time
    grid.material.uniforms.uPulse.value = ch >= 2 ? 1 : 0.35
    // 01 Observe: people rise, cards fly in.
    const rise = g(0, 0.1, 0.7)
    world.people.forEach((p, i) => {
      const r = ease((rise * 1.4 - i * 0.15))
      p.g.scale.set(1, Math.max(0.001, r), 1)
      p.material.uniforms.uTime.value = time

      p.material.uniforms.uOpacity.value = r

      const m = g(3, 0, 0.45)
      p.margin.material.opacity = 0.10 * m + 0.025 * m * Math.sin(time * 4)
      p.edge.material.opacity = 0.9 * m
      p.margin.scale.setScalar(0.4 + 0.6 * m)
      p.edge.scale.setScalar(0.4 + 0.6 * m)
      p.edge.rotation.y = time * 0.3
    })
    world.way.forEach((w, i) => {
      const d = g(1, 0.3 + i * 0.16, 0.62 + i * 0.16)
      const from = tmpA.set(center.x, 2.5, center.z)
      w.orb.position.set(0, 0.55, 0)
      w.g.position.copy(w.pos).lerp(from, 1 - d)
      w.g.visible = d > 0.01 && ch === 1
      w.orb.position.y = d < 1 ? 0 : 0.55
      w.halo.position.y = w.orb.position.y
      w.halo.scale.setScalar(1 + 0.25 * Math.sin(time * 3 + i))
      w.stem.visible = w.base.visible = d >= 1
      w.stem.position.y = 0.27
      w.stem.scale.y = 0.55

    })
    // 03 Propose: 16 proposals grow from the robot.
    world.paths.forEach((m, i) => {
      grow(m, g(2, 0.05 + i * 0.025, 0.5 + i * 0.025))
      const dim = world.isDWA ? g(3, 0.25, 0.6) : g(4, 0, 0.4)
      m.material.color.copy(COOL).lerp(RED, world.isDWA ? dim : 0)
      m.material.opacity = 0.7 * (1 - (world.isDWA ? 0.25 : 0.75) * g(4, 0.1, 0.5))
    })
    grow(world.nat, g(2, 0.2, 0.7))
    const reject = g(3, 0.3, 0.6)
    world.nat.material.color.copy(COOL).lerp(RED, reject)
    world.nat.material.opacity = 1 - 0.55 * g(4, 0.2, 0.6)
    // 04 Guard: margins appear, the preferred path is rejected.
    world.cross.visible = world.alarm.visible = reject > 0.02
    world.cross.scale.setScalar(0.4 + 0.6 * reject)
    world.alarm.scale.setScalar(1 + ((time * 1.5) % 1) * 2.2)
    world.alarm.material.opacity = 0.9 * (1 - ((time * 1.5) % 1)) * reject
    // 05 Act: executed path and robot motion.
    const act = g(4, 0.05, 0.55)
    grow(world.sel, act)
    grow(world.selGlow, act)
    const go = g(4, 0.35, 1)
    if (go > 0) {
      const c = world.sel.userData.curve
      const p = c.getPointAt(go * 0.9)
      const q = c.getPointAt(Math.min(1, go * 0.9 + 0.02))
      robot.position.set(p.x, 0, p.z)
      robot.rotation.y = Math.atan2(-(q.x - p.x), -(q.z - p.z))
    } else {
      robot.position.set(0, 0, 0)
      robot.rotation.y = 0
    }
    rings.position.set(robot.position.x, 0.005, robot.position.z)

    return { scene, camera }
  }
}

const captions = [
  ['Onboard perception', 'RGB-D and odometry locate pedestrians. The guard tracks their motion.'],
  ['System 2 plans ahead', 'The LLM queues up to three waypoints while the robot keeps moving.'],
  ['System 1 proposes', 'FLUX scores 16 paths toward the next waypoint at 10 Hz.'],
  ['The guard predicts', 'Each path is checked against a 0.85 m margin over the next 3.5 seconds.'],
  ['Two ways through', 'Reselect a clear proposal, or search for a turning arc when all 16 conflict.'],
]

// Top view of the same robot-frame samples used by the perspective camera.
function planInset(rec) {
  const project = ([f,l]) => [80-15*l,106-15*f]
  const path = (points,cls) => `<polyline class="${cls}" points="80,106 ${points.map(project).join(' ')}"/>`
  return `<svg class="planInset" viewBox="0 0 160 120" role="img" aria-label="Overhead view of FLUX proposals and guard decision">
    <g class="rangeRings">${[1,2,3,4,5,6].map(r=>`<circle cx="80" cy="106" r="${15*r}"/>`).join('')}</g>
    <path d="M80 0V120 M0 106H160" stroke="#abdbff38"/>
    ${rec.paths.map(p=>path(p,'candidate')).join('')}
    ${path(rec.native,'nativePath')}${path(rec.selected,'chosenPath')}
    ${rec.people.map(p=>{
      const [x,y]=project(p)
      return `<g transform="translate(${x} ${y})"><circle class="margin" r="12.75"/><circle r="3" fill="#e3f3ff"/></g>`
    }).join('')}
    <circle cx="80" cy="106" r="4" fill="#52e6bc" stroke="white"/>
    <rect x="4" y="4" width="39" height="32" rx="5" stroke="none" fill="#0e2337"/>
    <path d="M11 25v4h15v-4" fill="none" stroke="#e4f2ff" stroke-width="1.5"/>
    <text x="9" y="20" fill="white" stroke="none" font-size="15" font-weight="500">1 m</text>
  </svg>`
}

export function createStage(canvas, ticks) {
  const ctx = canvas.getContext('webgl2', { antialias: true, alpha: true, powerPreference: 'high-performance' })
  if (!ctx) return null
  const renderer = new THREE.WebGLRenderer({ canvas, context: ctx })
  renderer.setClearColor(0x102133, 1)
  renderer.setScissorTest(true)
  const worlds = cases.map(([key]) => worldFor(ticks[key]))
  return {
    resize({w,h,ratio}) {
      renderer.setPixelRatio(ratio)
      renderer.setSize(w,h,false)
    },
    draw(t, ch, u, {bounds,h:height}) {
      bounds.forEach(({x,y,w,h}, i) => {
        const viewport = [x, height - y - h, w, h]
        renderer.setViewport(...viewport)
        renderer.setScissor(...viewport)
        const {scene, camera} = worlds[i](t, ch, u, w / h)
        renderer.render(scene, camera)
      })
    }
  }
}

// Send only the newest pose when the renderer finishes its previous frame.
// This bounds work even when a slow device is still compiling shaders.
function threadedStage(canvas, ticks) {
  const worker = new Worker(new URL('./stage-worker.js', import.meta.url), {type:'module'})
  return new Promise((resolve, reject) => {
    let busy = false, pending, size
    function send() {
      if (busy || !pending) return
      busy = true
      worker.postMessage({pose:pending, size})
      pending = size = null
    }
    worker.onerror = e => {
      worker.terminate()
      reject(e)
    }
    worker.onmessage = ({data}) => {
      if (data === 'ready') resolve({
        resize(next) { size = next },
        draw(...pose) { pending = pose; send() },
      })
      else { busy = false; send() }
    }
    try {
      const surface = canvas.transferControlToOffscreen()
      worker.postMessage({surface, ticks}, [surface])
    } catch (error) {
      worker.terminate()
      reject(error)
    }
  })
}

export async function harness3d(root, reduce) {
  const ticks = await fetch('assets/harness/ticks.json').then(r => r.json())
  root.classList.add('lab3d')
  root.innerHTML = `
    <div class="pipeline">
      <span class="brain"><svg viewBox="0 0 44 38" aria-hidden="true">
        ${[14,7,0].map(y => '<path transform="translate(0 '+y+')" d="M2 11 22 2 42 11 22 20Z"/>').join('')}
      </svg>Frozen LLM</span><i></i><div class="buffer">${[1,2,3].map(i=>'<span>W<sub>'+i+'</sub></span>').join('')}</div>
      <i></i><span>FLUX</span><i></i><span>10 Hz guard</span>
    </div>
    <div class="twin"><canvas class="gl" aria-label="Two recorded guard decisions"></canvas>
    ${cases.map(([key, name]) => {
      const rec = ticks[key]
      return `<article><div class="takeTitle"><strong>${name}</strong><small>PointGoal · ${rec.time.toFixed(1)} s</small></div>
        <div class="sensors"><img src="assets/harness/${key}_lo.webp" alt="Third person"><div>
        <img src="assets/harness/${key}_ego.webp" alt="Onboard camera">
        ${rec.boxes.map(([x,y,r,b]) => '<i style="left:'+x/19.2+'%;top:'+y/10.8+'%;width:'+(r-x)/19.2+'%;height:'+(b-y)/10.8+'%"></i>').join('')}</div></div>
        ${planInset(rec)}
        <div class="result"><strong>${rec.state}</strong><span>${rec.state === 'DWA' ? 'Dynamic window arc' : 'Alternative FLUX path'}</span></div>
      </article>`
    }).join('')}</div>
    <div class="labKey"><span>Pedestrians</span><span>Proposals</span><span>Rejected</span><span>Executed</span></div>
    <div class="labBar">
      <button class="labBtn motion"></button>
      <button class="labBtn again" aria-label="Replay"><svg viewBox="0 0 24 24"><path d="M5 12a7 7 0 1 0 2.1-5M5 3.5v4h4"/></svg></button>
      <div class="labCap"><span class="capN"></span><div><b class="capT"></b><p class="capP"></p></div></div>
      <div class="chapters3">${CH.map(([n]) => '<button><i></i><span>'+n+'</span></button>').join('')}</div>
    </div>`
  const $ = s => root.querySelector(s)
  let canvas = $('.gl')
  const panels = [...root.querySelectorAll('.twin article')]
  const buttons = [...root.querySelectorAll('.chapters3 button')]
  let stage, layout
  if (canvas.transferControlToOffscreen && window.Worker) {
    try {
      stage = await threadedStage(canvas, ticks)
    } catch {
      // A transferred canvas cannot acquire another context.
      const replacement = canvas.cloneNode(false)
      canvas.replaceWith(replacement)
      canvas = replacement
    }
  }
  stage ??= createStage(canvas, ticks)
  if (!stage) {
    const { drawWorld } = await import('./stage.js')
    const g = canvas.getContext('2d')
    stage = {
      resize({w,h}) { canvas.width = w; canvas.height = h },
      draw(t, ch, u, {bounds}) {
        g.clearRect(0,0,canvas.width,canvas.height)
        bounds.forEach(({x,y,w,h}, i) => {
          const scale = Math.min(w/800, h/490)
          g.save()
          g.beginPath()
          g.rect(x,y,w,h)
          g.clip()
          g.translate(x+w/2, y+h/2)
          g.scale(scale,scale)
          g.translate(-400,-245)
          drawWorld(g, ticks[cases[i][0]], [0,1,1.6,2,3][ch] + [1,.6,.4,1,1][ch]*u, 0, 0)
          g.restore()
        })
      }
    }
  }

  const buffer = [...root.querySelectorAll('.buffer span')]
  let t = reduce ? TOTAL - .25 : 0, playing = !reduce, visible = false, raf, last
  let quality = 1, slow = 0
  function render() {
    const ch = START.findLastIndex(s => s <= t)
    const u = (t - START[ch]) / CH[ch][1]
    if (root.dataset.chapter !== String(ch)) {
      root.dataset.chapter = ch
      $('.capN').textContent = '0' + (ch + 1)
      $('.capT').textContent = captions[ch][0]
      $('.capP').textContent = captions[ch][1]
      buttons.forEach((b,i) => b.setAttribute('aria-current', i === ch))
    }
    buttons[ch].style.setProperty('--p', u)
    buffer.forEach((node,i) => node.classList.toggle('filled', t > START[1]+.7+i*.78))
    if (layout) stage.draw(t,ch,u,layout)
  }
  function frame(now) {
    raf = requestAnimationFrame(frame)
    if (last) {
      const dt = now - last
      t = (t + Math.min(.15, 1.4 * dt / 1000)) % TOTAL
      // Step down once after a sustained run of slow frames (< 40 fps).
      slow = dt > 25 ? slow + 1 : Math.max(0, slow - 1)
      if (slow > 45 && quality > 0.6 && layout) {
        quality = 0.6
        slow = 0
        layout.ratio = Math.min(devicePixelRatio, 2) * quality
        stage.resize(layout)
      }
    }
    last = now
    render()
  }
  function run() {
    cancelAnimationFrame(raf)
    last = 0
    if (visible && !document.hidden && !document.querySelector('dialog[open]')) {
      if (playing) raf = requestAnimationFrame(frame)
      else render()
    }
    $('.motion').innerHTML = icon(playing ? 'pause' : 'play')
    $('.motion').setAttribute('aria-label', playing ? 'Pause' : 'Play')
  }
  buttons.forEach((b,i) => b.onclick = () => {
    t = START[i] + (playing ? .001 : CH[i][1]*.72)
    render()
  })
  $('.motion').onclick = () => { playing = !playing; run() }
  $('.again').onclick = () => { t = 0; playing = true; run() }
  new ResizeObserver(() => {
    const w = canvas.clientWidth, h = canvas.clientHeight
    if (!w || !h) return
    const bounds = panels.map(p => ({x:p.offsetLeft, y:p.offsetTop, w:p.offsetWidth, h:p.offsetHeight}))
    layout = {w,h,bounds,ratio:Math.min(devicePixelRatio, 2) * quality}
    stage.resize(layout)
    render()
  }).observe($('.twin'))
  new IntersectionObserver(([e]) => { visible = e.intersectionRatio > 0; run() },{rootMargin:'-60px 0px 0px'}).observe(canvas)
  document.addEventListener('visibilitychange', run)
  new MutationObserver(run).observe(document.querySelector('dialog'), { attributes:true, attributeFilter:['open'] })
}
