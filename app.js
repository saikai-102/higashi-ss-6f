import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
{
// ---- 座標: Blender の部屋座標 (x, y, z上) → three (x, z, -y)
const B = (x, y, z) => new THREE.Vector3(x, z, -y);
const $ = (id) => document.getElementById(id);
const lp = $('lp'), lt = $('lt');
let loaded = 0, total = 0;
const prog = () => { lp.style.width = (total ? 100 * loaded / total : 0) + '%'; };
let AS = {};
async function fetchBuf(url) {
  total++; prog(); url = AS[url] || url;
  const r = await fetch(url); const len = +r.headers.get('Content-Length') || 0;
  const rd = r.body.getReader(); const parts = []; let got = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; lt.textContent = (got / 1048576).toFixed(1) + ' MB'; }
  loaded++; prog();
  const b = new Uint8Array(got); let o = 0; for (const p of parts) { b.set(p, o); o += p.length; }
  return b.buffer;
}
try { AS = await (await fetch('assets.json')).json(); } catch (e) {}
const cfg = JSON.parse(new TextDecoder().decode(await fetchBuf('cfg.json')));
const meta = JSON.parse(new TextDecoder().decode(await fetchBuf('furniture.json')));

const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.LinearToneMapping;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.localClippingEnabled = true;
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x1b1c1e);
const camera = new THREE.PerspectiveCamera(62, 1, 0.03, 200);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true; controls.maxDistance = 14; controls.minDistance = 0.3;
const resize = () => { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); };
addEventListener('resize', resize); resize();
const pmrem = new THREE.PMREMGenerator(renderer);
const texLoader = new THREE.TextureLoader();
const loadTex = (url) => fetchBuf(url).then((b) => new Promise((res) => {
  const u = URL.createObjectURL(new Blob([b])); texLoader.load(u, (t) => { t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = 8; res(t); });
}));
const gltf = new GLTFLoader();
const loadGLB = (url) => fetchBuf(url).then((b) => new Promise((res, rej) => gltf.parse(b, '', res, rej)));
const hdr = new HDRLoader();
// 映り込み用の全方位画像は無圧縮zipにまとめてある
let envZip = null;
const zipEntry = async (name) => {
  if (!envZip) envZip = fetchBuf('env.zip');
  const buf = await envZip, dv = new DataView(buf); let o = 0;
  while (dv.getUint32(o, true) === 0x04034b50) {
    const size = dv.getUint32(o + 18, true), nl = dv.getUint16(o + 26, true), xl = dv.getUint16(o + 28, true);
    const nm = new TextDecoder().decode(new Uint8Array(buf, o + 30, nl)); const st = o + 30 + nl + xl;
    if (nm === name) return buf.slice(st, st + size);
    o = st + size;
  }
  throw new Error('no ' + name);
};
const loadEnv = (url) => zipEntry(url).then((b) => { const t = hdr.parse(b); const tex = new THREE.DataTexture(t.data, t.width, t.height, THREE.RGBAFormat, t.type); tex.colorSpace = THREE.LinearSRGBColorSpace; tex.mapping = THREE.EquirectangularReflectionMapping; tex.flipY = true; tex.needsUpdate = true; return pmrem.fromEquirectangular(tex).texture; });

