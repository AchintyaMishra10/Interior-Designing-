import { catalogue } from './layouts.js';

const rupees = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});
const area = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });
const levels = { essential: 1, refined: 1.55, bespoke: 2.45 };
const baseRates = {
  floor: 1500,
  wall: 260,
  ceilingLight: 3200,
  fixedWork: 0,
  sofa: 32000,
  sectional: 48000,
  bed: 31000,
  bench: 9200,
  slab: 18500,
  chair: 13500,
  table: 10500,
  rug: 7200,
  lamp: 4800,
  plant: 2400,
  cabinet: 18500,
  nightstand: 5500,
  ottoman: 6800,
};
const builtIns = {
  'walnut-house': { label: 'Walnut paneling and built-in shelving', price: 65000 },
  'courtyard-house': { label: 'Kitchen cabinetry and counter', price: 125000 },
  'olive-salon': { label: 'Decorative wall mouldings', price: 21000 },
};
const categories = ['floor', 'wall', 'furniture', 'lighting', 'fixedWork'];
const defaults = () => ({
  tier: 'essential',
  target: null,
  scope: Object.fromEntries(categories.map((k) => [k, true])),
  rates: {},
  fitting: 10,
  reserve: 10,
});
function inRange(x, max) {
  return typeof x === 'number' && Number.isFinite(x) && x >= 0 && x <= max;
}
function restore(storageKey) {
  const prefs = defaults();
  try {
    const raw = JSON.parse(localStorage.getItem(storageKey));
    if (!raw) return prefs;
    if (Object.hasOwn(levels, raw.tier)) prefs.tier = raw.tier;
    if (inRange(raw.target, 1e9)) prefs.target = raw.target;
    for (const c of categories)
      if (typeof raw.scope?.[c] === 'boolean') prefs.scope[c] = raw.scope[c];
    for (const k of ['reserve', 'fitting']) if (inRange(raw[k], 100)) prefs[k] = raw[k];
    for (const tier of Object.keys(levels)) {
      const edits = {};
      for (const k of Object.keys(baseRates))
        if (inRange(raw.rates?.[tier]?.[k], 1e7)) edits[k] = raw.rates[tier][k];
      prefs.rates[tier] = edits;
    }
  } catch {}
  return prefs;
}
function rate(p, k, roomId) {
  const base = k === 'fixedWork' ? (builtIns[roomId]?.price ?? 0) : baseRates[k];
  return p.rates[p.tier]?.[k] ?? Math.round((base * levels[p.tier]) / 10) * 10;
}
export function estimate(state, p) {
  const floor = state.width * state.depth,
    grossWall = 2 * (state.width + state.depth) * 2.7;
  const lights = Math.ceil(floor / 8),
    counts = new Map();
  for (const item of state.items) counts.set(item.kind, (counts.get(item.kind) || 0) + 1);
  const rows = [];
  function line(desc, qty, k, unit = '') {
    const unitRate = rate(p, k, state.roomId);
    rows.push({
      desc,
      quantity: area.format(qty) + (unit ? ' ' + unit : ''),
      unitRate,
      cost: Math.round(qty * unitRate),
    });
  }
  if (p.scope.floor) line('Floor finish', floor, 'floor', 'm²');
  if (p.scope.wall) line('Wall finish', grossWall, 'wall', 'm²');
  if (p.scope.furniture) for (const [k, q] of counts) line(catalogue[k].name, q, k);
  if (p.scope.lighting) line('Ceiling light fittings', lights, 'ceilingLight');
  if (p.scope.fixedWork && rate(p, 'fixedWork', state.roomId) > 0)
    line(builtIns[state.roomId]?.label || 'Custom built-in work', 1, 'fixedWork');
  const direct = rows.reduce((sum, l) => sum + l.cost, 0),
    fitting = Math.round((direct * p.fitting) / 100);
  const reserve = Math.round(((direct + fitting) * p.reserve) / 100),
    total = direct + fitting + reserve;
  return { rows, floor, grossWall, lights, direct, fitting, reserve, total };
}
export function createBudget(roomId) {
  const $ = (id) => document.getElementById(id),
    key = 'forma-budget-v1-' + roomId,
    p = restore(key);
  let state,
    rateSignature = '';
  function persist() {
    try {
      localStorage.setItem(key, JSON.stringify(p));
    } catch {}
  }
  function ratesForRoom() {
    const keys = [
      'floor',
      'wall',
      'ceilingLight',
      'fixedWork',
      ...new Set(state.items.map((i) => i.kind)),
    ];
    const signature = p.tier + '|' + keys.join(',');
    if (signature === rateSignature) return;
    rateSignature = signature;
    const fields = keys.map((k) => {
      const label = document.createElement('label'),
        input = document.createElement('input');
      label.textContent =
        {
          floor: 'Floor / m²',
          wall: 'Wall / m²',
          ceilingLight: 'Ceiling light / fitting',
          fixedWork: 'Built-in work / room',
        }[k] || catalogue[k].name + ' / piece';
      Object.assign(input, {
        type: 'number',
        min: '0',
        max: '10000000',
        step: 'any',
        value: String(rate(p, k, roomId)),
      });
      input.dataset.rate = k;
      label.append(input);
      return label;
    });
    $('budget-rates').replaceChildren(...fields);
  }
  function update(s) {
    state = s;
    const result = estimate(state, p),
      money = (n) => rupees.format(n);
    $('budget-room').textContent =
      state.title + ' · ' + area.format(result.floor) + ' m² · ' + state.items.length + ' pieces';
    $('budget-total').textContent = money(result.total);
    const target = p.target,
      delta = target - result.total;
    $('budget-balance').textContent =
      target === null
        ? 'Enter a target to compare your plan.'
        : delta === 0
          ? 'Exactly on your target.'
          : delta > 0
            ? money(delta) + ' left in your budget.'
            : money(-delta) + ' over your budget.';
    $('budget-balance').dataset.status = target !== null && delta < 0 ? 'over' : 'within';
    const row = (name, quantity, unitRate, cost) => {
      const tr = document.createElement('tr');
      for (const [i, v] of [name, quantity, unitRate, cost].entries()) {
        const cell = document.createElement(i === 0 ? 'th' : 'td');
        if (i === 0) cell.scope = 'row';
        cell.textContent = v;
        tr.append(cell);
      }
      return tr;
    };
    $('budget-lines').replaceChildren(
      ...result.rows.map((l) => row(l.desc, l.quantity, money(l.unitRate), money(l.cost))),
      row('Installation allowance', p.fitting + '%', '—', money(result.fitting)),
      row('Contingency', p.reserve + '%', '—', money(result.reserve)),
    );
    $('budget-tier').value = p.tier;
    for (const input of document.querySelectorAll('[data-scope]'))
      input.checked = p.scope[input.dataset.scope];
    ratesForRoom();
  }
  $('budget-target').value = p.target ?? '';
  $('budget-fitting').value = p.fitting;
  $('budget-reserve').value = p.reserve;
  function apply() {
    persist();
    if (state) update(state);
  }
  $('budget-tier').onchange = (e) => {
    p.tier = e.target.value;
    apply();
  };
  $('budget-target').oninput = (e) => {
    const el = e.target;
    p.target = el.validity.valid && el.value !== '' ? el.valueAsNumber : null;
    apply();
  };
  for (const k of ['fitting', 'reserve']) {
    const el = $('budget-' + k);
    el.oninput = () => {
      if (el.value !== '' && el.validity.valid) {
        p[k] = el.valueAsNumber;
        apply();
      }
    };
    el.onblur = () => {
      el.value = p[k];
    };
  }
  for (const el of document.querySelectorAll('[data-scope]'))
    el.onchange = () => {
      p.scope[el.dataset.scope] = el.checked;
      apply();
    };
  $('budget-rates').oninput = (e) => {
    const el = e.target;
    if (!el.dataset.rate || el.value === '' || !el.validity.valid) return;
    (p.rates[p.tier] ??= {})[el.dataset.rate] = el.valueAsNumber;
    apply();
  };
  $('budget-rates').addEventListener('focusout', (e) => {
    if (e.target.dataset.rate) e.target.value = rate(p, e.target.dataset.rate, roomId);
  });
  $('restore-rates').onclick = () => {
    p.rates[p.tier] = {};
    rateSignature = '';
    apply();
  };
  return update;
}
