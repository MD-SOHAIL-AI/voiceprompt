use serde_json::{json, Value};
use std::{
    collections::HashMap,
    io::{BufRead, BufReader, Read, Write},
    process::{Child, ChildStdin, Command, Stdio},
    sync::{
        atomic::{AtomicBool, AtomicU64, Ordering},
        mpsc, Arc, Mutex,
    },
    thread,
    time::{Duration, Instant},
};
use tauri::{AppHandle, Emitter, Manager, State, WebviewWindow};
use tauri_plugin_opener::OpenerExt;

mod island;
mod model_catalog;
mod place;
mod update_core;
mod update_http;
mod updates;

const MAX_FRAME: usize = 1024 * 1024;
const ENGINE_STOPPED: &str = "The voice engine stopped. Restart it to continue.";
static ENGINE_GENERATION: AtomicU64 = AtomicU64::new(1);
type Pending = HashMap<u64, mpsc::Sender<Result<Value, String>>>;

struct Engine {
    generation: u64,
    input: Mutex<Option<ChildStdin>>,
    child: Mutex<Option<Child>>,
    pending: Mutex<Pending>,
    serial: AtomicU64,
    closed: AtomicBool,
    failure: Mutex<Option<String>>,
    job: Mutex<isize>,
}

impl Engine {
    fn request(&self, method: &str, params: Value) -> Result<Value, String> {
        if self.closed.load(Ordering::Acquire) {
            return Err(self.failure_message());
        }
        let id = self.serial.fetch_add(1, Ordering::Relaxed);
        let bytes =
            serde_json::to_vec(&json!({"version":2,"id":id,"method":method,"params":params}))
                .map_err(|_| "Invalid command.")?;
        if bytes.len() + 1 > MAX_FRAME {
            return Err("This command is too large.".into());
        }
        let (sender, receiver) = mpsc::channel();
        {
            let mut pending = self.pending.lock().map_err(|_| "Engine unavailable.")?;
            if pending.len() >= 64 {
                return Err("The engine is busy. Please wait for the current operation.".into());
            }
            pending.insert(id, sender);
        }
        let sent = (|| -> Result<(), String> {
            let mut guard = self.input.lock().map_err(|_| "Engine unavailable.")?;
            let stream = guard.as_mut().ok_or("The voice engine stopped.")?;
            stream
                .write_all(&bytes)
                .and_then(|_| stream.write_all(b"\n"))
                .and_then(|_| stream.flush())
                .map_err(|_| "Cannot communicate with the voice engine.".into())
        })();
        if let Err(error) = sent {
            self.pending.lock().ok().map(|mut p| p.remove(&id));
            return Err(self
                .failure
                .lock()
                .ok()
                .and_then(|f| f.clone())
                .unwrap_or(error));
        }
        let response = receiver
            .recv_timeout(Duration::from_secs(30))
            .unwrap_or_else(|_| {
                Err("The engine did not respond. Check its status and try again.".into())
            });
        self.pending.lock().ok().map(|mut p| p.remove(&id));
        response
    }

    fn failure_message(&self) -> String {
        self.failure
            .lock()
            .ok()
            .and_then(|failure| failure.clone())
            .unwrap_or_else(|| ENGINE_STOPPED.into())
    }

    fn remember_failure(&self, event: &Value) {
        if event["event"] == "fatal" {
            if let Some(message) = event["payload"]["message"].as_str() {
                if !message.trim().is_empty() {
                    if let Ok(mut failure) = self.failure.lock() {
                        *failure = Some(message.chars().take(1024).collect());
                    }
                }
            }
        }
    }

    fn disconnect(&self) {
        self.closed.store(true, Ordering::Release);
        let message = self.failure_message();
        if let Ok(mut pending) = self.pending.lock() {
            for (_, sender) in pending.drain() {
                let _ = sender.send(Err(message.clone()));
            }
        }
    }

    fn shutdown(&self) {
        if !self.closed.load(Ordering::Acquire) {
            // A stalled request writer must not prevent process containment
            // from enforcing shutdown. Killing the child unblocks its pipe.
            if let Ok(mut input) = self.input.try_lock() {
                if let Some(mut stream) = input.take() {
                    thread::spawn(move || {
                        let _ = stream.write_all(
                            b"{\"version\":2,\"id\":0,\"method\":\"shutdown\",\"params\":{}}\n",
                        );
                        let _ = stream.flush();
                    });
                }
            }
        }
        if let Ok(mut child) = self.child.lock() {
            if let Some(child) = child.as_mut() {
                #[cfg(windows)]
                unsafe {
                    use windows_sys::Win32::{
                        Foundation::CloseHandle,
                        System::Threading::{OpenEventW, SetEvent},
                    };
                    let name: Vec<u16> = format!("Local\\VoicePrompt.Exit.{}\0", child.id())
                        .encode_utf16()
                        .collect();
                    let event = OpenEventW(0x0002, 0, name.as_ptr());
                    if !event.is_null() {
                        SetEvent(event);
                        CloseHandle(event);
                    }
                }
                for _ in 0..30 {
                    if child.try_wait().ok().flatten().is_some() {
                        break;
                    }
                    thread::sleep(Duration::from_millis(100));
                }
                let _ = child.kill();
                let _ = child.wait();
            }
        }
        self.disconnect();
        #[cfg(windows)]
        if let Ok(mut job) = self.job.lock() {
            if *job != 0 {
                unsafe {
                    windows_sys::Win32::Foundation::CloseHandle(*job as _);
                }
                *job = 0;
            }
        }
    }
}

struct DesktopState {
    restart_lock: tauri::async_runtime::Mutex<()>,
    engine: Mutex<Option<Arc<Engine>>>,
    launch_error: Mutex<Option<String>>,
    quitting: AtomicBool,
    anchor: Mutex<Option<island::Point>>,
    previous_focus: Mutex<isize>,
    main_place: Mutex<Option<place::Place>>,
    /// How large the main window draws its contents.
    zoom: Mutex<f64>,
    /// How large the person wants them, 1 being the usual size.
    contents_size: Mutex<f64>,
    /// Whether WebView2 was last told that the main window can be seen.
    on_screen: AtomicBool,
    opening: AtomicBool,
}

fn place_file(app: &AppHandle) -> Option<std::path::PathBuf> {
    Some(app.path().app_config_dir().ok()?.join("window.json"))
}

fn size_file(app: &AppHandle) -> Option<std::path::PathBuf> {
    Some(app.path().app_config_dir().ok()?.join("contents.json"))
}

/// The size kept from last time. Read once, before the window first shows.
fn read_size(app: &AppHandle) {
    let kept = size_file(app)
        .and_then(|file| std::fs::read_to_string(file).ok())
        .and_then(|text| serde_json::from_str::<Value>(&text).ok())
        .and_then(|value| value["size"].as_f64());
    if let (Some(kept), Ok(mut size)) = (kept, app.state::<DesktopState>().contents_size.lock()) {
        *size = place::size(kept);
    }
}

/// Answers how large the contents are drawn, after changing it if asked to.
#[tauri::command]
fn contents_size(window: WebviewWindow, size: Option<f64>) -> Result<f64, String> {
    if window.label() != "main" {
        return Err("This action requires the main window.".into());
    }
    let app = window.app_handle();
    let state = app.state::<DesktopState>();
    if let Some(size) = size {
        let size = place::size(size);
        *state
            .contents_size
            .lock()
            .map_err(|_| "Cannot change the size.")? = size;
        fit_contents(&window);
        if let Some(file) = size_file(app) {
            let _ = file.parent().map(std::fs::create_dir_all);
            let _ = std::fs::write(file, json!({ "size": size }).to_string());
        }
    }
    let size = state.contents_size.lock().map_or(1.0, |size| *size);
    Ok(size)
}

