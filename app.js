// Grade Predictor — one job: predict Cambridge AS Level thresholds for Oct/Nov 2026.
// All figures come from data/thresholds.json (official Cambridge tables).

const TARGET_YEAR = 2026;
const RECENCY = 0.7;      // each year further back counts this much less
const JUNE_WEIGHT = 0.35; // June is extra signal only
const GRADES = ['a', 'b', 'c', 'd', 'e'];

const $ = (sel) => document.querySelector(sel);

let data = null;
let current = '9701';
const marks = {}; // marks[subject][paper] = string

const cache = new Map();

function predict(subject) {
  if (cache.has(subject.code)) return cache.get(subject.code);
  const out = {};
  for (const g of GRADES) {
    const rows = subject.sessions.map((s) => ({
      w: Math.pow(RECENCY, TARGET_YEAR - s.year) * (s.series === 'nov' ? 1 : JUNE_WEIGHT),
      v: s.thresholds[g],
    }));
    const totalW = rows.reduce((a, r) => a + r.w, 0);
    const mean = rows.reduce((a, r) => a + r.w * r.v, 0) / totalW;
    const variance = rows.reduce((a, r) => a + r.w * (r.v - mean) ** 2, 0) / totalW;
    const band = Math.max(2, Math.round(Math.sqrt(variance)));
    const pred = Math.round(mean);
    out[g] = {
      pred,
      low: Math.max(0, pred - band),
      high: Math.min(subject.maxTotal, pred + band),
    };
  }
  cache.set(subject.code, out);
  return out;
}

function gradeFor(total, thresholds, key) {
  for (const g of GRADES) {
    if (total >= thresholds[g][key]) return g;
  }
  return 'U';
}

function sessionLabel(s) {
  return s.series === 'nov' ? `Nov ${s.year}` : `June ${s.year}`;
}

function renderSubject() {
  const subject = data.subjects[current];
  const predicted = predict(subject);

  // Subject picker state
  document.querySelectorAll('.seg button').forEach((btn) => {
    const on = btn.dataset.subject === current;
    btn.classList.toggle('on', on);
    btn.setAttribute('aria-checked', String(on));
  });

  // Marks inputs
  if (!marks[current]) {
    marks[current] = {};
    for (const p of subject.papers) marks[current][p.paper] = '';
  }
  const box = $('#papers');
  box.innerHTML = '';
  box.style.gridTemplateColumns = `repeat(${subject.papers.length}, 1fr)`;
  for (const p of subject.papers) {
    const field = document.createElement('div');
    field.className = 'field';
    const id = `paper-${p.paper}`;
    field.innerHTML = `
      <label for="${id}">Paper ${p.paper}</label>
      <input id="${id}" type="number" inputmode="numeric" min="0" max="${p.maxRaw}" step="1"
             placeholder="–" autocomplete="off" value="${marks[current][p.paper]}">
      <span class="max">out of ${p.maxRaw}</span>`;
    box.appendChild(field);
    field.querySelector('input').addEventListener('input', (e) => {
      marks[current][p.paper] = e.target.value;
      update();
    });
  }

  // Predicted thresholds table
  $('#predTable').querySelector('thead').innerHTML =
    `<tr><th>Grade</th><th>Predicted / ${subject.maxTotal}</th><th>Range</th></tr>`;
  $('#predTable').querySelector('tbody').innerHTML = GRADES.map((g) => `
    <tr data-grade="${g}">
      <td><span class="gl">${g}</span></td>
      <td>${predicted[g].pred}</td>
      <td>${predicted[g].low}–${predicted[g].high}</td>
    </tr>`).join('');

  // Method line
  const nov = subject.sessions.filter((s) => s.series === 'nov').length;
  const jun = subject.sessions.filter((s) => s.series === 'jun').length;
  $('#methodLine').textContent =
    `How: weighted average of ${nov} Oct/Nov sessions` +
    (jun ? ` and ${jun} June sessions (June counts ×${JUNE_WEIGHT})` : '') +
    `. Recent years count more (×${RECENCY} per year back). Range = weighted spread (±1), at least ±2 marks.`;

  // Weighting note
  $('#weightingNote').textContent = subject.maxTotal === subject.papers.reduce((a, p) => a + p.maxRaw, 0)
    ? `Marks: Papers ${subject.papers.map((p) => p.paper).join(' and ')} are added as entered. Your AS total is out of ${subject.maxTotal}.`
    : `Marks: Cambridge counts Papers 12 and 22 as entered. Paper 34 is scaled from 40 to 30 marks (×0.75). Your AS total is out of ${subject.maxTotal}.`;

  // Official history
  $('#histNote').textContent =
    `Official AS totals out of ${subject.maxTotal}. Each session links to its source PDF` +
    ' (Oct/Nov 2020–2021: mirror or archived copy of the Cambridge table).' +
    (jun ? ' June rows are lighter: extra signal only, counted less.' : '');

  const rows = [...subject.sessions].sort(
    (a, b) => b.year - a.year || (a.series === 'nov' ? -1 : 1)
  );
  $('#histTable').querySelector('tbody').innerHTML = rows.map((s) => `
    <tr class="${s.series === 'jun' ? 'jun' : ''}">
      <td><a href="${s.source}" target="_blank" rel="noopener"${s.sourceNote ? ` title="${s.sourceNote}"` : ''}>${sessionLabel(s)}<span class="arrow">↗</span></a></td>
      ${GRADES.map((g) => `<td>${s.thresholds[g]}</td>`).join('')}
    </tr>`).join('');

  $('#missingNote').textContent = subject.missing;

  update();
}

