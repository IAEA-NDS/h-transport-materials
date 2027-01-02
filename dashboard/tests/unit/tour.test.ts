import { readFileSync } from 'node:fs';
import { afterEach, expect, test, vi } from 'vitest';
import type { PropertyInfo } from '#lib/data/types.ts';
import { everything } from '#lib/filters.ts';
import { readHelp } from '#lib/help.ts';
import { dismiss, EXAMPLE, invited, readTour, STEPS, tourView } from '#lib/tour.ts';

const properties = [{ id: 'diffusivity', laws: [{ id: null }] }] as unknown as PropertyInfo[];

afterEach(() => vi.unstubAllGlobals());

test('the steps link to questions of the help page', () => {
  const ids = readHelp(readFileSync('src/lib/help.md', 'utf-8')).flatMap((g) => g.questions.map((q) => q.id));
  for (const { help } of STEPS) if (help) expect(ids).toContain(help.id);
  expect(JSON.stringify(STEPS)).not.toContain('—');
});

test('the view of a step is complete and changes only what the step says', () => {
  const example = { ...everything('diffusivity', properties), materials: ['tungsten'], isotopes: ['H'], main: true };
  for (const step of STEPS) expect(tourView(step, properties, true)).toEqual({ ...example, ...step.view });
  // the parts of the record panel need a record that is open
  for (const s of STEPS) expect(s.view?.record === EXAMPLE, s.target).toBe(['record', 'python', 'change'].includes(s.target));
});

test('the request for the tour is taken out of the address', () => {
  expect(readTour('?tour=yes')).toEqual({ tour: true, search: '' });
  expect(readTour('?property=solubility&tour=yes')).toEqual({ tour: true, search: '?property=solubility' });
  expect(readTour('?tour=no')).toEqual({ tour: false, search: '' });
  expect(readTour('?material=a,b')).toEqual({ tour: false, search: '?material=a,b' });
});

test('the invitation is for those who come without a link and have not closed it', () => {
  const stored = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => stored.get(k) ?? null,
    setItem: (k: string, v: string) => stored.set(k, v)
  });
  expect(invited('', '')).toBe(true);
  expect(invited('?property=solubility', '')).toBe(false);
  expect(invited('', `#${EXAMPLE}`)).toBe(false);
  dismiss();
  expect(invited('', '')).toBe(false);
});

test('without storage there is no invitation, since it could not be closed', () => {
  vi.stubGlobal('localStorage', undefined);
  expect(invited('', '')).toBe(false);
  expect(dismiss).not.toThrow();
});