fn work_areas(window: &WebviewWindow) -> Vec<place::Area> {
    let mut monitors = window.available_monitors().unwrap_or_default();
    // The main display first: a new window opens there.
    if let Ok(Some(main)) = window.primary_monitor() {
        monitors.sort_by_key(|monitor| monitor.position() != main.position());
    }
    monitors
        .iter()
        .map(|monitor| {
            let area = monitor.work_area();
            place::Area {
                x: area.position.x as f64,
                y: area.position.y as f64,
                width: area.size.width as f64,
                height: area.size.height as f64,
                scale: monitor.scale_factor(),
            }
        })
        .collect()
}

/// Puts the hidden main window where it was, or where it fits best.
fn place_main(app: &AppHandle, main: &WebviewWindow) {
    let state = app.state::<DesktopState>();
    let last = state.main_place.lock().ok().and_then(|place| *place);
    let last = last.or_else(|| {
        let text = std::fs::read_to_string(place_file(app)?).ok()?;
        serde_json::from_str(&text).ok()
    });
    if let Some(place) = place::again(last, &work_areas(main)) {
        let _ = main.set_position(tauri::PhysicalPosition::new(place.x as i32, place.y as i32));
        let _ = main.set_size(tauri::PhysicalSize::new(
            place.width as u32,
            place.height as u32,
        ));
        if let Ok(mut current) = state.main_place.lock() {
            *current = Some(place);
        }
        if place.maximized {
            let _ = main.maximize();
        }
    }
    fit_contents(main);
}

/// Draws the page larger in a large window and smaller in a small one.
fn fit_contents(main: &WebviewWindow) {
    let (Ok(size), Ok(scale)) = (main.inner_size(), main.scale_factor()) else {
        return;
    };
    if size.width > 0 && size.height > 0 {
        let size = size.to_logical::<f64>(scale);
        let state = main.app_handle().state::<DesktopState>();
        let chosen = state.contents_size.lock().map_or(1.0, |size| *size);
        let zoom = place::zoom(size.width, size.height, chosen);
        let Ok(mut current) = state.zoom.lock() else {
            return;
        };
        if *current != zoom && main.set_zoom(zoom).is_ok() {
            *current = zoom;
        }
    }
}

/// Follows the window, so that it can open in the same place next time.
fn note_place(main: &WebviewWindow) {
    if !main.is_visible().unwrap_or(false) || main.is_minimized().unwrap_or(true) {
        return;
    }
    let maximized = main.is_maximized().unwrap_or(false);
    let state = main.app_handle().state::<DesktopState>();
    let Ok(mut place) = state.main_place.lock() else {
        return;
    };
    if maximized {
        // Keep the size it returns to.
        if let Some(place) = place.as_mut() {
            place.maximized = true;
        }
    } else if let (Ok(position), Ok(size)) = (main.outer_position(), main.inner_size()) {
        *place = Some(place::Place {
            x: position.x as f64,
            y: position.y as f64,
            width: size.width as f64,
            height: size.height as f64,
            maximized: false,
        });
    };
}

fn save_place(app: &AppHandle) {
    let state = app.state::<DesktopState>();
    let place = state.main_place.lock().ok().and_then(|place| *place);
    if let (Some(place), Some(file)) = (place, place_file(app)) {
        if let Ok(text) = serde_json::to_string(&place) {
            let _ = file.parent().map(std::fs::create_dir_all);
            let _ = std::fs::write(file, text);
        }
    }
}

fn engine(state: &DesktopState) -> Result<Arc<Engine>, String> {
    state
        .engine
        .lock()
        .map_err(|_| "Engine unavailable.".to_string())?
        .clone()
        .ok_or_else(|| {
            state
                .launch_error
                .lock()
                .ok()
                .and_then(|error| error.clone())
                .unwrap_or_else(|| "The voice engine is starting. Please wait.".into())
        })
}

#[cfg(windows)]
fn contain_process(child: &Child) -> Result<isize, String> {
    use std::os::windows::io::AsRawHandle;
    use windows_sys::Win32::{Foundation::CloseHandle, System::JobObjects::*};
    unsafe {
        let job = CreateJobObjectW(std::ptr::null(), std::ptr::null());
        if job.is_null() {
            return Err("Cannot create the engine process container.".into());
        }
        let mut limits: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = std::mem::zeroed();
        limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
        if SetInformationJobObject(
            job,
            JobObjectExtendedLimitInformation,
            &limits as *const _ as _,
            std::mem::size_of_val(&limits) as u32,
        ) == 0
            || AssignProcessToJobObject(job, child.as_raw_handle() as _) == 0
        {
            CloseHandle(job);
            return Err("Cannot isolate the engine process tree.".into());
        }
        Ok(job as isize)
    }
}

fn spawn_engine(app: &AppHandle) -> Result<Arc<Engine>, String> {
    let arguments: Vec<String> = std::env::args().skip(1).collect();
    let smoke = arguments.first().is_some_and(|a| a == "--smoke-test");
    let mut command;
    if cfg!(debug_assertions) {
        let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .and_then(|p| p.parent())
            .ok_or("Source directory is unavailable.")?;
        let python311 = root.join(".venv311/Scripts/python.exe");
        let python = if python311.is_file() {
            python311
        } else {
            root.join(".venv/Scripts/python.exe")
        };
        command = Command::new(if python.is_file() {
            python
        } else {
            "python".into()
        });
        command.current_dir(root).args([
            "-u",
            "-m",
            if smoke {
                "voiceprompt.engine_entry"
            } else {
                "voiceprompt.desktop_sidecar"
            },
        ]);
        if smoke {
            command.args(&arguments);
        }
    } else {
        let executable = app
            .path()
            .resource_dir()
            .map_err(|_| "Application resources are unavailable.")?
            .join("engine/VoicePromptEngine.exe");
        command = Command::new(executable);
        if smoke {
            command.args(&arguments);
        } else {
            command.arg("--desktop-sidecar");
        }
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x08000000);
    }
    if let Ok(path) = std::env::current_exe() {
        command.env("VOICEPROMPT_DESKTOP_EXE", path);
    }
    command.env("VOICEPROMPT_DESKTOP_PID", std::process::id().to_string());
    let mut child = command.stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped()).spawn().map_err(|_| "Cannot launch the voice engine. Reinstall the complete app, or check the source Python environment.".to_string())?;
    #[cfg(windows)]
    let job = match contain_process(&child) {
        Ok(job) => job,
        Err(error) => {
            let _ = child.kill();
            let _ = child.wait();
            return Err(error);
        }
    };
    #[cfg(not(windows))]
    let job = 0;
    let input = child.stdin.take();
    let output = child.stdout.take().ok_or("Engine output is unavailable.")?;
    // Always drain stderr. Provider diagnostics are not forwarded into the UI,
    // persisted or uploaded; they could contain user data or provider details.
    if let Some(mut stderr) = child.stderr.take() {
        thread::spawn(move || {
            let mut buffer = [0u8; 4096];
            while stderr.read(&mut buffer).unwrap_or(0) > 0 {}
        });
    }
    let engine = Arc::new(Engine {
        generation: ENGINE_GENERATION.fetch_add(1, Ordering::Relaxed),
        input: Mutex::new(input),
        child: Mutex::new(Some(child)),
        pending: Mutex::new(HashMap::new()),
        serial: AtomicU64::new(1),
        closed: AtomicBool::new(false),
        failure: Mutex::new(None),
        job: Mutex::new(job),
    });
    let reader_engine = engine.clone();
    let app = app.clone();
    thread::spawn(move || {
        let mut reader = BufReader::new(output);
        loop {
            let mut frame = Vec::new();
            // take() bounds allocation even for a faulty child's missing newline.
            let result = reader
                .by_ref()
                .take((MAX_FRAME + 1) as u64)
                .read_until(b'\n', &mut frame);
            if !matches!(result, Ok(n) if n > 0) || frame.len() > MAX_FRAME {
                break;
            }
            let Ok(mut value) = serde_json::from_slice::<Value>(&frame) else {
                break;
            };
            // Keep startup failures even when the WebView has not subscribed yet.
            // EOF and pending bootstrap requests must report the same cause.
            reader_engine.remember_failure(&value);
            if let Some(id) = value.get("id").and_then(Value::as_u64) {
                if let Some(sender) = reader_engine
                    .pending
                    .lock()
                    .ok()
                    .and_then(|mut pending| pending.remove(&id))
                {
                    let response = if value["ok"] == true {
                        Ok(value["result"].clone())
                    } else {
                        Err(value["error"]["message"]
                            .as_str()
                            .unwrap_or("The operation failed.")
                            .to_string())
                    };
                    let _ = sender.send(response);
                }
            } else {
                value["engineGeneration"] = json!(reader_engine.generation);
                // Loudness comes twenty times a second, and only matters to a
                // window that someone can see.
                let seen = app
                    .state::<DesktopState>()
                    .on_screen
                    .load(Ordering::Acquire);
                let _ = if value["event"] == "meter" && !seen {
                    app.emit_to("overlay", "engine-event", &value)
                } else {
                    app.emit("engine-event", &value)
                };
            }
        }
        reader_engine.disconnect();
        let _ = app.emit("engine-disconnected", json!({"generation":reader_engine.generation,"message":reader_engine.failure_message()}));
        if smoke {
            let code = reader_engine
                .child
                .lock()
                .ok()
                .and_then(|mut child| child.as_mut().and_then(|child| child.wait().ok()))
                .and_then(|status| status.code())
                .unwrap_or(1);
            app.exit(code);
        }
    });
    Ok(engine)
}

