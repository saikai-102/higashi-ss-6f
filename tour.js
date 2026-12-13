import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.187.0/build/three.module.js';

export async function createTour(canvas) {
  const textures = new Map();
  let current;
  const renderer = new THREE.WebGLRenderer({canvas});
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  const room = new THREE.Scene();
  const sphere = new THREE.SphereGeometry(10, 96, 64);
  sphere.scale(-1, 1, 1);
  const material = new THREE.MeshBasicMaterial();
  room.add(new THREE.Mesh(sphere, material));
  const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 20);
  let yaw = Math.PI, pitch = -0.15;
  function draw() {
    pitch = THREE.MathUtils.clamp(pitch, -1.5, 1.5);
    camera.lookAt(Math.cos(yaw) * Math.cos(pitch), Math.sin(pitch), Math.sin(yaw) * Math.cos(pitch));
    renderer.render(room, camera);
  }
  function resize() {
    if (!canvas.clientWidth || !canvas.clientHeight) return;
    camera.aspect = canvas.clientWidth / canvas.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
    draw();
  }
  new ResizeObserver(resize).observe(canvas);
  let start;
  canvas.onpointerdown = event => {
    canvas.setPointerCapture(event.pointerId);
    start = {x:event.clientX, y:event.clientY, yaw, pitch};
  };
  canvas.onpointermove = event => {
    if (!canvas.hasPointerCapture(event.pointerId)) return;
    yaw = start.yaw + (start.x - event.clientX) * 0.005;
    pitch = start.pitch + (event.clientY - start.y) * 0.005;
    draw();
  };
  canvas.onkeydown = event => {
    if (!event.key.startsWith('Arrow')) return;
    event.preventDefault();
    if (event.key === 'ArrowLeft') yaw -= 0.1;
    if (event.key === 'ArrowRight') yaw += 0.1;
    if (event.key === 'ArrowUp') pitch += 0.1;
    if (event.key === 'ArrowDown') pitch -= 0.1;
    draw();
  };
  return async source => {
    current = source;
    if (!textures.has(source)) {
      const texture = await new THREE.TextureLoader().loadAsync(source);
      texture.colorSpace = THREE.SRGBColorSpace;
      textures.set(source, texture);
    }
    if (current !== source) return;
    material.map = textures.get(source);
    material.needsUpdate = true;
    canvas.style.visibility = 'visible';
    canvas.focus();
    resize();
  };
}