// ---- 部屋の殻（光を焼き込んだもの）
const clip = new THREE.Plane(new THREE.Vector3(0, -1, 0), 99);
const shellMat = new THREE.MeshBasicMaterial({ toneMapped: false, clippingPlanes: [clip] });
const [shellG, furnG, plateTex] = await Promise.all([loadGLB('shell.glb'), loadGLB('furniture.glb'), loadTex('plate.jpg')]);
shellG.scene.traverse((o) => { if (o.isMesh) { o.material = shellMat; o.castShadow = true; } });
scene.add(shellG.scene);
const lm = {}, lmf = {}, lmi = {}, env = {};
// 床（別の高解像度画像）
const floorMat = new THREE.MeshBasicMaterial({ toneMapped: false, lightMapIntensity: 2 * Math.PI });
{
  const F = cfg.fb, P = cfg.poly, g = new THREE.BufferGeometry(), v = P.map(([x, y]) => B(x, y, 0));
  g.setAttribute('position', new THREE.Float32BufferAttribute(v.flatMap((a) => [a.x, a.y, a.z]), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(P.flatMap(([x, y]) => [(x - F[0]) / (F[2] - F[0]), 1 - (y - F[1]) / (F[3] - F[1])]), 2));
  const co = cfg.carpet_off || [0, 0];
  g.setAttribute('uv1', new THREE.Float32BufferAttribute(P.flatMap(([x, y]) => [x - co[0], -(y - co[1])]), 2));
  const n = P.length, idx = []; for (let i = 2; i < n; i++) idx.push(1, i, (i + 1) % n); g.setIndex(idx);  // 段差の内角(1番目)から扇形に分ける
  scene.add(new THREE.Mesh(g, floorMat));
}
// ---- 窓の外の景色（実写から作った板）
{
  const p = cfg.plate, g = new THREE.BufferGeometry();
  const v = [B(p.XP, p.Y0, p.Z0), B(p.XP, p.Y1, p.Z0), B(p.XP, p.Y1, p.Z1), B(p.XP, p.Y0, p.Z1)];
  g.setAttribute('position', new THREE.Float32BufferAttribute(v.flatMap((a) => [a.x, a.y, a.z]), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 1, 1, 1, 0, 0, 0], 2)); g.setIndex([0, 1, 2, 0, 2, 3]);
  plateTex.flipY = false;
  var plateMat = new THREE.MeshBasicMaterial({ map: plateTex, toneMapped: false, side: THREE.DoubleSide });
  scene.add(new THREE.Mesh(g, plateMat));
}
// ---- 太陽
const sun = new THREE.DirectionalLight(0xffffff, 0); sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 0.5, far: 60 });
const center = B(3.2, 3.6, 0); sun.target.position.copy(center); scene.add(sun, sun.target);
// 床に落ちる家具の影: 窓から日が差す所だけ（窓の位置から計算）
const floorShadow = new THREE.ShadowMaterial({ opacity: 0.68, transparent: true, depthWrite: false });
const sunU = { value: new THREE.Vector3() };
floorShadow.onBeforeCompile = (sh) => {
  sh.uniforms.uSun = sunU; sh.uniforms.uPane = { value: cfg.panes.map((a) => new THREE.Vector4(...a)) };
  sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying vec3 vW;\nvoid main() {').replace('#include <fog_vertex>', '#include <fog_vertex>\nvW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
  sh.fragmentShader = sh.fragmentShader.replace('void main() {', `varying vec3 vW; uniform vec3 uSun; uniform vec4 uPane[${cfg.panes.length}];
float winMask(){ vec3 p = vec3(vW.x, -vW.z, vW.y); vec3 d = vec3(uSun.x, -uSun.z, uSun.y); float m = 0.0;
  for (int i = 0; i < ${cfg.panes.length}; i++) { vec4 q = uPane[i]; float xp = q.x; if ((xp - p.x) * d.x <= 0.0) continue;
    float t = (xp - p.x) / d.x; vec3 h = p + t * d; float zl = xp > 3.0 ? ${cfg.zMain[0].toFixed(3)} : ${cfg.zSide[0].toFixed(3)}; float zh = xp > 3.0 ? ${cfg.zMain[1].toFixed(3)} : ${cfg.zSide[1].toFixed(3)};
    if (h.y > q.y && h.y < q.z && h.z > zl && h.z < zh) m = 1.0; }
  return m; }
void main() {`).replace('opacity * ( 1.0 - getShadowMask() )', 'opacity * ( 1.0 - getShadowMask() ) * winMask()');
};
const FB = cfg.fb;
const floor = new THREE.Mesh(new THREE.PlaneGeometry(FB[2] - FB[0], FB[3] - FB[1]), floorShadow);
floor.rotation.x = -Math.PI / 2; floor.position.copy(B((FB[0] + FB[2]) / 2, (FB[1] + FB[3]) / 2, 0.003)); floor.receiveShadow = true; scene.add(floor);

// ---- 家具
const groups = {};
const blobTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
  const g = x.createRadialGradient(64, 64, 10, 64, 64, 64); g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c); })();