/// Everything the interface may ask the engine to do. Lifecycle, update and
/// catalog commands belong to the shell and are never forwarded from a page.
fn interface_command(method: &str) -> bool {
    matches!(
        method,
        "bootstrap"
            | "runtime"
            | "prepare"
            | "microphone.check"
            | "microphone.list"
            | "record.start"
            | "record.stop"
            | "record.cancel"
            | "record.retry"
            | "record.retry_recent"
            | "record.discard"
            | "dictation.paste"
            | "dictation.dismiss"
            | "dictation.correct"
            | "command.undo"
            | "hotkey.capture"
            | "hotkey.capture.stop"
            | "clipboard.copy"
            | "clipboard.restore"
            | "settings.save"
            | "sound.preview"
            | "cloud.status"
            | "cloud.key.save"
            | "cloud.key.remove"
            | "stats.summary"
            | "stats.clear"
            | "privacy.retire_credentials"
            | "configuration.recover"
            | "history.list"
            | "history.item"
            | "history.clear"
            | "history.delete"
            | "models.list"
            | "models.download"
            | "models.cancel"
            | "models.select"
            | "models.delete"
            | "models.compare"
            | "models.compare.dismiss"
            | "models.refresh"
            | "models.preferences"
            | "models.catalog.status"
            | "planner.snapshot"
            | "planner.page"
            | "planner.item"
            | "planner.delete"
            | "planner.preferences"
            | "planner.task.save"
            | "planner.task.complete"
            | "planner.timer.start"
            | "planner.timer.action"
            | "planner.alarm.save"
            | "planner.alarm.toggle"
            | "planner.notification.act"
            | "planner.notification.presented"
            | "planner.notifications.presented"
            | "planner.contests.refresh"
            | "planner.contests.mute"
            | "planner.contests.connect"
    )
}

#[tauri::command]
async fn engine_request(
    method: String,
    params: Value,
    state: State<'_, DesktopState>,
) -> Result<Value, String> {
    if !interface_command(&method) {
        return Err("This command is not available to the interface.".into());
    }
    let engine = engine(&state)?;
    tauri::async_runtime::spawn_blocking(move || {
        if method == "dictation.paste" {
            let destination = engine.request("dictation.destination", params.clone())?;
            #[cfg(windows)]
            unsafe {
                use windows_sys::Win32::UI::WindowsAndMessaging::{IsWindow, SetForegroundWindow};
                let window = destination["window"].as_u64().unwrap_or(0) as usize as _;
                if IsWindow(window) != 0 {
                    SetForegroundWindow(window);
                }
            }
        }
        if method == "models.refresh" {
            let result =
                model_catalog::refresh(params["manual"].as_bool().unwrap_or(true), |catalog| {
                    engine
                        .request("models.catalog.apply", json!({"catalog": catalog}))
                        .map(|_| ())
                })?;
            return Ok(result["status"].clone());
        }
        if method == "models.preferences" {
            return model_catalog::preferences(
                params["enabled"]
                    .as_bool()
                    .ok_or("Choose whether to check for models automatically.")?,
            );
        }
        if method == "models.catalog.status" {
            return serde_json::to_value(model_catalog::status())
                .map_err(|_| "Catalog status unavailable.".to_string());
        }
        let mut result = engine.request(&method, params)?;
        if method == "bootstrap" {
            result["engineGeneration"] = json!(engine.generation);
        }
        Ok(result)
    })
    .await
    .map_err(|_| "The operation was interrupted.".to_string())?
}

#[tauri::command]
async fn restart_engine(app: AppHandle, state: State<'_, DesktopState>) -> Result<(), String> {
    let _restart = state.restart_lock.lock().await;
    if app
        .state::<updates::Updates>()
        .installing
        .load(Ordering::Acquire)
    {
        return Err("VoicePrompt is closing to install an update.".into());
    }
    if state.quitting.load(Ordering::Acquire) {
        return Err("The app is closing.".into());
    }
    let old = {
        state
            .engine
            .lock()
            .map_err(|_| "Engine unavailable.")?
            .take()
    };
    if let Some(old) = old {
        tauri::async_runtime::spawn_blocking(move || old.shutdown())
            .await
            .map_err(|_| "Engine shutdown failed.")?;
    }
    *state
        .launch_error
        .lock()
        .map_err(|_| "Engine unavailable.")? = None;
    let replacement = spawn_engine(&app).inspect_err(|error| {
        if let Ok(mut failure) = state.launch_error.lock() {
            *failure = Some(error.clone());
        }
    })?;
    if let Some(catalog) = model_catalog::cached() {
        let catalog_engine = replacement.clone();
        thread::spawn(move || {
            let _ = catalog_engine.request("models.catalog.apply", json!({"catalog": catalog}));
        });
    }
    let generation = replacement.generation;
    *state.engine.lock().map_err(|_| "Engine unavailable.")? = Some(replacement);
    app.emit("engine-restarted", generation)
        .map_err(|_| "Cannot reconnect the interface.".to_string())
}

#[tauri::command]
fn window_action(window: WebviewWindow, action: &str) -> Result<(), String> {
    if window.label() != "main" {
        return Err("This action requires the main window.".into());
    }
    match action {
        "minimize" => without_island(window.app_handle(), || window.minimize()),
        "maximize" => {
            if window.is_maximized().unwrap_or(false) {
                window.unmaximize()
            } else {
                window.maximize()
            }
        }
        "close" => {
            hide_main(&window);
            Ok(())
        }
        _ => return Err("Unsupported window action.".into()),
    }
    .map_err(|_| "Cannot update the window.".into())
}

