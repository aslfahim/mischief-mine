// Boot, input and the frame loop for Mischief Mine: shape the island, wire the keyboard and mouse,
// run the mining/building rules, and hand the scene to shots.js when a screenshot is requested.

import * as THREE from 'three';
import { BLOCK, BLOCKS, HOTBAR, HUES, MISCHIEF_GAIN, MINE_COOLDOWN, PLAYER, REACH, STARTING_BLOCKS, WORLD } from './settings.js';
import { buildAtlas } from './atlas.js';
import { makeNoise2D } from './rng.js';
import { World } from './terrain.js';
import { Avatar } from './avatar.js';
import { Mischief } from './mischief.js';
import { Quest, MODE } from './quest.js';
import { Hud } from './hud.js';
import { stageShot } from './shots.js';
import {
  sfxBounce, sfxBurst, sfxClick, sfxLose, sfxMine, sfxPlace, sfxShard, sfxWarp, sfxWin, toggleMute, wakeAudio,
} from './audio.js';

const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const requestedSeed = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(requestedSeed) ? requestedSeed : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const atlas = buildAtlas();
const hud = new Hud({ atlas, onAction: handleAction });

hud.setLoading(0);

const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xc8b79c, 52, 158);

const camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.1, 420);
camera.rotation.order = 'YXZ';

const world = new World(seed, atlas);
const quest = new Quest();
const mischiefRoot = new THREE.Group();
scene.add(mischiefRoot);

let inventory = Object.fromEntries(STARTING_BLOCKS);
let selectedSlot = 0;
let avatar = null;
let mischief = null;
let target = null;
let mineClock = 0;
let mouseDown = false;
let locked = false;
let shake = 0;
let startedOnce = false;
let busy = false;
let frames = 0;
let shotReady = false;
let clock = 0;

// ---------- sky, sun and light ----------

const skyUniforms = {
  uTop: { value: new THREE.Color(0x4f86ad) },
  uHorizon: { value: new THREE.Color(0xf0c9a4) },
  uSunDir: { value: new THREE.Vector3(-0.38, 0.33, -0.86).normalize() },
  uSunColor: { value: new THREE.Color(0xffe4b0) },
};

const skyMaterial = new THREE.ShaderMaterial({
  uniforms: skyUniforms,
  side: THREE.BackSide,
  depthWrite: false,
  depthTest: false,
  fog: false,
  vertexShader: `
    varying vec3 vDirection;
    void main() {
      vDirection = position;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform vec3 uTop;
    uniform vec3 uHorizon;
    uniform vec3 uSunDir;
    uniform vec3 uSunColor;
    varying vec3 vDirection;
    void main() {
      vec3 dir = normalize(vDirection);
      float height = clamp(dir.y, -0.2, 1.0);
      vec3 color = mix(uHorizon, uTop, pow(max(height, 0.0), 0.52));
      if (height < 0.0) color = mix(uHorizon * 0.72, color, smoothstep(-0.2, 0.0, height));
      float sun = max(dot(dir, normalize(uSunDir)), 0.0);
      color += uSunColor * pow(sun, 220.0) * 1.6;
      color += uSunColor * pow(sun, 9.0) * 0.16;
      gl_FragColor = vec4(color, 1.0);
      #include <colorspace_fragment>
    }
  `,
});

const skyGroup = new THREE.Group();
scene.add(skyGroup);
const skyDome = new THREE.Mesh(new THREE.SphereGeometry(360, 32, 18), skyMaterial);
skyDome.renderOrder = -20;
skyDome.frustumCulled = false;
skyGroup.add(skyDome);

const sunDisc = new THREE.Mesh(
  new THREE.SphereGeometry(7.5, 16, 12),
  new THREE.MeshBasicMaterial({ color: 0xfff3cd, fog: false, depthWrite: false }),
);
sunDisc.renderOrder = -19;
skyGroup.add(sunDisc);

