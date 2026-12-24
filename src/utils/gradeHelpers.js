// Grade planner maths. No React in here, so it can be tested directly.
//
// BITM has no portal to read marks from, so every mark is typed in by the
// student. A subject's marks are a list of components (Mid-Sem, Teacher's
// Assessment, End-Sem...). Each one is scored out of its own `max` and counts
// for `weight` marks of the final total, so a component out of 30 that counts
// for 25 is scaled down. A component with `scored: null` has not been held
// yet; those are what the goal ("you need 32 / 50 in End-Sem") is spread over.
//
// The same shape is stored on the device and in Convex (gradeBooks table).

// A guess at BIT Mesra's absolute scale; students can change it on the page.
export const DEFAULT_GRADE_SCALE = [
  { label: 'A', point: 10, min: 90 },
  { label: 'B', point: 9, min: 80 },
  { label: 'C', point: 8, min: 70 },
  { label: 'D', point: 7, min: 60 },
  { label: 'E', point: 6, min: 50 },
  { label: 'F', point: 0, min: 0 },
];

const FAIL_GRADE = { label: 'F', point: 0, min: 0 };

export const MAX_COMPONENTS = 12;
export const MAX_SCALE_STEPS = 12;
const MAX_SUBJECTS = 60;

export function defaultComponents(isLab) {
  if (isLab) {
    return [
      { name: 'Continuous Assessment', max: 60, weight: 60, scored: null },
      { name: 'End-Sem', max: 40, weight: 40, scored: null },
    ];
  }
  return [
    { name: 'Mid-Sem', max: 25, weight: 25, scored: null },
    { name: "Teacher's Assessment", max: 25, weight: 25, scored: null },
    { name: 'End-Sem', max: 50, weight: 50, scored: null },
  ];
}

export function defaultCredits(isLab) {
  return isLab ? 2 : 3;
}

const toNumber = (value) => {
  const parsed = typeof value === 'number' ? value : Number.parseFloat(String(value ?? '').replace(',', '.'));
  return Number.isFinite(parsed) ? parsed : null;
};

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

// Two decimals at most, so 0.1 + 0.2 never shows as 0.30000000000000004.
export const round2 = (value) => Math.round(value * 100) / 100;

export function formatMark(value) {
  if (value === null || value === undefined || !Number.isFinite(value)) return '--';
  return String(round2(value));
}

// What a student typed into a marks box: '' means not held yet.
export function parseMarkInput(text, max) {
  const trimmed = String(text ?? '').trim();
  if (!trimmed) return null;
  const parsed = toNumber(trimmed);
  if (parsed === null) return undefined; // not a number: keep the old value
  return round2(clamp(parsed, 0, max));
}

function normalizeComponent(component) {
  const name = String(component?.name ?? '').trim().slice(0, 40) || 'Component';
  const max = round2(clamp(toNumber(component?.max) ?? 0, 0, 1000)) || 1;
  const weightRaw = toNumber(component?.weight);
  const weight = round2(clamp(weightRaw === null ? max : weightRaw, 0, 100));
  const scoredRaw = component?.scored === null || component?.scored === undefined ? null : toNumber(component.scored);
  const scored = scoredRaw === null ? null : round2(clamp(scoredRaw, 0, max));
  return { name, max, weight, scored };
}

export function normalizeScale(scale) {
  if (!Array.isArray(scale) || scale.length === 0) return DEFAULT_GRADE_SCALE;
  const steps = scale
    .slice(0, MAX_SCALE_STEPS)
    .map((step) => ({
      label: String(step?.label ?? '').trim().slice(0, 4),
      point: round2(clamp(toNumber(step?.point) ?? 0, 0, 10)),
      min: round2(clamp(toNumber(step?.min) ?? 0, 0, 100)),
    }))
    .filter((step) => step.label);
  if (!steps.length) return DEFAULT_GRADE_SCALE;
  return steps.sort((a, b) => b.min - a.min);
}

function normalizeEntry(entry) {
  const code = String(entry?.code ?? '').trim().slice(0, 40);
  if (!code) return null;
  const components = Array.isArray(entry?.components)
    ? entry.components.slice(0, MAX_COMPONENTS).map(normalizeComponent)
    : [];
  return {
    code,
    credits: round2(clamp(toNumber(entry?.credits) ?? 0, 0, 30)),
    target: String(entry?.target ?? '').trim().slice(0, 4),
    components,
  };
}

const optionalNumber = (value, high) => {
  const parsed = value === null || value === undefined || value === '' ? null : toNumber(value);
  return parsed === null ? null : round2(clamp(parsed, 0, high));
};