/// A hidden window does not tell WebView2 that nobody is looking. Saying so
/// stops layout, painting and animation while the app waits. It is not asked to
/// give up memory as well: on a full computer that sends the page to the disk,
/// and the window stays empty until it has been read back.
fn set_rendering(window: &WebviewWindow, visible: bool) {
    #[cfg(windows)]
    let _ = window.with_webview(move |webview| unsafe {
        let controller = webview.controller();
        let _ = controller.SetIsVisible(visible);
        if visible {
            draw_again(&controller);
        }
    });
    #[cfg(not(windows))]
    let _ = (window, visible);
}

/// Asks for a whole new picture. Coming back from the taskbar, a window can
/// otherwise keep the empty one it had while nobody could see it: nothing in
/// it changed, so nothing was drawn.
#[cfg(windows)]
unsafe fn draw_again(
    controller: &webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2Controller,
) {
    let _ = controller.NotifyParentWindowPositionChanged();
    let mut bounds = Default::default();
    if controller.Bounds(&mut bounds).is_ok() && bounds.bottom > bounds.top + 1 {
        let whole = bounds;
        bounds.bottom -= 1;
        let _ = controller.SetBounds(bounds);
        let _ = controller.SetBounds(whole);
    }
}

/// Windows can end the process that holds a page when memory runs out, and a
/// graphics driver can take one with it. The window would stay empty for good.
#[cfg(windows)]
fn survive_lost_page(window: &WebviewWindow) {
    let app = window.app_handle().clone();
    let label = window.label().to_string();
    let _ = window.with_webview(move |webview| unsafe {
        use webview2_com::{
            Microsoft::Web::WebView2::Win32::{
                COREWEBVIEW2_PROCESS_FAILED_KIND,
                COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED,
            },
            ProcessFailedEventHandler,
        };
        let Ok(page) = webview.controller().CoreWebView2() else {
            return;
        };
        let mut lost: Vec<Instant> = Vec::new();
        let mut token = Default::default();
        let _ = page.add_ProcessFailed(
            &ProcessFailedEventHandler::create(Box::new(move |page, args| {
                let mut kind = COREWEBVIEW2_PROCESS_FAILED_KIND::default();
                if let Some(args) = args {
                    args.ProcessFailedKind(&mut kind)?;
                }
                note_trouble(
                    &app,
                    &format!("{label}: page process failed, kind {}", kind.0),
                );
                if kind != COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED {
                    return Ok(()); // The others come back by themselves.
                }
                lost.retain(|at| at.elapsed() < Duration::from_secs(60));
                lost.push(Instant::now());
                if let (Some(page), true) = (page, lost.len() <= 3) {
                    page.Reload()?;
                }
                Ok(())
            })),
            &mut token,
        );
    });
}

/// A short list of what went wrong with the windows, for finding a fault that
/// only happens on one computer. It holds no words anyone dictated.
fn note_trouble(app: &AppHandle, what: &str) {
    let Ok(folder) = app.path().app_log_dir() else {
        return;
    };
    let _ = std::fs::create_dir_all(&folder);
    let file = folder.join("windows.log");
    let old = std::fs::read_to_string(&file).unwrap_or_default();
    let seconds = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |time| time.as_secs());
    let version = env!("CARGO_PKG_VERSION");
    let what: String = what.chars().take(900).collect();
    let mut entries: Vec<&str> = old.split_inclusive("\n\n").collect();
    let entry = format!("{seconds} {version} {what}\n\n");
    entries.push(&entry);
    let kept = entries.len().saturating_sub(30);
    let _ = std::fs::write(file, entries[kept..].concat());
}

/// A page that failed to draw says where in the program, never with what text.
#[tauri::command]
fn page_trouble(window: WebviewWindow, place: String) {
    note_trouble(
        window.app_handle(),
        &format!("{}: page stopped at {place}", window.label()),
    );
}

/// Minimizing does not hide a window as far as WebView2 can tell. It is told
/// here, both ways, so that the page rests in the taskbar and is drawn afresh
/// when it returns.
fn follow_taskbar(main: &WebviewWindow) {
    if !main.is_visible().unwrap_or(false) {
        return; // Hidden in the tray. hide_main and show_main take care of that.
    }
    let seen = !main.is_minimized().unwrap_or(false);
    let state = main.app_handle().state::<DesktopState>();
    if state.on_screen.swap(seen, Ordering::AcqRel) != seen {
        set_rendering(main, seen);
        #[cfg(windows)]
        if seen {
            // Once more when the window has settled. Some graphics drivers drop
            // what is drawn while it is still growing out of the taskbar.
            let main = main.clone();
            thread::spawn(move || {
                thread::sleep(Duration::from_millis(700));
                let _ = main.with_webview(|webview| unsafe { draw_again(&webview.controller()) });
            });
        }
    }
}

/// Windows gives the keyboard to the next window in line when one goes away.
/// That must be the app behind VoicePrompt and never the floating pill, or the
/// next dictation would have nowhere to go. Disabled windows are passed over.
fn without_island<T>(app: &AppHandle, action: impl FnOnce() -> T) -> T {
    #[cfg(windows)]
    {
        use windows_sys::Win32::UI::Input::KeyboardAndMouse::EnableWindow;
        let island = app
            .get_webview_window("overlay")
            .and_then(|window| window.hwnd().ok())
            .map(|handle| handle.0);
        if let Some(island) = island {
            unsafe { EnableWindow(island as _, 0) };
        }
        let result = action();
        if let Some(island) = island {
            unsafe { EnableWindow(island as _, 1) };
        }
        result
    }
    #[cfg(not(windows))]
    {
        let _ = app;
        action()
    }
}

fn hide_main(main: &WebviewWindow) {
    note_place(main);
    save_place(main.app_handle());
    if without_island(main.app_handle(), || main.hide()).is_ok() {
        main.app_handle()
            .state::<DesktopState>()
            .on_screen
            .store(false, Ordering::Release);
        set_rendering(main, false);
    }
}

fn show_main(main: &WebviewWindow) -> Result<(), String> {
    if main.is_minimized().unwrap_or(false) {
        let _ = main.unminimize();
    }
    main.app_handle()
        .state::<DesktopState>()
        .on_screen
        .store(true, Ordering::Release);
    set_rendering(main, true);
    main.show().map_err(|_| "Cannot open the app.")?;
    let _ = main.set_focus();
    Ok(())
}

#[tauri::command]
fn open_main(app: AppHandle, page: Option<String>) -> Result<(), String> {
    if let Some(main) = app.get_webview_window("main") {
        if show_main(&main).is_ok() {
            if let Some(page) = page {
                let _ = app.emit_to("main", "navigate", json!({"page":page}));
            }
            return Ok(());
        }
    }
    let state = app.state::<DesktopState>();
    if state.opening.swap(true, Ordering::AcqRel) {
        return Ok(()); // A second click while the window is on its way.
    }
    let opener = app.clone();
    // Building a window waits for the event loop, so it never happens on it.
    thread::spawn(move || {
        for _ in 0..20 {
            if build_main(&opener, page.as_deref()).is_ok() {
                break;
            }
            // The old window can still be closing.
            thread::sleep(Duration::from_millis(100));
        }
        opener
            .state::<DesktopState>()
            .opening
            .store(false, Ordering::Release);
    });
    Ok(())
}

