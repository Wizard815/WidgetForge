<script>
  // Shows a key combo as key pictures. PLACEHOLDER wording.
  import { keyCaps } from "./keycaps.js";
  let { combo = "", size = 26 } = $props();
  let caps = $derived(keyCaps(combo));
</script>

{#if caps.length}
  <span class="caps" title={combo} aria-label={combo}>
    {#each caps as c, i}
      {#if i}<span class="plus">+</span>{/if}
      {#if c.src}<img src={c.src} alt={c.key} width={size} height={size} />{:else}<span class="text" style="height: {size - 6}px">{c.key}</span>{/if}
    {/each}
  </span>
{/if}

<style>
  .caps { display: inline-flex; align-items: center; gap: 2px; vertical-align: middle; }
  .plus { opacity: 0.5; font-size: 11px; }
  img { display: block; }
  .text {
    display: inline-flex; align-items: center; padding: 0 6px; border-radius: 5px; font-size: 11px;
    border: 1px solid #6b7690; border-bottom-width: 3px; background: #1b2230; font-family: ui-monospace, monospace;
  }
</style>
