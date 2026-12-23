<script lang="ts">
  // Reads points from the image of a figure: the axes first, then the points.
  // The image stays in the browser. The figure being read belongs to the page,
  // so that closing this dialog loses nothing.
  import { tick } from 'svelte';
  import { Dialog } from 'bits-ui';
  import ImageUp from '@lucide/svelte/icons/image-up';
  import Plus from '@lucide/svelte/icons/plus';
  import Trash from '@lucide/svelte/icons/trash-2';
  import { calibrate, MARKS, newFigure, readPoints, toDraft, Y_LABELS, type Figure, type Mark, type Pixel } from '#lib/digitize.ts';
  import type { Draft } from '#lib/wizard.ts';

  interface Props {
    figure: Figure;
    /** the options of the x_axis field of the form */
    xAxes: string[];
    /** rows already in the points box, which these would replace */
    rows: number;
    onuse: (fields: Draft) => void;
  }
  let { figure = $bindable(), xAxes, rows, onuse }: Props = $props();

  let open = $state(false);
  let stage = $state<'axes' | 'points'>('axes');
  let problem = $state('');
  /** what the next click on the figure places: a mark of an axis, a point, or an end of the bar of the selected point */
  let placing = $state<Mark | 'point' | 'bar' | null>('x1');
  /** what the arrow keys move: 'x1', 'point:3', or 'point:3:0' for an end of its bar */
  let selected = $state('');
  let dragging = $state(false);
  let pointer = $state<Pixel | null>(null);

  let shownWidth = $state(0);
  let image = $state<HTMLImageElement>();
  let surface = $state<SVGSVGElement>();
  let lens = $state<HTMLCanvasElement>();
  /** pixels of the image in one pixel of the screen */
  const scale = $derived(shownWidth ? figure.width / shownWidth : 1);

  const calibration = $derived(calibrate(figure));
  const read = $derived(calibration.axes ? readPoints(figure, calibration.axes) : []);
  const labels = $derived(Y_LABELS.find((l) => l.id === figure.yLabels));
  const point = $derived(figure.points.find((p) => p.id === Number(selected.split(':')[1])));
  const unfinished = $derived(figure.points.some((p) => p.bar.length === 1));
  const outside = $derived(read.filter((p) => p.outside).length);
  const missing = $derived(MARKS.find((m) => !figure.marks[m]) ?? null);

  // ---- the image ----
  async function load(file: File | null | undefined) {
    if (!file) return;
    problem = '';
    const url = URL.createObjectURL(file);
    const loaded = new Image();
    loaded.src = url;
    try {
      await loaded.decode();
      if (!loaded.naturalWidth || !loaded.naturalHeight) throw new Error('no size');
    } catch {
      URL.revokeObjectURL(url);
      problem = 'This file could not be read as an image. Take a screenshot of the figure and paste it.';
      return;
    }
    if (figure.url) URL.revokeObjectURL(figure.url);
    figure = { ...newFigure(), url, width: loaded.naturalWidth, height: loaded.naturalHeight };
    stage = 'axes';
    placing = 'x1';
    selected = '';
    pointer = null;
    await tick();
    surface?.focus();
  }
  function paste(e: ClipboardEvent) {
    // a figure already there is only replaced on purpose, with its button
    if (!open || figure.url) return;
    const file = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith('image/'));
    if (!file) return;
    e.preventDefault();
    load(file);
  }
  function another() {
    URL.revokeObjectURL(figure.url);
    figure = newFigure();
  }

  // ---- moving between the axes and the points ----
  function show(next: 'axes' | 'points') {
    stage = next;
    selected = '';
    placing = next === 'points' ? 'point' : missing;
  }
  function start() {
    problem = '';
    show(calibration.axes ? 'points' : 'axes');
  }

  // ---- placing and moving ----
  const inside = (p: Pixel): Pixel => ({ x: Math.min(Math.max(p.x, 0), figure.width), y: Math.min(Math.max(p.y, 0), figure.height) });
  function under(e: PointerEvent): Pixel {
    const box = surface!.getBoundingClientRect();
    return inside({ x: ((e.clientX - box.left) / box.width) * figure.width, y: ((e.clientY - box.top) / box.height) * figure.height });
  }
  function placeOf(key: string): Pixel | null {
    const [kind, id, end] = key.split(':');
    if (kind !== 'point') return figure.marks[kind as Mark] ?? null;
    const p = figure.points.find((q) => q.id === Number(id));
    return (end === undefined ? p?.at : p?.bar[Number(end)]) ?? null;
  }
  function move(key: string, to: Pixel) {
    const [kind, id, end] = key.split(':');
    if (kind !== 'point') figure.marks[kind as Mark] = to;
    else {
      const p = figure.points.find((q) => q.id === Number(id));
      if (p && end === undefined) p.at = to;
      else if (p) p.bar[Number(end)] = to;
    }
    pointer = to;
  }
  function place(at: Pixel) {
    if (placing === 'point') addPoint(at);
    else if (placing === 'bar' && point) {
      point.bar.push(at);
      selected = `point:${point.id}:${point.bar.length - 1}`;
      if (point.bar.length === 2) placing = 'point';
    } else if (placing && placing !== 'bar') {
      figure.marks[placing] = at;
      selected = placing;
      placing = MARKS.find((m) => !figure.marks[m]) ?? null;
    }
  }
  function addPoint(at: Pixel) {
    const id = Math.max(0, ...figure.points.map((p) => p.id)) + 1;
    figure.points.push({ id, at, bar: [] });
    selected = `point:${id}`;
    pointer = at;
  }
  function removePoint(id: number) {
    figure.points = figure.points.filter((p) => p.id !== id);
    selected = '';
    placing = 'point';
    surface?.focus();
  }
  function bar() {
    if (!point) return;
    const had = point.bar.length > 0;
    point.bar = [];
    selected = `point:${point.id}`;
    placing = had ? 'point' : 'bar';
    surface?.focus();
  }

  /** The mark under the pointer: of two at the same place, the selected one */
  function markUnder(e: PointerEvent, at: Pixel): string | null {
    const now = placeOf(selected);
    if (now && Math.hypot(now.x - at.x, now.y - at.y) < 7 * scale) return selected;
    return (e.target as Element).closest('[data-key]')?.getAttribute('data-key') ?? null;
  }
  function down(e: PointerEvent) {
    if (e.button !== 0 || dragging) return;
    e.preventDefault();
    surface!.focus();
    const at = under(e);
    // x1 and y1 are often both at the origin, and the ends of a bar close to the
    // symbol: while one of them is being placed, nothing is picked up
    const free = placing === null || placing === 'point';
    const grabbed = free ? markUnder(e, at) : null;
    if (grabbed) selected = grabbed;
    else if (placing) place(at);
    else return;
    pointer = placeOf(selected);
    dragging = true;
    surface!.setPointerCapture(e.pointerId);
    from = { at, start: placeOf(selected)! };
  }
  /** where a drag began: the mark moves by as much as the pointer, without jumping to it */
  let from: { at: Pixel; start: Pixel } | null = null;
  function drag(e: PointerEvent) {
    const at = under(e);
    if (dragging && from) move(selected, inside({ x: from.start.x + at.x - from.at.x, y: from.start.y + at.y - from.at.y }));
    else pointer = at;
  }
  function up() {
    dragging = false;
    from = null;
  }
  const ARROWS: { [key: string]: [number, number] } = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  function key(e: KeyboardEvent) {
    const arrow = ARROWS[e.key];
    const at = placeOf(selected);
    if (arrow && at) {
      e.preventDefault();
      const by = e.shiftKey ? 10 : 1;
      move(selected, inside({ x: at.x + arrow[0] * by, y: at.y + arrow[1] * by }));
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && point) {
      e.preventDefault();
      if (selected.split(':').length === 3) bar();
      else removePoint(point.id);
    }
  }
  /** Typing the value of a mark selects it: the magnifier shows where it is */
  function lookAt(mark: Mark) {
    if (!figure.marks[mark]) return;
    selected = mark;
    pointer = placeOf(mark);
  }
  /** Placing without a mouse: in the middle of the figure, then the arrow keys */
  function middle() {
    place({ x: figure.width / 2, y: figure.height / 2 });
    pointer = placeOf(selected);
    surface?.focus();
  }

  // ---- the magnifier: four times what the screen shows ----
  const LENS = 180;
  $effect(() => {
    const context = lens?.getContext('2d');
    if (!context || !image) return;
    context.clearRect(0, 0, LENS, LENS);
    if (!pointer) return;
    const side = (LENS / 4) * scale;
    context.imageSmoothingEnabled = false;
    context.drawImage(image, pointer.x - side / 2, pointer.y - side / 2, side, side, 0, 0, LENS, LENS);
    for (const [width, colour] of [[3, 'white'], [1, '#c2185b']] as const) {
      context.lineWidth = width;
      context.strokeStyle = colour;
      context.beginPath();
      context.moveTo(LENS / 2, 0);
      context.lineTo(LENS / 2, LENS);
      context.moveTo(0, LENS / 2);
      context.lineTo(LENS, LENS / 2);
      context.stroke();
    }
  });
  const here = $derived.by(() => {
    if (!pointer || !calibration.axes) return '';
    const p = readPoints({ ...figure, points: [{ id: 0, at: pointer, bar: [] }] }, calibration.axes)[0]!;
    return `x ${p.x}, y ${p.y}`;
  });

  const asks = $derived.by(() => {
    if (placing === 'bar') return point?.bar.length ? 'Click the other end of its error bar.' : 'Click one end of the error bar of this point.';
    if (placing === 'point') return 'Click the centre of each symbol. Drag a point, or use the arrow keys, to correct it.';
    if (placing) return `Click ${placing[1] === '1' ? 'a first' : 'a second'} place on the ${placing[0]} axis, at a labelled tick.`;
    return 'Drag a mark, or use the arrow keys, to correct it.';
  });

  function use() {
    onuse(toDraft(figure, read));
    open = false;
  }
