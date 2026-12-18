//! Casca do Thunder. Só leitura: lê os .md da pasta aberta em File > Open Folder e o
//! backlog pela API. O token do backlog fica aqui e nunca vai para a interface.

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::io::Read;
use std::path::{Path, PathBuf};
use tauri::menu::{MenuBuilder, MenuItemBuilder, SubmenuBuilder};
use std::sync::atomic::{AtomicUsize, Ordering};
use tauri::{Emitter, Manager, WebviewUrl, WebviewWindowBuilder};

static JANELAS: AtomicUsize = AtomicUsize::new(1);

#[derive(Serialize, Deserialize, Clone)]
#[serde(default)]
struct Config {
    /// pasta aberta: a raiz do projeto (com docs/ dentro) ou a própria pasta docs
    #[serde(alias = "repo")]
    folder: String,
    backlog_env: String,
    /// módulo do backlog -> pasta do módulo em docs/ (equivalência de nomes, editável)
    module_alias: HashMap<String, String>,
}

impl Default for Config {
    fn default() -> Self {
        Config { folder: String::new(), backlog_env: String::new(), module_alias: HashMap::new() }
    }
}

fn config_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join("config.json"))
}

#[tauri::command]
fn config_get(app: tauri::AppHandle) -> Result<Config, String> {
    let p = config_path(&app)?;
    match std::fs::read_to_string(&p) {
        Ok(s) => Ok(serde_json::from_str(&s).unwrap_or_default()),
        Err(_) => Ok(Config::default()),
    }
}

#[tauri::command]
fn config_set(app: tauri::AppHandle, config: Config) -> Result<(), String> {
    let p = config_path(&app)?;
    std::fs::write(p, serde_json::to_string_pretty(&config).map_err(|e| e.to_string())?).map_err(|e| e.to_string())
}

fn walk(dir: &Path, base: &Path, prefix: &str, out: &mut Vec<Value>) {
    let Ok(rd) = std::fs::read_dir(dir) else { return };
    for e in rd.flatten() {
        let p = e.path();
        let name = e.file_name().to_string_lossy().to_string();
        if p.is_dir() {
            if !name.starts_with('.') && name != "node_modules" {
                walk(&p, base, prefix, out);
            }
        } else if name.ends_with(".md") {
            if let (Ok(rel), Ok(content)) = (p.strip_prefix(base), std::fs::read_to_string(&p)) {
                out.push(json!({ "path": format!("{prefix}{}", rel.to_string_lossy()), "content": content }));
            }
        }
    }
}

/// Todos os .md dos docs da pasta aberta, com o caminho sempre a partir de `docs/`.
/// Aceita a raiz do projeto (lê `<pasta>/docs`) ou a própria pasta de docs.
#[tauri::command]
fn docs(folder: String) -> Result<Vec<Value>, String> {
    let base = Path::new(&folder);
    if !base.is_dir() {
        return Err(format!("A pasta {folder} não existe."));
    }
    let mut out = vec![];
    if base.join("docs").is_dir() {
        walk(&base.join("docs"), base, "", &mut out);
    } else {
        walk(base, base, "docs/", &mut out);
    }
    out.sort_by(|a, b| a["path"].as_str().cmp(&b["path"].as_str()));
    Ok(out)
}

fn env_file(path: &str) -> HashMap<String, String> {
    std::fs::read_to_string(path).unwrap_or_default().lines()
        .filter_map(|l| l.split_once('=').map(|(k, v)| (k.trim().to_string(), v.trim().trim_matches('"').to_string())))
        .collect()
}

fn get_json(url: &str, token: Option<&String>) -> Result<Value, String> {
    let mut req = ureq::get(url).timeout(std::time::Duration::from_secs(30));
    if let Some(t) = token { req = req.set("authorization", &format!("Bearer {t}")); }
    let resp = req.call().map_err(|e| format!("backlog não respondeu: {e}"))?;
    let mut body = vec![];
    resp.into_reader().read_to_end(&mut body).map_err(|e| e.to_string())?;
    serde_json::from_slice(&body).map_err(|e| e.to_string())
}

