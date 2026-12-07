//! Widget macros: a key combo, or `widgetforge --macro "Name"`, presses a button
//! a widget already has (or shows/hides it, slides its drawer, refreshes it).
//!
//! Macros are saved in settings.json under `macros`. The core never runs a
//! widget's button itself: it queues the request for that widget's window and
//! tells the window to ask for it (`macro_take`). The widget then checks that
//! the button still exists before pressing it, so a macro gets no more power
//! than a click, and a page can't fake one by sending an event.

use crate::{shell, AppState, WIDGET_PREFIX};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, Manager, State, WebviewWindow};

pub const MAX_MACROS: usize = 200;

#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq)]
pub struct Macro {
    pub id: String,
    pub name: String,
    /// A shortcut like "Ctrl+Alt+F13"; empty = only by name (`--macro`).
    #[serde(default)]
    pub keys: String,
    pub instance: String,
    pub action: String,
    #[serde(default, skip_serializing_if = "Value::is_null")]
    pub arg: Value,
}

pub fn saved(state: &AppState) -> Vec<Macro> {
    shell::read_settings(state)
        .get("macros")
        .and_then(|v| serde_json::from_value(v.clone()).ok())
        .unwrap_or_default()
}

/// Checks a list before saving. `instance_ok` says whether an instance exists.
pub fn validate(list: &[Macro], instance_ok: impl Fn(&str) -> bool) -> Result<(), String> {
    if list.len() > MAX_MACROS {
        return Err(format!("at most {MAX_MACROS} macros"));
    }
    let mut names = std::collections::HashSet::new();
    let mut ids = std::collections::HashSet::new();
    let mut keys = std::collections::HashSet::new();
    for m in list {
        let name = m.name.trim();
        if name.is_empty() {
            return Err("every macro needs a name".into());
        }
        if name.len() > 80 {
            return Err(format!("“{name}”: the name is too long"));
        }
        if !names.insert(name.to_lowercase()) {
            return Err(format!("two macros are called “{name}”"));
        }
        if m.id.is_empty() || !ids.insert(m.id.clone()) {
            return Err(format!("“{name}”: bad id"));
        }
        if m.action.is_empty() || m.action.len() > 200 {
            return Err(format!("“{name}”: pick what it does"));
        }
        if !instance_ok(&m.instance) {
            return Err(format!("“{name}”: that widget is no longer on the desktop"));
        }
        let k = m.keys.trim();
        if !k.is_empty() {
            shell::parse(k).map_err(|e| format!("“{name}”: {e}"))?;
            if !keys.insert(k.to_lowercase()) {
                return Err(format!("{k} is used by two macros"));
            }
        }
    }
    Ok(())
}

/// Finds a macro by name (any case) or id.
pub fn find<'a>(list: &'a [Macro], wanted: &str) -> Option<&'a Macro> {
    let w = wanted.trim();
    list.iter().find(|m| m.id == w).or_else(|| list.iter().find(|m| m.name.trim().eq_ignore_ascii_case(w)))
}

/// The macro names in command-line arguments: `--macro=Name` or `--macro Name`.
pub fn names_in_args(args: &[String]) -> Vec<String> {
    let mut out = Vec::new();
    let mut it = args.iter();
    while let Some(a) = it.next() {
        if let Some(v) = a.strip_prefix("--macro=") {
            out.push(v.to_string());
        } else if a == "--macro" {
            if let Some(v) = it.next() {
                out.push(v.clone());
            }
        }
    }
    out
}

/// Runs a macro. Errors are for the Hub's Test button and the log.
pub fn trigger(app: &AppHandle, m: &Macro) -> Result<(), String> {
    let state = app.state::<AppState>();
    let inst = state.instance(&m.instance).ok_or("that widget is no longer on the desktop")?;
    if m.action == "@toggle" {
        if inst.parent.is_some() {
            return Err("this widget is inside a stack; show or hide the stack instead".into());
        }
        let showing = app.get_webview_window(&format!("{WIDGET_PREFIX}{}", inst.id)).is_some();
        return crate::set_shown(app, &state, &inst.id, !showing);
    }
    // The window that draws it: its own, or its stack's.
    let host = inst.parent.clone().unwrap_or_else(|| inst.id.clone());
    if app.get_webview_window(&format!("{WIDGET_PREFIX}{host}")).is_none() {
        // Closed: open it; it collects the macro once it has loaded.
        crate::set_shown(app, &state, &host, true)?;
    }
    state
        .macro_queue
        .lock()
        .unwrap()
        .entry(host.clone())
        .or_default()
        .push(json!({ "instance": inst.id, "action": m.action, "arg": m.arg }));
    let _ = app.emit_to(format!("{WIDGET_PREFIX}{host}"), "macro-ready", ());
    Ok(())
}

pub fn run_named(app: &AppHandle, names: &[String]) {
    let list = saved(&app.state::<AppState>());
    for n in names {
        match find(&list, n) {
            Some(m) => {
                if let Err(e) = trigger(app, m) {
                    eprintln!("macro “{n}”: {e}");
                }
            }
            None => eprintln!("macro “{n}”: no macro has that name"),
        }
    }
}

// ---------- commands ----------

/// A widget window collects the macros waiting for it.
#[tauri::command]
pub fn macro_take(window: WebviewWindow, state: State<AppState>) -> Result<Vec<Value>, String> {
    let own = window.label().strip_prefix(WIDGET_PREFIX).ok_or("only widget windows may call this")?;
    Ok(state.macro_queue.lock().unwrap().remove(own).unwrap_or_default())
}

