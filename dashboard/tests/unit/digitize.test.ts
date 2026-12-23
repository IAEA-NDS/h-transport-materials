import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import type { ContributeData } from '#lib/data/types.ts';
import { axisValue, BAR_ENDS, calibrate, newFigure, readPoints, rounded, toDraft, Y_LABELS, type Figure, type Pixel } from '#lib/digitize.ts';

const form = JSON.parse(readFileSync(`${process.env.HTM_SITE ?? '../_site'}/data/contribute.json`, 'utf-8')) as ContributeData;

/** A figure whose axes cross at (100, 500): x from 1 to 2 over 600 pixels, y from 1e-10 to 1e-6 over 400 */
const upright = (px: number, py: number): Pixel => ({ x: 100 + px, y: 500 - py });
function figure(place = upright): Figure {
  return {
    ...newFigure(),
    xAxis: '1000/T (1/K)',
    yLabels: 'log',
    marks: { x1: place(0, 0), x2: place(600, 0), y1: place(0, 0), y2: place(0, 400) },
    values: { x1: '1', x2: '2', y1: '10^-10', y2: '1e-6' }
  };
}
const axesOf = (f: Figure) => {
  const c = calibrate(f);
  if (!c.axes) throw new Error(c.problem);
  return c.axes;
};

describe('the axes', () => {
  test('a log axis', () => {
    const { x, y } = axesOf(figure()).read(upright(300, 100));
    expect(x).toBeCloseTo(1.5, 10);
    expect(y / 1e-9).toBeCloseTo(1, 10);
  });

  test('a linear axis, clicked from the top down', () => {
    const f = figure();
    f.yLabels = 'log10';
    f.marks = { ...f.marks, y1: upright(0, 400), y2: upright(0, 0) };
    f.values = { ...f.values, y1: '−6', y2: '-10' };
    expect(axesOf(f).read(upright(0, 100)).y).toBeCloseTo(-9, 10);
  });

  test('a turned scan, and a slanted one', () => {
    const angle = (4 * Math.PI) / 180;
    const turned = (px: number, py: number) => {
      const p = upright(px, py);
      return { x: p.x * Math.cos(angle) - p.y * Math.sin(angle), y: p.x * Math.sin(angle) + p.y * Math.cos(angle) };
    };
    const slanted = (px: number, py: number) => ({ x: 100 + px + 0.3 * py, y: 500 - py });
    for (const place of [turned, slanted]) {
      const axes = axesOf(figure(place));
      const { x, y } = axes.read(place(450, 300));
      expect(x).toBeCloseTo(1.75, 10);
      expect(y / 1e-7).toBeCloseTo(1, 10);
      expect(Boolean(axes.warning)).toBe(place === slanted);
    }
  });

  test('what is missing or wrong is said', () => {
    const wrong = (change: (f: Figure) => void) => {
      const f = figure();
      change(f);
      return calibrate(f).problem;
    };
    expect(wrong(() => {})).toBeNull();
    expect(wrong((f) => (f.xAxis = ''))).toMatch(/what the x axis shows/);
    expect(wrong((f) => (f.yLabels = ''))).toMatch(/labels of the y axis/);
    expect(wrong((f) => (f.marks.x2 = null))).toMatch(/two places on the x axis/);
    expect(wrong((f) => (f.marks.y1 = null))).toMatch(/two places on the y axis/);
    expect(wrong((f) => (f.values.y1 = 'abc'))).toMatch(/value at y1/);
    expect(wrong((f) => (f.values.x2 = '1.0'))).toMatch(/x axis must differ/);
    expect(wrong((f) => (f.values.y1 = '-10'))).toMatch(/above zero/);
    expect(wrong((f) => (f.marks.x2 = upright(3, 0)))).toMatch(/too close/);
    expect(wrong((f) => (f.marks.y2 = upright(400, 10)))).toMatch(/almost parallel/);
  });
});

test('the values of an axis, as printed', () => {
  for (const typed of ['1e-9', '10^-9', '10⁻⁹', '10−9', '1 × 10⁻⁹']) expect(axisValue(typed)).toBe(1e-9);
  expect(axisValue('10')).toBe(10);
  expect(axisValue('10.5')).toBe(10.5);
  expect(axisValue('1000')).toBe(1000);
  expect(axisValue('')).toBeNull();
});

test('no more digits than the image gives', () => {
  expect(rounded(1.2345678, 0.0017)).toBe('1.2346');
  expect(rounded(9.7234567e-10, 2e-11)).toBe('9.72e-10');
  expect(rounded(873.4567, 2)).toBe('873.5');
  expect(rounded(0, 1)).toBe('0');
  // rounding moves nothing by more than a tenth of a pixel
  for (const v of [3.14159e-12, 0.0271828, -21.7182, 1234.5678]) {
    const step = Math.abs(v) / 77;
    expect(Math.abs(Number(rounded(v, step)) - v)).toBeLessThanOrEqual(step / 10);
  }
});

describe('the fields of the form', () => {
  test('points in the order of x, without error bars', () => {
    const f = figure();
    f.points = [
      { id: 1, at: upright(300, 100), bar: [] },
      { id: 2, at: upright(60, 200), bar: [] }
    ];
    expect(toDraft(f, readPoints(f, axesOf(f)))).toEqual({ points: '1.1, 1e-8\n1.5, 1e-9', x_axis: '1000/T (1/K)', y_scale: 'the value', error_bars: '' });
  });

  test('an error bar is written bottom then top, and a dash where there is none', () => {
    const f = figure();
    f.points = [
      { id: 1, at: upright(300, 100), bar: [upright(300, 200), upright(300, 0)] },
      { id: 2, at: upright(60, 200), bar: [] }
    ];
    const fields = toDraft(f, readPoints(f, axesOf(f)));
    expect(fields.points).toBe('1.1, 1e-8, -, -\n1.5, 1e-9, 1e-10, 1e-8');
    expect(fields.error_bars).toBe(BAR_ENDS);
  });

  test('a point outside its error bar is found', () => {
    const f = figure();
    f.points = [{ id: 1, at: upright(300, 100), bar: [upright(300, 200), upright(300, 150)] }];
    expect(readPoints(f, axesOf(f))[0]!.outside).toBe(true);
  });

  test('what is chosen are options of the form', () => {
    expect(form.fields.error_bars?.options).toContain(BAR_ENDS);
    for (const l of Y_LABELS) expect(form.fields.y_scale?.options).toContain(l.scale);
    expect(form.fields.x_axis?.options).toContain('1000/T (1/K)');
  });
});