/// The main window again, after rest_main took it down.
fn build_main(app: &AppHandle, page: Option<&str>) -> Result<(), String> {
    let config = app
        .config()
        .app
        .windows
        .iter()
        .find(|window| window.label == "main")
        .cloned()
        .ok_or("Main window unavailable.")?;
    let main = tauri::WebviewWindowBuilder::from_config(app, &config)
        .map_err(|_| "Cannot open the app.")?
        .visible(false)
        .initialization_script(format!(
            "window.voicepromptReopened = {};",
            json!({ "page": page })
        ))
        .build()
        .map_err(|_| "Cannot open the app.")?;
    if let Ok(mut zoom) = app.state::<DesktopState>().zoom.lock() {
        *zoom = 1.0;
    }
    #[cfg(windows)]
    survive_lost_page(&main);
    place_main(app, &main);
    show_main(&main)
}

/// The page asks for this after a while in the tray with nothing unsaved. The
/// pill, the hotkey and reminders do not need it, and it is most of the
/// memory a resting app would hold.
#[tauri::command]
fn rest_main(window: WebviewWindow) -> Result<(), String> {
    if window.label() != "main" || window.is_visible().unwrap_or(true) {
        return Err("The main window is in use.".into());
    }
    window
        .destroy()
        .map_err(|_| "Cannot close the window.".into())
}

/// The hinted drawing for this display, not a shrunken large one.
fn tray_icon(app: &AppHandle) -> tauri::image::Image<'static> {
    let scale = app
        .primary_monitor()
        .ok()
        .flatten()
        .map_or(1.0, |monitor| monitor.scale_factor());
    match (16.0 * scale).round() as u32 {
        0..=17 => tauri::include_image!("icons/tray-16.png"),
        18..=21 => tauri::include_image!("icons/tray-20.png"),
        22..=27 => tauri::include_image!("icons/tray-24.png"),
        _ => tauri::include_image!("icons/tray-32.png"),
    }
}

fn copy_last(app: &AppHandle) {
    let Ok(engine) = engine(&app.state::<DesktopState>()) else {
        return;
    };
    thread::spawn(move || {
        if let Ok(runtime) = engine.request("runtime", json!({})) {
            if let Some(text) = runtime["latestText"].as_str().filter(|t| !t.is_empty()) {
                let _ = engine.request("clipboard.copy", json!({"text": text}));
            }
        }
    });
}

fn allowed_url(text: &str) -> bool {
    let Ok(url) = url::Url::parse(text) else {
        return false;
    };
    if url.scheme() != "https"
        || !url.username().is_empty()
        || url.password().is_some()
        || url.port().is_some()
    {
        return false;
    }
    match url.host_str().unwrap_or("") {
        "codeforces.com" | "www.codeforces.com" | "leetcode.com" | "www.leetcode.com"
        | "codechef.com" | "www.codechef.com" | "atcoder.jp" | "www.atcoder.jp" => true,
        // The pages where a person makes a key of their own.
        "console.deepgram.com"
        | "dashboard.sarvam.ai"
        | "console.groq.com"
        | "aistudio.google.com"
        | "www.assemblyai.com"
        | "platform.openai.com"
        | "elevenlabs.io"
        | "portal.azure.com"
        | "portal.speechmatics.com"
        | "app.gladia.io" => true,
        "github.com" => url.path().starts_with("/MD-SOHAIL-AI/voiceprompt/releases"),
        _ => false,
    }
}

#[tauri::command]
fn open_link(app: AppHandle, url: String) -> Result<(), String> {
    if !allowed_url(&url) {
        return Err("Only links that VoicePrompt knows can be opened.".into());
    }
    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|_| "Cannot open your browser.".into())
}

#[cfg(windows)]
fn remove_island_frame(window: &WebviewWindow) -> Result<(), String> {
    let own = window
        .hwnd()
        .map_err(|_| "Island unavailable.".to_string())?
        .0 as isize;
    window
        .run_on_main_thread(move || unsafe {
            use windows_sys::Win32::UI::WindowsAndMessaging::{
                GetWindowLongPtrW, SetWindowLongPtrW, SetWindowPos, GWL_STYLE, SWP_FRAMECHANGED,
                SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SWP_NOZORDER, WS_CAPTION, WS_MAXIMIZEBOX,
                WS_MINIMIZEBOX, WS_SYSMENU, WS_THICKFRAME,
            };
            // Tao restores caption styles when applying visibility or focus
            // flags. Run after those queued operations, including hide/show.
            let style = GetWindowLongPtrW(own as _, GWL_STYLE);
            let frameless = style
                & !((WS_CAPTION | WS_SYSMENU | WS_MINIMIZEBOX | WS_MAXIMIZEBOX | WS_THICKFRAME)
                    as isize);
            if style != frameless {
                SetWindowLongPtrW(own as _, GWL_STYLE, frameless);
                SetWindowPos(
                    own as _,
                    std::ptr::null_mut(),
                    0,
                    0,
                    0,
                    0,
                    SWP_FRAMECHANGED | SWP_NOACTIVATE | SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER,
                );
            }
        })
        .map_err(|_| "Cannot remove the island window frame.".to_string())
}

#[tauri::command]
fn island_view(
    app: AppHandle,
    mode: &str,
    width: Option<f64>,
    focus: bool,
    state: State<'_, DesktopState>,
) -> Result<Value, String> {
    // A window that folds up keeps its size for a moment, but not the keyboard.
    let typing = focus && mode == "expanded";
    let window = app
        .get_webview_window("overlay")
        .ok_or("Island unavailable.")?;
    #[cfg(windows)]
    unsafe {
        use windows_sys::Win32::UI::WindowsAndMessaging::{
            GetForegroundWindow, IsWindow, SetForegroundWindow,
        };
        let own = window.hwnd().map(|handle| handle.0 as isize).unwrap_or(0);
        let foreground_before = GetForegroundWindow() as isize;
        if foreground_before != 0 && foreground_before != own {
            if let Ok(mut saved) = state.previous_focus.lock() {
                *saved = foreground_before;
            }
        }
        if !typing && foreground_before == own {
            let previous = state.previous_focus.lock().map(|saved| *saved).unwrap_or(0);
            if previous != 0 && previous != own && IsWindow(previous as _) != 0 {
                if SetForegroundWindow(previous as _) == 0 {
                    let _ = window.hide();
                }
            } else {
                // Hiding the active window lets Windows restore the previous app.
                // show() below uses the nonactivating compact/peek style.
                let _ = window.hide();
            }
        }
    }
    if mode == "hidden" {
        window.hide().map_err(|_| "Cannot hide the island.")?;
        #[cfg(windows)]
        remove_island_frame(&window)?;
        return Ok(Value::Null);
    }
    let size = island::size(mode, width).ok_or("Unsupported island view.")?;
    let screens = screens(&window);
    let mut anchor = state
        .anchor
        .lock()
        .map_err(|_| "Island position unavailable.")?;
    let screen = island::screen_for(*anchor, &screens).ok_or("Display information unavailable.")?;
    let point = *anchor.get_or_insert_with(|| island::home(&screen));
    drop(anchor);
    let _ = window.set_focusable(typing);
    let (right, up) = lay_island(&window, point, size, &screen)?;
    window.show().map_err(|_| "Cannot show the island.")?;
    if typing {
        let _ = window.set_focus();
    }
    #[cfg(windows)]
    if !typing {
        let own = window.hwnd().map(|handle| handle.0 as isize).unwrap_or(0);
        let previous = state.previous_focus.lock().map(|saved| *saved).unwrap_or(0);
        let main = app
            .get_webview_window("main")
            .filter(|main| main.is_visible().unwrap_or(false));
        let fallback = main
            .and_then(|main| main.hwnd().ok())
            .map(|handle| handle.0 as isize)
            .unwrap_or(0);
        window
            .run_on_main_thread(move || unsafe {
                use windows_sys::Win32::UI::{
                    Input::KeyboardAndMouse::{GetFocus, SetFocus},
                    WindowsAndMessaging::{
                        GetForegroundWindow, GetShellWindow, IsChild, IsWindow, SetForegroundWindow,
                    },
                };
                // A WebView can reactivate its frame during show/resize. Restore
                // the destination after those operations as well as before them.
                if GetForegroundWindow() as isize == own {
                    let target = if previous != 0 && previous != own && IsWindow(previous as _) != 0
                    {
                        previous
                    } else if fallback != 0 {
                        fallback
                    } else {
                        GetShellWindow() as isize
                    };
                    if target != 0 && target != own {
                        SetForegroundWindow(target as _);
                    }
                }
                let focused = GetFocus();
                if own != 0 && (focused as isize == own || IsChild(own as _, focused) != 0) {
                    SetFocus(std::ptr::null_mut());
                }
            })
            .map_err(|_| "Cannot release the island keyboard focus.".to_string())?;
    }
    #[cfg(windows)]
    remove_island_frame(&window)?;
    Ok(json!({"right": right, "up": up}))
}

