// Mischief Mine's boot and frame loop. It builds the renderer, sky and lights, generates the island,
// then owns the input plumbing (pointer lock, keys, mining and placing), the run's transitions
// between title / play / pause / win / loss, and the staged screenshot modes.

import * as THREE from 'three';
import {
  BLOCK,
  BLOCKS,
  HOTBAR,
  MISCHIEF_GAIN,
  MINE_COOLDOWN,
  PLAYER,
  REACH,
  STARTING_BLOCKS,
  SKY,
} from './settings.js';
import { buildAtlas } from './atlas.js';
import { makeNoise2D } from './rng.js';
import { World } from './terrain.js';
import { Avatar } from './avatar.js';
import { Mischief } from './mischief.js';
import { Quest, MODE } from './quest.js';
import { Hud } from './hud.js';
import { stageShot } from './shots.js';
import {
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
const startSeed = Number.parseInt(params.get('seed') ?? '7', 10) || 7;
const shotName = params.get('shot');
const canvas = document.getElementById('game');

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color(SKY.bottom);
scene.fog = new THREE.FogExp2(SKY.fog, 0.0072);

const camera = new THREE.PerspectiveCamera(74, window.innerWidth / window.innerHeight, 0.08, 600);

const hud = new Hud();
const quest = new Quest();
const keys = { forward: false, back: false, left: false, right: false, jump: false, sprint: false };

let atlas = null;
let world = null;
let avatar = null;
let mischief = null;
let staged = false;
let lastMode = MODE.TITLE;
let running = false;
let mineTimer = 0;
let seedCounter = startSeed;
let selected = HOTBAR[0];
let inventory = startingInventory();
let crystals = [];
let locked = false;
let shotFrames = 0;
let shotPending = false;
let sinceStart = 0;

const crystalGroup = new THREE.Group();
crystalGroup.name = 'shard-lights';

const highlight = new THREE.LineSegments(
  new THREE.EdgesGeometry(new THREE.BoxGeometry(1.004, 1.004, 1.004)),
  new THREE.LineBasicMaterial({ color: 0xa9fff3, transparent: true, opacity: 0.75, depthTest: true }),
);
highlight.visible = false;
scene.add(highlight);


// ---- sky and light ----------------------------------------------------------------------------

function buildSky() {
  const skyGeometry = new THREE.SphereGeometry(320, 24, 16);
  const skyMaterial = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      low: { value: new THREE.Color(SKY.bottom) },
      high: { value: new THREE.Color(SKY.top) },
    },
    vertexShader: `
      varying float vHeight;
      void main() {
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vHeight = normalize(worldPosition.xyz).y;
        gl_Position = projectionMatrix * viewMatrix * worldPosition;
      }
    `,
    fragmentShader: `
      uniform vec3 low;
      uniform vec3 high;
      varying float vHeight;
      void main() {
        float t = clamp(vHeight * 0.5 + 0.5, 0.0, 1.0);
        gl_FragColor = vec4(mix(low, high, pow(t, 0.8)), 1.0);
      }
    `,
  });
  scene.add(new THREE.Mesh(skyGeometry, skyMaterial));

  const count = 900;
  const positions = new Float32Array(count * 3);
  const noise = makeNoise2D(startSeed + 5, 4);
  for (let i = 0; i < count; i++) {
    const theta = noise(i * 3.7, 1.3) * Math.PI * 2;
    const phi = Math.acos(2 * noise(i * 2.1, 9.7) - 1);
    const radius = 180 + noise(i * 5.3, 4.1) * 100;
    positions[i * 3] = Math.sin(phi) * Math.cos(theta) * radius;
    positions[i * 3 + 1] = Math.cos(phi) * radius * 0.8;
    positions[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * radius;
  }
  const starGeometry = new THREE.BufferGeometry();
  starGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const starMaterial = new THREE.PointsMaterial({
    color: SKY.star,
    size: 1.6,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.8,
    depthWrite: false,
    fog: false,
  });
  scene.add(new THREE.Points(starGeometry, starMaterial));

  scene.add(new THREE.HemisphereLight(0xb8ddff, 0x3a3222, 1.35));
  const sun = new THREE.DirectionalLight(0xfff1cf, 2.0);
  sun.position.set(48, 78, 26);
  scene.add(sun);
  const rim = new THREE.DirectionalLight(0x5be8d6, 0.45);
  rim.position.set(-40, 12, -55);
  scene.add(rim);
}