const hemiLight = new THREE.HemisphereLight(0xdcefe4, 0x4d4632, 0.9);
scene.add(hemiLight);
scene.add(new THREE.AmbientLight(0xbfd6cf, 0.32));

const sunLight = new THREE.DirectionalLight(0xffe0b8, 1.45);
sunLight.position.set(-60, 74, -110);
scene.add(sunLight);
scene.add(sunLight.target);

const cloudMaterial = new THREE.MeshLambertMaterial({ color: 0xf7e8d4, transparent: true, opacity: 0.42, depthWrite: false });
const clouds = new THREE.Group();
for (let i = 0; i < 9; i++) {
  const cloud = new THREE.Mesh(new THREE.BoxGeometry(10 + Math.random() * 18, 0.9, 5 + Math.random() * 8), cloudMaterial);
  cloud.position.set((Math.random() - 0.5) * 190, 39 + Math.random() * 8, (Math.random() - 0.5) * 190);
  clouds.add(cloud);
}
scene.add(clouds);

// ---------- shard auras ----------

function makeAuraTexture() {
  const size = 64;
  const surface = document.createElement('canvas');
  surface.width = size;
  surface.height = size;
  const ctx = surface.getContext('2d');
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, 'rgba(190,255,246,0.95)');
  gradient.addColorStop(0.35, 'rgba(110,245,226,0.45)');
  gradient.addColorStop(1, 'rgba(70,220,205,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(surface);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const auraTexture = makeAuraTexture();
const auraMaterial = new THREE.SpriteMaterial({
  map: auraTexture,
  color: HUES.shard,
  transparent: true,
  opacity: 0.55,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
});
const auras = new Map();
const auraGroup = new THREE.Group();
scene.add(auraGroup);

function auraKey(x, y, z) {
  return `${x},${y},${z}`;
}

function syncAuras() {
  const live = new Set();
  for (const shard of world.shards) {
    const key = auraKey(shard.x, shard.y, shard.z);
    live.add(key);
    if (auras.has(key)) continue;
    const sprite = new THREE.Sprite(auraMaterial);
    sprite.position.set(shard.x + 0.5, shard.y + 0.5, shard.z + 0.5);
    sprite.scale.setScalar(1.5);
    sprite.userData.phase = Math.random() * Math.PI * 2;
    auraGroup.add(sprite);
    auras.set(key, sprite);
  }
  for (const [key, sprite] of auras) {
    if (live.has(key)) continue;
    auraGroup.remove(sprite);
    auras.delete(key);
  }
}

// ---------- highlight ----------

const highlight = new THREE.LineSegments(
  new THREE.EdgesGeometry(new THREE.BoxGeometry(1.006, 1.006, 1.006)),
  new THREE.LineBasicMaterial({ color: 0xffe9ad, transparent: true, opacity: 0.9 }),
);
highlight.visible = false;
scene.add(highlight);

// ---------- input ----------

const keys = Object.create(null);

window.addEventListener('keydown', (event) => {
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) event.preventDefault();
  keys[event.code] = true;
  if (event.code === 'KeyM') hud.toast(toggleMute() ? 'Sound muted' : 'Sound on');

  if (event.code === 'KeyR' && !busy) {
    startRun(true);
    return;
  }
  if (!locked) return;
  if (event.code.startsWith('Digit')) {
    const digit = Number(event.code.slice(5));
    if (digit >= 1 && digit <= HOTBAR.length) selectSlot(digit - 1);
  }
  if (event.code === 'Escape' && quest.mode === MODE.PLAYING) document.exitPointerLock?.();
});

window.addEventListener('keyup', (event) => {
  delete keys[event.code];
});

window.addEventListener('blur', () => {
  for (const key of Object.keys(keys)) delete keys[key];
  mouseDown = false;
});

document.addEventListener('mousemove', (event) => {
  if (!locked || !avatar) return;
  avatar.look(event.movementX || 0, event.movementY || 0);
});