furnG.scene.traverse((o) => {
  if (o.isMesh) {
    o.castShadow = true; o.receiveShadow = true;
    const m = o.material; if (m && m.name === 'mesh_net') { m.transparent = true; m.opacity = 0.6; m.depthWrite = false; }
    if (m && m.name === 'fridge_glass') { m.roughness = 0.08; }
  }
});
for (const m of meta) {
  const g = furnG.scene.getObjectByName('G_' + m.id); if (!g) continue;
  groups[m.id] = { g, m, home: { x: g.position.x, z: g.position.z, r: g.rotation.y } };
  if (!m.movable) continue;
  const w = m.w + 0.12, d = m.d + 0.12;
  // 足元の柔らかい影
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(w + 0.25, d + 0.25), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, opacity: 0.28, depthWrite: false, toneMapped: false }));
  blob.rotation.x = -Math.PI / 2; blob.position.y = 0.004; blob.renderOrder = 1; g.add(blob);
  // 選択時の枠
  const r = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints([[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(([a, b]) => new THREE.Vector3(a, 0.012, b))),
    new THREE.LineBasicMaterial({ color: 0xe7a43c, toneMapped: false, depthTest: false }));
  r.visible = false; r.renderOrder = 3; g.add(r); groups[m.id].ring = r;
}
scene.add(furnG.scene);

// ---- 時間帯
let tod = 'noon', carpet = null;
async function setTod(t) {
  tod = t; for (const b of document.querySelectorAll('#tod button')) b.setAttribute('aria-pressed', b.dataset.t === t);
  const c = cfg.tod[t];
  if (!lm[t]) [lm[t], lmi[t], env[t]] = await Promise.all([loadTex(`lm_${t}.jpg`), loadTex(`lmi_${t}.jpg`), loadEnv(`env_${t}.hdr`)]);
  if (!carpet) { carpet = await loadTex('carpet.jpg'); carpet.wrapS = carpet.wrapT = THREE.RepeatWrapping; carpet.channel = 1; carpet.anisotropy = renderer.capabilities.getMaxAnisotropy(); floorMat.map = carpet; }
  if (tod !== t) return;
  shellMat.map = lm[t]; shellMat.needsUpdate = true; floorMat.lightMap = lmi[t]; floorMat.needsUpdate = true;
  scene.environment = env[t];
  renderer.toneMappingExposure = Math.pow(2, c.exposure);
  // 窓の外（背景板のない方角）の空
  scene.background = new THREE.Color().setRGB(...c.sky_color.map((v) => Math.min(1, v * c.sky * Math.pow(2, c.exposure))), THREE.LinearSRGBColorSpace);
  const el = c.sun_el * Math.PI / 180, az = c.sun_az * Math.PI / 180;
  const d = B(Math.cos(el) * Math.cos(az), Math.cos(el) * Math.sin(az), Math.sin(el)).normalize();
  sunU.value.copy(d); sun.position.copy(center).addScaledVector(d, 25);
  sun.intensity = c.sun_el > 0 ? c.sun : 0; sun.color.setRGB(...c.sun_color, THREE.LinearSRGBColorSpace);
  plateMat.color.setRGB(...c.plate_tint.map((v) => v * c.plate_cam * Math.pow(2, c.exposure)), THREE.LinearSRGBColorSpace);
  try { localStorage.setItem('hss6f_tod', t); } catch (e) {}
}
for (const b of document.querySelectorAll('#tod button')) b.onclick = () => setTod(b.dataset.t);

// ---- 視点
const VIEWS = cfg.views;
let goal = null;
// 室内を歩く視点（目の高さ）: ドラッグで見回し、床をタップでそこへ歩く。「上から」だけ模型のように回す
const EYE = 1.5;
let mode = 'walk', yaw = 0, pitch = 0, look = null, walk = null;
camera.rotation.order = 'YXZ';
const aim = (p, t) => { const d = t.clone().sub(p); return [Math.atan2(-d.x, -d.z), Math.atan2(d.y, Math.hypot(d.x, d.z))]; };
function setMode(m) {
  mode = m; controls.enabled = m === 'orbit'; camera.fov = m === 'walk' ? 72 : 62; camera.updateProjectionMatrix();
  document.body.dataset.mode = m;
}
function setView(v) {
  for (const b of document.querySelectorAll('#views button')) b.setAttribute('aria-pressed', b.dataset.v === v);
  const q = VIEWS[v], p = B(...q.slice(0, 3)), t = B(...q.slice(3, 6));
  if (v === 'top') {
    if (mode !== 'orbit') { controls.target.copy(camera.position).add(camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(2)); setMode('orbit'); }
    goal = { p, t, k: 0 }; walk = null;
  } else {
    if (mode !== 'walk') { setMode('walk'); [yaw, pitch] = aim(camera.position, controls.target); camera.position.y = Math.min(camera.position.y, EYE); }
    const [y2, p2] = aim(p, t); walk = { p, yaw: y2, pitch: p2 }; goal = null;
  }
}
for (const b of document.querySelectorAll('#views button')) b.onclick = () => setView(b.dataset.v);

