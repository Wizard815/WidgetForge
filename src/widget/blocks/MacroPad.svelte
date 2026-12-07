<script>
  // Macro Pad: your macros as tiles with their key pictures; click one to run it.
  // Needs the `macros` permission. PLACEHOLDER wording.
  import { getContext, onMount } from "svelte";
  import { listen } from "@tauri-apps/api/event";
  import { api } from "../../lib/api.js";
  import KeyCaps from "../../lib/KeyCaps.svelte";

  let { columns = 2, showKeys = true } = $props();
  const forge = getContext("forge");
  let list = $state([]);
  let loaded = $state(false);
  let done = $state(null);

  async function load() {
    try {
      list = await api.widgetMacros(forge.instanceId);
    } catch (e) {
      forge.report(String(e));
    }
    loaded = true;
  }
  async function run(m) {
    try {
      await api.widgetRunMacro(forge.instanceId, m.id);
      done = m.id;
      setTimeout(() => done === m.id && (done = null), 1000);
    } catch (e) {
      forge.report(String(e));
    }
  }
  onMount(() => {
    load();
    const off = listen("macros-changed", load);
    return () => off.then((f) => f());
  });
</script>

{#if loaded && list.length === 0}
  <div class="empty">No macros yet. Make some in WidgetForge → Settings → Macros.</div>
{:else}
  <div class="pad" style="grid-template-columns: repeat({columns}, minmax(0, 1fr))">
    {#each list as m (m.id)}
      <button class="tile" class:done={done === m.id} onclick={() => run(m)} title={m.keys ? `${m.name} (${m.keys})` : m.name}>
        <span class="name">{done === m.id ? "✓" : m.name}</span>
        {#if showKeys && m.keys}<KeyCaps combo={m.keys} size={20} />{/if}
      </button>
    {/each}
  </div>
{/if}

<style>
  .pad { display: grid; gap: 6px; }
  .tile {
    display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 5px;
    min-height: 58px; padding: 8px 6px; border-radius: 10px; cursor: pointer; font: inherit; color: inherit;
    border: 1px solid color-mix(in srgb, currentColor 14%, transparent);
    background: color-mix(in srgb, currentColor 6%, transparent);
  }
  .tile:hover { background: color-mix(in srgb, var(--accent) 22%, transparent); }
  .tile.done { background: color-mix(in srgb, var(--wf-good) 30%, transparent); }
  .name { font-size: 12px; font-weight: 600; text-align: center; overflow: hidden; text-overflow: ellipsis; max-width: 100%; white-space: nowrap; }
  .empty { font-size: 12px; opacity: 0.7; text-align: center; padding: 10px 4px; }
</style>
