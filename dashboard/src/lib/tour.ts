// The guided tour of the explorer: what each step shows and says. The view of
// a step is complete (it does not build on the one before), so that going back
// needs no undoing.
import type { PropertyInfo } from './data/types.ts';
import { everything, type Filters } from './filters.ts';

const STORED = 'htm-tour';

/** The record the tour opens */
export const EXAMPLE = 'htm:W-D-H-frauenfelder1969';

export interface Step {
  /** the part of the page explained: the element with this data-tour */
  target:
    | 'filters'
    | 'plot'
    | 'tools'
    | 'table'
    | 'record'
    | 'python'
    | 'change'
    | 'heading'
    | 'database'
    | 'contribute'
    | 'site';
  title: string;
  text: string;
  /** a question of the help page that says more */
  help?: { id: string; label: string };
  side: 'top' | 'bottom' | 'left';
  /** at the end of what scrolls: on a small screen the card goes to the top */
  low?: true;
  /** what the step changes in the view of the example */
  view?: Partial<Filters>;
}

export const STEPS: Step[] = [
  {
    target: 'filters',
    title: 'Choose what to compare',
    text: 'Pick a property, isotopes and materials. The numbers count the records. This example shows the diffusivity of hydrogen (H) in tungsten; your own view comes back at the end.',
    side: 'bottom'
  },
  {
    target: 'plot',
    title: 'One curve per record',
    text: 'A record is what one paper gives for one property, isotope and material. Its curve covers the temperature range of the paper, and circles are measured points.',
    side: 'top'
  },
  {
    target: 'tools',
    title: 'See how much papers disagree',
    text: 'Spread, now on, shades how far the records are from each other at each temperature. Mean draws an average law: a summary, and not a recommended value.',
    help: { id: 'spread', label: 'How the spread is computed' },
    side: 'bottom',
    view: { spread: true }
  },
  {
    target: 'table',
    title: 'The same records as a table',
    text: 'Each row gives the law of a record in the units of the plot. Click a row, or a curve, to open the record.',
    side: 'top'
  },
  {
    target: 'record',
    title: 'Trace a value to its paper',
    text: 'An open record gives its source, the values as published, the same values in common units, and what HTM did in between, including its own choices.',
    help: { id: 'choices', label: "What HTM's choices are" },
    side: 'left',
    view: { record: EXAMPLE }
  },
  {
    target: 'python',
    title: 'Use a record in Python',
    text: 'Further down the record, copy the lines that load it: with the HTM package, with Python alone, or as parameters of FESTIM 2.',
    side: 'left',
    low: true,
    view: { record: EXAMPLE }
  },
  {
    target: 'change',
    title: 'Correct a record',
    text: 'If a value is wrong or a detail is missing, propose a change: the form opens filled in with the record. You can also add another record from the same paper.',
    help: { id: 'error', label: 'How to report an error' },
    side: 'left',
    low: true,
    view: { record: EXAMPLE }
  },
  {
    target: 'heading',
    title: 'Download or share a selection',
    text: 'Download the records shown as JSON or CSV. To share a view, copy the address of the page: it follows your choices.',
    side: 'top'
  },
  {
    target: 'database',
    title: 'Download the whole database',
    text: 'At the bottom of every page, get all the records in one JSON file, with the schema that describes it. The version is next to it, to cite with the data.',
    help: { id: 'download', label: 'All the ways to download' },
    side: 'top',
    low: true
  },
  {
    target: 'contribute',
    title: 'Add a missing paper',
    text: 'A form asks for the paper and its values as printed, and HTM does the conversions. A maintainer reviews each record. Submitting needs a GitHub account.',
    help: { id: 'add', label: 'How a record is added' },
    side: 'bottom'
  },
  {
    target: 'site',
    title: 'Go further',
    text: 'Statistics shows what the database holds and where data is missing. Help answers common questions, and the documentation covers the records and the Python package.',
    side: 'bottom'
  }
];

/** The view of a step; "main" is the choice of the reader, which the tour keeps */
export function tourView(step: Step, properties: PropertyInfo[], main: boolean): Filters {
  return { ...everything('diffusivity', properties), materials: ['tungsten'], isotopes: ['H'], main, ...step.view };
}

/** Takes the request for the tour (?tour=yes) out of an address */
export function readTour(search: string): { tour: boolean; search: string } {
  const query = new URLSearchParams(search);
  if (!query.has('tour')) return { tour: false, search };
  const tour = query.get('tour') === 'yes';
  query.delete('tour');
  return { tour, search: query.size ? `?${query}` : '' };
}

/** Whether to propose the tour: not to who follows a link to a view, nor to
 * who took the tour or closed the invitation */
export function invited(search: string, hash: string): boolean {
  if (search.length > 1 || hash.length > 1) return false;
  try {
    return localStorage.getItem(STORED) === null;
  } catch {
    return false; // it could not be closed for good
  }
}

export function dismiss() {
  try {
    localStorage.setItem(STORED, 'seen');
  } catch {
    // private browsing
  }
}
