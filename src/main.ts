import { MusicEngine } from './audio';
import { loadSave, saveGame } from './save';
import { IslandWorld } from './world';
import type { CreatureData, CreatureKind, DecorationData, SaveData } from './types';
import './style.css';

const DEFAULT_SAVE: SaveData = {
  coins: 125,
  food: 28,
  creatures: [
    { id: 'bim', name: 'Бим', kind: 'bell', x: -1.55, z: 0.32, level: 1, muted: false },
    { id: 'muri', name: 'Мурри', kind: 'hum', x: 1.45, z: 0.12, level: 1, muted: false },
    { id: 'tuk', name: 'Тук', kind: 'pluck', x: 0.15, z: 1.82, level: 1, muted: false }
  ],
  decorations: [],
  egg: null
};

const KIND_NAMES: Record<CreatureKind, string> = {
  bell: 'Звонкий голос',
  hum: 'Мягкий бас',
  pluck: 'Щипковая мелодия',
  drum: 'Ритмичный барабан',
  sprout: 'Лесная флейта'
};

const KIND_ICONS: Record<CreatureKind, string> = {
  bell: '♫',
  hum: '☘',
  pluck: '♪',
  drum: '◉',
  sprout: '✿'
};

function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error('Не найден элемент интерфейса: ' + id);
  return element as T;
}

function cloneDefault(): SaveData {
  return {
    ...DEFAULT_SAVE,
    creatures: DEFAULT_SAVE.creatures.map((creature) => ({ ...creature })),
    decorations: [],
    egg: null
  };
}

let state: SaveData = cloneDefault();
let selectedId = 'bim';
let toastTimeout: number | undefined;
const lastCollection = new Map<string, number>();
const music = new MusicEngine();
const sceneElement = byId<HTMLDivElement>('scene');
let world: IslandWorld;
let productionWorker: Worker | null = null;

function showToast(message: string): void {
  const toast = byId('toast');
  toast.textContent = message;
  toast.classList.add('visible');
  if (toastTimeout !== undefined) window.clearTimeout(toastTimeout);
  toastTimeout = window.setTimeout(() => toast.classList.remove('visible'), 2500);
}

function persist(): void {
  const indicator = byId('save-indicator');
  indicator.textContent = '◌ Сохраняем';
  void saveGame(state).then(() => {
    indicator.textContent = '● Сохранено';
  });
}

function selectedCreature(): CreatureData | undefined {
  return state.creatures.find((creature) => creature.id === selectedId);
}

function renderUI(): void {
  byId('coins-value').textContent = String(state.coins);
  byId('food-value').textContent = String(state.food);
  const creature = selectedCreature();
  const panel = byId('creature-panel');
  if (!creature) {
    panel.classList.add('empty-panel');
    return;
  }
  panel.classList.remove('empty-panel');
  byId('creature-name').textContent = creature.name;
  byId('creature-kind').textContent = KIND_NAMES[creature.kind];
  byId('creature-level').textContent = 'УР. ' + creature.level;
  byId('creature-avatar').textContent = KIND_ICONS[creature.kind];
  byId('creature-description').textContent = descriptionFor(creature.kind);
  byId<HTMLButtonElement>('feed-btn').disabled = state.food < 4 || creature.level >= 10;
  byId<HTMLButtonElement>('collect-btn').disabled = false;
  byId('track-btn').textContent = creature.muted ? '♫ Включить голос' : '♫ Выключить голос';
}

function descriptionFor(kind: CreatureKind): string {
  const descriptions: Record<CreatureKind, string> = {
    bell: 'Любит солнечные места и поёт короткие звонкие ноты.',
    hum: 'Поёт низкие тёплые звуки, которые поддерживают всю мелодию.',
    pluck: 'Добавляет лёгкие переливы и бодрый ритм.',
    drum: 'Чувствует пульс острова и задаёт ритм другим жителям.',
    sprout: 'Напевает светлые лесные мотивы и любит новые ростки.'
  };
  return descriptions[kind];
}

function setSelected(id: string): void {
  if (!state.creatures.some((creature) => creature.id === id)) return;
  selectedId = id;
  world.selectCreature(id);
  renderUI();
}

function showModal(id: string): void {
  byId(id).hidden = false;
}

function hideModal(id: string): void {
  byId(id).hidden = true;
}

function crossKinds(first: CreatureKind, second: CreatureKind): CreatureKind {
  const pair = [first, second].sort().join('|');
  const results: Record<string, CreatureKind> = {
    'bell|hum': 'sprout',
    'bell|pluck': 'drum',
    'hum|pluck': 'drum',
    'bell|drum': 'sprout',
    'hum|sprout': 'pluck',
    'pluck|sprout': 'bell'
  };
  if (first === second) {
    const alternatives: CreatureKind[] = ['sprout', 'drum', 'pluck'];
    return alternatives[(first.length + first.charCodeAt(0)) % alternatives.length];
  }
  return results[pair] ?? 'sprout';
}

