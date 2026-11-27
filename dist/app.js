import { createBudget } from './budget.js';
import { createFloorPlan } from './floor-plan.js';
import { layouts, catalogue, freshLayout, applyPhoto, photoState } from './layouts.js';
import { canStand, makeWalk } from './walk.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const draftKey = 'forma-photo-drafts-v1',
  legacyKey = 'forma-room-v1';
function read(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
}
function valid(s) {
  return (
    s &&
    typeof s.title === 'string' &&
    s.palette &&
    ['wall', 'floor', 'fabric', 'rug'].every((k) => /^#[0-9a-f]{6}$/i.test(s.palette[k])) &&
    [s.width, s.depth].every((v) => Number.isFinite(v) && v >= 4 && v <= 10) &&
    Array.isArray(s.items) &&
    s.items.length <= 36 &&
    s.items.every(
      (p) =>
        p &&
        typeof p.id === 'string' &&
        Object.hasOwn(catalogue, p.kind) &&
        [p.x, p.z, p.rotation].every(Number.isFinite),
    )
  );
}
const legacy = read(legacyKey);
const requested = params.get('room'),
  roomId = Object.hasOwn(layouts, requested)
    ? requested
    : requested === 'personal' && valid(legacy)
      ? 'personal'
      : 'walnut-house';
const def = layouts[roomId],
  key = def ? 'forma-layout-v3-' + roomId : legacyKey,
  stored = read(key);
let state = valid(stored) ? stored : freshLayout(roomId);
state.roomId = roomId;
state.palette.accent ??= '#b5926f';
if (def && roomId !== 'olive-salon') applyPhoto(state, read(draftKey)?.[roomId]);
const original = def && freshLayout(roomId);
const updateBudget = createBudget(roomId);
const history = [],
  floorCanvas = $('floor-canvas'),
  film = $('tour-film'),
  still = $('studio-render');
const floor = createFloorPlan(floorCanvas),
  inset = createFloorPlan($('walk-map-canvas'), { inset: true }),
  pressed = new Set();
if (window.matchMedia?.('(max-width: 600px)').matches) $('inset-toggle').checked = false;
let routeKey = '';
function refreshRoute() {
  const key = JSON.stringify([state.roomId, state.width, state.depth, state.items]);
  if (key === routeKey) return;
  route = makeWalk(state);
  routeKey = key;
  floor.set(state, selected, route);
}
let insetDrawAt = 0;
function follow(p, force = false) {
  if (!p || $('walk-map').hidden) return;
  const now = performance.now();
  if (!force && now - insetDrawAt < 80) return;
  insetDrawAt = now;
  inset.pose(p);
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
let scene,
  sceneReady = false,
  sceneUnavailable = false,
  sceneTask,
  needsScene = false,
  orbitX = 0,
  orbitY = 0,
  wheelDistance = 0,
  pendingPick = null,
  selected = '',
  view = '3d',
  route,
  pristine = true,
  manual = false,
  filmFailed = false,
  stillFailed = false;
let progress = 0,
  playing = false,
  driver = '',
  frame = 0,
  lastTime = 0,
  pose,
  noticeTimer,
  gesture;
const finishes = {
  wall: [
    'Walls',
    ['Limestone', '#ded3c1'],
    ['Plaster', '#efe6d9'],
    ['Olive', '#929678'],
    ['Clay', '#bc8f77'],
  ],
  floor: [
    'Floor',
    ['Honey oak', '#b98155'],
    ['White oak', '#c9a47d'],
    ['Walnut', '#735043'],
    ['Cinder', '#80766b'],
  ],
  fabric: [
    'Upholstery & linen',
    ['Linen', '#d9c5aa'],
    ['Amber', '#af7445'],
    ['Moss', '#7c835c'],
    ['Slate', '#676d78'],
  ],
  rug: ['Rug', ['Sand', '#bca485'], ['Ivory', '#ddd2b5'], ['Rust', '#ae7665'], ['Sage', '#85886c']],
  accent: [
    'Accent material',
    ['Travertine', '#cdb69a'],
    ['Chestnut', '#956b50'],
    ['Oat', '#c6bda5'],
    ['Charcoal', '#77736a'],
  ],
};
function originalLayout() {
  return (
    original &&
    ['width', 'depth'].every((k) => state[k] === original[k]) &&
    Object.keys(original.palette).every((k) => state.palette[k] === original.palette[k]) &&
    state.items.length === original.items.length &&
    state.items.every((p, i) =>
      ['kind', 'x', 'z', 'rotation'].every((k) => p[k] === original.items[i][k]),
    )
  );
}
function unchanged() {
  return originalLayout() && !(state.exposure || state.warmth);
}
function showLight() {
  const exposure = state.exposure || 0,
    warmth = state.warmth || 0;
  $('light-exposure').value = Math.round(exposure * 100);
  $('light-warmth').value = Math.round(warmth * 100);
  $('read-exposure').textContent = (exposure > 0 ? '+' : '') + exposure.toFixed(2) + ' EV';
  $('read-warmth').textContent =
    warmth === 0
      ? 'Neutral'
      : Math.round(Math.abs(warmth) * 100) + '% ' + (warmth > 0 ? 'warmer' : 'cooler');
  const filter =
    warmth || exposure
      ? 'brightness(' +
        2 ** (exposure * 0.7) +
        ') sepia(' +
        Math.abs(warmth) * 0.42 +
        ') hue-rotate(' +
        (warmth < 0 ? 168 : 0) +
        'deg)'
      : '';
  for (const layer of [floorCanvas, still, film]) layer.style.filter = filter;
}
function notify(message) {
  $('notice').textContent = message;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => ($('notice').textContent = ''), 2800);
}
function persist(syncPhoto) {
  try {
    localStorage.setItem(key, JSON.stringify(state));
    if (syncPhoto && def && roomId !== 'olive-salon') {
      const drafts = read(draftKey) || {};
      drafts[roomId] = photoState(state);
      localStorage.setItem(draftKey, JSON.stringify(drafts));
    }
    $('save').textContent = '● Saved on this device';
  } catch {
    $('save').textContent = 'Device storage unavailable';
  }
  $('undo').disabled = !history.length;
}
function commit(before) {
  if (before === JSON.stringify(state)) return;
  history.push(before);
  if (history.length > 40) history.shift();
  persist(true);
}
function change(action) {
  const before = JSON.stringify(state);
  action();
  commit(before);
  render();
}
function limits(item) {
  const [w, d] = catalogue[item.kind].size,
    a = (item.rotation * Math.PI) / 180,
    c = Math.abs(Math.cos(a)),
    s = Math.abs(Math.sin(a));
  return {
    x: Math.max(0, (state.width - w * c - d * s) / 2),
    z: Math.max(0, (state.depth - w * s - d * c) / 2),
  };
}
function constrain(item) {
  const l = limits(item);
  for (const axis of ['x', 'z']) item[axis] = clamp(item[axis], -l[axis], l[axis]);
}
function showPanel(id) {
  for (const btn of document.querySelectorAll('[data-tab]')) {
    const active = btn.dataset.tab === id;
    btn.setAttribute('aria-pressed', active);
    $(btn.dataset.tab).hidden = !active;
  }
}
function drawSwatches() {
  $('swatches').replaceChildren();
  for (const [surface, [label, ...options]] of Object.entries(finishes)) {
    if (
      !state.palette[surface] ||
      (surface === 'rug' && !state.items.some((x) => x.kind === 'rug'))
    )
      continue;
    if (
      surface === 'accent' &&
      !state.items.some(
        (p) =>
          ['slab', 'bench', 'ottoman'].includes(p.kind) ||
          (roomId === 'olive-salon' && p.kind === 'chair'),
      )
    )
      continue;
    const group = document.createElement('section'),
      row = document.createElement('div'),
      h = document.createElement('h3'),
      caption = document.createElement('span');
    h.textContent = label;
    group.className = 'swatch-group';
    row.className = 'swatch-list';
    caption.className = 'swatch-name';
    const choices = [['Room original', def?.palette[surface] || options[0][1]], ...options];
    for (const [name, hex] of choices) {
      const b = document.createElement('button');
      b.className = 'swatch';
      b.title = name;
      b.setAttribute('aria-label', label + ' · ' + name);
      b.style.setProperty('--swatch', hex);
      b.setAttribute('aria-pressed', state.palette[surface] === hex);
      b.onclick = () => change(() => (state.palette[surface] = hex));
      row.append(b);
    }
    const color = document.createElement('input');
    color.type = 'color';
    color.value = state.palette[surface];
    color.setAttribute('aria-label', 'Custom ' + label.toLowerCase() + ' color');
    color.onchange = () => change(() => (state.palette[surface] = color.value));
    row.append(color);
    caption.textContent = choices.find((x) => x[1] === color.value)?.[0] || color.value;
    group.append(h, row, caption);
    $('swatches').append(group);
  }
}
function syncSliders(item) {
  const range = limits(item);
  for (const id of ['x', 'z', 'rotation']) {
    if (id !== 'rotation') {
      $(id).min = -range[id];
      $(id).max = range[id];
    }
    $(id).value = item[id];
  }
}
function showSelection() {
  const item = state.items.find((p) => p.id === selected);
  $('pieces').value = item?.id || '';
  $('adjust').hidden = !item;
  if (item) syncSliders(item);
  floor.set(state, selected, route);
  if (scene) {
    scene.setActive(view === '3d' && item ? item.id : null);
    scene.draw();
  }
}
function planSelection(id) {
  selected = id || '';
  if (selected) showPanel('objects');
  showSelection();
  if (view === '3d' && selected && !sceneUnavailable) {
    pristine = false;
    present();
  }
}
function render() {
  const resume = view === 'walk' && playing;
  if (view === 'walk' || (view === 'plan' && $('show-route').checked)) refreshRoute();
  if (view !== 'walk') progress = 0;
  manual = !!(manual && view === 'walk' && pose && route && canStand(state, pose.x, pose.z, true));
  if (!manual) pose = route?.sample(progress);
  pristine = true;
  stop();
  scene?.rebuild(state);
  $('title').textContent = state.title;
  $('dimensions').textContent = state.width + ' × ' + state.depth + ' m';
  $('width').value = state.width;
  $('depth').value = state.depth;
  $('undo').disabled = !history.length;
  $('pieces').replaceChildren(new Option('Select furniture…', ''));
  state.items.forEach((p, i) =>
    $('pieces').add(new Option(catalogue[p.kind].name + ' · ' + (i + 1), p.id)),
  );
  if (!state.items.some((p) => p.id === selected)) selected = '';
  inset.set(state, null, route);
  drawSwatches();
  showLight();
  updateBudget(state);
  showSelection();
  present();
  if (driver === 'film' && film.readyState >= 1) film.currentTime = progress * duration();
  if (manual) tick();
  else if (resume) play();
}
function duration() {
  return driver === 'film'
    ? Number.isFinite(film.duration)
      ? film.duration
      : 11
    : route?.duration || 0;
}
function clock(seconds) {
  const t = Math.max(0, Math.floor(seconds));
  return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
}
function playbackUI() {
  const d = duration();
  $('timeline').value = Math.round(progress * 1000);
  $('timecode').textContent = clock(progress * d) + ' / ' + clock(d);
  $('play-tour').textContent = playing ? 'Pause' : progress >= 0.999 ? 'Replay' : 'Play';
  $('play-tour').disabled = manual || !route;
  $('timeline').disabled = manual || !route;
}
function stop() {
  if (!film.paused) film.pause();
  playing = false;
  pressed.clear();
  cancelAnimationFrame(frame);
  frame = 0;
  lastTime = 0;
}
function sample() {
  if (!route) return;
  pose = route.sample(progress);
  follow(pose);
  if (driver === 'live') scene?.setWalkPose(pose);
  if (driver === 'route') floor.pose(pose);
}
let lastPlaybackUI = 0;
function step(time) {
  frame = 0;
  if (driver === 'live' && (!scene || !sceneReady)) {
    lastTime = 0;
    return;
  }
  const dt = lastTime ? Math.min(0.1, (time - lastTime) / 1000) : 0;
  lastTime = time;
  if (manual && view === 'walk') {
    for (const dir of pressed) move(dir, dt * 1.65);
  } else if (playing && driver !== 'film') {
    progress = Math.min(1, progress + dt / duration());
    sample();
    if (progress === 1) playing = false;
    if (!playing || time - lastPlaybackUI >= 100) {
      playbackUI();
      lastPlaybackUI = time;
    }
  }
  if ((manual && pressed.size) || (playing && driver !== 'film'))
    frame = requestAnimationFrame(step);
}
function tick() {
  cancelAnimationFrame(frame);
  lastTime = 0;
  frame = requestAnimationFrame(step);
}
function play() {
  if (view !== 'walk' || manual || !route) return;
  if (progress >= 0.999) seek(0);
  if (driver === 'film') {
    film.play().catch(() => {
      if (driver === 'film') {
        playing = false;
        playbackUI();
      }
    });
  } else {
    playing = true;
    tick();
  }
  playbackUI();
}
function seek(t) {
  progress = clamp(t, 0, 1);
  if (driver === 'film') {
    if (film.readyState >= 1) film.currentTime = progress * duration();
    follow(route?.sample(progress), true);
  } else sample();
  playbackUI();
}
function present() {
  const baseline = sceneUnavailable ? originalLayout() : unchanged();
  if (view === 'walk' || (view === 'plan' && $('show-route').checked)) refreshRoute();
  if (sceneUnavailable && view === '3d' && (!baseline || stillFailed)) view = 'plan';
  if (view === 'walk' && !route) {
    view = 'plan';
    notify('Move a piece to make space for a walking route.');
  }
  const isWalk = view === 'walk';
  driver = isWalk
    ? manual
      ? 'manual'
      : baseline && !filmFailed
        ? 'film'
        : !sceneUnavailable
          ? 'live'
          : 'route'
    : '';
  const wantsLive =
    (view === '3d' && (!baseline || !pristine || !!selected || stillFailed)) ||
    driver === 'manual' ||
    driver === 'live';
  needsScene = wantsLive;
  if (wantsLive && !sceneUnavailable && !scene) loadScene();
  const showStill =
    view === '3d' && !stillFailed && baseline && (sceneUnavailable || !wantsLive || !sceneReady);
  const showFloor = view === 'plan' || driver === 'route';
  $('inset-label').hidden = !isWalk || driver === 'route';
  $('walk-map').hidden = !isWalk || driver === 'route' || !$('inset-toggle').checked;
  if (!$('walk-map').hidden) {
    inset.set(state, null, route);
    inset.setRoute(true);
    follow(manual ? pose : route.sample(progress), true);
  }
  still.hidden = !showStill;
  floorCanvas.hidden = !showFloor;
  film.hidden = driver !== 'film';
  $('viewport').hidden = showFloor || driver === 'film';
  $('layout-loading').hidden = !(wantsLive && !sceneReady && !sceneUnavailable && !showStill);
  $('refine-view').hidden = !(scene?.canRefine() && view === '3d' && !showStill && !selected);
  $('viewport').setAttribute('aria-busy', !$('layout-loading').hidden);
  for (const [id, mode] of [
    ['perspective', '3d'],
    ['plan', 'plan'],
    ['walk', 'walk'],
  ])
    $(id).setAttribute('aria-pressed', mode === view);
  $('tour-controls').hidden = !isWalk;
  $('manual-controls').hidden = !manual;
  $('route-label').hidden = view !== 'plan';
  $('reset').hidden = isWalk;
  $('explore').hidden = sceneUnavailable;
  $('explore').textContent = manual ? 'Guided tour' : 'Walk yourself';
  $('view-status').textContent =
    wantsLive && !sceneReady && !sceneUnavailable
      ? 'Preparing live 3D'
      : showStill
        ? state.exposure || state.warmth
          ? 'Lighting preview'
          : 'Studio render'
        : view === '3d'
          ? 'Live 3D'
          : view === 'plan'
            ? 'Furnished plan'
            : {
                film: 'Rendered room film',
                live: 'Live walkthrough',
                manual: 'First person',
                route: 'Walking route',
              }[driver];
  $('hint').textContent =
    view === '3d'
      ? !sceneUnavailable
        ? 'Drag to orbit · Scroll to zoom'
        : 'Starting layout render'
      : view === 'plan'
        ? 'Drag furniture to move it · Scroll to zoom'
        : manual
          ? 'Drag to look around'
          : '';
  $('tour-message').textContent =
    {
      film: 'A camera tour of the starting layout.',
      live: 'This walk follows the current furniture arrangement.',
      manual: 'Explore the current layout at eye level.',
      route: 'Your device is showing the walking route on the furnished plan.',
    }[driver] || '';
  if (driver === 'film' && !film.hasAttribute('src')) {
    film.src = './tours/' + roomId + '-walk.mp4';
    film.preload = 'metadata';
  }
  if (scene) {
    scene.setDisplayed(wantsLive && sceneReady && !showFloor);
    scene.setView(isWalk ? 'walk' : view);
    scene.setActive(view === '3d' && !showStill ? selected : null);
    if (manual && pose) scene.setWalkPose(pose);
  }
  floor.setRoute((view === 'plan' && $('show-route').checked) || driver === 'route');
  floor.pose(null);
  if (isWalk && !manual && driver !== 'film') sample();
  floor.draw();
  playbackUI();
  $('export').disabled = false;
}
function setView(next, autoplay = false) {
  if (next === '3d' && sceneUnavailable && !originalLayout())
    notify('This device shows your furniture edits in the floor plan. Live 3D requires WebGL.');
  stop();
  manual = false;
  orbitX = orbitY = wheelDistance = 0;
  pendingPick = null;
  view = next;
  progress = 0;
  pristine = true;
  selected = '';
  if (film.readyState >= 1) film.currentTime = 0;
  if (next === '3d') scene?.reset();
  showSelection();
  present();
  const url = new URL(location.href);
  url.searchParams.set('room', roomId);
  url.searchParams.set('view', view);
  window.history.replaceState(null, '', url);
  if (autoplay && view === 'walk') play();
}
function move(dir, amount) {
  if (!manual || !pose || !scene) return;
  const angle = pose.yaw + { ahead: 0, back: Math.PI, left: Math.PI / 2, right: -Math.PI / 2 }[dir];
  const x = pose.x + amount * Math.sin(angle),
    z = pose.z + amount * Math.cos(angle);
  if (canStand(state, x, pose.z, true)) pose.x = x;
  if (canStand(state, pose.x, z, true)) pose.z = z;
  scene.setWalkPose(pose);
  follow(pose);
}
$('explore').onclick = () => {
  if (sceneUnavailable || !route) return;
  const t = progress;
  stop();
  manual = !manual;
  pose = route.sample(t);
  present();
  if (manual) tick();
  else seek(t);
};
$('play-tour').onclick = () => {
  if (playing) {
    stop();
    playbackUI();
  } else play();
};
$('inset-toggle').onchange = () => {
  $('walk-map').hidden = !$('inset-toggle').checked || driver === 'route';
  if (!$('walk-map').hidden) {
    inset.set(state, null, route);
    inset.setRoute(true);
    follow(manual ? pose : route.sample(progress), true);
  }
};
$('walk-map').onclick = () => setView('plan');
$('timeline').oninput = () => seek($('timeline').valueAsNumber / 1000);
film.onloadedmetadata = () => {
  if (driver === 'film') {
    film.currentTime = progress * duration();
    playbackUI();
  }
};
film.ontimeupdate = () => {
  if (driver === 'film' && film.duration) {
    progress = film.currentTime / film.duration;
    follow(route?.sample(progress));
    playbackUI();
  }
};
film.onplay = () => {
  if (driver === 'film') {
    playing = true;
    playbackUI();
  }
};
film.onpause = () => {
  if (driver === 'film') {
    playing = false;
    playbackUI();
  }
};
film.onended = () => {
  if (driver === 'film') {
    playing = false;
    progress = 1;
    playbackUI();
  }
};
film.onerror = () => {
  filmFailed = true;
  if (driver === 'film') {
    stop();
    present();
    play();
  }
};
still.onerror = () => {
  stillFailed = true;
  present();
};
if (def) {
  still.src = './layout-assets/renders/' + roomId + '.jpg';
  film.poster = still.src;
}
$('reference').hidden = !def;
$('reference').onclick = () => {
  $('ref-img').src = def.image;
  $('ref-img').alt = def.name + ' reference interior';
  $('ref-title').textContent = def.name + ' · room reference';
  $('ref-film').hidden = roomId !== 'olive-salon';
  $('ref-dialog').showModal();
};
$('close-ref').onclick = () => $('ref-dialog').close();
$('room-caption').textContent = def
  ? 'Reconstructed from the ' +
    (roomId === 'olive-salon' ? 'interior film' : 'collection photograph') +
    ' with estimated dimensions.'
  : 'Your saved layout.';
const footage = $('footage-video');
$('open-footage').onclick = () => {
  stop();
  playbackUI();
  if (!footage.hasAttribute('src')) footage.src = './tours/olive-salon.mp4';
  $('footage-dialog').showModal();
  footage.play().catch(() => footage.focus());
};
$('close-footage').onclick = () => $('footage-dialog').close();
$('footage-dialog').onclose = () => {
  footage.pause();
  if (manual) tick();
};
const photoLink = $('photo-link');
if (def && roomId !== 'olive-salon') photoLink.href = './?room=' + roomId + '&edit=1';
else photoLink.hidden = true;
for (const [id, room] of Object.entries(layouts)) {
  $('room-picker').add(new Option(room.name, id));
  const card = document.createElement('a'),
    img = new Image(),
    label = document.createElement('span');
  card.className = 'preset';
  card.href = './layout.html?room=' + id;
  card.setAttribute('aria-current', roomId === id);
  img.loading = 'lazy';
  img.decoding = 'async';
  img.alt = '';
  img.src = './layout-assets/thumbnails/'+id+'.webp';
  label.textContent = room.name;
  card.append(img, label);
  $('presets').append(card);
}
if (valid(legacy)) $('room-picker').add(new Option('Earlier saved layout', 'personal'));
$('room-picker').value = roomId;
$('room-picker').onchange = () =>
  location.assign('./layout.html?room=' + $('room-picker').value + '&view=' + view);
for (const b of document.querySelectorAll('[data-tab]')) b.onclick = () => showPanel(b.dataset.tab);
for (const [id, item] of Object.entries(catalogue)) $('catalog').add(new Option(item.name, id));
$('title').onkeydown = (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    e.currentTarget.blur();
  }
};
$('title').onblur = () => {
  const t = $('title').textContent.trim().slice(0, 70) || 'Untitled room';
  if (t !== state.title) change(() => (state.title = t));
};
$('room-form').onsubmit = (e) => {
  e.preventDefault();
  if (!$('room-form').reportValidity()) return;
  change(() => {
    state.width = $('width').valueAsNumber;
    state.depth = $('depth').valueAsNumber;
    state.items.forEach(constrain);
  });
};
$('pieces').onchange = () => planSelection($('pieces').value);
$('add').onclick = () => {
  if (state.items.length >= 36) {
    notify('Remove a piece before adding another.');
    return;
  }
  change(() => {
    const p = { id: crypto.randomUUID(), kind: $('catalog').value, x: 0.75, z: 0.7, rotation: 0 };
    constrain(p);
    state.items.push(p);
    selected = p.id;
  });
};
$('remove').onclick = () =>
  change(() => {
    state.items = state.items.filter((p) => p.id !== selected);
    selected = '';
  });
