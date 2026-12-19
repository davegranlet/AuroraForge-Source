// AuroraForge - read-only 3D preview of .propsprofile placements.
//
// The page script publishes the parsed placement on 'aurora:profile-placement';
// this module renders it. Axis labels follow the documented
// PROP,id,x,y,z,rx,ry,rz,state interchange contract, which is a reading
// convention and not a proven game-side axis assignment.

import * as THREE from '../vendor/three/three.module.min.js';
import { OrbitControls } from '../vendor/three/OrbitControls.js';

const host = document.getElementById('profileView');
let renderer = null;
let scene = null;
let camera = null;
let controls = null;
let group = null;

function ensureScene() {
  if (renderer || !host) return renderer;
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x080d16);
  camera = new THREE.PerspectiveCamera(42, 1, 0.01, 500000);
  camera.position.set(220, 180, 260);
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  host.append(renderer.domElement);
  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.target.set(0, 0, 0);
  scene.add(new THREE.HemisphereLight(0xbfdcff, 0x1c1320, 2.1));
  const key = new THREE.DirectionalLight(0xffffff, 2.4);
  key.position.set(180, 320, 200);
  scene.add(key);
  const grid = new THREE.GridHelper(400, 20, 0x376b92, 0x18283a);
  scene.add(grid);
  group = new THREE.Group();
  scene.add(group);
  resize();
  window.addEventListener('resize', resize);
  const loop = () => {
    requestAnimationFrame(loop);
    controls.update();
    renderer.render(scene, camera);
  };
  loop();
  return renderer;
}

function resize() {
  if (!renderer) return;
  const width = Math.max(host.clientWidth, 1);
  const height = Math.max(host.clientHeight, 1);
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}

function clearGroup() {
  if (!group) return;
  while (group.children.length) {
    const child = group.children[0];
    group.remove(child);
    if (child.geometry) child.geometry.dispose();
    if (child.material) child.material.dispose();
  }
}

function frame(points) {
  if (!points.length) {
    controls.target.set(0, 0, 0);
    camera.position.set(220, 180, 260);
    return;
  }
  const box = new THREE.Box3();
  for (const point of points) box.expandByPoint(point);
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  const radius = Math.max(size.length() / 2, 12);
  const distance = radius / Math.max(Math.tan((camera.fov * Math.PI) / 360), 0.05) * 1.5;
  controls.target.copy(center);
  camera.position.copy(center).add(new THREE.Vector3(distance * 0.75, distance * 0.6, distance * 0.9));
  camera.near = Math.max(distance / 1000, 0.01);
  camera.far = distance * 20;
  camera.updateProjectionMatrix();
}

function render(placement) {
  if (!ensureScene()) return;
  clearGroup();
  if (!placement) {
    frame([]);
    return;
  }
  const points = [];
  const placed = [];
  const rejected = [];
  for (const prop of placement.props) {
    if (prop.issues.length) rejected.push(prop);
    else placed.push(prop);
  }
  for (const prop of placed) {
    const point = new THREE.Vector3(prop.x, prop.y, prop.z);
    points.push(point);
    const marker = new THREE.Mesh(
      new THREE.SphereGeometry(Math.max(3, 4), 14, 10),
      new THREE.MeshStandardMaterial({ color: 0x7fd4ff, emissive: 0x1d5f7a, roughness: 0.4, metalness: 0.1 })
    );
    marker.position.copy(point);
    group.add(marker);
  }
  for (const prop of rejected) {
    const marker = new THREE.Mesh(
      new THREE.BoxGeometry(9, 9, 9),
      new THREE.MeshStandardMaterial({ color: 0xff7a7a, emissive: 0x6a1f1f, roughness: 0.6 })
    );
    group.add(marker);
  }
  if (points.length) {
    const box = new THREE.Box3();
    for (const point of points) box.expandByPoint(point);
    const helper = new THREE.Box3Helper(box, new THREE.Color(0x3d5a73));
    group.add(helper);
  }
  frame(points);
}

window.addEventListener('aurora:profile-placement', (event) => {
  try {
    render(event.detail);
  } catch (_error) {
    /* a preview failure must never block the editor */
  }
});

if (document.readyState === 'complete' || document.readyState === 'interactive') {
  ensureScene();
  resize();
} else {
  document.addEventListener('DOMContentLoaded', () => {
    ensureScene();
    resize();
  });
}