// ---- run state --------------------------------------------------------------------------------

function startingInventory() {
  const inventory = {};
  for (const [id, count] of STARTING_BLOCKS) inventory[id] = count;
  return inventory;
}

function attachWorld(nextWorld) {
  if (world) {
    scene.remove(world.group);
    for (const chunk of world.chunks) chunk.mesh?.geometry.dispose();
  }
  world = nextWorld;
  world.attach(scene, atlas);
  if (mischief) mischief.setWorld(world);
  buildCrystals();
}

function buildCrystals() {
  crystalGroup.clear();
  crystals = [];
  scene.add(crystalGroup);
  const geometry = new THREE.OctahedronGeometry(0.33, 0);
  for (const shard of world.shardList()) {
    if (world.get(shard.x, shard.y, shard.z) !== BLOCK.SHARD) continue;
    const material = new THREE.MeshBasicMaterial({ color: 0x9dfff4, transparent: true, opacity: 0.85 });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(shard.x + 0.5, shard.y + 0.5, shard.z + 0.5);
    crystalGroup.add(mesh);
    crystals.push({ mesh, x: shard.x, y: shard.y, z: shard.z, phase: Math.random() * Math.PI * 2 });
  }
}

function currentInventoryView() {
  return {
    [BLOCK.LOAM]: inventory[BLOCK.LOAM] ?? 0,
    [BLOCK.SLATE]: inventory[BLOCK.SLATE] ?? 0,
    [BLOCK.CHALK]: inventory[BLOCK.CHALK] ?? 0,
    [BLOCK.AMBERWOOD]: inventory[BLOCK.AMBERWOOD] ?? 0,
    [BLOCK.CANOPY]: inventory[BLOCK.CANOPY] ?? 0,
    [BLOCK.SHALE]: inventory[BLOCK.SHALE] ?? 0,
  };
}

function refreshHud() {
  hud.setShards(quest.shards, quest.shardGoal);
  hud.setMischief(quest.mischief);
  hud.setScore(quest.score);
  hud.setInventory(currentInventoryView());
  hud.setTime(quest.elapsed);
}

function selectBlock(id) {
  if (!HOTBAR.includes(id)) return;
  selected = id;
  hud.setSelected(id);
  hud.setInventory(currentInventoryView());
  sfxClick();
}

function syncMode() {
  const mode = quest.mode;
  if (mode === lastMode) return;
  lastMode = mode;
  if (mode === MODE.WON) {
    sfxWin();
    hud.show(MODE.WON, quest);
    releasePointer();
  } else if (mode === MODE.LOST) {
    sfxLose();
    hud.show(MODE.LOST, quest);
    releasePointer();
  } else if (mode === MODE.PLAYING) {
    hud.hide();
  } else if (mode === MODE.PAUSED) {
    hud.show(MODE.PAUSED, quest);
  }
}

function startRun() {
  wakeAudio();
  quest.begin();
  inventory = startingInventory();
  selected = HOTBAR[0];
  mineTimer = 0;
  lastMode = MODE.PLAYING;
  hud.hide();
  hud.setSelected(selected);
  refreshHud();
  sfxClick();
  lockPointer();
}

function restartRun() {
  seedCounter = (Math.imul(seedCounter, 1664525) + 1013904223) >>> 0;
  const nextWorld = new World(seedCounter);
  attachWorld(nextWorld);
  avatar.respawn(world);
  mischief.clear();
  quest.begin();
  inventory = startingInventory();
  selected = HOTBAR[0];
  mineTimer = 0;
  lastMode = MODE.PLAYING;
  hud.hide();
  hud.setSelected(selected);
  hud.setCompass(0, null);
  hud.setShards(0, quest.shardGoal);
  hud.setMischief(0);
  hud.setScore(0);
  hud.setInventory(currentInventoryView());
  hud.toast('A freshly shaped mine. Careful with the third block.', 'good');
  lockPointer();
}