function renderEgg(): void {
  const egg = state.egg;
  const controls = byId('breed-controls');
  const eggState = byId('egg-state');
  if (!egg) {
    controls.hidden = false;
    eggState.hidden = true;
    return;
  }
  controls.hidden = true;
  eggState.hidden = false;
  const remaining = Math.max(0, egg.readyAt - Date.now());
  if (remaining <= 0) {
    byId('egg-title').textContent = 'Яйцо готово!';
    byId('egg-timer').textContent = 'Кажется, внутри кто-то поёт...';
    byId<HTMLButtonElement>('hatch-btn').hidden = false;
  } else {
    const seconds = Math.ceil(remaining / 1000);
    const minutes = Math.floor(seconds / 60);
    const rest = seconds % 60;
    byId('egg-title').textContent = 'Яйцо согревается...';
    byId('egg-timer').textContent = 'Осталось: ' + (minutes ? minutes + ' мин ' : '') + rest + ' сек';
    byId<HTMLButtonElement>('hatch-btn').hidden = true;
  }
}

function openBreeding(): void {
  if (state.egg) {
    renderEgg();
    showModal('breed-modal');
    return;
  }
  if (state.creatures.length < 2) {
    showToast('На острове нужны хотя бы два жителя.');
    return;
  }
  const options = state.creatures.map((creature) =>
    '<option value="' + creature.id + '">' + creature.name + ' · ' + KIND_NAMES[creature.kind] + '</option>'
  ).join('');
  byId<HTMLSelectElement>('parent-a').innerHTML = options;
  byId<HTMLSelectElement>('parent-b').innerHTML = options;
  const second = state.creatures.find((creature) => creature.id !== selectedId);
  byId<HTMLSelectElement>('parent-a').value = selectedId;
  byId<HTMLSelectElement>('parent-b').value = second?.id ?? state.creatures[1].id;
  renderEgg();
  showModal('breed-modal');
}

function startBreeding(): void {
  if (state.egg) return;
  const first = state.creatures.find((creature) => creature.id === byId<HTMLSelectElement>('parent-a').value);
  const second = state.creatures.find((creature) => creature.id === byId<HTMLSelectElement>('parent-b').value);
  if (!first || !second || first.id === second.id) {
    showToast('Выбери двух разных жителей.');
    return;
  }
  if (state.coins < 20) {
    showToast('Нужно 20 монет для домика выведения.');
    return;
  }
  state.coins -= 20;
  state.egg = { readyAt: Date.now() + 45000, kind: crossKinds(first.kind, second.kind) };
  renderEgg();
  renderUI();
  persist();
  showToast('Яйцо появилось! Оно скоро будет готово.');
}

function hatchEgg(): void {
  if (!state.egg || Date.now() < state.egg.readyAt) return;
  const kind = state.egg.kind;
  const angle = state.creatures.length * 2.15;
  const radius = 1.05 + (state.creatures.length % 3) * 0.45;
  const creature: CreatureData = {
    id: 'creature-' + Date.now().toString(36),
    name: ['Люми', 'Звончик', 'Плюм', 'Ростик', 'Тили'][state.creatures.length % 5],
    kind,
    x: Math.cos(angle) * radius,
    z: Math.sin(angle) * radius,
    level: 1,
    muted: false
  };
  state.creatures.push(creature);
  state.egg = null;
  world.addCreature(creature);
  productionWorker?.postMessage({ type: 'residents', count: state.creatures.length });
  music.sync(state.creatures);
  setSelected(creature.id);
  renderEgg();
  renderUI();
  persist();
  showToast('На острове появился новый житель: ' + creature.name + '!');
}

function purchaseDecoration(button: HTMLButtonElement): void {
  const type = button.dataset.item as DecorationData['type'] | undefined;
  const cost = Number(button.dataset.cost);
  if (!type || !Number.isFinite(cost)) return;
  if (state.coins < cost) {
    showToast('Пока не хватает монет.');
    return;
  }
  state.coins -= cost;
  const angle = Math.random() * Math.PI * 2;
  const radius = 2.1 + Math.random() * 1.55;
  const decoration: DecorationData = {
    type,
    x: Math.cos(angle) * radius,
    z: Math.sin(angle) * radius
  };
  state.decorations.push(decoration);
  world.addDecoration(decoration);
  renderUI();
  persist();
  hideModal('shop-modal');
  showToast('Украшение добавлено на остров!');
}

async function toggleMusic(): Promise<void> {
  const button = byId<HTMLButtonElement>('music-btn');
  const status = byId('music-status-text');
  const indicator = byId('music-indicator');
  if (music.isPlaying) {
    music.stop();
    button.innerHTML = '<span>♫</span> Включить музыку';
    status.textContent = 'Музыка выключена';
    indicator.classList.remove('active');
    return;
  }
  try {
    await music.start(state.creatures);
    button.innerHTML = '<span>Ⅱ</span> Остановить музыку';
    status.textContent = 'Остров играет свою песню';
    indicator.classList.add('active');
    showToast('Музыка острова зазвучала!');
  } catch {
    showToast('Этот браузер не поддерживает Web Audio API.');
  }
}