/// Demandas e tickets do backlog. Só GET.
#[tauri::command]
fn backlog(backlog_env: String) -> Result<Value, String> {
    if backlog_env.trim().is_empty() {
        return Err("nenhum arquivo .env do backlog foi apontado nas configurações".into());
    }
    let env = env_file(&backlog_env);
    let base = env.get("BACKLOG_API_URL").ok_or(format!("BACKLOG_API_URL não está em {backlog_env}"))?.trim_end_matches('/').to_string();
    let token = env.get("BACKLOG_API_TOKEN");
    let work_items = get_json(&format!("{base}/api/work-items"), token)?;
    let tickets = get_json(&format!("{base}/api/tickets"), token)?;
    let web = env.get("BACKLOG_PUBLIC_URL").cloned().unwrap_or(base);
    Ok(json!({ "work_items": work_items, "tickets": tickets, "web": web }))
}

/// O título da janela mostra a pasta aberta nela, para distinguir duas janelas em branches diferentes.
#[tauri::command]
fn set_title(window: tauri::WebviewWindow, title: String) -> Result<(), String> {
    window.set_title(&title).map_err(|e| e.to_string())
}

/// Outra janela do Thunder. Cada janela guarda a própria pasta.
fn nova_janela(app: &tauri::AppHandle) {
    let label = format!("w{}", JANELAS.fetch_add(1, Ordering::SeqCst));
    let _ = WebviewWindowBuilder::new(app, label, WebviewUrl::App("index.html".into()))
        .title("Thunder").inner_size(1480.0, 940.0).min_inner_size(980.0, 640.0).build();
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let open = MenuItemBuilder::with_id("open_folder", "Open Folder…").accelerator("CmdOrCtrl+O").build(app)?;
            let reload = MenuItemBuilder::with_id("reload", "Reload").accelerator("CmdOrCtrl+R").build(app)?;
            let thunder = SubmenuBuilder::new(app, "Thunder").about(None).separator().hide().hide_others().show_all().separator().quit().build()?;
            let new_window = MenuItemBuilder::with_id("new_window", "New Window").accelerator("CmdOrCtrl+N").build(app)?;
            let file = SubmenuBuilder::new(app, "File").item(&new_window).item(&open).item(&reload).separator().close_window().build()?;
            let edit = SubmenuBuilder::new(app, "Edit").undo().redo().separator().cut().copy().paste().select_all().build()?;
            let window = SubmenuBuilder::new(app, "Window").minimize().maximize().build()?;
            app.set_menu(MenuBuilder::new(app).items(&[&thunder, &file, &edit, &window]).build()?)?;
            app.on_menu_event(|app, event| {
                let id = event.id().as_ref().to_string();
                if id == "new_window" {
                    nova_janela(app);
                } else if id == "open_folder" || id == "reload" {
                    // só a janela em foco recebe: cada janela tem a sua pasta
                    if let Some(w) = app.webview_windows().values().find(|w| w.is_focused().unwrap_or(false)) {
                        let _ = app.emit_to(w.label(), "menu", id);
                    }
                }
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![config_get, config_set, docs, backlog, set_title])
        .run(tauri::generate_context!())
        .expect("erro ao abrir o Thunder");
}

/// Testes contra uma pasta e um backlog reais desta máquina:
/// `THUNDER_FOLDER=<pasta> THUNDER_BACKLOG_ENV=<.env> cargo test --lib -- --ignored --nocapture`.
#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    #[ignore]
    fn le_a_pasta_e_o_backlog() {
        let raiz = std::env::var("THUNDER_FOLDER").expect("defina THUNDER_FOLDER");
        let pela_raiz = docs(raiz.clone()).unwrap();
        let pela_docs = docs(format!("{raiz}/docs")).unwrap();
        assert!(!pela_raiz.is_empty());
        assert_eq!(pela_raiz.len(), pela_docs.len(), "abrir a raiz ou a pasta docs tem que dar o mesmo");
        assert_eq!(pela_raiz[0]["path"], pela_docs[0]["path"]);
        assert!(pela_raiz.iter().all(|d| d["path"].as_str().unwrap().starts_with("docs/")));
        assert!(docs("/pasta/que/nao/existe".into()).is_err());
        assert!(backlog(String::new()).is_err());
        println!("docs {}", pela_raiz.len());
        if let Ok(env) = std::env::var("THUNDER_BACKLOG_ENV") {
            let b = backlog(env).unwrap();
            println!("demandas {} tickets {}", b["work_items"].as_array().unwrap().len(), b["tickets"].as_array().unwrap().len());
        }
    }
}
