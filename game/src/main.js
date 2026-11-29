// Mischief Mine — the bootstrap. This file owns the renderer, the title screen, the first-person
// controls, the voxel interaction ray, hotbar bookkeeping, the run's flow from title to win or
// loss, and the screenshot staging used by the make.fun hand-in.

import * as THREE from 'three';
import {
  BLOCK,
  GOAL_SHARDS,
  HOTBAR,
  MINE_COOLDOWN,
  MISCHIEF_CHANCE,
  PLAYER,
  REACH,
  SKY,
  STARTING_BLOCKS,
  blockInfo,
} from './settings.js';
import { buildAtlas } from './atlas.js';
import { World } from './terrain.js';
import { Avatar } from './avatar.js';
import { MODE, Quest } from './quest.js';
import { HUD } from './hud.js';
import { Mischief } from './mischief.js';
import { stageShot } from './shots.js';
import {
  isMuted,
  sfxBounce,
  sfxBurst,
  sfxClick,
  sfxLose,
  sfxMine,
  sfxPlace,
  sfxShard,
  sfxWarp,
  sfxWin,
  toggleMute,
  wakeAudio,
} from './audio.js';

const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const seedParam = Number(params.get('seed'));
const firstSeed = Number.isFinite(seedParam) && params.get('seed') !== null ? seedParam : (Math.random() * 1e9) | 0;
const staged = Boolean(shotName);

// ---------------------------------------------------------------------------------------------
// Renderer, scene, sky

const canvas = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setClearColor(SKY.fog, 1);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(SKY.fog, 34, 148);

const camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.08, 400);

const skyGeometry = new THREE.SphereGeometry(280, 28, 18);
const skyMaterial = new THREE.ShaderMaterial({
  uniforms: {
    topColor: { value: new THREE.Color(SKY.top) },
    bottomColor: { value: new THREE.Color(SKY.bottom) },
  },
  vertexShader: `
    varying float heightMix;
    void main() {
      vec4 world = modelMatrix * vec4(position, 1.0);
      heightMix = clamp(normalize(world.xyz).y * 0.5 + 0.5, 0.0, 1.0);
      gl_Position = projectionMatrix * viewMatrix * world;
    }
  `,
  fragmentShader: `
    uniform vec3 topColor;
    uniform vec3 bottomColor;
    varying float heightMix;
    void main() {
      gl_FragColor = vec4(mix(bottomColor, topColor, smoothstep(0.28, 0.92, heightMix)), 1.0);
    }
  `,
  side: THREE.BackSide,
  depthWrite: false,
  fog: false,
});
const sky = new THREE.Mesh(skyGeometry, skyMaterial);
sky.frustumCulled = false;
scene.add(sky);

function makeStars() {
  const count = 420;
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(Math.random() * 0.92);
    const radius = 220;
    positions[i * 3] = Math.sin(phi) * Math.cos(theta) * radius;
    positions[i * 3 + 1] = Math.cos(phi) * radius;
    positions[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * radius;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const material = new THREE.PointsMaterial({
    color: SKY.star,
    size: 1.5,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.7,
    depthWrite: false,
  });
  return new THREE.Points(geometry, material);
}
scene.add(makeStars());

const hemi = new THREE.HemisphereLight(0xcfeeff, 0x2a3a40, 1.75);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffeccc, 2.35);
sun.position.set(46, 78, 26);
scene.add(sun);
const rim = new THREE.DirectionalLight(0x86c6d8, 0.8);
rim.position.set(-40, 18, -52);
scene.add(rim);

// ---------------------------------------------------------------------------------------------
// Run state

const atlas = buildAtlas();
let world = new World(firstSeed);
world.mount(scene, atlas);

let avatar = new Avatar(world);
const quest = new Quest();
const mischief = new Mischief(scene, world, {
  onBurst: () => {
    quest.addMischief(4);
  },
});

let inventory = {};
let selectedId = HOTBAR[0];

function seedInventory() {
  inventory = {};
  for (const [id, count] of STARTING_BLOCKS) inventory[id] = count;
}

const hud = new HUD({
  onPlay: () => {
    if (quest.mode === MODE.PAUSED) {
      quest.resume();
      hud.hide();
      requestLock();
      return;
    }
    startRun();
  },
  onSelect: (id) => selectBlock(id),
});

seedInventory();
hud.setInventory(inventory);
hud.setSelected(selectedId);
hud.setShards(0, quest.shardGoal);
hud.setMischief(0);
hud.setScore(0);

