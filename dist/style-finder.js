import { layouts } from './layouts.js';

const styles = {
  modern: {
    label: 'Modern',
    room: 'courtyard-house',
    description:
      'Clean lines, a low sectional and pale oak keep the living area open to the courtyard.',
  },
  luxury: {
    label: 'Luxury',
    room: 'walnut-house',
    description:
      'Smoked walnut, sculptural upholstery and a slab of travertine give this room depth and warmth.',
  },
  minimalist: {
    label: 'Minimalist',
    room: 'linen-suite',
    description:
      'Soft linen, quiet colours and a few purposeful pieces give the bedroom a sense of calm.',
  },
};
const questions = [
  {
    title: 'How would you like the room to feel?',
    options: [
      ['modern', 'Open and architectural'],
      ['luxury', 'Rich and enveloping'],
      ['minimalist', 'Quiet and uncluttered'],
    ],
  },
  {
    title: 'Which finishes would you bring home?',
    options: [
      ['minimalist', 'Linen and pale plaster'],
      ['modern', 'Pale oak and glass'],
      ['luxury', 'Dark walnut and travertine'],
    ],
  },
  {
    title: 'What would you make the focal point?',
    options: [
      ['luxury', 'A sculptural statement piece'],
      ['minimalist', 'Natural light and open space'],
      ['modern', 'A modular seating arrangement'],
    ],
  },
];
const storage = 'forma-style-finder-v1';
let answers = [],
  step = 0;
try {
  const saved = JSON.parse(localStorage.getItem(storage));
  const choices = Array.isArray(saved) ? saved : saved?.answers;
  if (
    Array.isArray(choices) &&
    choices.length <= questions.length &&
    choices.every((s) => Object.hasOwn(styles, s))
  ) {
    answers = choices;
    step = Number.isInteger(saved?.step)
      ? Math.max(0, Math.min(saved.step, answers.length))
      : answers.length;
  }
} catch {}
const $ = (id) => document.getElementById(id);
function save() {
  try {
    localStorage.setItem(storage, JSON.stringify({ answers, step }));
  } catch {}
}
function bestStyle() {
  const counts = new Map();
  for (const s of answers) counts.set(s, (counts.get(s) || 0) + 1);
  return [...counts.keys()].sort((a, b) => counts.get(b) - counts.get(a))[0];
}
function draw(focus = false) {
  const result = step === questions.length;
  $('quiz-form').hidden = result;
  $('quiz-result').hidden = !result;
  if (result) {
    const match = styles[bestStyle()],
      room = layouts[match.room];
    $('matched-style').textContent = match.label;
    $('matched-desc').textContent = match.description;
    $('matched-photo').src = room.image;
    $('matched-photo').alt = room.name + ' interior';
    $('matched-room').textContent = room.name;
    $('matched-plan').href = './layout.html?room=' + match.room;
    $('matched-budget').href = './layout.html?room=' + match.room + '#budget';
    $('matched-why').textContent =
      'Your preferences · ' +
      answers.map((a, i) => questions[i].options.find(([s]) => s === a)[1]).join(' · ');
    if (focus) $('matched-style').focus();
    return;
  }
  const q = questions[step];
  $('quiz-progress').textContent = 'Question ' + (step + 1) + ' of ' + questions.length;
  $('quiz-question').textContent = q.title;
  $('quiz-options').replaceChildren(
    ...q.options.map(([style, label]) => {
      const tile = document.createElement('label'),
        input = document.createElement('input'),
        img = document.createElement('img'),
        span = document.createElement('span');
      input.type = 'radio';
      input.name = 'style-choice';
      input.value = style;
      input.required = true;
      input.checked = answers[step] === style;
      img.src = layouts[styles[style].room].image;
      img.alt = '';
      img.loading = 'lazy';
      img.className = 'quiz-crop-' + step;
      span.textContent = label;
      tile.append(input, img, span);
      input.onchange = () => {
        answers[step] = style;
        save();
        $('quiz-next').disabled = false;
      };
      return tile;
    }),
  );
  $('quiz-prev').hidden = step === 0;
  $('quiz-next').disabled = !answers[step];
  $('quiz-next').textContent = step === questions.length - 1 ? 'See my style' : 'Next question';
  if (focus) $('quiz-question').focus();
}
$('quiz-prev').onclick = () => {
  step = Math.max(0, step - 1);
  save();
  draw(true);
};
$('quiz-form').onsubmit = (e) => {
  e.preventDefault();
  if (answers[step]) {
    step++;
    save();
    draw(true);
  }
};
$('quiz-restart').onclick = () => {
  answers = [];
  step = 0;
  save();
  draw(true);
};
draw();
const slider = $('transformation-slider');
function reveal() {
  const value = slider.value;
  $('transformation-image').style.setProperty('--split', value + '%');
  document.querySelector('.before-tag').hidden = Number(value) === 0;
  document.querySelector('.after-tag').hidden = Number(value) === 100;
  slider.setAttribute(
    'aria-valuetext',
    value + ' percent before, ' + (100 - Number(value)) + ' percent after',
  );
}
slider.oninput = reveal;
reveal();
