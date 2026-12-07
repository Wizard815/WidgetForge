// "Ctrl+Alt+K" → key pictures (Xelu prompts, CC0, in public/keys). Keys without a
// picture (F13–F24, unusual keys) come back as text.
const NAMES = {
  ctrl: "ctrl", control: "ctrl", alt: "alt", shift: "shift", super: "win", meta: "win", cmd: "command", command: "command",
  space: "space", enter: "enter", return: "enter", tab: "tab", esc: "esc", escape: "esc", backspace: "backspace",
  delete: "del", del: "del", insert: "insert", home: "home", end: "end", pageup: "page_up", pagedown: "page_down",
  up: "arrow_up", down: "arrow_down", left: "arrow_left", right: "arrow_right", capslock: "caps_lock",
  printscreen: "print_screen", numlock: "num_lock", minus: "minus", equal: "equals", comma: "comma", period: "period",
  slash: "slash", backquote: "backtick", quote: "quote", semicolon: "semicolon", bracketleft: "bracket_left",
  bracketright: "bracket_right", "-": "minus", "=": "equals", ",": "comma", ".": "period", "/": "slash",
};

/** [{ key, src }] — src is null when there is no picture for that key. */
export function keyCaps(combo) {
  if (!combo) return [];
  return String(combo)
    .split("+")
    .map((k) => k.trim())
    .filter(Boolean)
    .map((key) => {
      const k = key.toLowerCase();
      let file = NAMES[k];
      if (!file && /^[a-z0-9]$/.test(k)) file = k;
      if (!file && /^f([1-9]|1[0-2])$/.test(k)) file = k;
      return { key, src: file ? `/keys/${file}.png` : null };
    });
}
