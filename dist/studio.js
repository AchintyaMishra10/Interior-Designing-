import { rooms as collectionRooms } from './rooms.js';
import { signatureRoom } from './signature-room.js';
import { createPhotoEngine } from './photo-engine.js';

const rooms = [signatureRoom, ...collectionRooms];
const palettes = {
  'walnut-house': 'Smoked walnut, travertine & linen',
  'sunlit-gallery': 'Saddle leather, warm timber & art',
  'courtyard-house': 'Pale oak, stone & glass',
  'linen-suite': 'Layered linen & warm neutrals',
};
const finishes = [
  ['Chalk', '#e6dfcf'],
  ['Flax', '#c3ad91'],
  ['Saddle', '#a67552'],
  ['Olive', '#828263'],
  ['Clay', '#ab7565'],
  ['Slate', '#647077'],
  ['Walnut', '#715548'],
  ['Graphite', '#51504b'],
];
const $ = (id) => document.getElementById(id);
const el = (tag, className) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  return node;
};
const key = 'forma-photo-designs-v1';
const draftKey = 'forma-photo-drafts-v1';
function read(key) {
  try {
    const data = JSON.parse(localStorage.getItem(key) || '{}');
    return data && typeof data === 'object' && !Array.isArray(data) ? data : {};
  } catch {
    return {};
  }
}
const base = () => ({ colors: {}, exposure: 0, warmth: 0 });
let featured = rooms[0],
  room,
  selected,
  state,
  compare = null,
  pins = true,
  engine,
  loading = false,
  history = [];
function remember(previous) {
  if (JSON.stringify(previous) === JSON.stringify(state)) return;
  history.push(previous);
  if (history.length > 45) history.shift();
  $('undo').disabled = false;
  try {
    const drafts = read(draftKey);
    drafts[room.id] = state;
    localStorage.setItem(draftKey, JSON.stringify(drafts));
  } catch {}
}
function feature(next) {
  const img = $('hero-img');
  featured = next;
  $('nav-plan').href = './layout.html?room=' + next.id;
  $('nav-budget').href = './layout.html?room=' + next.id + '#budget';
  $('hero-tour').href = './layout.html?room=' + next.id + '&view=walk';
  img.src = next.src;
  img.alt = next.name + ' interior';
  img.animate(
    [
      { opacity: 0.6, transform: 'scale(1.018)' },
      { opacity: 1, transform: 'scale(1)' },
    ],
    { duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 600 },
  );
  $('hero-name').textContent = next.name;
  $('hero-desc').textContent =
    palettes[next.id] ||
    next.surfaces
      .map((s) => s.name)
      .slice(0, 2)
      .join(' · ');
  for (const button of $('film').children)
    button.setAttribute('aria-pressed', button.dataset.id === next.id);
}
for (const next of rooms) {
  const pick = el('button');
  pick.dataset.id = next.id;
  pick.title = next.name;
  pick.setAttribute('aria-label', 'Feature ' + next.name);
  pick.setAttribute('aria-pressed', next === featured);
  const thumb = el('img');
  thumb.src = next.src;
  thumb.alt = '';
  pick.append(thumb);
  pick.onclick = () => feature(next);
  $('film').append(pick);
  const card = el('button', 'room-card'),
    frame = el('div', 'card-img'),
    image = el('img'),
    name = el('span', 'card-name'),
    details = el('span', 'card-detail');
  image.src = next.src;
  image.alt = next.name + ' interior';
  image.loading = 'lazy';
  name.textContent = next.name;
  details.textContent =
    palettes[next.id] ||
    next.surfaces
      .map((s) => s.name)
      .slice(0, 2)
      .join(' · ');
  frame.append(image);
  card.append(frame, name, details);
  card.onclick = () => openEditor(next);
  const entry = el('article', 'collection-room'),
    links = el('div', 'collection-links');
  for (const [label, mode] of [
    ['Floor plan', 'plan'],
    ['Walkthrough', 'walk'],
  ]) {
    const link = el('a');
    link.href = './layout.html?room=' + next.id + '&view=' + mode;
    link.textContent = label;
    link.setAttribute('aria-label', next.name + ' ' + label.toLowerCase());
    links.append(link);
  }
  entry.append(card, links);
  $('cards').append(entry);
}
function togglePanel(id) {
  document.querySelectorAll('[data-tab]').forEach((button) => {
    const active = button.dataset.tab === id;
    button.setAttribute('aria-pressed', active);
    $(button.dataset.tab).hidden = !active;
  });
}
document
  .querySelectorAll('[data-tab]')
  .forEach((button) => (button.onclick = () => togglePanel(button.dataset.tab)));