#[tauri::command]
fn island_status(app: AppHandle) -> Result<Value, String> {
    let window = app
        .get_webview_window("overlay")
        .ok_or("Island unavailable.")?;
    let reported = window.is_focused().unwrap_or(false);
    let visible = window.is_visible().unwrap_or(false);
    let scale = window.scale_factor().unwrap_or(1.0);
    let shown = shown_island(&window)?;
    let (width, height) = (
        (shown.width / scale).round(),
        (shown.height / scale).round(),
    );
    #[cfg(windows)]
    unsafe {
        use windows_sys::Win32::UI::WindowsAndMessaging::{
            GetForegroundWindow, GetGUIThreadInfo, GetWindowLongPtrW, IsChild, GUITHREADINFO,
            GWL_EXSTYLE, GWL_STYLE, WS_CAPTION, WS_EX_NOACTIVATE, WS_EX_NOREDIRECTIONBITMAP,
            WS_MAXIMIZEBOX, WS_MINIMIZEBOX, WS_SYSMENU, WS_THICKFRAME,
        };
        let own = window
            .hwnd()
            .map_err(|_| "Island unavailable.".to_string())?
            .0 as _;
        let mut info: GUITHREADINFO = std::mem::zeroed();
        info.cbSize = std::mem::size_of_val(&info) as u32;
        let gui_available = GetGUIThreadInfo(0, &mut info) != 0;
        let style = GetWindowLongPtrW(own, GWL_EXSTYLE);
        let frame = GetWindowLongPtrW(own, GWL_STYLE)
            & (WS_CAPTION | WS_SYSMENU | WS_MINIMIZEBOX | WS_MAXIMIZEBOX | WS_THICKFRAME) as isize;
        Ok(json!({"visible":visible, "width":width, "height":height,
            "reportedFocused":reported, "foreground":GetForegroundWindow() == own,
            "keyboardFocus":gui_available && (info.hwndFocus == own || IsChild(own, info.hwndFocus) != 0),
            "nonActivating":style & WS_EX_NOACTIVATE as isize != 0,
            "noRedirectionBitmap":style & WS_EX_NOREDIRECTIONBITMAP as isize != 0,
            "nativeFrame":frame,
            "minimizable":window.is_minimizable().unwrap_or(true),
            "maximizable":window.is_maximizable().unwrap_or(true),
            "closable":window.is_closable().unwrap_or(true),
            "guiAvailable":gui_available}))
    }
    #[cfg(not(windows))]
    Ok(
        json!({"visible":visible, "width":width, "height":height, "reportedFocused":reported, "foreground":reported, "keyboardFocus":reported, "nonActivating":!reported}),
    )
}

fn screens(window: &WebviewWindow) -> Vec<island::Screen> {
    let primary = window
        .primary_monitor()
        .ok()
        .flatten()
        .map(|monitor| *monitor.position());
    let mut found: Vec<_> = window
        .available_monitors()
        .unwrap_or_default()
        .into_iter()
        .map(|monitor| {
            let area = monitor.work_area();
            let screen = island::Screen {
                left: area.position.x as f64,
                top: area.position.y as f64,
                right: area.position.x as f64 + area.size.width as f64,
                bottom: area.position.y as f64 + area.size.height as f64,
                scale: monitor.scale_factor(),
            };
            (Some(*monitor.position()) != primary, screen)
        })
        .collect();
    // The primary display is the fallback, so it comes first.
    found.sort_by_key(|(secondary, _)| *secondary);
    found.into_iter().map(|(_, screen)| screen).collect()
}

/// The window always has room for its opened size, and only its region follows
/// what the page shows. A web page that is resized draws one picture in the
/// wrong place first, so a line that unfolds would flash.
fn lay_island(
    window: &WebviewWindow,
    point: island::Point,
    size: (f64, f64),
    screen: &island::Screen,
) -> Result<(f64, f64), String> {
    let room = island::place(point, island::OPEN, screen);
    place_island(window, &room)?;
    shape_island(
        window,
        &island::within(&island::place(point, size, screen), &room),
        screen.scale,
    );
    Ok(island::lean(point, &room, screen.scale))
}

/// Everything outside this shape belongs to the windows underneath. The page
/// draws its own soft edge and shadow well inside it.
fn shape_island(window: &WebviewWindow, shape: &island::Frame, scale: f64) {
    #[cfg(windows)]
    unsafe {
        use windows_sys::Win32::Graphics::Gdi::{CreateRoundRectRgn, SetWindowRgn};
        if let Ok(hwnd) = window.hwnd() {
            let corner = (island::CORNER * scale) as i32;
            let region = CreateRoundRectRgn(
                shape.x as i32,
                shape.y as i32,
                (shape.x + shape.width) as i32 + 1,
                (shape.y + shape.height) as i32 + 1,
                corner,
                corner,
            );
            if !region.is_null() {
                // Nothing here needs painting: the page keeps its own picture.
                SetWindowRgn(hwnd.0 as _, region, 0);
            }
        }
    }
    #[cfg(not(windows))]
    let _ = (window, shape, scale);
}

/// The part of the window that the page shows now, in screen pixels.
fn shown_island(window: &WebviewWindow) -> Result<island::Frame, String> {
    let position = window
        .outer_position()
        .map_err(|_| "Island position unavailable.")?;
    let size = window
        .outer_size()
        .map_err(|_| "Island size unavailable.")?;
    #[allow(unused_mut)]
    let mut frame = island::Frame {
        x: position.x as f64,
        y: position.y as f64,
        width: size.width as f64,
        height: size.height as f64,
    };
    #[cfg(windows)]
    unsafe {
        use windows_sys::Win32::{Foundation::RECT, Graphics::Gdi::GetWindowRgnBox};
        let own = window.hwnd().map_err(|_| "Island unavailable.")?.0;
        let mut shape: RECT = std::mem::zeroed();
        if GetWindowRgnBox(own as _, &mut shape) != 0 {
            frame = island::Frame {
                x: frame.x + shape.left as f64,
                y: frame.y + shape.top as f64,
                width: (shape.right - shape.left) as f64,
                height: (shape.bottom - shape.top) as f64,
            };
        }
    }
    Ok(frame)
}