// ---- 選択・移動
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
let sel = null, drag = null;
const state = {}; // id -> {x,z,r,hidden}
const undo = [];
const snap = () => JSON.stringify(Object.fromEntries(Object.entries(groups).map(([k, v]) => [k, { x: v.g.position.x, z: v.g.position.z, r: v.g.rotation.y, h: !v.g.visible }])));
function apply(s) { for (const [k, v] of Object.entries(JSON.parse(s))) { const G = groups[k]; if (!G) continue; G.g.position.x = v.x; G.g.position.z = v.z; G.g.rotation.y = v.r; G.g.visible = !v.h; } changed(false); }
function pushUndo() { undo.push(snap()); if (undo.length > 60) undo.shift(); $('undo').disabled = false; }
function save() { try { localStorage.setItem('hss6f_layout', snap()); } catch (e) {} }
function pick(e) {
  const r = canvas.getBoundingClientRect(); ndc.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
  ray.setFromCamera(ndc, camera);
}
function hitGroup() {
  const objs = Object.values(groups).filter((v) => v.m.movable && v.g.visible).map((v) => v.g);
  const h = ray.intersectObjects(objs, true).find((i) => i.object.isMesh && i.object.material.depthWrite !== false);
  if (!h) return null; let o = h.object; while (o && !o.name.startsWith('G_')) o = o.parent; return o ? o.name.slice(2) : null;
}
function select(id) {
  sel = id; for (const [k, v] of Object.entries(groups)) if (v.ring) v.ring.visible = k === id;
  for (const el of document.querySelectorAll('.item')) el.classList.toggle('sel', el.dataset.id === id);
  for (const b of ['rl', 'rr', 'r90', 'back']) $(b).disabled = !id;
  $('selname').textContent = id ? groups[id].m.name + 'を選択中' : '家具をタップすると選べます';
}
let downAt = null;
canvas.addEventListener('pointerdown', (e) => {
  pick(e); downAt = { x: e.clientX, y: e.clientY };
  const id = hitGroup();
  if (id) {
    controls.enabled = false; select(id); pushUndo();
    const p = new THREE.Vector3(); ray.ray.intersectPlane(floorPlane, p);
    drag = { id, off: p.sub(groups[id].g.position), moved: false }; canvas.setPointerCapture(e.pointerId);
    $('hint').style.opacity = 0;
  } else if (mode === 'walk') { look = { x: e.clientX, y: e.clientY, yaw, pitch }; canvas.setPointerCapture(e.pointerId); walk = null; }
}, true);
canvas.addEventListener('pointermove', (e) => {
  if (!drag) {
    if (look) { yaw = look.yaw + (e.clientX - look.x) * 0.0045; pitch = THREE.MathUtils.clamp(look.pitch + (e.clientY - look.y) * 0.0045, -1.2, 1.2); }
    return;
  }
  pick(e); const p = new THREE.Vector3();
  if (!ray.ray.intersectPlane(floorPlane, p)) return;
  const g = groups[drag.id].g; p.sub(drag.off);
  g.position.x = THREE.MathUtils.clamp(p.x, FB[0] + 0.1, FB[2] - 0.1); g.position.z = THREE.MathUtils.clamp(p.z, -FB[3] + 0.1, -FB[1] - 0.1);
  drag.moved = true; changed();
});
const end = (e) => {
  if (drag) { if (!drag.moved) undo.pop(), ($('undo').disabled = !undo.length); drag = null; controls.enabled = mode === 'orbit'; save(); }
  else if (downAt && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) < 6) {
    select(null);
    if (mode === 'walk') {  // 床をタップ → そこへ歩く（壁から 25cm 手前で止まる）
      pick(e); const p = new THREE.Vector3();
      if (ray.ray.intersectPlane(floorPlane, p)) {
        const cur = camera.position, d = new THREE.Vector3(p.x - cur.x, 0, p.z - cur.z), L = d.length();
        let k = 1; for (; k > 0; k -= 0.02) { const q = cur.clone().addScaledVector(d, k); if (roomOK(q.x, -q.z)) break; }
        if (L > 0.1 && k > 0) walk = { p: new THREE.Vector3(cur.x + d.x * k, EYE, cur.z + d.z * k) };
      }
    }
  }
  look = null; downAt = null;
};
canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end);
const rot = (a) => { if (!sel) return; pushUndo(); groups[sel].g.rotation.y += a; changed(); save(); };
$('rl').onclick = () => rot(Math.PI / 12); $('rr').onclick = () => rot(-Math.PI / 12); $('r90').onclick = () => rot(-Math.PI / 2);
$('back').onclick = () => { if (!sel) return; pushUndo(); const G = groups[sel]; G.g.position.x = G.home.x; G.g.position.z = G.home.z; G.g.rotation.y = G.home.r; changed(); save(); };
$('undo').onclick = () => { if (!undo.length) return; apply(undo.pop()); $('undo').disabled = !undo.length; save(); };
$('reset').onclick = () => { pushUndo(); for (const G of Object.values(groups)) { G.g.position.x = G.home.x; G.g.position.z = G.home.z; G.g.rotation.y = G.home.r; G.g.visible = true; } changed(); save(); };