function startRun() {
  audioWake();
  mischief.clear();
  world.dispose();
  world = new World((Math.random() * 1e9) | 0);
  world.mount(scene, atlas);
  avatar = new Avatar(world);
  mischief.setWorld(world);
  quest.begin();
  seedInventory();
  selectedId = HOTBAR[0];
  hud.setInventory(inventory);
  hud.setSelected(selectedId);
  hud.setShards(0, quest.shardGoal);
  hud.setMischief(0);
  hud.setScore(0);
  hud.hide();
  compassClock = 0;
  lastMine = -10;
  document.body.classList.remove('is-lost');
  hud.toast('Eight prism shards. About one block in three bites back.', '');
  requestLock();
}

function selectBlock(id) {
  if (!HOTBAR.includes(id)) return;
  selectedId = id;
  hud.setSelected(id);
}

function addItem(id, amount) {
  if (!blockInfo(id).placeable) return;
  inventory[id] = (inventory[id] ?? 0) + amount;
  hud.setInventory(inventory);
}

function requestLock() {
  if (staged) return;
  if (!document.pointerLockElement && canvas.requestPointerLock) {
    const pending = canvas.requestPointerLock();
    if (pending && typeof pending.catch === 'function') pending.catch(() => {});
  }
}

function finish() {
  const won = quest.mode === MODE.WON;
  hud.show(quest.mode, quest);
  hud.sync(quest);
  if (document.pointerLockElement) document.exitPointerLock();
  if (won) {
    sfxWin();
    hud.toast('Every shard banked. The mine settles, grumbling.', 'good');
  } else {
    sfxLose();
    hud.toast('The tunnels close. R starts a fresh island.', 'bad');
  }
}

// ---------------------------------------------------------------------------------------------
// Input

const keys = { forward: false, back: false, left: false, right: false, jump: false, sprint: false };
let lastMine = -10;
let compassClock = 0;

function audioWake() {
  try {
    wakeAudio();
  } catch {
    /* audio is optional */
  }
}

const KEYMAP = {
  KeyW: 'forward',
  ArrowUp: 'forward',
  KeyS: 'back',
  ArrowDown: 'back',
  KeyA: 'left',
  ArrowLeft: 'left',
  KeyD: 'right',
  ArrowRight: 'right',
  ShiftLeft: 'sprint',
  ShiftRight: 'sprint',
};

window.addEventListener('keydown', (event) => {
  if (staged) return;
  audioWake();
  const action = KEYMAP[event.code];
  if (action) {
    keys[action] = true;
    if (event.code.startsWith('Arrow')) event.preventDefault();
    return;
  }
  if (event.code === 'Space') {
    keys.jump = true;
    event.preventDefault();
    return;
  }
  if (/^Digit[1-6]$/.test(event.code)) {
    const id = HOTBAR[Number(event.code.slice(5)) - 1];
    if (id !== undefined) selectBlock(id);
    return;
  }
  if (event.code === 'KeyR') {
    startRun();
    return;
  }
  if (event.code === 'KeyM') {
    toggleMute();
    hud.toast(isMuted() ? 'Sound off' : 'Sound on', '');
  }
});

window.addEventListener('keyup', (event) => {
  const action = KEYMAP[event.code];
  if (action) keys[action] = false;
  if (event.code === 'Space') keys.jump = false;
});

window.addEventListener('blur', () => {
  keys.forward = keys.back = keys.left = keys.right = keys.jump = keys.sprint = false;
});

document.addEventListener('pointerlockchange', () => {
  const locked = document.pointerLockElement === canvas;
  document.body.classList.toggle('is-locked', locked);
  if (locked) {
    if (quest.mode === MODE.PAUSED) {
      quest.resume();
      hud.hide();
    } else if (quest.mode === MODE.PLAYING) {
      hud.hide();
    }
    return;
  }
  if (quest.mode === MODE.PLAYING) {
    quest.pause();
    hud.show(MODE.PAUSED);
  }
});

canvas.addEventListener('click', () => {
  if (staged) return;
  audioWake();
  if (quest.mode === MODE.PLAYING) requestLock();
});

document.addEventListener('mousemove', (event) => {
  if (document.pointerLockElement !== canvas) return;
  if (quest.mode !== MODE.PLAYING) return;
  avatar.look(event.movementX || 0, event.movementY || 0);
});

canvas.addEventListener('contextmenu', (event) => event.preventDefault());