$('undo').onclick = () => {
  if (!history.length) return;
  state = JSON.parse(history.pop());
  persist(true);
  render();
};
for (const k of ['x', 'z', 'rotation']) {
  let before;
  $(k).oninput = () => {
    const item = state.items.find((p) => p.id === selected);
    if (!item) return;
    before ??= JSON.stringify(state);
    item[k] = $(k).valueAsNumber;
    constrain(item);
    syncSliders(item);
    scene?.move(item);
    if (view === 'walk') {
      setView('plan');
      planSelection(item.id);
    } else if (view === '3d' && (pristine || sceneUnavailable)) {
      pristine = false;
      present();
    }
    scene?.draw();
    floor.set(state, item.id, null);
  };
  $(k).onchange = () => {
    if (before) {
      commit(before);
      before = null;
      render();
    }
  };
}
for (const channel of ['exposure', 'warmth']) {
  const control = $('light-' + channel);
  let before;
  control.oninput = () => {
    before ??= JSON.stringify(state);
    const previousDriver = driver,
      wasPlaying = playing;
    state[channel] = control.valueAsNumber / 100;
    showLight();
    scene?.setLighting(state);
    // Re-select the active layer when a starting render or recorded tour becomes live.
    if (!still.hidden || driver === 'film' || unchanged()) {
      present();
      if (view === 'walk' && driver !== previousDriver) {
        stop();
        seek(progress);
        if (wasPlaying) play();
      }
    }
  };
  control.onchange = () => {
    if (before !== undefined) {
      commit(before);
      before = undefined;
    }
  };
}
$('restore-light').onclick = () =>
  change(() => {
    state.exposure = 0;
    state.warmth = 0;
  });