function positionPins() {
  for (const pin of $('pins').children) {
    const s = room?.surfaces.find((surface) => surface.id === pin.dataset.id);
    if (!s) continue;
    const point = engine.project(s.pin);
    pin.hidden = !point.visible;
    pin.style.left = point.x + 'px';
    pin.style.top = point.y + 'px';
  }
}
function renderMaterials() {
  const surface = room.surfaces.find((s) => s.id === selected);
  $('surface').value = selected;
  const current = (state.colors[selected] || surface.color).toLowerCase();
  $('custom').value = current;
  $('swatches').replaceChildren();
  for (const [name, color] of [['Original', surface.color], ...finishes]) {
    const button = el('button'),
      chip = el('i');
    button.style.setProperty('--chip', color);
    button.append(chip, document.createTextNode(name));
    button.title = name;
    button.setAttribute('aria-pressed', color.toLowerCase() === current);
    button.onclick = () => {
      setColor(color);
      [...$('swatches').children].find((b) => b.title === name)?.focus({ preventScroll: true });
    };
    $('swatches').append(button);
  }
  for (const pin of $('pins').children)
    pin.setAttribute('aria-pressed', pin.dataset.id === selected);
  $('original').disabled = !state.colors[selected];
}
function renderState() {
  engine.setState({ ...state, compare });
  renderMaterials();
  for (const k of ['exposure', 'warmth']) {
    $(k).value = Math.round(state[k] * 100);
    $(k + '-value').textContent =
      k === 'exposure' ? state[k].toFixed(2) + ' EV' : Math.round(state[k] * 100) + '%';
  }
  $('undo').disabled = !history.length;
}
function setColor(color) {
  const before = structuredClone(state);
  if (
    !color ||
    color.toLowerCase() === room.surfaces.find((s) => s.id === selected).color.toLowerCase()
  )
    delete state.colors[selected];
  else state.colors[selected] = color;
  remember(before);
  renderState();
  $('feedback').textContent = '';
}
function selectSurface(id) {
  selected = id;
  togglePanel('materials');
  renderMaterials();
}
function setCompare(value) {
  compare = value;
  engine.setState({ compare });
  $('compare-ui').hidden = value === null;
  if (value !== null) {
    $('wipe').value = Math.round(value * 100);
    $('divider').style.left = value * 100 + '%';
  }
  $('compare').setAttribute('aria-pressed', value !== null);
  $('pins').hidden = !pins || value !== null;
}
function setLoading(busy) {
  loading = busy;
  $('export').disabled = busy;
  $('save-design').disabled = busy;
  $('editor').setAttribute('aria-busy', busy);
  document.querySelector('.settings').inert = busy;
  $('photo-canvas').style.visibility = busy ? 'hidden' : 'visible';
}
async function openEditor(next, stored) {
  if ($('library').open) $('library').close();
  if (!$('editor').open) $('editor').showModal();
  document.body.style.overflow = 'hidden';
  room = next;
  $('editor-plan').href = './layout.html?room=' + next.id + '&view=plan';
  $('editor-tour').href = './layout.html?room=' + next.id + '&view=walk';
  selected = next.surfaces[0].id;
  document
    .querySelector('.edit-body .stage')
    .style.setProperty('--room-ratio', String(next.width / next.height));
  const saved = stored || read(draftKey)[next.id] || read(key)[next.id]?.state || base();
  state = { ...base(), ...saved, colors: { ...saved.colors } };
  history = [];
  pins = true;
  compare = null;
  $('edit-title').textContent = next.name;
  $('surface').replaceChildren(...next.surfaces.map((s) => new Option(s.name, s.id)));
  $('pins').replaceChildren();
  $('feedback').textContent = 'Loading room…';
  setLoading(true);
  togglePanel('materials');
  try {
    engine ??= createPhotoEngine($('photo-canvas'), {
      onSurface: selectSurface,
      onLayout: positionPins,
      fit: 'contain',
    });
    if (!(await engine.setRoom(next))) return;
    for (const s of next.surfaces) {
      const pin = el('button', 'pin');
      pin.textContent = '+';
      pin.title = s.name;
      pin.dataset.id = s.id;
      pin.setAttribute('aria-label', 'Edit ' + s.name);
      pin.onclick = () => selectSurface(s.id);
      $('pins').append(pin);
    }
    $('toggle-pins').setAttribute('aria-pressed', 'true');
    positionPins();
    setCompare(null);
    renderState();
    setLoading(false);
    $('feedback').textContent = '';
  } catch {
    $('feedback').textContent =
      'The room image could not load. Close the studio and open the room again.';
    document.querySelector('.settings').inert = false;
    $('undo').disabled = true;
  }
}
$('surface').onchange = () => selectSurface($('surface').value);
$('original').onclick = () => setColor(null);
$('custom').onchange = () => setColor($('custom').value);
for (const id of ['exposure', 'warmth']) {
  let prior = null;
  $(id).oninput = () => {
    prior ??= structuredClone(state);
    state[id] = Number($(id).value) / 100;
    engine.setState({ [id]: state[id] });
    $(id + '-value').textContent =
      id === 'exposure' ? state[id].toFixed(2) + ' EV' : $(id).value + '%';
    $('feedback').textContent = '';
  };
  $(id).onchange = () => {
    if (prior) {
      remember(prior);
      prior = null;
    }
  };
}
$('compare').onclick = () => {
  if (!loading) setCompare(compare === null ? 0.5 : null);
};
$('wipe').oninput = () => setCompare(+$('wipe').value / 100);
$('toggle-pins').onclick = () => {
  pins = !pins;
  $('pins').hidden = !pins || compare !== null;
  $('toggle-pins').setAttribute('aria-pressed', pins);
};
$('undo').onclick = () => {
  if (!history.length) return;
  state = history.pop();
  renderState();
  try {
    const drafts = read(draftKey);
    drafts[room.id] = state;
    localStorage.setItem(draftKey, JSON.stringify(drafts));
  } catch {}
  $('feedback').textContent = 'Change undone.';
};
$('save-design').onclick = () => {
  try {
    const records = read(key);
    const existing = Object.entries(records).find(
      ([id, entry]) =>
        (entry.roomId || id) === room.id && JSON.stringify(entry.state) === JSON.stringify(state),
    );
    const id = existing?.[0] || crypto.randomUUID();
    records[id] = {
      roomId: room.id,
      state: structuredClone(state),
      thumbnail: engine.thumbnail(),
      updated: new Date().toISOString(),
    };
    localStorage.setItem(key, JSON.stringify(records));
    $('feedback').textContent = 'Saved to My designs on this device.';
  } catch {
    $('feedback').textContent =
      'Browser storage is full or unavailable. Export the image to keep your design.';
  }
};
$('export').onclick = async () => {
  $('export').disabled = true;
  try {
    const blob = await engine.exportPNG(),
      url = URL.createObjectURL(blob),
      link = el('a');
    link.href = url;
    link.download = room.id + '-zenish.png';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    $('feedback').textContent = 'Room image exported.';
  } catch {
    $('feedback').textContent = 'Image export failed. Try again.';
  } finally {
    $('export').disabled = false;
  }
};
$('start').onclick = () => openEditor(featured);
$('exit').onclick = () => $('editor').close();
$('editor').onclose = () => {
  document.body.style.overflow = '';
};
let removedDesign;
function showSavedDesigns() {
  const records = read(key),
    list = $('saved-list');
  list.replaceChildren();
  for (const [id, entry] of Object.entries(records).sort((a, b) =>
    b[1].updated.localeCompare(a[1].updated),
  )) {
    const next = rooms.find((r) => r.id === (entry.roomId || id));
    if (!next) continue;
    const button = el('button', 'saved'),
      img = el('img'),
      block = el('span'),
      name = el('strong'),
      date = el('small');
    img.src = entry.thumbnail || next.src;
    img.alt = '';
    name.textContent = next.name;
    date.textContent = new Date(entry.updated).toLocaleString(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
    block.append(name, date);
    button.append(img, block);
    button.onclick = () => openEditor(next, entry.state);
    const row = el('div', 'saved-row'),
      remove = el('button', 'remove-design');
    remove.textContent = 'Remove';
    remove.setAttribute('aria-label', 'Remove saved ' + next.name);
    remove.onclick = () => {
      try {
        const fresh = read(key);
        if (!fresh[id]) return showSavedDesigns();
        removedDesign = [id, fresh[id]];
        delete fresh[id];
        localStorage.setItem(key, JSON.stringify(fresh));
        showSavedDesigns();
      } catch {
        $('library-message').textContent = 'Browser storage is unavailable.';
      }
    };
    row.append(button, remove);
    list.append(row);
  }
  if (!list.children.length) {
    const p = el('p', 'empty');
    p.textContent = 'Open a room, choose your finishes, then select Save design.';
    list.append(p);
  }
  $('library-message').textContent = removedDesign ? 'Design removed.' : '';
  $('restore-save').hidden = !removedDesign;
}
$('my-designs').onclick = () => {
  removedDesign = null;
  showSavedDesigns();
  $('library').showModal();
};
$('restore-save').onclick = () => {
  if (!removedDesign) return;
  const [id, entry] = removedDesign;
  try {
    const fresh = read(key);
    fresh[id] = entry;
    localStorage.setItem(key, JSON.stringify(fresh));
    removedDesign = null;
    showSavedDesigns();
  } catch {
    $('library-message').textContent = 'Browser storage is unavailable.';
  }
};
$('library-close').onclick = () => $('library').close();

// The material study uses the same surface mask and colour transform as the editor.
// Opening it in the studio carries the selected fabric into the full room.
const fabrics = [
  ['Natural linen', signatureRoom.surfaces[0].color],
  ['Olive linen', '#81866b'],
  ['Tobacco linen', '#aa7455'],
  ['Charcoal linen', '#636562'],
];
let studyEngine,
  studyReady,
  studyColor = fabrics[0][1];
function studyState() {
  const colors = studyColor === fabrics[0][1] ? {} : { sofa: studyColor };
  return { ...base(), colors };
}
function loadStudy() {
  if (!studyReady) {
    studyReady = (async () => {
      studyEngine = createPhotoEngine($('study-preview'));
      await studyEngine.setRoom(signatureRoom);
      studyEngine.setState(studyState());
    })().catch(() => {
      $('study-preview').hidden = true;
      $('study-finish').textContent = 'Preview unavailable.';
    });
  }
  return studyReady;
}
for (const [name, color] of fabrics) {
  const button = el('button');
  button.title = name;
  button.setAttribute('aria-label', name);
  button.setAttribute('aria-pressed', color === studyColor);
  button.style.setProperty('--tone', color);
  button.onclick = async () => {
    studyColor = color;
    for (const b of $('study-swatches').children) b.setAttribute('aria-pressed', b === button);
    $('study-finish').textContent = name;
    await loadStudy();
    studyEngine?.setState(studyState());
  };
  $('study-swatches').append(button);
}
$('study-open').onclick = () => openEditor(signatureRoom, studyState());
if ('IntersectionObserver' in window) {
  const observer = new IntersectionObserver(
    (entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        observer.disconnect();
        loadStudy();
      }
    },
    { rootMargin: '180px' },
  );
  observer.observe($('material-study'));
} else {
  loadStudy();
}

for (const link of [$('editor-plan'), $('editor-tour')]) {
  link.addEventListener('click', () => {
    if (!room || !state) return;
    try {
      const drafts = read(draftKey);
      drafts[room.id] = state;
      localStorage.setItem(draftKey, JSON.stringify(drafts));
    } catch {}
  });
}
$('watch-film').onclick = () => {
  const section = $('house-film'),
    video = $('house-video');
  section.scrollIntoView({
    behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
  });
  video.play().catch(() => video.focus());
};
const requested = new URLSearchParams(location.search);
const targetRoom = rooms.find((r) => r.id === requested.get('room'));
if (targetRoom) {
  feature(targetRoom);
  if (requested.get('edit') === '1') openEditor(targetRoom);
}