function lockPointer() {
  if (shotName) return;
  try {
    const maybe = canvas.requestPointerLock();
    if (maybe && typeof maybe.catch === 'function') maybe.catch(() => {});
  } catch {
    // Pointer lock can be refused outside a gesture; the pause overlay still offers the button.
  }
}

function releasePointer() {
  if (document.pointerLockElement === canvas) document.exitPointerLock();
}

// ---- interaction ------------------------------------------------------------------------------

function pickTarget() {
  if (!avatar) return null;
  const eye = avatar.eye(new THREE.Vector3());
  const direction = new THREE.Vector3();
  camera.getWorldDirection(direction);
  return world.raycast(eye, direction, REACH);
}

function updateHighlight() {
  if (quest.mode !== MODE.PLAYING || staged) {
    highlight.visible = false;
    return;
  }
  const hit = pickTarget();
  if (!hit) {
    highlight.visible = false;
    return;
  }
  highlight.visible = true;
  highlight.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
  if (hit.id === BLOCK.SHARD) highlight.material.color.setHex(0xffe27a);
  else if (hit.id === BLOCK.WARDEN) highlight.material.color.setHex(0x8a93a8);
  else highlight.material.color.setHex(0xa9fff3);
}

function removeCrystal(x, y, z) {
  const index = crystals.findIndex((c) => c.x === x && c.y === y && c.z === z);
  if (index >= 0) {
    crystalGroup.remove(crystals[index].mesh);
    crystals[index].mesh.material.dispose();
    crystals.splice(index, 1);
  }
}

function tryMine() {
  if (quest.mode !== MODE.PLAYING || mineTimer > 0) return;
  const hit = pickTarget();
  if (!hit) return;
  const { x, y, z, id } = hit;

  if (id === BLOCK.WARDEN) {
    mineTimer = 0.35;
    sfxMine();
    hud.toast('Wardenstone holds. The island sits on it.', 'info');
    return;
  }

  mineTimer = MINE_COOLDOWN;

  if (id === BLOCK.SHARD) {
    world.set(x, y, z, BLOCK.AIR);
    removeCrystal(x, y, z);
    quest.addShard();
    sfxShard();
    refreshHud();
    hud.toast(`Shard ${quest.shards}/${quest.shardGoal} banked — the meter calms.`, 'good');
    syncMode();
    return;
  }

  const rebellion = mischief.roll();
  world.set(x, y, z, BLOCK.AIR);

  if (rebellion) {
    quest.mineRevolted();
    const result = mischief.play(rebellion, id, x, y, z);
    if (rebellion === 'bounce') {
      sfxBounce();
      hud.toast(`Bounce! The ${BLOCKS[id].name.toLowerCase()} ricocheted out of reach. +${MISCHIEF_GAIN}% mischief.`, 'bad');
    } else if (rebellion === 'burst') {
      sfxBurst();
      hud.toast(`Burst! The ${BLOCKS[id].name.toLowerCase()} shattered into bits. +${MISCHIEF_GAIN}% mischief.`, 'bad');
    } else {
      sfxWarp();
      const where = result.landed ? ` It planted itself ${Math.round(Math.hypot(result.landed.x - x, result.landed.z - z))} m away.` : '';
      hud.toast(`Warp!${where} +${MISCHIEF_GAIN}% mischief.`, 'bad');
    }
  } else {
    quest.mineClean();
    inventory[id] = (inventory[id] ?? 0) + 1;
    sfxMine();
    hud.setInventory(currentInventoryView());
  }

  refreshHud();
  syncMode();
}

function blockOverlapsPlayer(x, y, z) {
  const hw = PLAYER.halfWidth;
  const p = avatar.position;
  return (
    x + 1 > p.x - hw &&
    x < p.x + hw &&
    z + 1 > p.z - hw &&
    z < p.z + hw &&
    y + 1 > p.y &&
    y < p.y + PLAYER.height
  );
}

function tryPlace() {
  if (quest.mode !== MODE.PLAYING) return;
  const hit = pickTarget();
  if (!hit) return;
  const x = hit.x + hit.normal.x;
  const y = hit.y + hit.normal.y;
  const z = hit.z + hit.normal.z;
  if (!world.inside(x, y, z)) return;
  if (world.get(x, y, z) !== BLOCK.AIR) return;
  if (blockOverlapsPlayer(x, y, z)) return;
  if ((inventory[selected] ?? 0) <= 0) {
    hud.toast(`Out of ${BLOCKS[selected].name.toLowerCase()} — mine more, if it lets you.`, 'info');
    return;
  }
  world.set(x, y, z, selected);
  inventory[selected] = (inventory[selected] ?? 0) - 1;
  quest.place();
  sfxPlace();
  refreshHud();
  hud.setInventory(currentInventoryView());
  syncMode();
}