async function boot(): Promise<void> {
  const saved = await loadSave();
  if (saved && Array.isArray(saved.creatures) && saved.creatures.length > 0) {
    state = {
      coins: Number.isFinite(saved.coins) ? saved.coins : DEFAULT_SAVE.coins,
      food: Number.isFinite(saved.food) ? saved.food : DEFAULT_SAVE.food,
      creatures: saved.creatures,
      decorations: Array.isArray(saved.decorations) ? saved.decorations : [],
      egg: saved.egg ?? null
    };
  }

  selectedId = state.creatures[0]?.id ?? DEFAULT_SAVE.creatures[0].id;
  try {
    productionWorker = new Worker(new URL('./workers/production.worker.ts', import.meta.url), { type: 'module' });
    productionWorker.addEventListener('message', (event: MessageEvent<{ type: string; amount: number }>) => {
      if (event.data.type !== 'coins' || !Number.isFinite(event.data.amount)) return;
      state.coins += event.data.amount;
      renderUI();
      persist();
    });
    productionWorker.postMessage({ type: 'residents', count: state.creatures.length });
  } catch {
    productionWorker = null;
  }
  world = new IslandWorld(sceneElement, setSelected);
  for (const creature of state.creatures) world.addCreature(creature);
  for (const decoration of state.decorations) world.addDecoration(decoration);
  world.selectCreature(selectedId);
  byId('scene-loading').classList.add('loading-hidden');
  renderUI();

  byId('music-btn').addEventListener('click', () => void toggleMusic());
  byId('feed-btn').addEventListener('click', () => {
    const creature = selectedCreature();
    if (!creature || state.food < 4 || creature.level >= 10) return;
    state.food -= 4;
    creature.level += 1;
    world.addCreature(creature);
    world.selectCreature(creature.id);
    music.sync(state.creatures);
    renderUI();
    persist();
    music.playChime(540 + creature.level * 35);
    showToast(creature.name + ' вырос до ' + creature.level + ' уровня!');
  });

  byId('collect-btn').addEventListener('click', () => {
    const creature = selectedCreature();
    if (!creature) return;
    const now = Date.now();
    const previous = lastCollection.get(creature.id) ?? 0;
    if (now - previous < 7000) {
      showToast('Житель ещё собирает монетки. Попробуй чуть позже.');
      return;
    }
    lastCollection.set(creature.id, now);
    const amount = 7 + creature.level * 4;
    state.coins += amount;
    renderUI();
    persist();
    music.playChime(760);
    showToast('Собрано ' + amount + ' монет!');
  });

  byId('track-btn').addEventListener('click', () => {
    const creature = selectedCreature();
    if (!creature) return;
    creature.muted = !creature.muted;
    music.sync(state.creatures);
    renderUI();
    persist();
  });

  byId('bake-btn').addEventListener('click', () => {
    if (state.coins < 15) {
      showToast('Для выпечки нужно 15 монет.');
      return;
    }
    state.coins -= 15;
    state.food += 12;
    renderUI();
    persist();
    showToast('Готово! На кухне появилось 12 порций еды.');
  });

  byId('breed-btn').addEventListener('click', openBreeding);
  byId('start-breed-btn').addEventListener('click', startBreeding);
  byId('hatch-btn').addEventListener('click', hatchEgg);
  byId('shop-btn').addEventListener('click', () => showModal('shop-modal'));

  document.querySelectorAll<HTMLButtonElement>('.shop-item').forEach((button) => {
    button.addEventListener('click', () => purchaseDecoration(button));
  });
  document.querySelectorAll<HTMLButtonElement>('[data-close]').forEach((button) => {
    button.addEventListener('click', () => {
      const target = button.dataset.close;
      if (target) hideModal(target);
    });
  });
  document.querySelectorAll<HTMLElement>('.modal').forEach((modal) => {
    modal.addEventListener('click', (event) => {
      if (event.target === modal) modal.hidden = true;
    });
  });

  window.setInterval(() => {
    if (!state.egg) return;
    renderEgg();
    if (Date.now() >= state.egg.readyAt) persist();
  }, 1000);

  window.addEventListener('beforeunload', () => {
    music.stop();
    productionWorker?.terminate();
    world.dispose();
  });
}

void boot().catch((error: unknown) => {
  console.error(error);
  const loading = byId('scene-loading');
  loading.innerHTML = '<strong>Не удалось запустить остров</strong><small>Обнови страницу или открой игру в современном браузере.</small>';
  showToast('Возникла ошибка при запуске игры.');
});