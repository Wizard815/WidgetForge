// What a button does once it is pressed (by a click or by a macro).
import { bind } from "./bindings.js";
import { api } from "./api.js";

/**
 * Runs one action in `scope`. Returns true when something ran (for the "✓" flash).
 * Throws a message for the widget to show when it fails.
 */
export async function performAction(forge, action, scope) {
  const url = action.open && bind(action.open, scope);
  if (url) {
    await api.openUrl(String(url));
    return false;
  }
  const copy = action.copy !== undefined ? bind(action.copy, scope) : undefined;
  if (copy !== undefined && copy !== null) {
    await api.clipboardCopy(forge.instanceId, String(copy));
    return false;
  }
  const name = action.action && bind(action.action, scope);
  if (!name) return false;
  const arg = action.arg !== undefined ? bind(action.arg, scope) : undefined;
  if (name.startsWith("media.")) await api.mediaControl(forge.instanceId, name.slice(6));
  else if (name.startsWith("docker.")) await api.dockerAction(forge.instanceId, String(arg), name.slice(7));
  else if (name === "clipboard.clear") await api.clipboardClear(forge.instanceId);
  else if (name.startsWith("fetch.")) {
    // Runs a `manual: true` data source (a toggle, a pause, a translation).
    await forge.runSource(name.slice(6), arg);
    return true;
  } else if (name.startsWith("run.")) {
    const r = await api.runCommand(forge.instanceId, name.slice(4));
    if (!r.configured) throw "Set this button's command in the widget's settings.";
    if (!r.ok) throw (r.stderr || r.stdout || `exit code ${r.code}`).split("\n")[0];
  } else if (name.startsWith("wol.")) await api.wakeOnLan(forge.instanceId, name.slice(4));
  else if (name === "screentime.clear") await api.screenTimeClear(forge.instanceId);
  else if (name === "open_item") await api.openFolderItem(forge.instanceId, bind(action.setting ?? "folder", scope), String(arg));
  else if (forge.blockAction?.(name)) return true; // timer.*, radio.* (see macros.js)
  // Every action refreshes the data, so the widget shows the result at once.
  forge.refresh();
  return true;
}
