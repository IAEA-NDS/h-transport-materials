// Reading points from the image of a figure, in the contribution wizard. Two
// places clicked on each axis, with their values, say how to read any pixel.
// What is read fills the fields of the issue form; the image goes nowhere.
import { parseNumber, type Draft } from './wizard.ts';

/** A place on the image, in pixels of the image */
export interface Pixel {
  x: number;
  y: number;
}
export const MARKS = ['x1', 'x2', 'y1', 'y2'] as const;
export type Mark = (typeof MARKS)[number];

/** What the labels of the y axis look like, and how the form names what is then read */
export const Y_LABELS = [
  { id: 'log', label: '10⁻⁹, 10⁻⁸, 10⁻⁷: a log axis', log: true, scale: 'the value', example: '1e-9' },
  { id: 'linear', label: '1, 2, 3: the value, evenly spaced', log: false, scale: 'the value', example: '2e-9' },
  { id: 'log10', label: '−9, −8, −7: log10 of the value', log: false, scale: 'log10(value)', example: '-9' },
  { id: 'ln', label: '−21, −20, −19: ln of the value', log: false, scale: 'ln(value)', example: '-21' }
] as const;
export type YLabels = (typeof Y_LABELS)[number]['id'];

/** The option of the form for error bars read on the y axis */
export const BAR_ENDS = 'where the bar ends (bottom then top)';

export interface FigurePoint {
  id: number;
  at: Pixel;
  /** the ends of its error bar, in the order they were clicked: none, one so far, or both */
  bar: Pixel[];
}
/** A figure being read. It lives as long as the page: only what is read from it is kept */
export interface Figure {
  /** the image: an object URL, or nothing yet */
  url: string;
  width: number;
  height: number;
  /** an option of the x_axis field of the form, or '' */
  xAxis: string;
  yLabels: YLabels | '';
  marks: { [mark in Mark]: Pixel | null };
  /** the values of the marks, as typed */
  values: { [mark in Mark]: string };
  points: FigurePoint[];
}
export const newFigure = (): Figure => ({
  url: '',
  width: 0,
  height: 0,
  xAxis: '',
  yLabels: '',
  marks: { x1: null, x2: null, y1: null, y2: null },
  values: { x1: '', x2: '', y1: '', y2: '' },
  points: []
});

/** A value as an axis prints it: a number, or a power of ten alone (10^-9, 10⁻⁹) */
export function axisValue(text: string): number | null {
  const typed = text.trim();
  return parseNumber(typed) ?? (/^10\D/.test(typed) ? parseNumber(`1x${typed}`) : null);
}

export interface Axes {
  /** the values at a pixel */
  read: (p: Pixel) => { x: number; y: number };
  /** how much they change over one pixel */
  step: (p: Pixel) => { x: number; y: number };
  /** the angle between the axes looks wrong */
  warning: string;
}

const minus = (a: Pixel, b: Pixel): Pixel => ({ x: a.x - b.x, y: a.y - b.y });
const cross = (a: Pixel, b: Pixel) => a.x * b.y - a.y * b.x;
const length = (a: Pixel) => Math.hypot(a.x, a.y);
/** Closer clicks (in pixels) would give the axis too roughly */
const TOO_CLOSE = 10;

/** How to read the figure, or what is missing or wrong. The two clicks on an
 * axis also give its direction, so a turned or slanted scan is read right. */