// ---- 一覧と重なりの確認
const list = $('list');
list.innerHTML = Object.values(groups).filter((v) => v.m.movable).map((v) =>
  `<div class="item" data-id="${v.m.id}"><span class="nm"></span><span class="sz"></span><button class="eye" aria-pressed="true" aria-label="表示の切り替え">◉</button></div>`).join('');
for (const el of list.querySelectorAll('.item')) {
  const G = groups[el.dataset.id];
  el.querySelector('.nm').textContent = G.m.name;
  el.querySelector('.sz').textContent = `${Math.round(G.m.w * 100)}×${Math.round(G.m.d * 100)}`;
  el.onclick = (e) => { if (e.target.closest('.eye')) return; select(el.dataset.id); };
  el.querySelector('.eye').onclick = () => { pushUndo(); G.g.visible = !G.g.visible; if (!G.g.visible && sel === G.m.id) select(null); changed(); save(); };
}
function corners(G) {
  const w = G.m.w / 2 - 0.02, d = G.m.d / 2 - 0.02, c = Math.cos(G.g.rotation.y), s = Math.sin(G.g.rotation.y), x = G.g.position.x, z = G.g.position.z;
  return [[-w, -d], [w, -d], [w, d], [-w, d]].map(([a, b]) => [x + a * c + b * s, z - a * s + b * c]);
}
function roomOK(x, y) { const m = 0.25; return inRoom(x, y) && inRoom(x + m, y) && inRoom(x - m, y) && inRoom(x, y + m) && inRoom(x, y - m); }
const keys = new Set();
addEventListener('keydown', (e) => { if (/^(Arrow|Key[WASDQE])/.test(e.code)) { keys.add(e.code); if (mode === 'walk') e.preventDefault(); } });
addEventListener('keyup', (e) => keys.delete(e.code));
canvas.addEventListener('wheel', (e) => { if (mode !== 'walk') return; e.preventDefault(); step(-Math.sign(e.deltaY) * 0.25, 0); }, { passive: false });
function step(f, r) {  // 前後 f・左右 r [m]、部屋の外へは出ない
  const c = camera.position, nx = c.x - Math.sin(yaw) * f + Math.cos(yaw) * r, nz = c.z - Math.cos(yaw) * f - Math.sin(yaw) * r;
  if (roomOK(nx, -nz)) { c.x = nx; c.z = nz; }
}
function inRoom(x, y) {  // 床の多角形の内側か
  const P = cfg.poly; let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [xi, yi] = P[i], [xj, yj] = P[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; }
  return c;
}
function sat(A, Bc) {
  for (const P of [A, Bc]) for (let i = 0; i < 4; i++) {
    const [x1, y1] = P[i], [x2, y2] = P[(i + 1) % 4], nx = y1 - y2, ny = x2 - x1;
    const pa = A.map(([x, y]) => x * nx + y * ny), pb = Bc.map(([x, y]) => x * nx + y * ny);
    if (Math.max(...pa) <= Math.min(...pb) + 1e-3 || Math.max(...pb) <= Math.min(...pa) + 1e-3) return false;
  }
  return true;
}
// 床の上で重なりを見る組（机の天板の下に椅子を入れるのは許す）
const UNDER = new Set(['mesh_chair', 'tucked_chair', 'dir_chair1', 'dir_chair2', 'fold_chair', 'chair_U1', 'chair_U2', 'chair_U3', 'chair_U4', 'mon_U1', 'mon_U2']);
function changed() {
  const vis = Object.values(groups).filter((v) => v.m.movable && v.g.visible);
  const hit = new Set();
  for (let i = 0; i < vis.length; i++) {
    const ci = corners(vis[i]);
    if (ci.some(([x, z]) => !inRoom(x, -z))) hit.add(vis[i].m.id);
    for (let j = i + 1; j < vis.length; j++) {
      const a = vis[i].m, b = vis[j].m;
      if ((UNDER.has(a.id) && (b.id.startsWith('desk') || b.id === 'table')) || (UNDER.has(b.id) && (a.id.startsWith('desk') || a.id === 'table'))) continue;
      if (sat(ci, corners(vis[j]))) { hit.add(a.id); hit.add(b.id); }
    }
  }
  for (const el of list.querySelectorAll('.item')) { const G = groups[el.dataset.id]; el.classList.toggle('hit', hit.has(el.dataset.id)); el.querySelector('.eye').setAttribute('aria-pressed', G.g.visible); }
  for (const [k, v] of Object.entries(groups)) if (v.ring) v.ring.material.color.set(hit.has(k) ? 0xef5b4c : 0xe7a43c);
}
$('toggle').onclick = () => { const o = $('side').classList.toggle('open'); $('toggle').textContent = o ? '閉じる' : '開く'; $('toggle').setAttribute('aria-expanded', o); };