/// Move and resize in one step, so the pill never flashes in between.
fn place_island(window: &WebviewWindow, frame: &island::Frame) -> Result<(), String> {
    #[cfg(windows)]
    unsafe {
        use windows_sys::Win32::{
            Foundation::RECT,
            Graphics::Gdi::SetWindowRgn,
            UI::WindowsAndMessaging::{
                GetWindowRect, SetWindowPos, SWP_NOACTIVATE, SWP_NOOWNERZORDER, SWP_NOZORDER,
            },
        };
        let own = window.hwnd().map_err(|_| "Island unavailable.")?.0;
        let mut now: RECT = std::mem::zeroed();
        if GetWindowRect(own as _, &mut now) != 0
            && (now.left, now.top) == (frame.x as i32, frame.y as i32)
            && (now.right - now.left, now.bottom - now.top)
                == (frame.width as i32, frame.height as i32)
        {
            return Ok(());
        }
        // The old region means nothing in the new place.
        SetWindowRgn(own as _, std::ptr::null_mut(), 0);
        // Crossing to a display with another scale makes Windows resize the
        // window on the way. The second call then settles the exact frame.
        for _ in 0..2 {
            if SetWindowPos(
                own as _,
                std::ptr::null_mut(),
                frame.x as i32,
                frame.y as i32,
                frame.width as i32,
                frame.height as i32,
                SWP_NOACTIVATE | SWP_NOOWNERZORDER | SWP_NOZORDER,
            ) == 0
            {
                return Err("Cannot move the island.".into());
            }
        }
    }
    #[cfg(not(windows))]
    {
        window
            .set_size(tauri::PhysicalSize::new(frame.width, frame.height))
            .and_then(|_| window.set_position(tauri::PhysicalPosition::new(frame.x, frame.y)))
            .map_err(|_| "Cannot move the island.")?;
    }
    Ok(())
}

#[tauri::command]
fn restore_island(
    app: AppHandle,
    x: f64,
    y: f64,
    state: State<'_, DesktopState>,
) -> Result<(), String> {
    let window = app
        .get_webview_window("overlay")
        .ok_or("Island unavailable.")?;
    *state
        .anchor
        .lock()
        .map_err(|_| "Island position unavailable.")? = island::from_saved(x, y, &screens(&window));
    Ok(())
}

#[cfg(windows)]
fn pressed() -> bool {
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::{
        GetAsyncKeyState, VK_LBUTTON, VK_RBUTTON,
    };
    // Windows names the physical buttons here, and a left hand may swap them.
    unsafe { GetAsyncKeyState(VK_LBUTTON as i32) < 0 || GetAsyncKeyState(VK_RBUTTON as i32) < 0 }
}
#[cfg(not(windows))]
fn pressed() -> bool {
    false
}

/// Start a drag with nothing but the visible line in the hand. Windows keeps
/// the top of a window on the screen, and the empty room above the line would
/// hold it away from there.
#[tauri::command]
fn drag_island(app: AppHandle) -> Result<(), String> {
    let window = app
        .get_webview_window("overlay")
        .ok_or("Island unavailable.")?;
    if cfg!(windows) && !pressed() {
        return Ok(());
    }
    let scale = window.scale_factor().unwrap_or(1.0);
    let shown = shown_island(&window)?;
    place_island(&window, &shown)?;
    shape_island(&window, &island::within(&shown, &shown), scale);
    window
        .start_dragging()
        .map_err(|_| "Cannot move the island.".to_string())
}

/// Called after a drag: keep the window where it was dropped. Answers nothing
/// while it is still held.
#[tauri::command]
fn remember_island(app: AppHandle, state: State<'_, DesktopState>) -> Result<Value, String> {
    if pressed() {
        return Ok(Value::Null);
    }
    let window = app
        .get_webview_window("overlay")
        .ok_or("Island unavailable.")?;
    let scale = window.scale_factor().unwrap_or(1.0);
    let frame = shown_island(&window)?;
    let middle = island::Point {
        x: frame.x + frame.width / 2.0,
        y: frame.y + frame.height,
    };
    let screen = island::screen_for(Some(middle), &screens(&window))
        .ok_or("Display information unavailable.")?;
    let dropped = island::dropped(&frame, &screen);
    let visible = |length: f64| length / scale - 2.0 * island::MARGIN;
    let (right, up) = lay_island(
        &window,
        dropped,
        (visible(frame.width), visible(frame.height)),
        &screen,
    )?;
    *state
        .anchor
        .lock()
        .map_err(|_| "Island position unavailable.")? = Some(dropped);
    let (x, y) = island::to_saved(dropped, &screen);
    let engine = engine(&state)?;
    thread::spawn(move || {
        let _ = engine.request("island.position", json!({"x":x,"y":y}));
    });
    Ok(json!({"right": right, "up": up}))
}

#[tauri::command]
fn quit_app(app: AppHandle) {
    app.exit(0);
}