canvas.addEventListener('mousedown', (event) => {
  if (quest.mode === MODE.TITLE || quest.finished || quest.mode === MODE.PAUSED) return;
  if (event.button === 0) {
    mouseDown = true;
    mineClock = 0;
  } else if (event.button === 2) {
    placeBlock();
  }
});

window.addEventListener('mouseup', (event) => {
  if (event.button === 0) mouseDown = false;
});

canvas.addEventListener('contextmenu', (event) => event.preventDefault());

window.addEventListener('wheel', (event) => {
  if (!locked || quest.mode !== MODE.PLAYING) return;
  event.preventDefault();
  selectSlot(selectedSlot + Math.sign(event.deltaY));
}, { passive: false });

document.addEventListener('pointerlockchange', () => {
  locked = document.pointerLockElement === canvas;
  if (!locked) {
    mouseDown = false;
    for (const key of Object.keys(keys)) delete keys[key];
    if (quest.mode === MODE.PLAYING) pauseRun();
  }
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
});

function requestPointerLock() {
  wakeAudio();
  const result = canvas.requestPointerLock?.();
  if (result && typeof result.catch === 'function') result.catch(() => {});
}

// ---------- run control ----------

function selectSlot(index) {
  selectedSlot = ((index % HOTBAR.length) + HOTBAR.length) % HOTBAR.length;
  hud.select(selectedSlot);
  hud.setItemName(BLOCKS[HOTBAR[selectedSlot]].name);
}

function handleAction() {
  if (busy) return;
  if (quest.mode === MODE.PAUSED) {
    quest.mode = MODE.PLAYING;
    hud.hideOverlay();
    requestPointerLock();
    sfxClick();
    return;
  }
  startRun(quest.mode !== MODE.TITLE);
}

async function startRun(freshMine) {
  if (busy || !avatar) return;
  busy = true;
  wakeAudio();
  sfxClick();

  if (freshMine) {
    for (const child of [...world.group.children]) {
      world.group.remove(child);
      child.geometry?.dispose();
    }
    world.chunks.clear();
    world.data.fill(0);
    world.shards.length = 0;
    world.seed = Math.floor(Math.random() * 4294967296);
    world.noise = makeNoise2D(world.seed);
    world.generate();
    hud.toast('Shaping a fresh mine\u2026');
    await world.meshAll(null);
    avatar.spawn();
  }

  quest.reset();
  quest.begin();
  inventory = Object.fromEntries(STARTING_BLOCKS);
  mischief.clear();
  syncAuras();
  hud.setGoal(quest.goal);
  hud.setInventory(inventory);
  hud.select(selectedSlot);
  hud.hideOverlay();
  hud.dim(false);
  hud.update(quest, compassHint());
  requestPointerLock();
  busy = false;

  if (!startedOnce) {
    startedOnce = true;
    setTimeout(() => {
      if (quest.mode === MODE.PLAYING) hud.toast('About one in three blocks fights back. Watch the mischief meter.', 'bounce');
    }, 700);
  }
}

function pauseRun() {
  quest.mode = MODE.PAUSED;
  hud.setOverlay('paused', quest);
}

function finishRun(result) {
  quest.mode = result;
  mouseDown = false;
  document.exitPointerLock?.();
  hud.setOverlay(result, quest);
  if (result === MODE.WON) sfxWin();
  else sfxLose();
  if (!shotName) {
    hud.toast(result === MODE.WON ? 'The mine settles. Every shard is yours.' : 'The mischief boils over.', result === MODE.WON ? 'shard' : 'burst');
  }
}

// ---------- mining, building ----------

function updateTarget() {
  if (!avatar) return;
  target = avatar.aim(world, REACH);
  if (target) {
    highlight.visible = true;
    highlight.position.set(target.x + 0.5, target.y + 0.5, target.z + 0.5);
  } else {
    highlight.visible = false;
  }
}

