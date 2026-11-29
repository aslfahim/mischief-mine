// The heads-up display and every full-screen panel: goal, mischief meter, compass, hotbar, toasts
// and the title, pause, win and loss screens.

import { BLOCKS, HOTBAR, MISCHIEF_MAX, MISCHIEF_WARN } from './settings.js';

const $ = (id) => document.getElementById(id);

const TITLE_COPY = {
  eyebrow: 'A voxel mine with a temper',
  title: 'Mischief <span>Mine</span>',
  lede: 'Dig out eight prism shards before the mine\u2019s mischief boils over. The catch: the rock you hit does not always want to be collected.',
  footnote: 'WASD move \u00b7 Space jump \u00b7 Shift sprint \u00b7 mouse look \u00b7 Esc pause \u00b7 R restart',
  button: 'Enter the mine',
};

const COPY = {
  paused: {
    eyebrow: 'Paused \u2014 the mine waits',
    title: 'Catch your <span>breath</span>',
    lede: 'Nothing moves while you are out. Resume when you are ready, or start the run over from the top of the valley.',
    footnote: 'Esc or Resume returns to the mine \u00b7 R starts a new run',
    button: 'Resume',
  },
  won: {
    eyebrow: 'Mine tamed',
    title: 'Every shard <span>recovered</span>',
    lede: 'Eight prism shards, one very annoyed island. The tunnels settle, the rock stops grumbling, and the valley is yours to build in.',
    footnote: 'Press R to run the mine again',
    button: 'Run it again',
  },
  lost: {
    eyebrow: 'The mine wins',
    title: 'Mischief <span>overflowed</span>',
    lede: 'The rock got the last word. Every shard you pulled out is counted; the next run starts with a quieter valley and a cleaner plan.',
    footnote: 'Press R to try a fresh mine',
    button: 'Try again',
  },
};

export class Hud {
  constructor({ atlas, onAction }) {
    this.atlas = atlas;
    this.onAction = onAction;
    this.overlay = $('overlay');
    this.panel = $('overlay-panel');
    this.hud = $('hud');
    this.toastTimer = 0;
    this.slots = [];
    this.buildHotbar();
    $('shard-goal').textContent = '8';
    $('play-button').addEventListener('click', () => this.onAction?.());

    this.overlay.dataset.kind = 'title';
    this.setOverlay('title');
  }

  buildHotbar() {
    const bar = $('hotbar');
    bar.textContent = '';
    HOTBAR.forEach((id, index) => {
      const def = BLOCKS[id];
      const slot = document.createElement('div');
      slot.className = 'slot';
      slot.title = `${def.name} (${index + 1})`;

      const num = document.createElement('span');
      num.className = 'num';
      num.textContent = String(index + 1);
      slot.appendChild(num);

      const img = document.createElement('img');
      img.src = this.atlas.icon(def.tiles.side);
      img.alt = def.name;
      img.draggable = false;
      slot.appendChild(img);

      const count = document.createElement('span');
      count.className = 'count';
      count.textContent = '0';
      slot.appendChild(count);

      bar.appendChild(slot);
      this.slots.push({ slot, count });
    });
  }

  select(index) {
    this.slots.forEach(({ slot }, i) => slot.classList.toggle('active', i === index));
  }

  setItemName(name) {
    const label = $('item-name');
    label.textContent = name;
    label.classList.add('visible');
    clearTimeout(this.nameTimer);
    this.nameTimer = setTimeout(() => label.classList.remove('visible'), 1500);
  }

  setGoal(goal) {
    $('shard-goal').textContent = String(goal);
  }

  setInventory(inventory) {
    HOTBAR.forEach((id, i) => {
      const amount = inventory[id] ?? 0;
      this.slots[i].count.textContent = String(amount);
      this.slots[i].slot.classList.toggle('empty', amount === 0);
    });
  }

  update(quest, compass) {
    $('shard-count').textContent = String(quest.shards);
    $('mischief-value').textContent = `${Math.round(quest.mischief)}%`;
    $('meter-fill').style.width = `${Math.max(0, Math.min(100, (quest.mischief / MISCHIEF_MAX) * 100))}%`;
    $('score-value').textContent = String(quest.score);
    // Pulse the meter itself, not only its colour, once the run is close to failing.
    $('meter-track').classList.toggle('danger', quest.mischief >= MISCHIEF_WARN);

    const arrow = $('compass-arrow');
    const text = $('compass-text');
    if (!compass) {
      arrow.style.transform = 'rotate(0deg)';
      arrow.style.opacity = '0.35';
      text.textContent = 'All shards recovered';
    } else {
      arrow.style.opacity = '1';
      arrow.style.transform = `rotate(${compass.degrees}deg)`;
      text.textContent = `${Math.max(1, Math.round(compass.distance))} blocks to the nearest shard`;
    }

    $('mischief-value').style.color = quest.mischief >= MISCHIEF_WARN ? '#ff7a63' : '';
  }

  toast(message, kind = '') {
    const toast = $('toast');
    toast.textContent = message;
    toast.className = `show${kind ? ` ${kind}` : ''}`;
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      toast.className = kind;
    }, 2400);
  }

  dim(shouldDim) {
    this.hud.classList.toggle('dim', shouldDim);
  }

  /** kind: 'title' | 'paused' | 'won' | 'lost' */
  setOverlay(kind, quest = null) {
    const copy = kind === 'title' ? TITLE_COPY : COPY[kind];
    if (!copy) return;
    this.overlay.dataset.kind = kind;
    this.overlay.classList.remove('hidden');
    $('overlay-eyebrow').textContent = copy.eyebrow;
    $('overlay-title').innerHTML = copy.title;
    $('overlay-lede').textContent = copy.lede;
    $('overlay-footnote').textContent = copy.footnote;
    $('play-button').hidden = false;
    $('play-button').textContent = copy.button;
    $('loading').hidden = true;
    $('twist-cards').hidden = kind !== 'title';
    $('stats-row').hidden = kind === 'title' || kind === 'paused';

    if (quest && (kind === 'won' || kind === 'lost')) {
      $('stat-shards').textContent = `${quest.shards} / ${quest.goal}`;
      $('stat-score').textContent = String(quest.score);
      $('stat-time').textContent = quest.clock;
    }
    this.dim(kind !== 'won' && kind !== 'lost' ? true : false);
  }

  hideOverlay() {
    this.overlay.classList.add('hidden');
    this.dim(false);
  }

  setLoading(fraction) {
    $('play-button').hidden = true;
    $('loading').hidden = false;
    $('load-pct').textContent = `${Math.round(fraction * 100)}%`;
  }

  loadingDone() {
    $('loading').hidden = true;
    $('play-button').hidden = false;
    this.setOverlay('title');
  }

  setButtonLabel(label) {
    $('play-button').textContent = label;
  }
}