export function calibrate(figure: Figure): { axes: Axes; problem: null } | { axes: null; problem: string } {
  const no = (problem: string) => ({ axes: null, problem });
  if (!figure.xAxis) return no('Say what the x axis shows.');
  const labels = Y_LABELS.find((l) => l.id === figure.yLabels);
  if (!labels) return no('Say what the labels of the y axis look like.');
  const { x1, x2, y1, y2 } = figure.marks;
  if (!x1 || !x2) return no('Click two places on the x axis.');
  if (!y1 || !y2) return no('Click two places on the y axis.');
  const v = { x1: 0, x2: 0, y1: 0, y2: 0 };
  for (const mark of MARKS) {
    const value = axisValue(figure.values[mark]);
    if (value === null) return no(`Give the value at ${mark} as a number, like ${mark[0] === 'x' ? '1.5' : labels.example}.`);
    v[mark] = value;
  }
  if (v.x1 === v.x2) return no('The two values on the x axis must differ.');
  if (v.y1 === v.y2) return no('The two values on the y axis must differ.');
  if (labels.log && (v.y1 <= 0 || v.y2 <= 0)) return no('The values on a log axis must be above zero: give 1e-9, not -9.');
  const along = minus(x2, x1);
  const up = minus(y2, y1);
  if (length(along) < TOO_CLOSE) return no('The two places on the x axis are too close: click further apart.');
  if (length(up) < TOO_CLOSE) return no('The two places on the y axis are too close: click further apart.');
  const det = cross(along, up);
  const sine = Math.abs(det) / (length(along) * length(up));
  if (sine < 0.5) return no('The two axes are almost parallel: check that x1 and x2 are on the x axis, y1 and y2 on the y axis.');

  const ends = labels.log ? [Math.log10(v.y1), Math.log10(v.y2)] : [v.y1, v.y2];
  const [bottom, top] = ends as [number, number];
  const read = (p: Pixel) => {
    const y = bottom + (cross(along, minus(p, y1)) / det) * (top - bottom);
    return { x: v.x1 + (cross(minus(p, x1), up) / det) * (v.x2 - v.x1), y: labels.log ? 10 ** y : y };
  };
  const xStep = Math.abs(((v.x2 - v.x1) * length(up)) / det);
  const yStep = Math.abs(((top - bottom) * length(along)) / det);
  return {
    axes: {
      read,
      step: (p) => ({ x: xStep, y: labels.log ? read(p).y * (10 ** yStep - 1) : yStep }),
      warning:
        sine < Math.cos((10 * Math.PI) / 180) ? 'The two axes are not at a right angle: check the four places, unless the figure is slanted.' : ''
    },
    problem: null
  };
}

/** A value with the digits the image gives: a tenth of a pixel, no finer */
export function rounded(value: number, step: number): string {
  if (!value) return '0';
  const digits = Math.floor(Math.log10(Math.abs(value))) - Math.floor(Math.log10(step / 10)) + 1;
  return String(Number(value.toPrecision(Math.min(Math.max(digits, 1), 15))));
}

export interface ReadPoint {
  id: number;
  x: string;
  y: string;
  /** the bottom and the top of the error bar */
  bar: [string, string] | null;
  /** the point is not between the ends of its bar: the build would refuse it */
  outside: boolean;
}
/** The values of the points, in the order of x */
export function readPoints(figure: Figure, axes: Axes): ReadPoint[] {
  const y = (p: Pixel) => rounded(axes.read(p).y, axes.step(p).y);
  return figure.points
    .map((point) => ({ point, x: axes.read(point.at).x }))
    .sort((a, b) => a.x - b.x)
    .map(({ point, x }) => {
      const value = y(point.at);
      const bar = point.bar.length === 2 ? (point.bar.map(y).sort((a, b) => Number(a) - Number(b)) as [string, string]) : null;
      return {
        id: point.id,
        x: rounded(x, axes.step(point.at).x),
        y: value,
        bar,
        outside: bar !== null && (Number(bar[0]) > Number(value) || Number(bar[1]) < Number(value))
      };
    });
}

/** The fields of the form these points fill. Without error bars, the form's question about them is cleared */
export function toDraft(figure: Figure, points: ReadPoint[]): Draft {
  const bars = points.some((p) => p.bar);
  return {
    points: points.map((p) => [p.x, p.y, ...(bars ? (p.bar ?? ['-', '-']) : [])].join(', ')).join('\n'),
    x_axis: figure.xAxis,
    y_scale: Y_LABELS.find((l) => l.id === figure.yLabels)?.scale ?? '',
    error_bars: bars ? BAR_ENDS : ''
  };
}
