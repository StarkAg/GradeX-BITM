import { describe, expect, it } from 'vitest';
import {
  DEFAULT_GRADE_SCALE,
  calculateSgpa,
  defaultComponents,
  entryFor,
  goalFor,
  gradeFor,
  normalizeGradeBook,
  parseMarkInput,
  plannedGrade,
  presetTarget,
  projectCgpa,
  summarize,
  withEntry,
} from '../src/utils/gradeHelpers';

const scale = DEFAULT_GRADE_SCALE;
const grade = (label) => scale.find((step) => step.label === label);
const theory = (mid, ta, end) => {
  const [m, t, e] = defaultComponents(false);
  return [{ ...m, scored: mid }, { ...t, scored: ta }, { ...e, scored: end }];
};

describe('gradeFor', () => {
  it('uses the cut-off as the lower bound', () => {
    expect(gradeFor(90, scale).label).toBe('A');
    expect(gradeFor(89.99, scale).label).toBe('B');
    expect(gradeFor(49, scale).label).toBe('F');
  });
});

describe('summarize', () => {
  it('scales a component by its weight', () => {
    const totals = summarize([
      { name: 'Quiz', max: 30, weight: 25, scored: 15 },
      { name: 'End-Sem', max: 100, weight: 75, scored: null },
    ]);
    expect(totals.secured).toBeCloseTo(12.5);
    expect(totals.remaining).toBe(75);
    expect(totals.pacePercent).toBeCloseTo(50);
    expect(totals.bestPercent).toBeCloseTo(87.5);
  });
});

describe('goalFor', () => {
  it('spreads what is still needed over the components to come', () => {
    // 20 + 20 = 40 of 50 secured; a C (70) needs 30 more of the End-Sem's 50.
    const goal = goalFor(theory(20, 20, null), grade('C'));
    expect(goal.status).toBe('needed');
    expect(goal.parts).toEqual([{ name: 'End-Sem', need: 30, max: 50 }]);
  });

  it('says when a grade is already secured or out of reach', () => {
    expect(goalFor(theory(25, 25, null), grade('E')).status).toBe('secured');
    expect(goalFor(theory(5, 5, null), grade('A')).status).toBe('impossible');
  });
});

describe('plannedGrade', () => {
  it('is the final grade once every component is in', () => {
    const planned = plannedGrade({ code: 'X', credits: 3, target: 'A', components: theory(20, 20, 30) }, scale);
    expect(planned).toMatchObject({ source: 'final', grade: { label: 'C' } });
  });

  it('falls back to the best reachable grade when the target is out of reach', () => {
    const planned = plannedGrade({ code: 'X', credits: 3, target: 'A', components: theory(5, 5, null) }, scale);
    expect(planned.source).toBe('best');
    expect(planned.grade.label).toBe('D'); // 10 + 50 = 60
    expect(planned.missed.label).toBe('A');
  });

  it('follows the pace so far when no target is set', () => {
    const planned = plannedGrade({ code: 'X', credits: 3, target: '', components: theory(20, 20, null) }, scale);
    expect(planned).toMatchObject({ source: 'pace', grade: { label: 'B' } });
  });
});

describe('presetTarget', () => {
  it('picks the lowest pass for safe and the best reachable for best', () => {
    const entry = { code: 'X', credits: 3, target: '', components: theory(5, 5, null) };
    expect(presetTarget(entry, scale, 'safe')).toBe('E');
    expect(presetTarget(entry, scale, 'best')).toBe('D');
  });
});

describe('SGPA and CGPA', () => {
  it('weights grades by credits and skips zero-credit subjects', () => {
    const { sgpa, credits } = calculateSgpa([
      { credits: 3, point: 10 },
      { credits: 1, point: 6 },
      { credits: 0, point: 0 },
    ]);
    expect(credits).toBe(4);
    expect(sgpa).toBeCloseTo(9);
  });

  it('projects the CGPA from earlier semesters', () => {
    expect(projectCgpa(8, 20, 9, 20)).toBeCloseTo(8.5);
    expect(projectCgpa(null, 20, 9, 20)).toBeNull();
  });
});

describe('the stored book', () => {
  it('survives junk from storage', () => {
    const book = normalizeGradeBook({ subjects: 'nope', scale: [], previousCgpa: 'x' });
    expect(book).toEqual({ subjects: [], scale: DEFAULT_GRADE_SCALE, previousCgpa: null, previousCredits: null });
  });

  it('clamps marks to the component maximum', () => {
    const book = normalizeGradeBook({
      subjects: [{ code: 'QTM', credits: 3, components: [{ name: 'Mid', max: 25, weight: 25, scored: 40 }] }],
    });
    expect(book.subjects[0].components[0].scored).toBe(25);
  });

  it('gives a subject with nothing saved the default layout for its type', () => {
    const book = normalizeGradeBook(null);
    expect(entryFor(book, { code: 'CA', isLab: true }).components.map((c) => c.name)).toEqual(['Continuous Assessment', 'End-Sem']);
    const saved = withEntry(book, { code: 'CA', credits: 4, target: 'B', components: [] });
    expect(entryFor(saved, { code: 'CA', isLab: true }).credits).toBe(4);
  });

  it('reads an empty box as not held yet', () => {
    expect(parseMarkInput('', 25)).toBeNull();
    expect(parseMarkInput('19,5', 25)).toBe(19.5);
    expect(parseMarkInput('abc', 25)).toBeUndefined();
  });
});