// ---- input ------------------------------------------------------------------------------------

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

window.addEventListener('keydown', (event) => {
  if (event.repeat) return;
  switch (event.code) {
    case 'KeyW':
    case 'ArrowUp':
      keys.forward = true;
      break;
    case 'KeyS':
    case 'ArrowDown':
      keys.back = true;
      break;
    case 'KeyA':
    case 'ArrowLeft':
      keys.left = true;
      break;
    case 'KeyD':
    case 'ArrowRight':
      keys.right = true;
      break;
    case 'Space':
      keys.jump = true;
      event.preventDefault();
      break;
    case 'ShiftLeft':
    case 'ShiftRight':
      keys.sprint = true;
      break;
    case 'KeyR':
      if (!shotName) restartRun();
      break;
    case 'KeyM': {
      const muted = toggleMute();
      hud.toast(muted ? 'Sound off.' : 'Sound on.', 'info');
      break;
    }
    case 'Digit1':
    case 'Digit2':
    case 'Digit3':
    case 'Digit4':
    case 'Digit5':
    case 'Digit6': {
      const index = Number(event.code.slice(-1)) - 1;
      selectBlock(HOTBAR[index]);
      break;
    }
    case 'Escape':
      break;
    default:
      break;
  }
});

window.addEventListener('keyup', (event) => {
  switch (event.code) {
    case 'KeyW':
    case 'ArrowUp':
      keys.forward = false;
      break;
    case 'KeyS':
    case 'ArrowDown':
      keys.back = false;
      break;
    case 'KeyA':
    case 'ArrowLeft':
      keys.left = false;
      break;
    case 'KeyD':
    case 'ArrowRight':
      keys.right = false;
      break;
    case 'Space':
      keys.jump = false;
      break;
    case 'ShiftLeft':
    case 'ShiftRight':
      keys.sprint = false;
      break;
    default:
      break;
  }
});

window.addEventListener('blur', () => {
  keys.forward = keys.back = keys.left = keys.right = keys.jump = keys.sprint = false;
});

canvas.addEventListener('mousedown', (event) => {
  if (quest.mode === MODE.PLAYING && !locked) {
    lockPointer();
    return;
  }
  if (quest.mode !== MODE.PLAYING) return;
  if (event.button === 0) tryMine();
  if (event.button === 2) tryPlace();
});

canvas.addEventListener('contextmenu', (event) => event.preventDefault());

window.addEventListener('wheel', (event) => {
  if (quest.mode !== MODE.PLAYING) return;
  const direction = event.deltaY > 0 ? 1 : -1;
  const index = HOTBAR.indexOf(selected);
  selectBlock(HOTBAR[(index + direction + HOTBAR.length) % HOTBAR.length]);
});

window.addEventListener('mousemove', (event) => {
  if (document.pointerLockElement === canvas && avatar && quest.mode === MODE.PLAYING && !staged) {
    avatar.look(event.movementX || 0, event.movementY || 0);
  }
});

document.addEventListener('pointerlockchange', () => {
  locked = document.pointerLockElement === canvas;
  document.body.classList.toggle('is-locked', locked);
  if (staged) return;
  if (locked) {
    if (quest.mode === MODE.PAUSED) {
      quest.resume();
      hud.hide();
    }
  } else if (quest.mode === MODE.PLAYING) {
    quest.pause();
    syncMode();
  }
});

hud.onPrimary = () => {
  if (!running) return;
  if (quest.mode === MODE.PAUSED) {
    lockPointer();
  } else if (quest.mode === MODE.WON || quest.mode === MODE.LOST) {
    restartRun();
  } else if (quest.mode === MODE.TITLE) {
    startRun();
  }
};

hud.onSelect = (id) => selectBlock(id);

// ---- frame loop -------------------------------------------------------------------------------

