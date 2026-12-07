import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { macroActions, actionKey, actionLabel } from "../src/lib/macros.js";
import { keysOf } from "../src/lib/keys.js";

const manifest = {
  data: { a: { source: "clock" } },
  ui: {
    blocks: [
      { type: "button", label: "Wake {{ settings.name }}", action: "wol.pc" },
      { type: "row", children: [{ type: "button", label: "Pause", action: "fetch.pause", arg: "{{ settings.min }}", confirm: true }] },
      { type: "each", items: "{{ x }}", child: { type: "button", label: "Del", action: "fetch.del", arg: "{{ item.id }}" } },
      { type: "button", label: "Same", action: "wol.pc" },
      { type: "timer" },
      { type: "button", label: "Link", open: "https://x" },
    ],
  },
};

test("lists a widget's buttons, its blocks' actions and the built-ins", () => {
  const list = macroActions(manifest, { id: "i", mode: "drawer" });
  const keys = list.map((a) => a.action);
  assert.deepEqual(keys.slice(0, 3), ["@toggle", "@drawer", "@refresh"]);
  assert.ok(keys.includes("wol.pc"));
  assert.ok(keys.includes("fetch.pause"));
  assert.ok(keys.includes("timer.toggle"));
  assert.ok(!keys.includes("fetch.del"), "row-bound buttons are left out");
  assert.equal(keys.filter((k) => k === "wol.pc").length, 1, "duplicates are merged");
  assert.equal(list.find((a) => a.action === "wol.pc").label, "Wake");
  const named = macroActions(manifest, { id: "i", settings: { name: "Office PC" } });
  assert.equal(named.find((a) => a.action === "wol.pc").label, "Wake Office PC");
  assert.equal(list.find((a) => a.action === "fetch.pause").confirm, true);
});

test("buttons the widget hides (setting not filled in) are left out", () => {
  const m = {
    settings: [{ key: "mac1", default: "" }, { key: "name1", default: "" }],
    ui: { blocks: [{ type: "button", label: "{{ settings.name1 | default('Computer 1') }}", action: "wol.mac1", visible: "{{ settings.mac1 }}" },
                   { type: "button", label: "Live", action: "fetch.x", visible: "{{ data.ok }}" }] },
  };
  const none = macroActions(m, { id: "i" }).map((a) => a.action);
  assert.ok(!none.includes("wol.mac1"));
  assert.ok(none.includes("fetch.x"), "a button shown by live data is kept");
  const set = macroActions(m, { id: "i", settings: { mac1: "aa:bb:cc:dd:ee:ff", name1: "NAS" } });
  assert.equal(set.find((a) => a.action === "wol.mac1").label, "NAS");
});

test("show/hide and drawer only where they apply; HTML widgets get only built-ins", () => {
  const inStack = macroActions(manifest, { id: "i", parent: "s" }).map((a) => a.action);
  assert.ok(!inStack.includes("@toggle") && !inStack.includes("@drawer"));
  const html = macroActions({ ui: { entry: "index.html" } }, { id: "i" }).map((a) => a.action);
  assert.deepEqual(html, ["@toggle"]);
});

test("a saved macro finds its button again, and notices when it is gone", () => {
  assert.equal(actionLabel(manifest, {}, "fetch.pause", "{{ settings.min }}"), "Pause");
  assert.equal(actionLabel(manifest, {}, "fetch.pause", "other"), null);
  assert.equal(actionKey("a", { x: 1 }), 'a|{"x":1}');
  assert.equal(actionKey("a", null), actionKey("a", undefined));
});

// The app reads YAML in Rust; here Python's PyYAML reads the built-in widgets.
function builtIns() {
  const py = "import json,glob,yaml;print(json.dumps({p:yaml.safe_load(open(p)) for p in sorted(glob.glob('widgets/*/widget.yaml'))}))";
  try {
    return JSON.parse(execFileSync("python3", ["-c", py], { encoding: "utf8" }));
  } catch {
    return null;
  }
}

test("every built-in widget lists its macro actions without trouble", (t) => {
  const all = builtIns();
  if (!all) return t.skip("python3 with PyYAML is not installed");
  let withButtons = 0;
  for (const [dir, m] of Object.entries(all)) {
    const list = macroActions(m, { id: "i" });
    assert.ok(list.every((a) => a.action && a.label), dir);
    if (list.some((a) => !a.action.startsWith("@"))) withButtons++;
  }
  assert.ok(withButtons >= 5, `only ${withButtons} widgets have pressable buttons`);
});

test("key combos", () => {
  assert.deepEqual(keysOf({ key: "w", code: "KeyW", ctrlKey: true, altKey: true }), { keys: "Ctrl+Alt+W" });
  assert.deepEqual(keysOf({ key: "F13", code: "F13" }), { keys: "F13" });
  assert.deepEqual(keysOf({ key: "Backspace" }), { keys: "" });
  assert.deepEqual(keysOf({ key: "Shift", shiftKey: true }), {});
  assert.ok(keysOf({ key: "a", code: "KeyA" }).error);
  assert.deepEqual(keysOf({ key: "é", code: "Digit2", ctrlKey: true }), { keys: "Ctrl+2" });
});

import { keyCaps } from "../src/lib/keycaps.js";
import { existsSync } from "node:fs";
test("key combos become key pictures that exist; unknown keys stay text", () => {
  const caps = keyCaps("Ctrl+Alt+Shift+Super+K+7+F5+Space+Up");
  assert.deepEqual(caps.map((c) => c.src?.replace("/keys/", "")), [
    "ctrl.png", "alt.png", "shift.png", "win.png", "k.png", "7.png", "f5.png", "space.png", "arrow_up.png",
  ]);
  for (const c of caps) assert.ok(existsSync(`public${c.src}`), c.src);
  assert.equal(keyCaps("Ctrl+F13")[1].src, null);
  assert.deepEqual(keyCaps(""), []);
});

test("every built-in widget has an icon file that exists", () => {
  const all = builtIns();
  if (!all) return;
  for (const [path, m] of Object.entries(all)) {
    assert.ok(m.icon, path);
    assert.ok(existsSync(path.replace("widget.yaml", m.icon)), path);
  }
});
