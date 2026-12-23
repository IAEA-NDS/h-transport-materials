<script lang="ts">
  // The guided tour: outlines a part of the page and explains it in a card.
  // The page cannot be clicked meanwhile, since its view is only an example.
  import { onMount, tick } from 'svelte';
  import { Popover } from 'bits-ui';
  import X from '@lucide/svelte/icons/x';
  import { resolve } from '$app/paths';
  import { STEPS } from '#lib/tour.ts';

  interface Props {
    step: number;
    onstep: (step: number) => void;
    /** the reader ends the tour, at its last step or before */
    onend: () => void;
  }
  let { step, onstep, onend }: Props = $props();
  const uid = $props.id();
  const current = $derived(STEPS[step]!);
  const last = $derived(step === STEPS.length - 1);

  const MARGIN = 6;
  let target = $state.raw<HTMLElement | null>(null);
  let ring = $state<HTMLElement | null>(null);
  let next = $state<HTMLElement | null>(null);
  /** on a phone the card stays at the bottom: there is no room next to the target */
  let narrow = $state(false);
  /** the target leaves room for the card above or below it */
  let fits = $state(true);
  const pinned = $derived(narrow || !target || !fits);
  const CARD = 240; // the height of the tallest card, with its margins

  onMount(() => {
    const phone = matchMedia('(max-width: 640px)');
    const read = () => (narrow = phone.matches);
    read();
    phone.addEventListener('change', read);
    // the outline follows its target, which moves as the page scrolls or changes
    let frame = requestAnimationFrame(function follow() {
      frame = requestAnimationFrame(follow);
      if (!ring) return;
      const box = target?.isConnected ? target.getBoundingClientRect() : null;
      const left = box ? Math.max(box.left - MARGIN, 2) : 0;
      const top = box ? Math.max(box.top - MARGIN, 2) : 0;
      const right = box ? Math.min(box.right + MARGIN, document.documentElement.clientWidth - 2) : 0;
      const bottom = box ? Math.min(box.bottom + MARGIN, innerHeight - 2) : 0;
      ring.style.cssText = `left:${left}px;top:${top}px;width:${Math.max(right - left, 0)}px;height:${Math.max(bottom - top, 0)}px`;
    });
    return () => {
      phone.removeEventListener('change', read);
      cancelAnimationFrame(frame);
    };
  });

  $effect(() => {
    const { target: name } = current;
    let stale = false;
    // the record panel is only there once the view has changed
    void tick().then(() => {
      if (stale) return;
      target = document.querySelector<HTMLElement>(`[data-tour="${name}"]`);
      if (!target) return;
      fits = current.side === 'left' || target.offsetHeight + CARD <= innerHeight;
      // the card goes above a target at the bottom of the screen, or below one at the top
      let block: ScrollLogicalPosition = !pinned && current.side === 'top' ? 'end' : 'start';
      if (pinned && current.low) block = 'end'; // the card is at the top
      // a part of the record panel: the panel scrolls, the page has no need to
      if (!pinned && current.side === 'left') block = 'nearest';
      if (name === 'record') target.scrollTop = 0; // when coming back from its end
      target.scrollIntoView({
        block,
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
      });
    });
    return () => (stale = true);
  });

  function go(to: number) {
    onstep(to);
    if (to === 0) next?.focus(); // "Back" is no longer there
  }

  // before the other shortcuts of the page: "/" would leave the tour for the search
  function keys(event: KeyboardEvent) {
    if (event.key !== 'Escape' && event.key !== '/') return;
    event.preventDefault();
    event.stopPropagation();
    if (event.key === 'Escape') onend();
  }

  const behaviour = {
    escapeKeydownBehavior: 'ignore',
    interactOutsideBehavior: 'ignore',
    'aria-labelledby': `${uid}-title`,
    'aria-describedby': `${uid}-text`,
    'aria-modal': true,
    onOpenAutoFocus: (event: Event) => {
      event.preventDefault();
      next?.focus({ preventScroll: true });
    },
    // the page says where the focus goes
    onCloseAutoFocus: (event: Event) => event.preventDefault()
  } as const;
</script>

<svelte:window onkeydowncapture={keys} />

{#snippet card()}
  <div aria-live="polite">
    <h2 id="{uid}-title">{current.title}</h2>
    <p id="{uid}-text">{current.text}</p>
  </div>
  {#if current.help}
    <p class="more"><a href="{resolve('/help')}#{current.help.id}">{current.help.label}</a></p>
  {/if}
  <div class="foot">
    <span class="quiet">{step + 1} of {STEPS.length}</span>
    {#if step > 0}<button class="button" type="button" onclick={() => go(step - 1)}>Back</button>{/if}
    <button class="button next" type="button" bind:this={next} onclick={() => (last ? onend() : go(step + 1))}>
      {last ? 'Done' : 'Next'}
    </button>
  </div>
  <button class="close" type="button" onclick={onend} aria-label="Close the tour" title="Close"><X size={18} /></button>
{/snippet}

<div class="cover" aria-hidden="true"></div>
<div class="ring" bind:this={ring} aria-hidden="true"></div>

<Popover.Root open>
  <Popover.Portal>
    {#if pinned}
      <Popover.ContentStatic class="tour-card fixed{current.low ? ' high' : ''}" {...behaviour}>{@render card()}</Popover.ContentStatic>
    {:else}
      <Popover.Content
        class="tour-card"
        {...behaviour}
        customAnchor={target}
        side={current.side}
        sideOffset={14}
        collisionPadding={12}
        updatePositionStrategy="always"
      >
        {@render card()}
      </Popover.Content>
    {/if}
  </Popover.Portal>
</Popover.Root>

<style>
  /* above the record panel (30) */
  .cover {
    position: fixed;
    z-index: 35;
    inset: 0;
  }
  :global([data-tour]) {
    scroll-margin: 12px;
  }
  .ring {
    position: fixed;
    z-index: 36;
    border: 2px solid var(--accent);
    border-radius: 6px;
    box-shadow: 0 0 0 200vmax rgb(0 0 0 / 0.35);
    pointer-events: none;
  }
  /* The card is moved to the end of the page, out of this component's reach */
  :global(.tour-card) {
    position: relative;
    z-index: 40;
    width: min(360px, calc(100vw - 24px));
    padding: 14px 16px;
    border: 1px solid var(--rule);
    border-radius: 6px;
    background: var(--raised);
    box-shadow: 0 6px 20px rgb(0 0 0 / 0.2);
    color: var(--ink);
    outline: none;
  }
  :global(.tour-card.fixed) {
    position: fixed;
    bottom: 12px;
    left: 50%;
    translate: -50% 0;
  }
  :global(.tour-card.fixed.high) {
    top: 12px;
    bottom: auto;
  }
  h2 {
    margin-bottom: 4px;
    padding-right: 28px;
    font-size: 17px;
    font-weight: 650;
  }
  .more {
    margin-top: 6px;
    font-size: 15px;
  }
  .foot {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-top: 12px;
  }
  .foot span {
    margin-right: auto;
    font-size: 14px;
  }
  .next {
    border-color: var(--accent);
    background: var(--accent);
    color: var(--page);
  }
  .close {
    position: absolute;
    top: 10px;
    right: 10px;
    padding: 4px;
    border: 0;
    background: none;
    color: var(--ink-2);
    line-height: 0;
  }
</style>