canvas.addEventListener('mousedown', (event) => {
  if (staged) return;
  audioWake();
  if (quest.mode !== MODE.PLAYING) return;
  if (document.pointerLockElement !== canvas) {
    requestLock();
    return;
  }
  if (event.button === 0) mineAtCursor();
  else if (event.button === 2) placeAtCursor();
});

// ---------------------------------------------------------------------------------------------
// Voxel ray

const rayDirection = new THREE.Vector3();
const rayOrigin = new THREE.Vector3();

/**
 * Marches the crosshair ray through the grid; returns the hit cell and the empty cell before it.
 * The direction comes from the avatar's own yaw/pitch, so mining never lags the view by a frame.
 */
function raycast() {
  if (!avatar) return null;
  avatar.eye(rayOrigin);
  const cosPitch = Math.cos(avatar.pitch);
  rayDirection.set(-Math.sin(avatar.yaw) * cosPitch, Math.sin(avatar.pitch), -Math.cos(avatar.yaw) * cosPitch).normalize();
  let before = null;
  const step = 0.04;
  for (let distance = 0; distance <= REACH; distance += step) {
    const x = Math.floor(rayOrigin.x + rayDirection.x * distance);
    const y = Math.floor(rayOrigin.y + rayDirection.y * distance);
    const z = Math.floor(rayOrigin.z + rayDirection.z * distance);
    if (!world.inside(x, y, z)) {
      before = { x, y, z };
      continue;
    }
    if (world.isSolid(x, y, z)) return { x, y, z, before };
    before = { x, y, z };
  }
  return null;
}

const highlight = new THREE.LineSegments(
  new THREE.EdgesGeometry(new THREE.BoxGeometry(1.004, 1.004, 1.004)),
  new THREE.LineBasicMaterial({ color: 0xa9fff2, transparent: true, opacity: 0.85 }),
);
highlight.visible = false;
scene.add(highlight);

function updateHighlight() {
  if (quest.mode !== MODE.PLAYING || document.pointerLockElement !== canvas) {
    highlight.visible = false;
    return;
  }
  const hit = raycast();
  if (!hit) {
    highlight.visible = false;
    return;
  }
  highlight.visible = true;
  highlight.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
}

// ---------------------------------------------------------------------------------------------
// Mining and building

const SHAKE = {
  bounce: 'Bounce! It springs out of the hole and rattles away down the tunnel.',
  burst: 'Burst! A swarm of angry little cubes, and the meter jumps.',
  warp: 'Warp! It blinks across the valley and plants itself again.',
};

function mineAtCursor() {
  if (quest.mode !== MODE.PLAYING) return;
  const now = performance.now() / 1000;
  if (now - lastMine < MINE_COOLDOWN) return;
  const hit = raycast();
  if (!hit) return;
  const id = world.get(hit.x, hit.y, hit.z);
  if (id === BLOCK.AIR) return;
  lastMine = now;

  if (id === BLOCK.WARDEN) {
    sfxClick();
    hud.toast('Wardenstone: the pick rings off it and goes nowhere.', 'bad');
    return;
  }

  world.set(hit.x, hit.y, hit.z, BLOCK.AIR);

  if (id === BLOCK.SHARD) {
    world.shards = world.shards.filter((shard) => shard.x !== hit.x || shard.y !== hit.y || shard.z !== hit.z);
    quest.addShard();
    sfxShard();
    hud.setShards(quest.shards, quest.shardGoal);
    hud.toast(quest.mode === MODE.WON ? 'The last prism shard. The mine settles.' : `Prism shard banked · ${quest.shards} / ${GOAL_SHARDS}`, 'good');
    if (quest.mode === MODE.WON) finish();
    return;
  }

  if (Math.random() < MISCHIEF_CHANCE) {
    const kind = mischief.pick();
    mischief.play(kind, id, hit.x, hit.y, hit.z);
    if (kind === 'bounce') sfxBounce();
    else if (kind === 'burst') sfxBurst();
    else sfxWarp();
    quest.mineRevolted();
    hud.setMischief(quest.mischief);
    hud.toast(SHAKE[kind], 'bad');
    if (quest.mode === MODE.LOST) finish();
    return;
  }

  quest.mineClean();
  addItem(id, 1);
  sfxMine();
}

function playerIntersects(x, y, z) {
  const p = avatar.position;
  const half = PLAYER.halfWidth + 0.02;
  return (
    p.x + half > x &&
    p.x - half < x + 1 &&
    p.y + PLAYER.height > y &&
    p.y < y + 1 &&
    p.z + half > z &&
    p.z - half < z + 1
  );
}

