// Everything the player reads while playing: the shard goal, the mischief meter that stands in for
// hearts, the score, the hotbar, the compass and the toast line, plus the overlay screens for the
// title, pause, win and loss states. The HUD only reads the Quest; it never changes the rules.

import { GOAL_SHARDS, HOTBAR, MISCHIEF_MAX, MISCHIEF_WARN, blockInfo } from './settings.js';
import { MODE } from './quest.js';

const COPY = {
  [MODE.TITLE]: {
    eyebrow: 'A voxel mine with a temper',
    title: 'Mischief <span>Mine</span>',
    lede: 'Eight prism shards are buried in a floating island that does not want to give them up. About one block in three fights back. Build shelter, bank the shards, keep the mischief down.',
    button: 'Enter the mine',
    footnote: 'Dig for eight shards · full mischief ends the run · building counts',
  },
  [MODE.PAUSED]: {
    eyebrow: 'Held still',
    title: 'The mine <span>waits</span>',
    lede: 'The tunnels are quiet for as long as you keep the mouse free. Step back in when you are ready.',
    button: 'Back into the mine',
    footnote: 'Esc releases the mouse · R starts a fresh island',
  },
  [MODE.WON]: {
    eyebrow: 'Run complete',
    title: 'Eight shards <span>banked</span>',
    lede: 'Eight shards banked. The mine settles, grumbling.',
    button: 'Dig again',
    footnote: 'Every block you place counts · try a calmer route next time',
  },
  [MODE.LOST]: {
    eyebrow: 'Run over',
    title: 'The mine <span>wins</span>',
    lede: 'The mischief boiled over and the tunnels closed for good.',
    button: 'Try the mine again',
    footnote: 'Restart with R · the island is fresh every run',
  },
};

const DIRECTION_NAMES = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];

function compassWord(deg) {
  const turned = ((deg % 360) + 360) % 360;
  return DIRECTION_NAMES[Math.round(turned / 45) % 8];
}