function mischiefLine(kind, name) {
  if (kind === 'bounce') return `The ${name} sprang off your pick and ricocheted away!`;
  if (kind === 'warp') return `The ${name} warped across the valley and replanted itself!`;
  return `The ${name} burst into angry little cubes!`;
}

function mineBlock() {
  if (!target) return;
  const { x, y, z } = target;
  const id = world.get(x, y, z);
  if (id === BLOCK.AIR) return;
  if (id === BLOCK.WARDENSTONE) {
    hud.toast('Wardenstone holds. Even the mischief is afraid of it.', 'bounce');
    return;
  }

  world.set(x, y, z, BLOCK.AIR, true);
  quest.mine();
  target = null;
  highlight.visible = false;

  if (id === BLOCK.PRISM) {
    world.takeShard(x, y, z);
    const won = quest.recoverShard();
    syncAuras();
    sfxShard();
    hud.toast(`Prism shard recovered! ${quest.shards}/${quest.goal} \u2014 the mine calms.`, 'shard');
    hud.setInventory(inventory);
    if (won) finishRun(MODE.WON);
    return;
  }

  const kind = mischief.attempt(x, y, z, id, avatar.pos);
  if (kind) {
    const lost = quest.addMischief();
    hud.toast(`${mischiefLine(kind, BLOCKS[id].name)}  +${MISCHIEF_GAIN}% mischief`, kind);
    shake = Math.max(shake, kind === 'burst' ? 0.16 : 0.06);
    if (kind === 'bounce') sfxBounce();
    else if (kind === 'burst') sfxBurst();
    else sfxWarp();
    if (lost) finishRun(MODE.LOST);
    return;
  }

  inventory[id] = (inventory[id] ?? 0) + 1;
  mischief.spawnCrumbs(x + 0.5, y + 0.5, z + 0.5, id, 5, 2.1, 0.13);
  sfxMine();
  hud.setInventory(inventory);
  hud.update(quest, compassHint());
}

function placeBlock() {
  if (!target) return;
  const x = target.x + target.normal.x;
  const y = target.y + target.normal.y;
  const z = target.z + target.normal.z;
  if (y < 0 || y >= WORLD.height) return;
  if (world.get(x, y, z) !== BLOCK.AIR) return;
  if (avatar.intersectsBlock(x, y, z)) return;

  const id = HOTBAR[selectedSlot];
  if ((inventory[id] ?? 0) <= 0) {
    hud.toast(`No ${BLOCKS[id].name} blocks left \u2014 mine some first.`, 'bounce');
    return;
  }
  if (world.set(x, y, z, id, true)) {
    inventory[id] -= 1;
    quest.place();
    sfxPlace();
    hud.setInventory(inventory);
    hud.update(quest, compassHint());
    target = null;
    highlight.visible = false;
  }
}

// ---------- camera, compass, loop ----------

function compassHint() {
  if (!avatar || world.shards.length === 0) return null;
  const nearest = world.nearestShard(avatar.pos);
  if (!nearest) return null;
  const dx = nearest.shard.x + 0.5 - avatar.pos.x;
  const dz = nearest.shard.z + 0.5 - avatar.pos.z;
  const targetBearing = Math.atan2(dx, dz);
  const forwardBearing = Math.atan2(-Math.sin(avatar.yaw), -Math.cos(avatar.yaw));
  let relative = targetBearing - forwardBearing;
  while (relative > Math.PI) relative -= Math.PI * 2;
  while (relative < -Math.PI) relative += Math.PI * 2;
  return { degrees: (-relative * 180) / Math.PI, distance: nearest.distance };
}

