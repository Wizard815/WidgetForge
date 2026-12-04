// Turns a key press in a "press the keys" box into text like "Ctrl+Alt+W".
// PLACEHOLDER wording.
const NAMES = { " ": "Space", ArrowUp: "Up", ArrowDown: "Down", ArrowLeft: "Left", ArrowRight: "Right" };

/** Pure part, for tests: a KeyboardEvent-like object → { keys } or { error } or {} (ignore). */
export function keysOf(e) {
  if (e.key === "Backspace" || e.key === "Delete") return { keys: "" };
  if (["Control", "Alt", "Shift", "Meta"].includes(e.key)) return {};
  const mods = [];
  if (e.ctrlKey) mods.push("Ctrl");
  if (e.altKey) mods.push("Alt");
  if (e.shiftKey) mods.push("Shift");
  if (e.metaKey) mods.push("Super");
  // F1–F24 may be used alone (macro keys often send F13–F24).
  if (mods.length === 0 && !/^F\d+$/.test(e.key)) {
    return { error: "Use at least one of Ctrl, Alt, Shift or Super with a letter or number, or an F key." };
  }
  let key = NAMES[e.key] ?? e.key;
  if (/^Key[A-Z]$/.test(e.code ?? "")) key = e.code.slice(3);
  else if (/^Digit\d$/.test(e.code ?? "")) key = e.code.slice(5);
  return { keys: [...mods, key.length === 1 ? key.toUpperCase() : key].join("+") };
}

export function captureKeys(e, set, onError = () => {}) {
  e.preventDefault();
  const r = keysOf(e);
  if (r.error) return onError(r.error);
  if (r.keys !== undefined) {
    onError("");
    set(r.keys);
  }
}
