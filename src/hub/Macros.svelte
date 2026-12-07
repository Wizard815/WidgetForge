<script>
  // Hub → Settings → Macros: a key combo (or a command) presses a widget's button.
  // PLACEHOLDER wording.
  import { onMount } from "svelte";
  import { api } from "../lib/api.js";
  import { macroActions, actionKey, actionLabel } from "../lib/macros.js";
  import { captureKeys } from "../lib/keys.js";
  import KeyCaps from "../lib/KeyCaps.svelte";

  /** byId: widgets by id; newFor: an instance id to start a new macro for (from Desktop). */
  let { byId, instances, titleOf, newFor = null, onconsumed = () => {} } = $props();

  let list = $state([]);
  let loaded = $state(false);
  let dirty = $state(false);
  let error = $state("");
  let keyError = $state("");
  let message = $state("");
  let coreError = $state("");

  const placed = $derived(instances.filter((i) => byId[i.widget_id]));
  const instOf = (id) => instances.find((i) => i.id === id);
  const choicesFor = (id) => {
    const inst = instOf(id);
    return inst ? macroActions(byId[inst.widget_id]?.manifest, inst) : [];
  };

  async function load() {
    try {
      const r = await api.getMacros();
      list = r.macros.map((m) => ({ ...m, choice: actionKey(m.action, m.arg) }));
      coreError = r.error ?? "";
      loaded = true;
      dirty = false;
    } catch (e) {
      error = String(e);
    }
  }

  const uid = () => "m" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

  function add(instanceId) {
    const inst = instOf(instanceId) ?? placed[0];
    if (!inst) return (error = "Put a widget on the desktop first.");
    const first = choicesFor(inst.id)[0];
    let n = 1;
    const base = titleOf(inst);
    while (list.some((m) => m.name.toLowerCase() === (n === 1 ? base : `${base} ${n}`).toLowerCase())) n++;
    list.push({
      id: uid(), name: n === 1 ? base : `${base} ${n}`, keys: "", instance: inst.id,
      action: first.action, arg: first.arg ?? null, choice: actionKey(first.action, first.arg),
    });
    dirty = true;
  }

  function pickInstance(m, id) {
    m.instance = id;
    const first = choicesFor(id)[0];
    m.action = first.action;
    m.arg = first.arg ?? null;
    m.choice = actionKey(first.action, first.arg);
    dirty = true;
  }
  function pickAction(m, key) {
    const a = choicesFor(m.instance).find((c) => actionKey(c.action, c.arg) === key);
    if (!a) return;
    m.action = a.action;
    m.arg = a.arg ?? null;
    m.choice = key;
    dirty = true;
  }

  async function save() {
    error = message = "";
    try {
      const r = await api.setMacros(list.map(({ choice, ...m }) => m));
      list = r.macros.map((m) => ({ ...m, choice: actionKey(m.action, m.arg) }));
      coreError = r.error ?? "";
      dirty = false;
      message = coreError ? "" : "Macros saved.";
    } catch (e) {
      error = String(e);
    }
  }

  async function test(m) {
    error = message = "";
    if (dirty) return (error = "Save your changes first, then test.");
    try {
      await api.runMacro(m.id);
      message = `Ran “${m.name}”.`;
    } catch (e) {
      error = String(e);
    }
  }

  const command = (m) => `widgetforge --macro "${m.name.replace(/"/g, '\\"')}"`;
  async function copyCommand(m) {
    try {
      await navigator.clipboard.writeText(command(m));
      message = "Command copied.";
    } catch {
      message = command(m);
    }
  }

  onMount(async () => {
    await load();
    if (newFor) {
      add(newFor);
      onconsumed();
    }
  });
</script>

<h2>Macros</h2>
<div class="box">
  <p class="muted">
    A macro presses one of a widget's buttons from anywhere. Give it a key combo, or run it from a Stream Deck,
    a macro keyboard or a script with the command next to it. Tip: set a spare macro key to send F13–F24.
  </p>
  {#if loaded && list.length === 0}<p class="muted">No macros yet.</p>{/if}
  {#each list as m (m.id)}
    {@const inst = instOf(m.instance)}
    {@const choices = choicesFor(m.instance)}
    {@const lost = inst && !actionLabel(byId[inst.widget_id]?.manifest, inst, m.action, m.arg)}
    <div class="macro">
      <input class="name" value={m.name} aria-label="Macro name" oninput={(e) => { m.name = e.currentTarget.value; dirty = true; }} />
      <input
        class="keys" readonly value={m.keys} placeholder="No keys" aria-label="Key combo"
        onkeydown={(e) => captureKeys(e, (v) => { m.keys = v; dirty = true; keyError = ""; }, (msg) => (keyError = msg))}
      />
      <KeyCaps combo={m.keys} size={24} />
      <select aria-label="Widget" value={m.instance} onchange={(e) => pickInstance(m, e.currentTarget.value)}>
        {#if !inst}<option value={m.instance}>(widget removed)</option>{/if}
        {#each placed as i}<option value={i.id}>{titleOf(i)}</option>{/each}
      </select>
      <select aria-label="What it does" value={m.choice} onchange={(e) => pickAction(m, e.currentTarget.value)}>
        {#if lost || !inst}<option value={m.choice}>(button gone: {m.action})</option>{/if}
        {#each choices as c}<option value={actionKey(c.action, c.arg)}>{c.label}{c.confirm ? " (asks first)" : ""}</option>{/each}
      </select>
      <button onclick={() => test(m)} title="Run it now">Test</button>
      <button onclick={() => copyCommand(m)} title={command(m)}>Copy command</button>
      <button class="danger" onclick={() => { list.splice(list.indexOf(m), 1); dirty = true; }}>Remove</button>
    </div>
  {/each}
  <div class="actions">
    <button onclick={() => add(placed[0]?.id)} disabled={!loaded || !placed.length}>Add macro</button>
    <button onclick={save} disabled={!dirty}>Save macros</button>
    {#if dirty}<span class="muted">Not saved yet.</span>{/if}
  </div>
  <p class="muted small">
    Buttons that ask “Sure?” need the macro pressed twice within 3 seconds. A macro can only press buttons the
    widget already has.
  </p>
  {#if keyError}<p class="error">{keyError}</p>{/if}
  {#if coreError}<p class="error">{coreError}</p>{/if}
  {#if error}<p class="error">{error}</p>{/if}
  {#if message}<p class="note">{message}</p>{/if}
</div>

<style>
  h2 { font-size: 15px; margin: 22px 0 8px; }
  .box { padding: 12px 14px; border: 1px solid #222a3a; border-radius: 10px; background: #141925; }
  .muted { opacity: 0.65; font-size: 13px; margin: 6px 0 10px; }
  .small { font-size: 12px; margin-top: 10px; }
  .macro { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; padding: 6px 0; border-top: 1px solid #1f2635; }
  .macro input, .macro select { padding: 5px 8px; border: 1px solid #2c3548; border-radius: 8px; background: #1b2230; color: inherit; font: inherit; }
  .name { width: 170px; }
  .keys { width: 140px; font-family: ui-monospace, monospace; cursor: pointer; }
  .keys:focus { border-color: #7cc4ff; outline: none; }
  .macro select { max-width: 220px; }
  .actions { display: flex; gap: 8px; align-items: center; margin-top: 10px; }
  .danger { color: #ffb4b4; }
  .error { color: #ffb4b4; }
  .note { color: #9fe6b8; word-break: break-all; }
</style>