function applyCamera() {
  if (!avatar) return;
  camera.position.copy(avatar.eyePos);
  camera.rotation.x = avatar.pitch;
  camera.rotation.y = avatar.yaw;
  camera.rotation.z = 0;
  if (shake > 0.001) {
    camera.position.x += (Math.random() - 0.5) * shake;
    camera.position.y += (Math.random() - 0.5) * shake;
    camera.rotation.z += (Math.random() - 0.5) * shake * 0.35;
  }
  skyGroup.position.copy(camera.position);
  sunDisc.position.copy(skyUniforms.uSunDir.value).multiplyScalar(320);
  sunLight.position.copy(avatar.pos).add(new THREE.Vector3(-60, 74, -110));
  sunLight.target.position.copy(avatar.pos);
}

function updateAuras(dt) {
  clock += dt;
  for (const sprite of auras.values()) {
    const phase = sprite.userData.phase ?? 0;
    const pulse = 1.5 + Math.sin(clock * 2.2 + phase) * 0.16;
    sprite.scale.setScalar(pulse);
    sprite.position.y += Math.sin(clock * 1.6 + phase) * dt * 0.06;
  }
  for (const cloud of clouds.children) {
    cloud.position.x += dt * 0.55;
    if (cloud.position.x > 120) cloud.position.x = -120;
  }
}

const inputState = {
  forward: false,
  back: false,
  left: false,
  right: false,
  jump: false,
  sprint: false,
};

function readMovement() {
  inputState.forward = !!(keys.KeyW || keys.ArrowUp);
  inputState.back = !!(keys.KeyS || keys.ArrowDown);
  inputState.left = !!(keys.KeyA || keys.ArrowLeft);
  inputState.right = !!(keys.KeyD || keys.ArrowRight);
  inputState.jump = !!keys.Space;
  inputState.sprint = !!(keys.ShiftLeft || keys.ShiftRight);
  return inputState;
}

let last = performance.now();

function frame(now) {
  // A screenshot scene paints a few frames and then holds still, so a capture is not fighting a
  // software renderer for the next frame.
  if (!(shotName && shotReady)) requestAnimationFrame(frame);
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;

  if (quest.mode === MODE.PLAYING && avatar) {
    quest.tick(dt);
    avatar.update(dt, readMovement());
    updateTarget();
    mineClock -= dt;
    if (mouseDown && mineClock <= 0) {
      mineBlock();
      mineClock = MINE_COOLDOWN;
    }
    mischief.update(dt);
    shake = Math.max(0, shake - dt * 1.3);
  } else {
    target = null;
    highlight.visible = false;
  }

  updateAuras(quest.mode === MODE.PLAYING ? dt : dt * 0.35);
  applyCamera();
  hud.update(quest, compassHint());
  renderer.render(scene, camera);

  frames += 1;
  if (shotName && !shotReady && frames >= 3) {
    shotReady = true;
    window.__shotReady = true;
  }
}

// ---------- boot ----------

function cameraForShot() {
  applyCamera();
}

async function boot() {
  world.generate();
  await world.meshAll((fraction) => hud.setLoading(fraction));

  avatar = new Avatar(world);
  mischief = new Mischief(scene, world, atlas);
  scene.add(world.group);
  syncAuras();

  const shotContext = {
    world,
    avatar,
    camera,
    quest,
    mischief,
    hud,
    inventory,
    applyCamera: cameraForShot,
    refreshHud: () => hud.update(quest, compassHint()),
    syncAuras,
  };

  if (shotName && stageShot(shotName, shotContext)) {
    inventory = shotContext.inventory;
    hud.setInventory(inventory);
    applyCamera();
    hud.update(quest, compassHint());
    last = performance.now();
    requestAnimationFrame(frame);
    return;
  }

  hud.loadingDone();
  hud.setInventory(inventory);
  hud.update(quest, compassHint());
  last = performance.now();
  requestAnimationFrame(frame);
}

// A handy handle for playing with the mine from the console; harmless in normal play.
window.__mischief = {
  world,
  quest,
  camera,
  get avatar() { return avatar; },
  get target() { return target; },
  selectSlot,
  startRun,
};

boot();