function update() {
  const subject = data.subjects[current];
  const predicted = predict(subject);
  const m = marks[current];
  const gradeEl = $('#grade');
  const noteEl = $('#gradeNote');
  const totalEl = $('#total');

  let raw = 0;
  let counted = 0;
  let blank = 0;
  let invalid = null;

  for (const p of subject.papers) {
    const input = document.getElementById(`paper-${p.paper}`);
    const value = m[p.paper];
    input.classList.remove('bad');
    if (value === '') {
      blank += 1;
      continue;
    }
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0 || n > p.maxRaw) {
      invalid = p;
      input.classList.add('bad');
      continue;
    }
    raw += n;
    counted += n * p.factor;
  }

  $('#predTable').querySelectorAll('tbody tr').forEach((tr) => tr.classList.remove('hit'));

  if (invalid) {
    gradeEl.textContent = '—';
    noteEl.textContent = `Check Paper ${invalid.paper}: enter a mark from 0 to ${invalid.maxRaw}.`;
    totalEl.textContent = '';
    return;
  }

  if (blank === subject.papers.length) {
    gradeEl.textContent = '—';
    noteEl.textContent = 'Enter your marks to see your predicted grade.';
    totalEl.textContent = '';
    return;
  }

  const total = Math.round(counted);
  const rawMax = subject.papers.reduce((a, p) => a + p.maxRaw, 0);
  const grade = gradeFor(total, predicted, 'pred');
  const best = gradeFor(total, predicted, 'low');
  const worst = gradeFor(total, predicted, 'high');

  gradeEl.textContent = grade;
  if (grade === 'U') {
    noteEl.textContent = `Below the predicted e threshold (${predicted.e.pred} marks).`;
  } else if (best === worst) {
    noteEl.textContent = `At these marks you would get ${grade}.`;
  } else {
    noteEl.textContent = `Most likely ${grade} · possible ${worst}–${best} if thresholds move.`;
  }

  totalEl.textContent = rawMax === subject.maxTotal
    ? `Your total: ${total} / ${subject.maxTotal}`
    : `Your total: ${total} / ${subject.maxTotal} · raw ${raw} / ${rawMax}`;

  if (grade !== 'U') {
    const row = $('#predTable').querySelector(`tr[data-grade="${grade}"]`);
    if (row) row.classList.add('hit');
  }
}

async function init() {
  try {
    const res = await fetch('data/thresholds.json', { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    data = await res.json();
  } catch (err) {
    $('#papers').innerHTML = '<p class="fine">Could not load data/thresholds.json. Start the app with <code>npm start</code> and open http://localhost:3000.</p>';
    return;
  }

  document.querySelectorAll('.seg button').forEach((btn) => {
    btn.addEventListener('click', () => {
      current = btn.dataset.subject;
      renderSubject();
    });
  });

  renderSubject();
}

init();