// Anything read from storage or the server goes through here first, so the
// screen never has to guess at a shape.
export function normalizeGradeBook(input) {
  const book = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const seen = new Set();
  const subjects = (Array.isArray(book.subjects) ? book.subjects : [])
    .map(normalizeEntry)
    .filter((entry) => entry && !seen.has(entry.code) && seen.add(entry.code))
    .slice(0, MAX_SUBJECTS);
  return {
    subjects,
    scale: normalizeScale(book.scale),
    previousCgpa: optionalNumber(book.previousCgpa, 10),
    previousCredits: optionalNumber(book.previousCredits, 500),
  };
}

// The saved entry for a subject, or a fresh one built from its type.
export function entryFor(book, subject) {
  const saved = book.subjects.find((entry) => entry.code === subject.code);
  if (saved) return saved;
  return {
    code: subject.code,
    credits: defaultCredits(subject.isLab),
    target: '',
    components: defaultComponents(subject.isLab),
  };
}

export function withEntry(book, entry) {
  const others = book.subjects.filter((existing) => existing.code !== entry.code);
  return normalizeGradeBook({ ...book, subjects: [...others, entry] });
}

export function gradeFor(percent, scale) {
  const steps = normalizeScale(scale);
  return steps.find((step) => percent >= step.min - 1e-9) || steps[steps.length - 1] || FAIL_GRADE;
}

// Totals across a subject's components, in final marks (weights).
export function summarize(components) {
  let weight = 0;
  let secured = 0;
  let remaining = 0;
  let enteredWeight = 0;
  components.forEach((component) => {
    weight += component.weight;
    if (component.scored === null) {
      remaining += component.weight;
    } else {
      enteredWeight += component.weight;
      secured += component.max > 0 ? (component.scored / component.max) * component.weight : 0;
    }
  });
  return {
    weight,
    secured,
    remaining,
    enteredWeight,
    complete: weight > 0 && remaining === 0,
    // Percent of the marks held so far (the student's current pace).
    pacePercent: enteredWeight > 0 ? (secured / enteredWeight) * 100 : null,
    // Percent of the final total if everything left is scored in full.
    bestPercent: weight > 0 ? ((secured + remaining) / weight) * 100 : 0,
    currentPercent: weight > 0 ? (secured / weight) * 100 : 0,
  };
}

// What the components still to come need for `grade`, as the same share of
// each one (65% of every remaining component, say).
export function goalFor(components, grade) {
  const totals = summarize(components);
  if (totals.weight <= 0) return null;
  const needed = (grade.min / 100) * totals.weight - totals.secured;
  if (needed <= 1e-9) return { status: 'secured' };
  if (needed > totals.remaining + 1e-9) return { status: 'impossible' };
  const fraction = needed / totals.remaining;
  return {
    status: 'needed',
    fraction,
    parts: components
      .filter((component) => component.scored === null && component.weight > 0)
      .map((component) => ({ name: component.name, need: fraction * component.max, max: component.max })),
  };
}

// Lowest grade that still counts as a pass (any grade with points).
function lowestPass(scale) {
  const passing = normalizeScale(scale).filter((step) => step.point > 0);
  return passing[passing.length - 1] || null;
}

const findStep = (scale, label) => normalizeScale(scale).find((step) => step.label === label) || null;

// The grade a subject is planned at: the final grade once every component is
// in, otherwise the student's target (or the best still reachable when the
// target no longer is), otherwise the pace so far, otherwise the best case.
export function plannedGrade(entry, scale) {
  const totals = summarize(entry.components);
  const best = gradeFor(totals.bestPercent, scale);
  if (totals.complete) return { grade: gradeFor(totals.currentPercent, scale), source: 'final' };
  const target = findStep(scale, entry.target);
  if (target) {
    if (target.min <= totals.bestPercent + 1e-9) return { grade: target, source: 'target' };
    return { grade: best, source: 'best', missed: target };
  }
  if (totals.pacePercent !== null) return { grade: gradeFor(totals.pacePercent, scale), source: 'pace' };
  return { grade: best, source: 'best' };
}

export function presetTarget(entry, scale, preset) {
  const totals = summarize(entry.components);
  const best = gradeFor(totals.bestPercent, scale);
  if (preset === 'safe') {
    const pass = lowestPass(scale);
    return pass && pass.min <= totals.bestPercent + 1e-9 ? pass.label : best.label;
  }
  if (preset === 'realistic' && totals.pacePercent !== null) {
    return gradeFor(totals.pacePercent, scale).label;
  }
  return best.label;
}

export function calculateSgpa(rows) {
  let credits = 0;
  let points = 0;
  rows.forEach((row) => {
    if (row.credits > 0) {
      credits += row.credits;
      points += row.credits * row.point;
    }
  });
  return { credits, sgpa: credits > 0 ? points / credits : null };
}

export function projectCgpa(previousCgpa, previousCredits, sgpa, credits) {
  if (sgpa === null || previousCgpa === null || !previousCredits) return null;
  const total = previousCredits + credits;
  return total > 0 ? (previousCgpa * previousCredits + sgpa * credits) / total : null;
}
