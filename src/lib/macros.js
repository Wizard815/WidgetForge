// Widget macros: a key combo (or `widgetforge --macro "Name"`) presses a button
// a widget already has. This file lists what a widget can do, for the Hub's
// picker and for the widget's own check before it runs a macro.
// PLACEHOLDER wording.
import { bind, effectiveSettings } from "./bindings.js";

/** Built-in actions every widget window understands. */
export const BUILTIN = {
  "@toggle": "Show or hide this widget",
  "@drawer": "Slide the drawer open or closed",
  "@refresh": "Refresh its data",
};

/** Actions of blocks that keep their own buttons (not in widget.yaml). */
const BLOCK_ACTIONS = {
  timer: [
    ["timer.toggle", "Timer: start or pause"],
    ["timer.start", "Timer: start"],
    ["timer.pause", "Timer: pause"],
    ["timer.reset", "Timer: reset"],
  ],
  radio: [["radio.stop", "Radio: stop"]],
};

const argKey = (arg) => (arg === undefined || arg === null ? "" : typeof arg === "string" ? arg : JSON.stringify(arg));

/** The same action key for a macro and for a button: action plus its raw arg. */
export const actionKey = (action, arg) => `${action}|${argKey(arg)}`;

// An arg that depends on a list row or typed text can't be pressed from outside.
const rowBound = (v) => /\{\{[^}]*\b(item|index)\b/.test(argKey(v));

/**
 * Everything a macro may do with this widget: [{ action, arg, label, confirm }].
 * `instance` (optional) hides drawer/show actions that don't apply.
 */
export function macroActions(manifest, instance = null) {
  const out = [];
  const seen = new Set();
  const add = (a) => {
    const k = actionKey(a.action, a.arg);
    if (!seen.has(k)) {
      seen.add(k);
      out.push(a);
    }
  };
  if (!instance?.parent) add({ action: "@toggle", label: BUILTIN["@toggle"] });
  if (instance?.mode === "drawer") add({ action: "@drawer", label: BUILTIN["@drawer"] });
  if (manifest?.data && Object.keys(manifest.data).length && !manifest.ui?.entry) {
    add({ action: "@refresh", label: BUILTIN["@refresh"] });
  }
  if (manifest?.ui?.entry) return out; // HTML widgets: only the built-ins.

  // Labels and "visible" often read the widget's settings (a computer's name).
  // Anything that needs live data is unknown here: keep the button, label "…".
  const scope = { settings: effectiveSettings(manifest, instance) };
  const tryBind = (v) => {
    try {
      return bind(v, scope);
    } catch {
      return undefined;
    }
  };
  const hidden = (b) => {
    if (b.visible === undefined) return false;
    const v = tryBind(b.visible);
    return v !== undefined && v !== null && !v;
  };

  const walk = (blocks) => {
    for (const b of blocks ?? []) {
      if (!b || typeof b !== "object") continue;
      if (hidden(b)) continue;
      if (b.type === "button" && typeof b.action === "string" && !rowBound(b.action) && !rowBound(b.arg)) {
        const raw = tryBind(b.label ?? b.title ?? b.action);
        const text = raw === undefined || raw === null ? String(b.label ?? "").replace(/\{\{.*?\}\}/g, "…") : String(raw);
        const label = text.trim() || b.action;
        add({ action: b.action, arg: b.arg, label, confirm: b.confirm ?? false });
      }
      for (const [action, label] of BLOCK_ACTIONS[b.type] ?? []) add({ action, label });
      walk(b.children);
      if (b.child) walk([b.child]);
    }
  };
  walk(manifest?.ui?.blocks);
  return out;
}

/** The label to show for a saved macro's action, or null if the widget lost it. */
export function actionLabel(manifest, instance, action, arg) {
  const k = actionKey(action, arg);
  return macroActions(manifest, instance).find((a) => actionKey(a.action, a.arg) === k)?.label ?? null;
}