#[tauri::command]
pub fn get_macros(window: WebviewWindow, state: State<AppState>) -> Result<Value, String> {
    shell::hub_only(&window)?;
    Ok(json!({ "macros": saved(&state), "error": state.shortcuts.lock().unwrap().error }))
}

#[tauri::command]
pub fn set_macros(app: AppHandle, window: WebviewWindow, state: State<AppState>, macros: Vec<Macro>) -> Result<Value, String> {
    shell::hub_only(&window)?;
    let macros: Vec<Macro> = macros
        .into_iter()
        .map(|mut m| {
            m.name = m.name.trim().to_string();
            m.keys = m.keys.trim().to_string();
            m
        })
        .collect();
    validate(&macros, |id| state.instance(id).is_some())?;
    let (toggle, hub) = shell::saved_shortcuts(&state);
    for m in &macros {
        for (k, what) in [(&toggle, "Show or hide all widgets"), (&hub, "Open WidgetForge")] {
            if !m.keys.is_empty() && m.keys.eq_ignore_ascii_case(k.trim()) {
                return Err(format!("{} is already the “{what}” shortcut", m.keys));
            }
        }
    }
    let mut s = shell::read_settings(&state);
    s.insert("macros".into(), serde_json::to_value(&macros).map_err(|e| e.to_string())?);
    crate::model::write_json(&state.settings_file(), &s)?;
    shell::apply_shortcuts(&app, &toggle, &hub)?;
    let _ = app.emit("macros-changed", ()); // Macro Pads reload their list
    get_macros(window, state)
}

/// The Hub's Test button.
#[tauri::command]
pub fn run_macro(app: AppHandle, window: WebviewWindow, state: State<AppState>, id: String) -> Result<(), String> {
    shell::hub_only(&window)?;
    let list = saved(&state);
    let m = find(&list, &id).ok_or("no macro with that id")?;
    trigger(&app, m)
}

// ---------- for widgets with the `macros` permission (Macro Pad) ----------

/// The saved macros for a Macro Pad: name and keys only.
#[tauri::command]
pub fn widget_macros(window: WebviewWindow, state: State<AppState>, instance: Option<String>) -> Result<Value, String> {
    let (_, widget) = crate::widget_of(&window, &state, instance)?;
    if !widget.permission("macros") {
        return Err("this widget has no `macros` permission".into());
    }
    let list: Vec<Value> = saved(&state).iter().map(|m| json!({ "id": m.id, "name": m.name, "keys": m.keys })).collect();
    Ok(json!(list))
}

/// A Macro Pad tile was clicked.
#[tauri::command]
pub fn widget_run_macro(app: AppHandle, window: WebviewWindow, state: State<AppState>, instance: Option<String>, id: String) -> Result<(), String> {
    let (_, widget) = crate::widget_of(&window, &state, instance)?;
    if !widget.permission("macros") {
        return Err("this widget has no `macros` permission".into());
    }
    let list = saved(&state);
    let m = list.iter().find(|m| m.id == id).ok_or("that macro no longer exists")?;
    trigger(&app, m)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mac(id: &str, name: &str, keys: &str) -> Macro {
        Macro { id: id.into(), name: name.into(), keys: keys.into(), instance: "i1".into(), action: "@toggle".into(), arg: Value::Null }
    }

    #[test]
    fn validation() {
        let ok = |id: &str| id == "i1";
        assert!(validate(&[mac("a", "Start", "Ctrl+Alt+F13"), mac("b", "Stop", "")], ok).is_ok());
        assert!(validate(&[mac("a", "Start", ""), mac("b", "start", "")], ok).unwrap_err().contains("two macros"));
        assert!(validate(&[mac("a", "A", "Ctrl+Alt+F13"), mac("b", "B", "ctrl+alt+f13")], ok).unwrap_err().contains("used by two"));
        assert!(validate(&[mac("a", "A", "Ctrl+Nope+Q")], ok).is_err());
        assert!(validate(&[mac("a", " ", "")], ok).unwrap_err().contains("needs a name"));
        let mut gone = mac("a", "A", "");
        gone.instance = "zz".into();
        assert!(validate(&[gone], ok).unwrap_err().contains("no longer"));
        let mut none = mac("a", "A", "");
        none.action.clear();
        assert!(validate(&[none], ok).is_err());
    }

    #[test]
    fn finding_and_args() {
        let list = vec![mac("m1", "Kitchen timer", ""), mac("m2", "Wake PC", "")];
        assert_eq!(find(&list, "kitchen TIMER").unwrap().id, "m1");
        assert_eq!(find(&list, "m2").unwrap().name, "Wake PC");
        assert!(find(&list, "nope").is_none());
        let args: Vec<String> = ["widgetforge", "--macro=Wake PC", "--background", "--macro", "Kitchen timer", "--macro"]
            .iter()
            .map(|s| s.to_string())
            .collect();
        assert_eq!(names_in_args(&args), vec!["Wake PC", "Kitchen timer"]);
    }

    #[test]
    fn saved_shape() {
        let m: Macro = serde_json::from_value(json!({"id":"x","name":"N","instance":"i","action":"fetch.go","arg":"{{ settings.a }}"})).unwrap();
        assert_eq!(m.keys, "");
        assert_eq!(m.arg, json!("{{ settings.a }}"));
        let back = serde_json::to_value(mac("a", "A", "")).unwrap();
        assert!(back.get("arg").is_none());
    }
}