let lastFrame = performance.now();
let hudClock = 0;

function nearestShard() {
  if (!avatar) return null;
  let best = null;
  let bestDistance = Infinity;
  for (const shard of crystals) {
    const dx = shard.x + 0.5 - avatar.position.x;
    const dz = shard.z + 0.5 - avatar.position.z;
    const dy = shard.y + 0.5 - (avatar.position.y + PLAYER.eye);
    const distance = Math.hypot(dx, dz);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = { shard, dx, dz, dy, distance };
    }
  }
  return best;
}

function updateCompass() {
  const near = nearestShard();
  if (!near) {
    hud.setCompass(0, null);
    return;
  }
  const targetYaw = Math.atan2(-near.dx, -near.dz);
  let delta = targetYaw - avatar.yaw;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  hud.setCompass(-delta * (180 / Math.PI), near.distance);
}

function animate() {
  requestAnimationFrame(animate);
  const now = performance.now();
  const dt = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;

  if (!world) {
    renderer.render(scene, camera);
    return;
  }

  sinceStart += dt;
  if (!staged) {
    if (quest.mode === MODE.PLAYING) {
      avatar.update(dt, keys);
      quest.tick(dt);
      mineTimer = Math.max(0, mineTimer - dt);
    }
    if (quest.mode === MODE.PLAYING && avatar.position.y < -6) {
      quest.fellIntoVoid();
      hud.toast('You fell off the island. The mine keeps what it catches.', 'bad');
      syncMode();
    }
  } else {
    mineTimer = Math.max(0, mineTimer - dt);
  }

  avatar.syncCamera(camera);
  world.rebuildDirty(4);
  mischief.update(dt);

  for (let i = 0; i < crystals.length; i++) {
    const crystal = crystals[i];
    crystal.mesh.rotation.y += dt * 1.2;
    crystal.mesh.rotation.x = Math.sin(sinceStart * 0.9 + crystal.phase) * 0.25;
    crystal.mesh.position.y = crystal.y + 0.5 + Math.sin(sinceStart * 1.6 + crystal.phase) * 0.06;
  }

  updateHighlight();

  hudClock += dt;
  if (hudClock > 0.1 && quest.mode === MODE.PLAYING) {
    hudClock = 0;
    hud.setScore(quest.score);
    hud.setTime(quest.elapsed);
    hud.setInventory(currentInventoryView());
    updateCompass();
  }

  renderer.render(scene, camera);

  if (shotPending) {
    shotFrames++;
    if (shotFrames >= 4) {
      shotPending = false;
      window.__shotReady = true;
    }
  }
}

// ---- boot -------------------------------------------------------------------------------------

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));

async function boot() {
  buildSky();
  hud.show(MODE.TITLE, { loading: true });
  hud.setLoading(6);
  await nextFrame();

  atlas = buildAtlas();
  hud.setLoading(32);
  await nextFrame();

  const initial = new World(startSeed);
  hud.setLoading(58);
  await nextFrame();

  world = initial;
  avatar = new Avatar(world);
  mischief = new Mischief(scene, atlas, world);
  scene.add(crystalGroup);
  hud.setLoading(74);
  await nextFrame();

  world.attach(scene, atlas);
  hud.setLoading(92);
  await nextFrame();

  buildCrystals();
  hud.setSelected(selected);
  hud.setInventory(currentInventoryView());
  hud.setShards(0, quest.shardGoal);
  hud.setMischief(0);
  hud.setScore(0);

  if (shotName) {
    staged = stageShot(shotName, { world, avatar, quest, hud, mischief, camera });
    if (staged) {
      canvas.classList.add('is-staged');
      document.body.classList.add('is-staged');
      lastMode = quest.mode;
      shotPending = true;
    }
  }

  if (!staged) hud.setLoading(100);
  hud.setReady();

  running = true;
  renderer.render(scene, camera);
  animate();
}

boot().catch((error) => {
  console.error('Mischief Mine failed to boot', error);
  const panel = document.getElementById('overlay-panel');
  if (panel) {
    panel.innerHTML =
      '<p class="eyebrow">Boot failure</p><h1 class="title">The mine would not open</h1><p class="lede">Reload the page. WebGL is required; the error is in the console.</p>';
  }
});
