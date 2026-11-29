// Everything the player reads that isn't in the 3D view: shard count and compass, the mischief meter,
// score, the hotbar with its stock counts, transient toasts, and the big overlay that switches
// between the title, pause, win and loss screens. The HUD only ever reflects state handed to it.

import { BLOCKS, HOTBAR, MISCHIEF_MAX, MISCHIEF_WARN } from './settings.js';

const $ = (id) => document.getElementById(id);

function formatClock(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export class Hud {
  constructor() {
    this.root = $('hud');
    this.overlay = $('overlay');
    this.panel = $('overlay-panel');
    this.eyebrow = $('overlay-eyebrow');
    this.title = $('overlay-title');
    this.lede = $('overlay-lede');
    this.cards = $('twist-cards');
    this.primary = $('play-button');
    this.loading = $('loading');
    this.loadPct = $('load-pct');
    this.stats = $('stats-row');
    this.controls = $('controls');
    this.footnote = $('overlay-footnote');
    this.scoreValue = $('score-value');
    this.mischiefValue = $('mischief-value');
    this.meterFill = $('meter-fill');
    this.meterPanel = $('mischief-panel');
    this.shardCount = $('shard-count');
    this.shardGoal = $('shard-goal');
    this.shardPips = $('shard-pips');
    this.compassArrow = $('compass-arrow');
    this.compassText = $('compass-text');
    this.toastEl = $('toast');
    this.hotbar = $('hotbar');
    this.itemName = $('item-name');
    this.statShards = $('stat-shards');
    this.statScore = $('stat-score');
    this.statTime = $('stat-time');
    this.statMined = $('stat-mines');
    this.statPlaced = $('stat-placed');
    this.meterNote = $('meter-note');
    this.hint = $('hint-bar');

    this.onSelect = null;
    this.onPrimary = null;
    this.toastTimer = 0;
    this.selected = HOTBAR[0];
    this.pips = [];
    this.slots = new Map();
    this.lastMode = null;

    if (this.primary) {
      this.primary.addEventListener('click', () => {
        if (this.onPrimary) this.onPrimary();
      });
    }
    this.#buildHotbar();
    this.setShards(0, 8);
    this.setMischief(0);
    this.setScore(0);
    this.setInventory({});
  }

  #buildHotbar() {
    this.hotbar.replaceChildren();
    HOTBAR.forEach((id, index) => {
      const info = BLOCKS[id];
      const slot = document.createElement('button');
      slot.type = 'button';
      slot.className = 'slot';
      slot.dataset.id = String(id);
      slot.setAttribute('aria-label', `${info.name}, key ${index + 1}`);
      slot.innerHTML = `
        <span class="slot-key">${index + 1}</span>
        <span class="slot-swatch" style="--swatch:${info.color}">${info.glyph}</span>
        <span class="slot-name">${info.name}</span>
        <span class="slot-count" data-count>0</span>
      `;
      slot.addEventListener('click', () => {
        if (this.onSelect) this.onSelect(id);
        slot.blur();
      });
      this.hotbar.appendChild(slot);
      this.slots.set(id, slot);
    });
    this.setSelected(HOTBAR[0]);
  }

  setSelected(id) {
    this.selected = id;
    for (const [slotId, slot] of this.slots) {
      slot.classList.toggle('is-active', slotId === id);
      slot.setAttribute('aria-pressed', slotId === id ? 'true' : 'false');
    }
    const info = BLOCKS[id];
    if (this.itemName && info) this.itemName.textContent = info.name;
  }

  setInventory(counts) {
    this.counts = counts;
    for (const [id, slot] of this.slots) {
      const count = counts[id] ?? 0;
      const label = slot.querySelector('[data-count]');
      if (label) label.textContent = String(count);
      slot.classList.toggle('is-empty', count <= 0);
    }
  }

  setShards(count, goal) {
    if (this.shardCount) this.shardCount.textContent = String(count);
    if (this.shardGoal) this.shardGoal.textContent = String(goal);
    if (this.shardPips) {
      while (this.pips.length < goal) {
        const pip = document.createElement('i');
        pip.className = 'pip';
        this.shardPips.appendChild(pip);
        this.pips.push(pip);
      }
      this.pips.forEach((pip, i) => pip.classList.toggle('is-lit', i < count));
    }
  }

  setMischief(percent) {
    const value = Math.max(0, Math.min(MISCHIEF_MAX, percent));
    if (this.meterFill) this.meterFill.style.width = `${(value / MISCHIEF_MAX) * 100}%`;
    if (this.mischiefValue) this.mischiefValue.textContent = `${Math.round(value)}%`;
    if (this.meterPanel) {
      this.meterPanel.classList.toggle('is-warn', value >= MISCHIEF_WARN * 0.8 && value < MISCHIEF_WARN);
      this.meterPanel.classList.toggle('is-danger', value >= MISCHIEF_WARN);
    }
    if (this.meterNote) {
      this.meterNote.textContent = value >= MISCHIEF_WARN ? 'One more bad break could end it' : 'Full meter ends the run';
    }
  }

  setScore(score) {
    if (this.scoreValue) this.scoreValue.textContent = String(score);
  }

  setTime(seconds) {
    if (this.statTime) this.statTime.textContent = formatClock(seconds);
  }

  setCompass(bearing, distance) {
    if (this.compassArrow) this.compassArrow.style.transform = `rotate(${bearing}deg)`;
    if (this.compassText) {
      this.compassText.textContent = distance == null ? 'All shards recovered' : `Shard ${Math.max(1, Math.round(distance))} m away`;
    }
  }

  toast(message, tone = 'info') {
    if (!this.toastEl) return;
    this.toastEl.textContent = message;
    this.toastEl.className = `toast is-visible tone-${tone}`;
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.toastEl.className = 'toast';
    }, 2400);
  }

  setLoading(percent) {
    if (this.loadPct) this.loadPct.textContent = `${Math.round(percent)}%`;
    if (this.loading) this.loading.hidden = false;
    if (this.primary) this.primary.hidden = true;
  }

  setReady() {
    if (this.loading) this.loading.hidden = true;
    if (this.primary) this.primary.hidden = false;
  }

  setHotbarVisible(visible) {
    if (this.root) this.root.classList.toggle('is-hidden', !visible);
  }

  #setStats(data) {
    if (!this.stats) return;
    const active = data && (data.mode === 'won' || data.mode === 'lost' || data.mode === 'paused');
    this.stats.hidden = !active;
    if (!active) return;
    if (this.statShards) this.statShards.textContent = `${data.shards ?? 0} / ${data.goal ?? data.shardGoal ?? 8}`;
    if (this.statScore) this.statScore.textContent = String(data.score);
    if (this.statTime) this.statTime.textContent = formatClock(data.elapsed ?? 0);
    if (this.statMined) this.statMined.textContent = String(data.mined ?? 0);
    if (this.statPlaced) this.statPlaced.textContent = String(data.placed ?? 0);
  }

  /** Show a screen. `data` is the current run's numbers, used by pause/win/loss and the title. */
  show(mode, data = {}) {
    this.lastMode = mode;
    const overlay = this.overlay;
    const playable = mode === 'title';
    const paused = mode === 'paused';
    const won = mode === 'won';
    const lost = mode === 'lost';

    overlay.classList.toggle('is-open', true);
    this.panel.className = `panel overlay-panel is-${mode}`;
    this.setHotbarVisible(false);
    this.#setStats({ ...data, mode });

    if (this.cards) this.cards.hidden = !playable;
    if (this.controls) this.controls.hidden = !playable && !paused;
    if (this.loading) this.loading.hidden = !playable;

    if (playable) {
      this.eyebrow.textContent = 'A voxel mine with a temper';
      this.title.innerHTML = 'Mischief <span>Mine</span>';
      this.lede.textContent =
        'Eight prism shards are buried in a floating island that does not want to give them up. About one block in three fights back. Build shelter, bank the shards, keep the mischief down.';
      this.footnote.textContent = 'Dig for eight shards · full mischief ends the run · building counts';
      if (this.primary) {
        this.primary.hidden = false;
        this.primary.textContent = 'Enter the mine';
      }
    } else if (paused) {
      this.eyebrow.textContent = 'Paused';
      this.title.innerHTML = 'The mine <span>waits</span>';
      this.lede.textContent = 'Rock still creaks around you. Step back in when you are ready — the meter does not drain on its own.';
      this.footnote.textContent = 'Esc releases the pointer · R restarts · M mutes';
      if (this.primary) {
        this.primary.hidden = false;
        this.primary.textContent = 'Back into the mine';
      }
    } else if (won) {
      this.eyebrow.textContent = 'Run complete';
      this.title.innerHTML = 'The mine is <span>quiet</span>';
      this.lede.textContent = data.ending || 'Eight shards banked. The tunnels settle and the island holds still.';
      this.footnote.textContent = 'R digs a fresh mine';
      if (this.primary) {
        this.primary.hidden = false;
        this.primary.textContent = 'Dig a fresh mine';
      }
    } else if (lost) {
      this.eyebrow.textContent = 'Run over';
      this.title.innerHTML = 'Mischief <span>won</span>';
      this.lede.textContent = data.ending || 'The meter filled and the tunnels folded shut behind you.';
      this.footnote.textContent = 'The island reshapes differently every run';
      if (this.primary) {
        this.primary.hidden = false;
        this.primary.textContent = 'Try a new mine';
      }
    }

    if (playable && data.loading) {
      this.primary.hidden = true;
      if (this.loading) this.loading.hidden = false;
    }
  }

  hide() {
    this.lastMode = 'playing';
    if (this.overlay) this.overlay.classList.remove('is-open');
    this.setHotbarVisible(true);
  }
}
