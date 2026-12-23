<script lang="ts">
  // Said first of a record that should not be used any more
  import type { Deprecation } from '#lib/data/types.ts';
  import HelpLink from './HelpLink.svelte';

  interface Props {
    deprecated: Deprecation;
    /** address of another record */
    link: (id: string) => string;
  }
  let { deprecated, link }: Props = $props();
</script>

<p class="difference">
  <b>Deprecated</b> on {deprecated.date}: this record should not be used.
  <HelpLink to="deprecated" about="deprecated records" /><br />
  {deprecated.reason}
  {#if deprecated.replaced_by}
    <br />Use <a href={link(deprecated.replaced_by)}>{deprecated.replaced_by}</a> instead.
  {/if}
</p>

<style>
  b {
    font-weight: 600;
  }
</style>