$('size-budget').onclick = () => {
  showPanel('room');
  $('width').focus();
  $('room-form').scrollIntoView({ block: 'center' });
};
$('perspective').onclick = () => setView('3d');
$('plan').onclick = () => setView('plan');
$('walk').onclick = () => setView('walk', true);
$('show-route').onchange = () => {
  if ($('show-route').checked) refreshRoute();
  floor.setRoute($('show-route').checked);
};
$('refine-view').onclick = () => scene?.refineStill();
$('reset').onclick = () => {
  if (view === 'plan') floor.reset();
  else {
    selected = '';
    pristine = true;
    pendingPick = null;
    orbitX = orbitY = wheelDistance = 0;
    scene?.reset();
    showSelection();
    present();
  }
};
function bindCanvas(canvas, isFloor) {
  canvas.onwheel = (e) => {
    if (view === 'walk') return;
    e.preventDefault();
    if (isFloor) floor.zoom(Math.exp(-e.deltaY * 0.001));
    else {
      if (pristine) {
        pristine = false;
        present();
      }
      if (scene) scene.zoom(e.deltaY);
      else if (!sceneUnavailable) wheelDistance += e.deltaY;
    }
  };
  canvas.onpointerdown = (e) => {
    if (e.button !== 0 || e.isPrimary === false || (view === 'walk' && !manual)) return;
    if (!isFloor && view === '3d' && pristine) {
      pristine = false;
      present();
    }
    pendingPick = null;
    const id = isFloor ? floor.pick(e) : null,
      item = state.items.find((p) => p.id === id);
    gesture = {
      id,
      item,
      startX: e.clientX,
      startY: e.clientY,
      x: e.clientX,
      y: e.clientY,
      point: isFloor ? floor.point(e) : null,
      origin: item && { x: item.x, z: item.z },
      moved: false,
      before: JSON.stringify(state),
    };
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove = (e) => {
    if (!gesture || e.isPrimary === false) return;
    const g = gesture;
    if (!g.moved && Math.hypot(e.clientX - g.startX, e.clientY - g.startY) < 4) return;
    g.moved = true;
    const dx = e.clientX - g.x,
      dy = e.clientY - g.y;
    if (manual) {
      pose.yaw += dx * 0.005;
      pose.pitch = clamp(pose.pitch + dy * 0.004, -0.95, 0.92);
      scene?.setWalkPose(pose);
      follow(pose);
    } else if (!isFloor) {
      if (scene) scene.orbit(dx, dy);
      else if (!sceneUnavailable) {
        orbitX += dx;
        orbitY += dy;
      }
    } else if (g.item) {
      const p = floor.point(e);
      g.item.x = g.origin.x + p.x - g.point.x;
      g.item.z = g.origin.z + p.z - g.point.z;
      constrain(g.item);
      scene?.move(g.item);
      floor.set(state, g.id, null);
    }
    g.x = e.clientX;
    g.y = e.clientY;
  };
  canvas.onpointerup = canvas.onpointercancel = () => {
    if (!gesture) return;
    const g = gesture;
    gesture = null;
    if (manual) return;
    if (isFloor && g.item && g.moved) {
      commit(g.before);
      if ($('show-route').checked) refreshRoute();
    }
    if (!g.moved && !isFloor && !sceneUnavailable) {
      const point = { clientX: g.startX, clientY: g.startY };
      if (sceneReady && scene) planSelection(scene.pick(point));
      else pendingPick = point;
    } else if (isFloor && (!g.moved || g.item)) planSelection(g.id);
  };
}
bindCanvas(floorCanvas, true);
bindCanvas($('viewport'), false);
for (const b of document.querySelectorAll('[data-move]')) {
  const dir = b.dataset.move;
  b.onpointerdown = (e) => {
    e.preventDefault();
    b.setPointerCapture(e.pointerId);
    move(dir, 0.06);
    pressed.add(dir);
    if (!frame) tick();
  };
  b.onpointerup = b.onpointercancel = b.onlostpointercapture = () => pressed.delete(dir);
  b.onclick = (e) => {
    if (!e.detail) move(dir, 0.18);
  };
}
const keys = {
  w: 'ahead',
  s: 'back',
  a: 'left',
  d: 'right',
  ArrowUp: 'ahead',
  ArrowDown: 'back',
  ArrowLeft: 'left',
  ArrowRight: 'right',
};
document.addEventListener('keydown', (e) => {
  if (
    !manual ||
    e.ctrlKey ||
    e.metaKey ||
    e.altKey ||
    e.target.closest?.('input,select,textarea,[contenteditable]')
  )
    return;
  if (keys[e.key]) {
    e.preventDefault();
    pressed.add(keys[e.key]);
    if (!frame) tick();
  }
});
document.addEventListener('keyup', (e) => pressed.delete(keys[e.key]));
window.addEventListener('blur', () => pressed.clear());
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    stop();
    playbackUI();
  } else if (manual) tick();
});
$('export').onclick = () => {
  let source = !floorCanvas.hidden
    ? floorCanvas
    : !film.hidden
      ? film
      : !still.hidden
        ? still
        : scene?.canvas;
  if (!source) return;
  const canvas = document.createElement('canvas');
  canvas.width = source.videoWidth || source.naturalWidth || source.width;
  canvas.height = source.videoHeight || source.naturalHeight || source.height;
  if (!canvas.width || !canvas.height || (source === film && film.readyState < 2)) {
    notify('The image is still loading.');
    return;
  }
  if (source === scene?.canvas) {
    if (selected) scene.setActive(null);
    scene.flush();
  }
  try {
    const ctx = canvas.getContext('2d');
    if (source === scene?.canvas || source.style.filter)
      ctx.filter = getComputedStyle(source).filter;
    ctx.drawImage(source, 0, 0);
    canvas.toBlob((blob) => {
      if (!blob) {
        notify('The image could not be exported.');
        return;
      }
      const href = URL.createObjectURL(blob),
        a = document.createElement('a');
      a.href = href;
      a.download = state.title.replace(/[^\p{L}\p{N} _-]/gu, '').trim() + '-' + view + '.png';
      a.click();
      setTimeout(() => URL.revokeObjectURL(href), 2000);
    });
  } catch {
    notify('The image is still loading.');
  }
  if (source === scene?.canvas && selected) {
    scene.setActive(selected);
    scene.draw();
  }
};
function sceneFailed() {
  const resume = playing;
  stop();
  manual = false;
  scene?.setDisplayed(false);
  scene = null;
  sceneUnavailable = true;
  sceneReady = false;
  pendingPick = null;
  present();
  if (resume && view === 'walk') play();
}
function loadScene() {
  if (sceneTask || sceneUnavailable) return;
  sceneTask = import('./scene.js')
    .then(({ createScene }) => {
      if (!needsScene) {
        sceneTask = null;
        return;
      }
      scene = createScene($('viewport'), {
        onReady(missing) {
          sceneReady = true;
          present();
          if (playing && driver === 'live' && !frame) tick();
          if (pendingPick && view === '3d') {
            const point = pendingPick;
            pendingPick = null;
            planSelection(scene?.pick(point));
          }
          if (missing) notify('Some materials could not load. Reload to try again.');
        },
        onRefinement(active) {
          $('refine-view').textContent = active ? 'Stop refining' : 'Refine still';
          $('refine-view').setAttribute('aria-pressed', active);
        },
      });
      scene.canvas.addEventListener('webglcontextlost', sceneFailed, { once: true });
      scene.setDisplayed(false);
      scene.rebuild(state);
      present();
      if (view === '3d') {
        if (orbitX || orbitY) scene.orbit(orbitX, orbitY);
        if (wheelDistance) scene.zoom(wheelDistance);
      }
      orbitX = orbitY = wheelDistance = 0;
    })
    .catch(sceneFailed);
}
view = ['3d', 'walk', 'plan'].includes(params.get('view')) ? params.get('view') : '3d';
render();
if (view === 'walk') play();