</script>

<svelte:window onpaste={paste} />

<Dialog.Root bind:open onOpenChange={(o) => o && start()}>
  <Dialog.Trigger class="button"><ImageUp />Read them from a figure</Dialog.Trigger>
  <Dialog.Portal>
    <Dialog.Overlay class="dialog-overlay" />
    <Dialog.Content class="dialog wide" onInteractOutside={(e) => e.preventDefault()}>
      <Dialog.Title class="dialog-title">Read points from a figure</Dialog.Title>
      <Dialog.Description class="quiet">
        The figure stays in this tab: it is not sent, and reloading the page loses it.
      </Dialog.Description>

      {#if !figure.url}
        <!-- svelte-ignore a11y_no_static_element_interactions (dropping is a shortcut: the file field does the same) -->
        <div
          class="drop"
          ondragover={(e) => e.preventDefault()}
          ondrop={(e) => {
            e.preventDefault();
            load(e.dataTransfer?.files[0]);
          }}
        >
          <p><b>Paste a screenshot of the figure</b> (Ctrl+V, or ⌘V), or drop an image here.</p>
          <label>or choose an image <input type="file" accept="image/*" onchange={(e) => load(e.currentTarget.files?.[0])} /></label>
          <p class="quiet">Take it as large as you can, with both axes and their labels.</p>
        </div>
      {:else}
        <div class="work">
          <div class="left">
            <p class="asks" aria-live="polite">{asks}</p>
            <div class="scroll">
              <div class="figure" style:max-width="calc((100vh - 260px) * {figure.width / figure.height})" bind:clientWidth={shownWidth}>
                <img bind:this={image} src={figure.url} alt="" draggable="false" />
                <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions (an application: it has its own keys) -->
                <svg
                  bind:this={surface}
                  viewBox="0 0 {figure.width} {figure.height}"
                  role="application"
                  aria-label="The figure. Arrow keys move the selected mark, Delete removes a point."
                  tabindex="0"
                  class:placing
                  onpointerdown={down}
                  onpointermove={drag}
                  onpointerup={up}
                  onpointercancel={up}
                  onkeydown={key}
                >
                  {#snippet cross(at: Pixel, id: string, name: string)}
                    {@const r = 7 * scale}
                    <g data-key={id} class:selected={selected === id} transform="translate({at.x} {at.y})">
                      <circle class="grab" r={9 * scale} />
                      {#each ['halo', 'line'] as part (part)}
                        <path class={part} d="M{-r} 0H{r}M0 {-r}V{r}" />
                      {/each}
                      {#if name}<text x={9 * scale} y={-6 * scale} font-size={14 * scale} stroke-width={4 * scale}>{name}</text>{/if}
                    </g>
                  {/snippet}
                  {#if stage === 'axes'}
                    {#each MARKS as m (m)}
                      {@const at = figure.marks[m]}
                      {#if at}{@render cross(at, m, m)}{/if}
                    {/each}
                  {:else}
                    {#each figure.points as p (p.id)}
                      {#if p.bar.length === 2}
                        <path class="line" d="M{p.bar[0]!.x} {p.bar[0]!.y}L{p.bar[1]!.x} {p.bar[1]!.y}" />
                      {/if}
                      {#each p.bar as end, k (k)}
                        {@const w = 6 * scale}
                        <g data-key="point:{p.id}:{k}" class="end" class:selected={selected === `point:${p.id}:${k}`} transform="translate({end.x} {end.y})">
                          <rect class="grab" x={-w} y={-w / 2} width={2 * w} height={w} />
                          {#each ['halo', 'line'] as part (part)}<path class={part} d="M{-w} 0H{w}" />{/each}
                        </g>
                      {/each}
                      <g data-key="point:{p.id}" class="point" class:selected={selected === `point:${p.id}`} transform="translate({p.at.x} {p.at.y})">
                        <circle class="grab" r={7 * scale} />
                        {#each ['halo', 'line'] as part (part)}<circle class={part} r={6 * scale} />{/each}
                        <circle class="dot" r={1.2 * scale} />
                      </g>
                    {/each}
                  {/if}
                </svg>
              </div>
            </div>
          </div>

          <div class="side">
            <div class="lens">
              <canvas bind:this={lens} width={LENS} height={LENS} aria-hidden="true"></canvas>
              <p class="quiet">{here || 'Magnifier'}</p>
            </div>

            {#if stage === 'axes'}
              <h3>The axes</h3>
              <label class="field">
                <span>What the x axis shows</span>
                <select bind:value={figure.xAxis}>
                  <option value="" disabled>Choose</option>
                  {#each xAxes as o (o)}<option value={o}>{o}</option>{/each}
                </select>
              </label>
              <label class="field">
                <span>What the labels of the y axis look like</span>
                <select bind:value={figure.yLabels}>
                  <option value="" disabled>Choose</option>
                  {#each Y_LABELS as l (l.id)}<option value={l.id}>{l.label}</option>{/each}
                </select>
              </label>
              <div class="marks">
                {#each MARKS as m (m)}
                  <label>
                    <span>Value at {m}</span>
                    <input type="text" bind:value={figure.values[m]} onfocus={() => lookAt(m)} placeholder={m[0] === 'x' ? '' : (labels?.example ?? '')} autocomplete="off" />
                  </label>
                {/each}
              </div>
              <p class="quiet">
                Click on the axis lines, far apart. If the axis has a factor (×10⁻⁹), include it in the values.
              </p>
              {#if placing}<button type="button" class="link" onclick={middle}>Place {placing} with the keyboard</button>{/if}
              <p class="says" class:caution={calibration.axes?.warning} aria-live="polite">{calibration.problem ?? calibration.axes?.warning}</p>
              <div class="row">
                <button type="button" class="button primary" disabled={!calibration.axes} onclick={() => show('points')}>Next: the points</button>
                <button type="button" class="link" onclick={another}>Another figure</button>
              </div>
            {:else}
              <h3>The points</h3>
              <div class="row">
                <button type="button" class="button" onclick={() => { placing = 'point'; middle(); }}><Plus />Add a point</button>
                <button type="button" class="button" disabled={!point} onclick={bar}>{point?.bar.length ? 'Remove its error bar' : 'Add its error bar'}</button>
              </div>
              {#if placing === 'bar'}<button type="button" class="link" onclick={middle}>Place this end with the keyboard</button>{/if}
              {#if read.length}
                <div class="list">
                  <table>
                    <thead><tr><th scope="col">x</th><th scope="col">y</th><th scope="col">bar</th><th></th></tr></thead>
                    <tbody>
                      {#each read as p (p.id)}
                        <tr class:current={point?.id === p.id} class:outside={p.outside}>
                          <td>
                            <button type="button" class="link" aria-label="Select the point at {p.x}, {p.y}" onclick={() => { selected = `point:${p.id}`; placing = 'point'; pointer = placeOf(selected); surface?.focus(); }}>{p.x}</button>
                          </td>
                          <td>{p.y}</td>
                          <td>{p.bar ? p.bar.join(' to ') : ''}</td>
                          <td><button type="button" class="link" aria-label="Remove the point at {p.x}, {p.y}" onclick={() => removePoint(p.id)}><Trash size={15} /></button></td>
                        </tr>
                      {/each}
                    </tbody>
                  </table>
                </div>
              {/if}
              <p class="says caution" aria-live="polite">
                {#if outside}{outside === 1 ? 'A point is' : `${outside} points are`} outside the error bar: move the point or an end of the bar.{/if}
              </p>
              {#if rows}<p class="quiet">Using these points replaces the {rows} {rows === 1 ? 'row' : 'rows'} already in the box.</p>{/if}
              <div class="row">
                <button type="button" class="button primary" disabled={!read.length || unfinished || outside > 0} onclick={use}>
                  Use {read.length === 1 ? 'this point' : read.length ? `these ${read.length} points` : 'these points'}
                </button>
                <button type="button" class="link" onclick={() => show('axes')}>Back to the axes</button>
              </div>
            {/if}
          </div>
        </div>
      {/if}
      {#if problem}<p class="caution" role="alert">{problem}</p>{/if}
      <Dialog.Close class="button close">Close</Dialog.Close>
    </Dialog.Content>
  </Dialog.Portal>
</Dialog.Root>

<style>
  :global(.dialog.wide) {
    width: min(1280px, 100vw - 32px);
  }
  :global(.dialog .close) {
    justify-self: end;
  }
  .drop {
    display: grid;
    gap: 14px;
    justify-items: center;
    padding: 48px 20px;
    border: 2px dashed var(--rule);
    border-radius: 6px;
    text-align: center;
  }
  .work {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 300px;
    gap: 20px;
  }
  @media (max-width: 760px) {
    .work {
      grid-template-columns: minmax(0, 1fr);
    }
  }
  .asks {
    margin-bottom: 8px;
    font-weight: 600;
  }
  .figure {
    position: relative;
    min-width: 260px;
    background: white;
    line-height: 0;
  }
  .figure img {
    width: 100%;
  }
  .figure svg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    overflow: visible;
    touch-action: none;
  }
  .figure svg.placing {
    cursor: crosshair;
  }
  /* on the paper's own figure, light in both themes: fixed colours, with a white edge */
  .grab {
    fill: transparent;
    cursor: move;
  }
  .placing .grab {
    cursor: pointer;
  }
  .halo,
  .line {
    fill: none;
    pointer-events: none;
    vector-effect: non-scaling-stroke;
  }
  .halo {
    stroke: white;
    stroke-width: 4px;
  }
  .line {
    stroke: #c2185b;
    stroke-width: 1.5px;
  }
  .selected .line {
    stroke: #1757ac;
    stroke-width: 2.5px;
  }
  .dot {
    fill: #c2185b;
    pointer-events: none;
  }
  .figure text {
    fill: #c2185b;
    stroke: white;
    paint-order: stroke;
    font-weight: 700;
    pointer-events: none;
  }
  .side {
    display: grid;
    align-content: start;
    gap: 10px;
    font-size: 15px;
  }
  h3 {
    font-size: 17px;
    font-weight: 600;
  }
  .lens canvas {
    display: block;
    border: 1px solid var(--rule);
    border-radius: 4px;
    background: white;
  }
  .lens p {
    font-variant-numeric: tabular-nums;
  }
  .field,
  .marks label {
    display: grid;
    gap: 4px;
  }
  .marks {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px 12px;
  }
  input[type='text'],
  select {
    width: 100%;
    min-height: 34px;
    padding: 4px 8px;
    border: 1px solid var(--rule);
    border-radius: 4px;
    background: var(--page);
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 14px;
  }
  .side > .link {
    justify-self: start;
  }
  .list {
    max-height: 230px;
    overflow-y: auto;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 14px;
    font-variant-numeric: tabular-nums;
  }
  th,
  td {
    padding: 3px 6px 3px 0;
    border-bottom: 1px solid var(--rule-2);
    text-align: left;
  }
  .current {
    background: var(--accent-wash);
  }
  .outside td,
  .caution {
    color: var(--caution);
  }
  .says:empty {
    display: none;
  }
  .primary {
    border-color: var(--accent);
    background: var(--accent);
    color: var(--page);
    font-weight: 600;
  }
  .button:disabled {
    opacity: 0.5;
    cursor: default;
  }
</style>