// ---- 起動
try { const s = localStorage.getItem('hss6f_layout'); if (s) apply(s); } catch (e) {}
changed();
let t0 = 'noon'; try { t0 = localStorage.getItem('hss6f_tod') || 'noon'; } catch (e) {}
await setTod(t0);
setMode('walk');
{ const v0 = VIEWS[location.hash.slice(1)] ? location.hash.slice(1) : 'entry'; setView(v0);
  if (walk) { camera.position.copy(walk.p); yaw = walk.yaw; pitch = walk.pitch; walk = null; } else { setMode('orbit'); camera.position.copy(goal.p); controls.target.copy(goal.t); goal = null; } }
$('load').remove();
setTimeout(() => { $('hint').style.opacity = 0; }, 6000);
for (const t of ['morning', 'noon', 'evening', 'night']) if (!lm[t]) Promise.all([loadTex(`lm_${t}.jpg`), loadTex(`lmi_${t}.jpg`), loadEnv(`env_${t}.hdr`)]).then(([a, f, b]) => { if (!lm[t]) { lm[t] = a; lmi[t] = f; env[t] = b; } });
const H = cfg.room[2];
renderer.setAnimationLoop(() => {
  if (mode === 'orbit') {
    if (goal) { goal.k = Math.min(1, goal.k + 0.08); camera.position.lerp(goal.p, goal.k); controls.target.lerp(goal.t, goal.k); if (goal.k >= 1) goal = null; }
    controls.update();
  } else {
    const dt = 1 / 60, sp = 1.6 * dt, tr = 1.6 * dt;
    if (keys.has('KeyW') || keys.has('ArrowUp')) step(sp, 0);
    if (keys.has('KeyS') || keys.has('ArrowDown')) step(-sp, 0);
    if (keys.has('KeyA')) step(0, -sp); if (keys.has('KeyD')) step(0, sp);
    if (keys.has('ArrowLeft') || keys.has('KeyQ')) yaw += tr; if (keys.has('ArrowRight') || keys.has('KeyE')) yaw -= tr;
    if (walk) {
      camera.position.lerp(walk.p, 0.09);
      if (walk.yaw !== undefined) { let dy = walk.yaw - yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); yaw += dy * 0.12; pitch += (walk.pitch - pitch) * 0.12; }
      if (camera.position.distanceTo(walk.p) < 0.01 && (walk.yaw === undefined || Math.abs(Math.atan2(Math.sin(walk.yaw - yaw), Math.cos(walk.yaw - yaw))) < 0.003)) walk = null;
    }
    camera.position.y += (EYE - camera.position.y) * 0.15;
    camera.rotation.set(pitch, yaw, 0);
  }
  // 天井より上から見るときは天井を切り取る（模型のふたを外す）
  clip.constant = camera.position.y > H - 0.02 ? H - 0.12 : 99;
  renderer.render(scene, camera);
});
}