pub fn run() {
    if updates::helper_mode() {
        return;
    }
    let arguments: Vec<String> = std::env::args().skip(1).collect();
    let smoke = arguments.first().is_some_and(|arg| arg == "--smoke-test");
    let mut context = tauri::generate_context!();
    // Inspect a supplied shell before creating any WebView, speech worker,
    // hooks or user profile. Version resources alone cannot prove it embeds UI.
    if arguments.first().is_some_and(|arg| arg == "--build-info") {
        if arguments.len() != 2 {
            std::process::exit(2);
        }
        let info = json!({
            "version": env!("CARGO_PKG_VERSION"),
            "production": !tauri::is_dev(),
            "embedded_frontend": context.assets().get(&"index.html".into()).is_some(),
            "debug": cfg!(debug_assertions),
        });
        if std::fs::write(&arguments[1], info.to_string()).is_err() {
            std::process::exit(1);
        }
        return;
    }
    let acceptance = std::env::var_os("VOICEPROMPT_ACCEPTANCE_DIR")
        .map(std::path::PathBuf::from)
        .filter(|path| path.is_absolute());
    if let Some(profile) = &acceptance {
        use std::hash::{Hash, Hasher};
        let mut hasher = std::collections::hash_map::DefaultHasher::new();
        profile.hash(&mut hasher);
        context.config_mut().identifier =
            format!("app.voiceprompt.acceptance.a{:x}", hasher.finish());
        context.config_mut().app.app_directories_override = Some(
            tauri::utils::config::AppDirectoriesOverride::Root(profile.join("shell")),
        );
    }
    for window in &mut context.config_mut().app.windows {
        window.devtools = Some(false);
        if let Some(profile) = &acceptance {
            window.data_directory = Some(profile.join("webview"));
            if let Ok(port) = std::env::var("VOICEPROMPT_INSPECT_PORT")
                .unwrap_or_default()
                .parse::<u16>()
            {
                if port >= 1024 {
                    window.devtools = Some(true);
                    window.additional_browser_args = Some(format!(
                        "--remote-debugging-port={port} --remote-debugging-address=127.0.0.1"
                    ));
                }
            }
        }
    }
    let mut builder = tauri::Builder::default()
        .manage(updates::Updates::new())
        .manage(DesktopState {
            restart_lock: tauri::async_runtime::Mutex::new(()),
            engine: Mutex::new(None),
            launch_error: Mutex::new(None),
            quitting: AtomicBool::new(false),
            anchor: Mutex::new(None),
            previous_focus: Mutex::new(0),
            main_place: Mutex::new(None),
            zoom: Mutex::new(1.0),
            contents_size: Mutex::new(1.0),
            on_screen: AtomicBool::new(false),
            opening: AtomicBool::new(false),
        })
        .plugin(tauri_plugin_opener::init());
    if !smoke {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, _, _| {
            let _ = open_main(app.clone(), None);
        }));
    }
    let app = builder
        .setup(move |app| {
            if !smoke {
                updates::schedule(app.handle().clone());
            }
            if let Some(main) = app.get_webview_window("main") {
                #[cfg(windows)]
                survive_lost_page(&main);
                if !smoke {
                    read_size(app.handle());
                    place_main(app.handle(), &main);
                    let _ = show_main(&main);
                }
            }
            use tauri::{
                menu::{Menu, MenuItem, PredefinedMenuItem},
                tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
            };
            let open = MenuItem::with_id(app, "open", "Open VoicePrompt", true, None::<&str>)?;
            let copy = MenuItem::with_id(app, "copy", "Copy last transcript", true, None::<&str>)?;
            let focus = MenuItem::with_id(app, "focus", "Tasks and timers", true, None::<&str>)?;
            let settings = MenuItem::with_id(app, "settings", "Settings", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Quit VoicePrompt", true, None::<&str>)?;
            let menu = Menu::with_items(
                app,
                &[
                    &open,
                    &copy,
                    &PredefinedMenuItem::separator(app)?,
                    &focus,
                    &settings,
                    &PredefinedMenuItem::separator(app)?,
                    &quit,
                ],
            )?;
            TrayIconBuilder::new()
                .menu(&menu)
                .show_menu_on_left_click(false)
                .icon(tray_icon(app.handle()))
                .tooltip("VoicePrompt")
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        let _ = open_main(tray.app_handle().clone(), None);
                    }
                })
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "open" => {
                        let _ = open_main(app.clone(), None);
                    }
                    "focus" => {
                        let _ = open_main(app.clone(), Some("Tasks".into()));
                    }
                    "settings" => {
                        let _ = open_main(app.clone(), Some("Settings".into()));
                    }
                    "copy" => copy_last(app),
                    "quit" => app.exit(0),
                    _ => (),
                })
                .build(app)?;
            let handle = app.handle().clone();
            match spawn_engine(&handle) {
                Ok(engine) => {
                    let catalog_engine = engine.clone();
                    thread::spawn(move || {
                        if let Some(catalog) = model_catalog::cached() {
                            let _ = catalog_engine
                                .request("models.catalog.apply", json!({"catalog": catalog}));
                        }
                        let _ = model_catalog::refresh(false, |catalog| {
                            catalog_engine
                                .request("models.catalog.apply", json!({"catalog": catalog}))
                                .map(|_| ())
                        });
                    });
                    *app.state::<DesktopState>().engine.lock().unwrap() = Some(engine);
                }
                Err(error) => {
                    *app.state::<DesktopState>().launch_error.lock().unwrap() = Some(error);
                }
            }
            #[cfg(windows)]
            {
                let handle = handle.clone();
                thread::spawn(move || unsafe {
                    use windows_sys::Win32::{
                        Foundation::CloseHandle,
                        System::Threading::{CreateEventW, WaitForSingleObject},
                    };
                    let name: Vec<u16> =
                        format!("Local\\VoicePrompt.Exit.{}\0", std::process::id())
                            .encode_utf16()
                            .collect();
                    let event = CreateEventW(std::ptr::null(), 1, 0, name.as_ptr());
                    if !event.is_null() {
                        loop {
                            if WaitForSingleObject(event, 200) == 0 {
                                handle.exit(0);
                                break;
                            }
                            if handle
                                .state::<DesktopState>()
                                .quitting
                                .load(Ordering::Acquire)
                            {
                                break;
                            }
                        }
                        CloseHandle(event);
                    }
                });
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() == "main" {
                let Some(main) = window.app_handle().get_webview_window("main") else {
                    return;
                };
                match event {
                    tauri::WindowEvent::CloseRequested { api, .. } => {
                        api.prevent_close();
                        hide_main(&main);
                    }
                    tauri::WindowEvent::Moved(_) => note_place(&main),
                    tauri::WindowEvent::Resized(_)
                    | tauri::WindowEvent::ScaleFactorChanged { .. } => {
                        note_place(&main);
                        fit_contents(&main);
                        follow_taskbar(&main);
                    }
                    tauri::WindowEvent::Focused(true) => follow_taskbar(&main),
                    _ => (),
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            engine_request,
            restart_engine,
            window_action,
            open_main,
            contents_size,
            page_trouble,
            rest_main,
            open_link,
            island_view,
            island_status,
            restore_island,
            drag_island,
            remember_island,
            quit_app,
            updates::update_status,
            updates::update_check,
            updates::update_download,
            updates::update_cancel,
            updates::update_preferences,
            updates::update_install
        ])
        .build(context)
        .expect("Cannot initialize VoicePrompt desktop");
    app.run(|app, event| {
        if let tauri::RunEvent::ExitRequested { api, .. } = event {
            let state = app.state::<DesktopState>();
            if !state.quitting.swap(true, Ordering::AcqRel) {
                save_place(app);
                api.prevent_exit();
                let engine = state.engine.lock().ok().and_then(|mut e| e.take());
                let app = app.clone();
                thread::spawn(move || {
                    if let Some(engine) = engine {
                        engine.shutdown();
                    }
                    app.exit(0);
                });
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    fn idle_engine() -> Engine {
        Engine {
            generation: 1,
            input: Mutex::new(None),
            child: Mutex::new(None),
            pending: Mutex::new(HashMap::new()),
            serial: AtomicU64::new(1),
            closed: AtomicBool::new(false),
            failure: Mutex::new(None),
            job: Mutex::new(0),
        }
    }

    #[test]
    fn startup_failure_survives_eof_and_late_bootstrap() {
        let engine = idle_engine();
        let message = "Another VoicePrompt instance is running. Quit it from the system tray, then select Restart engine.";
        engine.remember_failure(&json!({"event":"fatal","payload":{"message":message}}));
        engine.disconnect();
        assert_eq!(engine.request("bootstrap", json!({})), Err(message.into()));
        assert_eq!(engine.failure_message(), message);
    }

    #[test]
    fn pending_bootstrap_gets_specific_failure() {
        let engine = idle_engine();
        let (sender, receiver) = mpsc::channel();
        engine.pending.lock().unwrap().insert(1, sender);
        engine.remember_failure(&json!({"event":"fatal","payload":{"message":"Startup failed."}}));
        engine.disconnect();
        assert_eq!(receiver.recv().unwrap(), Err("Startup failed.".into()));
        assert!(engine.pending.lock().unwrap().is_empty());
    }

    #[test]
    fn unexpected_eof_keeps_restart_guidance() {
        let engine = idle_engine();
        engine.remember_failure(&json!({"event":"fatal","payload":{"message":""}}));
        engine.disconnect();
        assert_eq!(
            engine.request("bootstrap", json!({})),
            Err(ENGINE_STOPPED.into())
        );
    }

    #[test]
    fn the_interface_cannot_reach_shell_commands() {
        for method in [
            "bootstrap",
            "record.start",
            "settings.save",
            "planner.timer.start",
            "models.select",
        ] {
            assert!(interface_command(method), "{method}");
        }
        for method in [
            "shutdown",
            "update.prepare",
            "update.cancel",
            "models.catalog.apply",
            "dictation.destination",
            "island.position",
            "planner.unknown",
            "",
        ] {
            assert!(!interface_command(method), "{method}");
        }
    }

    #[test]
    fn links_are_restricted() {
        assert!(allowed_url("https://codeforces.com/contest/123"));
        assert!(!allowed_url("https://codeforces.com.evil.test/contest/123"));
        assert!(!allowed_url("https://user:pass@codeforces.com/"));
        assert!(!allowed_url("file:///C:/Windows/System32/cmd.exe"));
        assert!(!allowed_url("https://github.com/someone/else"));
    }

    #[test]
    fn shutdown_does_not_wait_for_a_stalled_request_writer() {
        let engine = Arc::new(idle_engine());
        let guard = engine.input.lock().unwrap();
        let copy = engine.clone();
        let (sender, receiver) = mpsc::channel();
        let worker = thread::spawn(move || {
            copy.shutdown();
            let _ = sender.send(());
        });
        let result = receiver.recv_timeout(Duration::from_secs(2));
        drop(guard);
        worker.join().unwrap();
        assert!(result.is_ok());
    }
}