function placeAtCursor() {
  if (quest.mode !== MODE.PLAYING) return;
  const hit = raycast();
  if (!hit || !hit.before) return;
  const cell = hit.before;
  if (!world.inside(cell.x, cell.y, cell.z)) return;
  if (world.get(cell.x, cell.y, cell.z) !== BLOCK.AIR) return;
  if (playerIntersects(cell.x, cell.y, cell.z)) return;
  const count = inventory[selectedId] ?? 0;
  if (count <= 0) {
    hud.toast(`No ${blockInfo(selectedId).name} left. Mine some, or pick another slot.`, 'bad');
    return;
  }
  if (!world.set(cell.x, cell.y, cell.z, selectedId)) return;
  inventory[selectedId] = count - 1;
  hud.setInventory(inventory);
  quest.place();
  sfxPlace();
}

// ---------------------------------------------------------------------------------------------
// Compass + frame loop

function updateCompass(dt) {
  compassClock -= dt;
  if (compassClock > 0) return;
  compassClock = 0.25;
  const near = world.nearestShard(avatar.position);
  if (!near) {
    hud.setCompass(0, Number.NaN);
    return;
  }
  const dx = near.shard.x + 0.5 - avatar.position.x;
  const dz = near.shard.z + 0.5 - avatar.position.z;
  const bearing = (Math.atan2(dx, -dz) * 180) / Math.PI;
  const facing = (-avatar.yaw * 180) / Math.PI;
  hud.setCompass(bearing - facing, near.distance);
}

let lastFrame = performance.now();
let shotFrames = 0;
let shotOnly = staged;

if (shotOnly) {
  document.body.classList.add('is-staged');
  const applied = stageShot(shotName, { world, avatar, quest, hud, mischief, camera });
  if (!applied) shotOnly = false;
  if (applied) {
    avatar.syncCamera(camera);
    camera.position.set(avatar.position.x, avatar.position.y + PLAYER.eye, avatar.position.z);
    camera.rotation.order = 'YXZ';
    camera.rotation.y = avatar.yaw;
    camera.rotation.x = avatar.pitch;
  }
} else if (!staged) {
  hud.show(MODE.TITLE);
  hud.setReady();
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
});

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, Math.max(0, (now - lastFrame) / 1000));
  lastFrame = now;

  if (shotOnly) {
    mischief.update(dt);
    world.rebuildDirty(8);
    renderer.render(scene, camera);
    shotFrames++;
    if (shotFrames >= 2 && !window.__shotReady) window.__shotReady = true;
    return;
  }

  if (quest.mode === MODE.PLAYING) {
    quest.tick(dt);
    avatar.update(dt, keys);
    if (avatar.position.y < -6) {
      quest.fellIntoVoid();
      finish();
    }
    updateCompass(dt);
    updateHighlight();
    hud.sync(quest);
  } else {
    highlight.visible = false;
  }

  mischief.update(dt);
  world.rebuildDirty(6);
  if (avatar) avatar.syncCamera(camera);
  if (avatar) camera.position.set(avatar.position.x, avatar.position.y + PLAYER.eye, avatar.position.z);
  renderer.render(scene, camera);
}

// A first frame is rendered before the loop starts so the canvas is never blank.
if (avatar) {
  camera.position.set(avatar.position.x, avatar.position.y + PLAYER.eye, avatar.position.z);
  camera.rotation.order = 'YXZ';
  camera.rotation.y = avatar.yaw;
  camera.rotation.x = avatar.pitch;
}
renderer.render(scene, camera);
window.__shotReady = false;
requestAnimationFrame(frame);

if (staged) {
  // Staged screenshots still need the HUD wired to live values while they animate.
  hud.setShards(quest.shards, quest.shardGoal);
  hud.setMischief(quest.mischief);
  hud.setScore(quest.score);
}

// Acceptance hook: a scene that never rendered should not hang a screenshot run forever.
setTimeout(() => {
  if (shotOnly && !window.__shotReady) window.__shotReady = true;
}, 5000);

// Expose a tiny debug handle without leaking game state into the HUD.
window.mischiefMine = {
  get mode() {
    return quest.mode;
  },
  get seed() {
    return world.seed;
  },
  get run() {
    return {
      mode: quest.mode,
      shards: quest.shards,
      mined: quest.mined,
      placed: quest.placed,
      mischief: quest.mischief,
      score: quest.score,
    };
  },
  blockAt(x, y, z) {
    return world.get(x, y, z);
  },
};