function clock(seconds) {
  const whole = Math.max(0, Math.floor(seconds));
  const m = Math.floor(whole / 60);
  const s = whole % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export class HUD {
  constructor(options = {}) {
    this.onPlay = options.onPlay ?? null;
    this.onSelect = options.onSelect ?? null;

    const el = (id) => document.getElementById(id);
    this.root = el('hud');
    this.overlay = el('overlay');
    this.panel = el('overlay-panel');
    this.eyebrow = el('overlay-eyebrow');
    this.title = el('overlay-title');
    this.lede = el('overlay-lede');
    this.footnote = el('overlay-footnote');
    this.twistCards = el('twist-cards');
    this.controls = el('controls');
    this.statsRow = el('stats-row');
    this.playButton = el('play-button');
    this.loading = el('loading');
    this.loadPct = el('load-pct');

    this.shardCount = el('shard-count');
    this.shardGoal = el('shard-goal');
    this.pips = el('shard-pips');
    this.compassArrow = el('compass-arrow');
    this.compassText = el('compass-text');
    this.mischiefPanel = el('mischief-panel');
    this.mischiefValue = el('mischief-value');
    this.meterFill = el('meter-fill');
    this.meterNote = el('meter-note');
    this.scoreValue = el('score-value');
    this.toastEl = el('toast');
    this.hotbar = el('hotbar');
    this.itemName = el('item-name');

    this.statShards = el('stat-shards');
    this.statScore = el('stat-score');
    this.statTime = el('stat-time');
    this.statMines = el('stat-mines');
    this.statPlaced = el('stat-placed');

    this.inventory = {};
    this.selectedId = HOTBAR[0];
    this.goal = GOAL_SHARDS;
    this.mode = MODE.TITLE;
    this.toastTimer = 0;

    this.pipEls = [];
    this.#fillPips(this.goal);
    this.#buildHotbar();

    if (this.playButton) {
      this.playButton.addEventListener('click', () => {
        if (this.onPlay) this.onPlay();
      });
    }

    this.setShards(0, this.goal);
    this.setMischief(0);
    this.setScore(0);
    this.setSelected(this.selectedId);
  }

  #buildHotbar() {
    if (!this.hotbar) return;
    this.hotbar.innerHTML = '';
    this.slotEls = new Map();
    HOTBAR.forEach((id, index) => {
      const info = blockInfo(id);
      const slot = document.createElement('button');
      slot.type = 'button';
      slot.className = 'slot';
      slot.dataset.block = String(id);
      slot.setAttribute('aria-label', `${info.name}: block ${index + 1}`);

      const key = document.createElement('span');
      key.className = 'slot-key';
      key.textContent = String(index + 1);

      const swatch = document.createElement('span');
      swatch.className = 'slot-swatch';
      swatch.style.background = info.color;

      const name = document.createElement('span');
      name.className = 'slot-name';
      name.textContent = info.name;

      const count = document.createElement('span');
      count.className = 'slot-count';
      count.textContent = '0';

      slot.append(key, swatch, name, count);
      slot.addEventListener('click', () => {
        if (this.onSelect) this.onSelect(id);
      });
      this.hotbar.append(slot);
      this.slotEls.set(id, { slot, count });
    });
  }

  #fillPips(goal) {
    if (!this.pips) return;
    this.goal = goal;
    this.pips.innerHTML = '';
    this.pipEls = [];
    for (let i = 0; i < goal; i++) {
      const pip = document.createElement('span');
      pip.className = 'pip';
      this.pips.append(pip);
      this.pipEls.push(pip);
    }
  }

  setReady() {
    if (this.loading) this.loading.style.display = 'none';
    if (this.playButton) {
      this.playButton.hidden = false;
      this.playButton.style.display = 'inline-block';
    }
  }

  setLoading(pct) {
    if (this.loadPct) this.loadPct.textContent = `${Math.round(pct)}%`;
  }

  show(mode, data = {}) {
    this.mode = mode;
    const copy = COPY[mode] ?? COPY[MODE.TITLE];
    const quest = data && typeof data.shards === 'number' ? data : null;

    if (this.panel) {
      const classes = ['panel', 'overlay-panel'];
      if (mode === MODE.TITLE) classes.push('is-title');
      else if (mode === MODE.PAUSED) classes.push('is-paused');
      else if (mode === MODE.WON) classes.push('is-won');
      else if (mode === MODE.LOST) classes.push('is-lost');
      this.panel.className = classes.join(' ');
    }
    document.body.classList.toggle('is-lost', mode === MODE.LOST);

    if (this.eyebrow) this.eyebrow.textContent = copy.eyebrow;
    if (this.title) this.title.innerHTML = copy.title;
    if (this.lede) this.lede.textContent = quest && quest.ending ? quest.ending : copy.lede;
    if (this.footnote) this.footnote.textContent = copy.footnote;
    if (this.playButton) {
      this.playButton.textContent = copy.button;
      this.playButton.hidden = false;
      this.playButton.style.display = 'inline-block';
    }
    if (this.loading) this.loading.style.display = 'none';

    if (this.twistCards) this.twistCards.style.display = mode === MODE.TITLE ? '' : 'none';
    if (this.controls) this.controls.style.display = mode === MODE.TITLE ? '' : 'none';

    const finished = mode === MODE.WON || mode === MODE.LOST;
    if (this.statsRow) this.statsRow.hidden = !finished;
    if (finished && quest) this.setStats(quest);
    else if (finished && quest === null) this.setStats({ shards: 0, shardGoal: GOAL_SHARDS, score: 0, elapsed: 0, mined: 0, placed: 0 });

    if (this.overlay) this.overlay.classList.add('is-open');
    this.root?.classList.add('is-hidden');
    document.body.classList.remove('is-locked');
  }

  hide() {
    this.mode = MODE.PLAYING;
    this.overlay?.classList.remove('is-open');
    this.root?.classList.remove('is-hidden');
    this.statsRow && (this.statsRow.hidden = true);
  }

  setStats(quest) {
    if (this.statShards) this.statShards.textContent = `${quest.shards ?? 0} / ${quest.shardGoal ?? GOAL_SHARDS}`;
    if (this.statScore) this.statScore.textContent = String(quest.score ?? 0);
    if (this.statTime) this.statTime.textContent = clock(quest.elapsed ?? 0);
    if (this.statMines) this.statMines.textContent = String(quest.mined ?? 0);
    if (this.statPlaced) this.statPlaced.textContent = String(quest.placed ?? 0);
  }

  setShards(count, goal = this.goal) {
    const banked = Math.max(0, Math.min(goal, count));
    if (goal !== this.pipEls.length) this.#fillPips(goal);
    this.goal = goal;
    if (this.shardCount) this.shardCount.textContent = String(banked);
    if (this.shardGoal) this.shardGoal.textContent = String(goal);
    this.pipEls.forEach((pip, i) => pip.classList.toggle('is-lit', i < banked));
  }

  setMischief(percent) {
    const pct = Math.max(0, Math.min(MISCHIEF_MAX, Math.round(percent)));
    if (this.meterFill) this.meterFill.style.width = `${pct}%`;
    if (this.mischiefValue) this.mischiefValue.textContent = `${pct}%`;
    this.mischiefPanel?.classList.toggle('is-warn', pct >= MISCHIEF_WARN);
    this.mischiefPanel?.classList.toggle('is-danger', pct >= MISCHIEF_MAX);
    if (this.meterNote) {
      if (pct >= MISCHIEF_MAX) this.meterNote.textContent = 'The tunnels have closed';
      else if (pct >= MISCHIEF_WARN) this.meterNote.textContent = 'One bad break ends the run';
      else if (pct >= 40) this.meterNote.textContent = 'The rock is getting twitchy';
      else this.meterNote.textContent = 'A full meter ends the run';
    }
  }

  setScore(value) {
    if (this.scoreValue) this.scoreValue.textContent = String(Math.max(0, Math.round(value)));
  }

  setInventory(inventory) {
    this.inventory = inventory ?? {};
    for (const [id, entry] of this.slotEls ?? []) {
      const count = this.inventory[id] ?? 0;
      entry.count.textContent = String(count);
      entry.slot.classList.toggle('is-empty', count <= 0);
      entry.slot.classList.toggle('is-active', id === this.selectedId);
    }
  }

  setSelected(id) {
    this.selectedId = id;
    for (const [slotId, entry] of this.slotEls ?? []) {
      entry.slot.classList.toggle('is-active', slotId === id);
    }
    if (this.itemName) this.itemName.textContent = blockInfo(id).name;
  }

  setCompass(degrees, distance) {
    if (this.compassArrow) this.compassArrow.style.transform = `rotate(${Math.round(degrees)}deg)`;
    if (this.compassText) {
      if (!Number.isFinite(distance)) this.compassText.textContent = 'No shards left to find';
      else this.compassText.textContent = `Nearest shard · ${Math.round(distance)} blocks ${compassWord(degrees)}`;
    }
  }

  toast(text, tone = '') {
    if (!this.toastEl) return;
    this.toastEl.textContent = text;
    this.toastEl.classList.remove('tone-bad', 'tone-good');
    if (tone === 'bad') this.toastEl.classList.add('tone-bad');
    else if (tone === 'good') this.toastEl.classList.add('tone-good');
    this.toastEl.classList.add('is-visible');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toastEl.classList.remove('is-visible'), 2600);
  }

  /** Pull the live numbers from the Quest once a frame. */
  sync(quest) {
    this.setShards(quest.shards, quest.shardGoal);
    this.setMischief(quest.mischief);
    this.setScore(quest.score);
  }
}
