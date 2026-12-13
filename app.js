import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
{
// 部屋も家具もすべて Blender (Cycles) で光と影を焼き込んだもの。ここでは「色 × 光」を貼って見せるだけ
// ---- 座標: Blender の部屋座標 (x, y, z上) → three (x, z, -y)
const B = (x, y, z) => new THREE.Vector3(x, z, -y);
const $ = (id) => document.getElementById(id);
const lp = $('lp'), lt = $('lt');
let loaded = 0, total = 0, bytes = 0;
const prog = () => { lp.style.width = (total ? 100 * loaded / total : 0) + '%'; };
async function fetchBuf(url) {
  total++; prog();
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Asset unavailable: ${url}`);
  const rd = r.body.getReader(); const parts = []; let got = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; bytes += value.length; lt.textContent = (bytes / 1048576).toFixed(1) + ' MB'; }
  loaded++; prog();
  const b = new Uint8Array(got); let o = 0; for (const p of parts) { b.set(p, o); o += p.length; }
  return b.buffer;
}
const cfg = JSON.parse(new TextDecoder().decode(await fetchBuf('cfg.json')));

const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.AgXToneMapping;  // Blender の描画と同じ AgX で明るい所を丸める
renderer.localClippingEnabled = true;
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x1b1c1e);
const camera = new THREE.PerspectiveCamera(72, 1, 0.03, 200);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true; controls.maxDistance = 14; controls.minDistance = 0.3; controls.enabled = false;
const resize = () => { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); };
addEventListener('resize', resize); resize();
const pmrem = new THREE.PMREMGenerator(renderer);
const texLoader = new THREE.TextureLoader();
const maxAniso = renderer.capabilities.getMaxAnisotropy();
const loadTex = (url) => fetchBuf(url).then((b) => new Promise((res, reject) => {
  const u = URL.createObjectURL(new Blob([b])); texLoader.load(u, (t) => { t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = maxAniso; URL.revokeObjectURL(u); res(t); }, undefined, error => { URL.revokeObjectURL(u); reject(error); });
}));
const draco = new DRACOLoader().setDecoderPath('https://cdn.jsdelivr.net/npm/three@0.187.0/examples/jsm/libs/draco/gltf/');
const gltf = new GLTFLoader().setDRACOLoader(draco);
const loadGLB = (url) => fetchBuf(url).then((b) => new Promise((res, rej) => gltf.parse(b, '', res, rej)));
const hdr = new HDRLoader().setDataType(THREE.FloatType);
// 映り込み用の全方位画像（無圧縮 zip）。焼き込みと同じ露出を掛けておく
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
const loadEnv = (t) => zipEntry(`env_${t}.hdr`).then((b) => {
  const h = hdr.parse(b), k = Math.pow(2, cfg.tod[t].exposure);
  for (let i = 0; i < h.data.length; i++) if (i % 4 !== 3) h.data[i] *= k;
  const tex = new THREE.DataTexture(h.data, h.width, h.height, THREE.RGBAFormat, THREE.FloatType);
  tex.colorSpace = THREE.LinearSRGBColorSpace; tex.mapping = THREE.EquirectangularReflectionMapping; tex.flipY = true; tex.needsUpdate = true;
  return pmrem.fromEquirectangular(tex).texture;
});

// ---- 家具の入れ替え案。A は現状（4つの時間帯）、ほかは昼だけ焼いたもの
const PATS = {
  A: { dir: '', tods: ['morning', 'noon', 'evening', 'night'], floor: 'carpet' },
  E: { dir: 'p/E/', tods: ['noon'], floor: 'carpet' },
};
const clip = new THREE.Plane(new THREE.Vector3(0, -1, 0), 99);
const plateTex = await loadTex('plate.jpg');
// 素材の種類: 艶なし・艶あり（映り込みを少し足す）・金属（映り込みを混ぜる）・メッシュ生地（半透明）
const KIND = { B_matte: {}, B_gloss: { combine: THREE.AddOperation, reflectivity: 0.045 }, B_metal: { combine: THREE.MixOperation, reflectivity: 0.32 },
  B_net: { transparent: true, opacity: 0.72, depthWrite: false } };
function bakedMats(root, alb, key, out) {
  const cache = {};
  root.traverse((o) => {
    if (!o.isMesh) return;
    const nm = o.material.name in KIND ? o.material.name : 'B_matte';
    if (!cache[nm]) {
      cache[nm] = new THREE.MeshBasicMaterial({ map: alb, lightMapIntensity: 4 * Math.PI, side: key === 'furn' ? THREE.DoubleSide : THREE.FrontSide, clippingPlanes: [clip], ...KIND[nm] });
      cache[nm].userData.kind = nm; out[key].push(cache[nm]);
    }
    o.material = cache[nm];
  });
}
// ガラス: 主窓・扉は網入り（斜めの格子）、ベランダ扉は四角の網、ブースは少し曇ったガラス
const glassMats = [];
function glass(opacity, color, wire) {
  const m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide,
    combine: THREE.AddOperation, reflectivity: 0.04, clippingPlanes: [clip] });
  if (wire) m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying vec3 vWp;\nvoid main() {').replace('#include <fog_vertex>', '#include <fog_vertex>\nvWp = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', `varying vec3 vWp;
float wires(vec2 p) { // 網の線（${wire === 'sq' ? '四角' : '斜め'}、約2cm間隔）
  ${wire === 'sq' ? 'vec2 q = p / 0.0125;' : 'vec2 q = vec2(p.x + p.y, p.x - p.y) / 0.0177;'}
  vec2 g = abs(fract(q) - 0.5) / fwidth(q); float l = min(g.x, g.y);
  float fade = clamp(1.0 - length(fwidth(q)) * 1.2, 0.0, 1.0);
  return (1.0 - clamp(l - 0.35, 0.0, 1.0)) * fade; }
void main() {`).replace('#include <opaque_fragment>', `vec3 nn = abs(normalize(cross(dFdx(vWp), dFdy(vWp))));
  vec2 pp = nn.x > nn.z ? vWp.zy : vWp.xy;
  float w = wires(pp);
  outgoingLight = mix(outgoingLight, vec3(0.42, 0.43, 0.44), w * 0.85); diffuseColor.a = max(diffuseColor.a, w * 0.6);
#include <opaque_fragment>`);
  };
  glassMats.push(m); return m;
}
const GL = { wired_glass: glass(0.06, 0xeef2f4, 'diag'), wired_glass_sq: glass(0.08, 0xeef2f4, 'sq'), wired_glass_booth: glass(0.16, 0xf2f4f5, null) };
const PL = {};
const surface = $('surface');
const tableFinish = { value: 0 };
function setFinish() {
  tableFinish.value = surface.selectedIndex;
  $('back').href = `./?finish=${surface.value}`;
}
surface.onchange = setFinish;
function prepareTable(root) {
  root.updateMatrixWorld(true);
  root.traverse(mesh => {
    if (mesh.material?.userData.kind !== 'B_gloss') return;
    const positions = mesh.geometry.attributes.position;
    const mask = new Float32Array(positions.count);
    const point = new THREE.Vector3();
    for (let index = 0; index < positions.count; index++) {
      point.fromBufferAttribute(positions, index).applyMatrix4(mesh.matrixWorld);
      if (point.x < 1.219 || point.x > 3.621 || Math.abs(point.z + 2.675) > 0.651) continue;
      if (point.y < 0.689 || point.y > 0.7252) continue;
      if (Math.abs(point.x - 2.47) < 0.18 && Math.abs(point.z + 2.675) < 0.08) continue;
      mask[index] = 1;
    }
    mesh.geometry.setAttribute('tableMask', new THREE.BufferAttribute(mask, 1));
    mesh.material.onBeforeCompile = shader => {
      shader.uniforms.tableFinish = tableFinish;
      shader.vertexShader = 'attribute float tableMask; varying float onTable;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nonTable = tableMask;');
      shader.fragmentShader = 'uniform float tableFinish; varying float onTable;\n' + shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
        if (onTable > 0.5) {
          if (tableFinish > 1.5) diffuseColor.rgb = vec3(0.65, 0.61, 0.56) + 0.065 * (diffuseColor.rgb - 0.5);
          else if (tableFinish > 0.5) diffuseColor.rgb *= vec3(0.23, 0.16, 0.125);
          else diffuseColor.rgb *= vec3(0.8, 0.76, 0.7);
        }`);
    };
  });
}
const loadPat = (p) => PL[p] || (PL[p] = (async () => {
  const d = PATS[p].dir;
  const [shellG, furnG, glassG, albS, albF] = await Promise.all([
    loadGLB(d + 'shell.glb'), loadGLB(d + 'furn.glb'), loadGLB(d + 'glass.glb'), loadTex(d + 'alb_shell.jpg'), loadTex(d + 'alb_furn.jpg')]);
  const ms = { shell: [], furn: [] }, g = new THREE.Group();
  bakedMats(shellG.scene, albS, 'shell', ms); bakedMats(furnG.scene, albF, 'furn', ms);
  if (p === 'E') prepareTable(furnG.scene);
  glassG.scene.traverse((o) => { if (o.isMesh) { const n = (o.material.name || '').replace(/\.\d+$/, ''); o.material = GL[n] || GL.wired_glass; o.renderOrder = 2; } });
  g.add(shellG.scene, furnG.scene, glassG.scene); g.visible = false; scene.add(g);
  return { g, ms, LM: {} };
})());
// 床（光の画像と、床材のタイル画像を掛け合わせる）。床材はどの案とも組み合わせられる
// carpet: 写真から作った今のカーペット（1m 角）、ほかは作った素材（2m 角）
const FLOORS = { carpet: { url: 'carpet.jpg', m: 1, refl: 0 }, carpet_grey: { url: 'floors/carpet_grey.jpg', m: 2, refl: 0 },
  oak: { url: 'floors/oak.jpg', m: 2, refl: 0.07 }, mortar: { url: 'floors/mortar.jpg', m: 2, refl: 0.05 },
  lino_white: { url: 'floors/lino_white.jpg', m: 2, refl: 0.08 },
  oak_herringbone: { url: 'floors/oak_herringbone.jpg', m: 2, refl: 0.07 } };
const floorMat = new THREE.MeshBasicMaterial({ lightMapIntensity: 4 * Math.PI, combine: THREE.AddOperation, reflectivity: 0 });
{
  const F = cfg.fb, P = cfg.poly, g = new THREE.BufferGeometry(), v = P.map(([x, y]) => B(x, y, 0));
  g.setAttribute('position', new THREE.Float32BufferAttribute(v.flatMap((a) => [a.x, a.y, a.z]), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(P.flatMap(([x, y]) => [(x - F[0]) / (F[2] - F[0]), 1 - (y - F[1]) / (F[3] - F[1])]), 2));
  const co = cfg.carpet_off || [0, 0];
  g.setAttribute('uv1', new THREE.Float32BufferAttribute(P.flatMap(([x, y]) => [x - co[0], -(y - co[1])]), 2));
  const n = P.length, idx = []; for (let i = 2; i < n; i++) idx.push(1, i, (i + 1) % n); g.setIndex(idx);
  scene.add(new THREE.Mesh(g, floorMat));
}
// 窓の外の景色（実写から作った板）
let plateMat;
{
  const p = cfg.plate, g = new THREE.BufferGeometry();
  const v = [B(p.XP, p.Y0, p.Z0), B(p.XP, p.Y1, p.Z0), B(p.XP, p.Y1, p.Z1), B(p.XP, p.Y0, p.Z1)];
  g.setAttribute('position', new THREE.Float32BufferAttribute(v.flatMap((a) => [a.x, a.y, a.z]), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 1, 1, 1, 0, 0, 0], 2)); g.setIndex([0, 1, 2, 0, 2, 3]);
  plateMat = new THREE.MeshBasicMaterial({ map: plateTex, toneMapped: false, side: THREE.DoubleSide });
  scene.add(new THREE.Mesh(g, plateMat));
}

// 窓2つの壁の外の景色（写真をそのまま）
const u0Mats = [];
for (const [k, q] of (cfg.u0plates || []).entries()) {
  const g = new THREE.BufferGeometry(), v = q.map((p) => B(...p));
  g.setAttribute('position', new THREE.Float32BufferAttribute(v.flatMap((a) => [a.x, a.y, a.z]), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 1, 1, 1, 0, 0, 0], 2)); g.setIndex([0, 1, 2, 0, 2, 3]);
  const m = new THREE.MeshBasicMaterial({ toneMapped: false, side: THREE.DoubleSide }); u0Mats.push(m);
  loadTex(`u0win${k}.jpg`).then((t) => { m.map = t; m.needsUpdate = true; });
  scene.add(new THREE.Mesh(g, m));
}

// ---- 案・時間帯・床材
const FT = {};
const loadFloor = (f) => FT[f] || (FT[f] = loadTex(FLOORS[f].url).then((t) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.channel = 1; t.repeat.set(1 / FLOORS[f].m, 1 / FLOORS[f].m); return t; }));
const ENV = {}; const envOf = (t) => ENV[t] || (ENV[t] = loadEnv(t));
async function loadTod(p, t) {
  const P = await loadPat(p), d = PATS[p].dir;
  return P.LM[t] || (P.LM[t] = Promise.all([loadTex(`${d}lm_shell_${t}.jpg`), loadTex(`${d}lm_furn_${t}.jpg`), loadTex(`${d}lmi_${t}.jpg`), envOf(t)]));
}
let pat = 'A', tod = 'noon', floor = 'carpet', cur = null, env = null;
const busy = (on) => document.body.classList.toggle('busy', on);
function press(sel, attr, v) { for (const b of document.querySelectorAll(sel)) b.setAttribute('aria-pressed', b.dataset[attr] === v); }
async function show(p, t) {
  surface.hidden = p !== 'E';
  document.querySelector('[data-v="desk"]').textContent = p === 'E' ? '会議席' : 'デスク列へ';
  if (!PATS[p].tods.includes(t)) t = 'noon';
  pat = p; tod = t; press('#pats button', 'p', p); press('#tod button', 't', t);
  for (const b of document.querySelectorAll('#tod button')) b.disabled = !PATS[p].tods.includes(b.dataset.t);
  busy(true);
  const P = await loadPat(p); const [ls, lf, li, e] = await loadTod(p, t);
  if (pat !== p || tod !== t) return;
  busy(false);
  const c = cfg.tod[t]; env = e;
  for (const [k, L] of [['shell', ls], ['furn', lf]]) for (const m of P.ms[k]) { m.lightMap = L; if (m.userData.kind === 'B_gloss' || m.userData.kind === 'B_metal') m.envMap = e; m.needsUpdate = true; }
  for (const m of glassMats) { m.envMap = e; m.needsUpdate = true; }
  if (cur && cur !== P) cur.g.visible = false; P.g.visible = true; cur = P;
  floorMat.lightMap = li; floorMat.envMap = FLOORS[floor].refl ? e : null; floorMat.needsUpdate = true;
  scene.background = new THREE.Color().setRGB(...c.sky_color.map((v) => Math.min(1, v * c.sky * Math.pow(2, c.exposure))), THREE.LinearSRGBColorSpace);
  // 窓の外は写真の明るさのまま（昼は 1）。夕方・夜は色と明るさを落とす
  const pk = Math.min(1, c.plate_cam * Math.pow(2, c.exposure) * 1.2);
  plateMat.color.setRGB(...c.plate_tint.map((v) => v * pk), THREE.LinearSRGBColorSpace);
  for (const m of u0Mats) m.color.copy(plateMat.color);
  save();
}
async function setFloor(f) {
  floor = f; press('#floor button', 'f', f);
  const t = await loadFloor(f); if (floor !== f) return;
  floorMat.map = t; floorMat.reflectivity = FLOORS[f].refl; floorMat.envMap = FLOORS[f].refl ? env : null;
  floorMat.needsUpdate = true; save();
}
function save() { try { localStorage.setItem('hss6f', JSON.stringify({ pat, tod, floor })); } catch (e) {} }
for (const b of document.querySelectorAll('#tod button')) b.onclick = () => show(pat, b.dataset.t);
for (const b of document.querySelectorAll('#pats button')) b.onclick = () => { setFloor(PATS[b.dataset.p].floor); show(b.dataset.p, tod); };
for (const b of document.querySelectorAll('#floor button')) b.onclick = () => setFloor(b.dataset.f);

// ---- 視点: 室内を歩く（目の高さ 1.5m）。「上から」だけ模型のように回す
const VIEWS = cfg.views, EYE = 1.5;
let mode = 'walk', yaw = 0, pitch = 0, look = null, walk = null, goal = null;
camera.rotation.order = 'YXZ';
const aim = (p, t) => { const d = t.clone().sub(p); return [Math.atan2(-d.x, -d.z), Math.atan2(d.y, Math.hypot(d.x, d.z))]; };
function setMode(m) { mode = m; controls.enabled = m === 'orbit'; camera.fov = m === 'walk' ? 72 : 62; camera.updateProjectionMatrix(); }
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
function inRoom(x, y) {
  const P = cfg.poly; let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [xi, yi] = P[i], [xj, yj] = P[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; }
  return c;
}
function roomOK(x, y) { const m = 0.25; return inRoom(x, y) && inRoom(x + m, y) && inRoom(x - m, y) && inRoom(x, y + m) && inRoom(x, y - m); }
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
let downAt = null;
canvas.addEventListener('pointerdown', (e) => {
  downAt = { x: e.clientX, y: e.clientY };
  if (mode === 'walk') { look = { x: e.clientX, y: e.clientY, yaw, pitch }; canvas.setPointerCapture(e.pointerId); walk = null; }
  $('hint').style.opacity = 0;
});
canvas.addEventListener('pointermove', (e) => {
  if (look) { yaw = look.yaw + (e.clientX - look.x) * 0.0045; pitch = THREE.MathUtils.clamp(look.pitch + (e.clientY - look.y) * 0.0045, -1.2, 1.2); }
});
const end = (e) => {
  if (mode === 'walk' && downAt && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) < 6) {  // 床をタップ → そこへ歩く（壁から 25cm 手前で止まる）
    const r = canvas.getBoundingClientRect(); ndc.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
    ray.setFromCamera(ndc, camera); const p = new THREE.Vector3();
    if (ray.ray.intersectPlane(floorPlane, p)) {
      const cur = camera.position, d = new THREE.Vector3(p.x - cur.x, 0, p.z - cur.z), L = d.length();
      let k = 1; for (; k > 0; k -= 0.02) { const q = cur.clone().addScaledVector(d, k); if (roomOK(q.x, -q.z)) break; }
      if (L > 0.1 && k > 0) walk = { p: new THREE.Vector3(cur.x + d.x * k, EYE, cur.z + d.z * k) };
    }
  }
  look = null; downAt = null;
};
canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end);
const keys = new Set();
addEventListener('keydown', (e) => { if (/^(Arrow|Key[WASDQE])/.test(e.code)) { keys.add(e.code); if (mode === 'walk') e.preventDefault(); } });
addEventListener('keyup', (e) => keys.delete(e.code));
canvas.addEventListener('wheel', (e) => { if (mode !== 'walk') return; e.preventDefault(); step(-Math.sign(e.deltaY) * 0.25, 0); }, { passive: false });
function step(f, r) {
  const c = camera.position, nx = c.x - Math.sin(yaw) * f + Math.cos(yaw) * r, nz = c.z - Math.cos(yaw) * f - Math.sin(yaw) * r;
  if (roomOK(nx, -nz)) { c.x = nx; c.z = nz; }
}

// ---- 起動
let st = {}; try { st = JSON.parse(localStorage.getItem('hss6f') || '{}'); } catch (e) {}
const qs = new URLSearchParams(location.search);
if ([...surface.options].some(option => option.value === qs.get('finish'))) surface.value = qs.get('finish');
setFinish();
const p0 = [qs.get('p'), st.pat].find(key => Object.hasOwn(PATS, key)) || 'E';
const f0 = [qs.get('f'), !qs.has('p') && st.floor].find(key => Object.hasOwn(FLOORS, key)) || PATS[p0].floor;
const t0 = [qs.get('t'), st.tod].find(key => Object.hasOwn(cfg.tod, key)) || 'noon';
await Promise.all([setFloor(f0), show(p0, t0)]);
{ const v0 = VIEWS[location.hash.slice(1)] ? location.hash.slice(1) : 'entry'; setView(v0);
  if (walk) { camera.position.copy(walk.p); yaw = walk.yaw; pitch = walk.pitch; walk = null; } else { setMode('orbit'); camera.position.copy(goal.p); controls.target.copy(goal.t); goal = null; } }
$('load').remove();
document.body.dataset.ready = '1'; window.__v = { renderer, scene, camera };
setTimeout(() => { $('hint').style.opacity = 0; }, 6000);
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
  clip.constant = camera.position.y > H - 0.02 ? H - 0.12 : 99;  // 上から見るときは天井を外す
  renderer.render(scene, camera);
});
}
