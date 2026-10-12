use serde::Serialize;
use serde_json::Value;
use std::collections::{HashMap, HashSet};
use std::fs;
use std::io::{BufRead, BufReader};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use std::thread;
use tauri::{AppHandle, Emitter, Manager, State};

#[derive(Default)]
struct DownloadState {
    pids: Mutex<HashMap<String, u32>>,
    cancelled: Mutex<HashSet<String>>,
}

#[derive(Clone, Serialize)]
struct KnownFolder {
    name: String,
    path: String,
}

#[derive(Clone, Serialize)]
struct PlaylistEntry {
    index: u32,
    title: String,
    uploader: String,
    thumbnail: Option<String>,
    duration: Option<f64>,
}

#[derive(Clone, Serialize)]
struct MediaInfo {
    title: String,
    uploader: String,
    thumbnail: Option<String>,
    duration: Option<f64>,
    webpage_url: Option<String>,
    is_playlist: bool,
    playlist_count: Option<usize>,
    entries: Vec<PlaylistEntry>,
}

#[derive(Clone, Serialize)]
struct DownloadEvent {
    job_id: String,
    status: String,
    progress: Option<f64>,
    speed: Option<String>,
    eta: Option<String>,
    message: Option<String>,
    file_path: Option<String>,
}

fn event(
    job_id: &str,
    status: &str,
    progress: Option<f64>,
    speed: Option<String>,
    eta: Option<String>,
    message: Option<String>,
    file_path: Option<String>,
) -> DownloadEvent {
    DownloadEvent {
        job_id: job_id.to_string(),
        status: status.to_string(),
        progress,
        speed,
        eta,
        message,
        file_path,
    }
}

fn emit(app: &AppHandle, payload: DownloadEvent) {
    let _ = app.emit("download-event", payload);
}

fn platform_executable(name: &str) -> String {
    if cfg!(windows) {
        format!("{name}.exe")
    } else {
        name.to_string()
    }
}

fn bundled_binary(app: &AppHandle, name: &str) -> Option<PathBuf> {
    let filename = platform_executable(name);
    let relative = format!("resources/{filename}");

    if let Ok(path) = app.path().resolve(&relative, tauri::path::BaseDirectory::Resource) {
        if path.is_file() {
            return Some(path);
        }
    }

    // Development fallback: files placed in src-tauri/resources are found before PATH.
    let local = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("resources")
        .join(&filename);
    if local.is_file() {
        return Some(local);
    }
    None
}

fn command_for(app: &AppHandle, name: &str) -> Command {
    let mut command = match bundled_binary(app, name) {
        Some(path) => Command::new(path),
        None => Command::new(name),
    };

    // Tauri is a GUI application; never flash a separate console for yt-dlp.
    // CREATE_NO_WINDOW also keeps progress and metadata inspection subprocesses quiet.
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        command.creation_flags(CREATE_NO_WINDOW);
    }

    // Bundle Deno so YouTube extraction has a JS runtime even when the user
    // has not installed a separate runtime on Windows.
    if name == "yt-dlp" {
        if let Some(deno) = bundled_binary(app, "deno") {
            command
                .arg("--js-runtimes")
                .arg(format!("deno:{}", deno.to_string_lossy()));
        }
    }

    command
}

fn ffmpeg_location(app: &AppHandle) -> Option<PathBuf> {
    bundled_binary(app, "ffmpeg").and_then(|path| path.parent().map(Path::to_path_buf))
}

fn validate_url(url: &str) -> Result<(), String> {
    let lower = url.trim().to_lowercase();
    if !(lower.starts_with("https://") || lower.starts_with("http://")) {
        return Err("Use a standard http or https URL.".into());
    }
    if url.trim().len() > 8_192 {
        return Err("The URL is too long.".into());
    }
    Ok(())
}

fn engine_missing_error(name: &str) -> String {
    format!(
        "Couldn't find {name}. Install it and add it to PATH, or place its executable in src-tauri/resources before building. See README.md."
    )
}

#[tauri::command]
fn get_default_output_dir() -> Result<String, String> {
    let base = dirs::download_dir()
        .or_else(dirs::home_dir)
        .ok_or_else(|| "Couldn't locate your Downloads folder. Set a destination in Settings.".to_string())?;
    let destination = base.join("Auralis");
    fs::create_dir_all(&destination)
        .map_err(|e| format!("Couldn't create the Auralis output folder: {e}"))?;
    Ok(destination.to_string_lossy().to_string())
}

fn thumbnail_from_json(data: &Value) -> Option<String> {
    data.get("thumbnail")
        .and_then(Value::as_str)
        .map(ToString::to_string)
        .or_else(|| {
            data.get("thumbnails")
                .and_then(Value::as_array)
                .and_then(|items| {
                    items.iter().rev().find_map(|item| {
                        item.get("url").and_then(Value::as_str)
                    })
                })
                .map(ToString::to_string)
        })
}

#[tauri::command]
fn get_known_folders() -> Vec<KnownFolder> {
    let candidates: [(&str, Option<PathBuf>); 8] = [
        ("Auralis downloads", dirs::download_dir().map(|p| p.join("Auralis"))),
        ("Downloads", dirs::download_dir()),
        ("Desktop", dirs::desktop_dir()),
        ("Documents", dirs::document_dir()),
        ("Videos", dirs::video_dir()),
        ("Music", dirs::audio_dir()),
        ("Pictures", dirs::picture_dir()),
        ("Home folder", dirs::home_dir()),
    ];
    let mut folders: Vec<KnownFolder> = Vec::new();
    for (name, candidate) in candidates {
        if let Some(path) = candidate.filter(|p| p.is_dir()) {
            let path_text = path.to_string_lossy().to_string();
            let normalized = path_text.to_lowercase();
            if !folders.iter().any(|f| f.path.to_lowercase() == normalized) {
                folders.push(KnownFolder { name: name.to_string(), path: path_text });
            }
        }
    }
    folders.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    folders
}

#[tauri::command]
async fn inspect_url(app: AppHandle, url: String) -> Result<MediaInfo, String> {
    validate_url(&url)?;
    tauri::async_runtime::spawn_blocking(move || {
        let mut cmd = command_for(&app, "yt-dlp");
        cmd.args([
            "--dump-single-json",
            "--skip-download",
            "--no-warnings",
            "--flat-playlist",
            "--yes-playlist",
            "--no-call-home",
        ])
        .arg(url.trim())
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

        let output = cmd.output().map_err(|e| {
            if e.kind() == std::io::ErrorKind::NotFound {
                engine_missing_error("yt-dlp")
            } else {
                format!("Couldn't start the media inspection: {e}")
            }
        })?;
        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            return Err(clean_error(&stderr, "yt-dlp could not inspect this URL."));
        }
        let data: Value = serde_json::from_slice(&output.stdout)
            .map_err(|e| format!("The source returned unexpected metadata: {e}"))?;

        let title = data
            .get("title")
            .and_then(Value::as_str)
            .unwrap_or("Untitled media")
            .to_string();
        let uploader = data
            .get("artist")
            .and_then(Value::as_str)
            .or_else(|| data.get("uploader").and_then(Value::as_str))
            .or_else(|| data.get("channel").and_then(Value::as_str))
            .unwrap_or("Unknown creator")
            .to_string();
        let thumbnail = thumbnail_from_json(&data);
        let duration = data.get("duration").and_then(Value::as_f64);
        let webpage_url = data
            .get("webpage_url")
            .and_then(Value::as_str)
            .map(ToString::to_string);

        let data_type = data.get("_type").and_then(Value::as_str).unwrap_or_default();
        let raw_entries = data.get("entries").and_then(Value::as_array);
        let is_playlist = matches!(data_type, "playlist" | "multi_video") || raw_entries.is_some();
        let entries: Vec<PlaylistEntry> = raw_entries
            .map(|items| {
                items
                    .iter()
                    .enumerate()
                    .filter(|(_, item)| !item.is_null())
                    .map(|(position, item)| {
                        let entry_uploader = item
                            .get("artist")
                            .and_then(Value::as_str)
                            .or_else(|| item.get("uploader").and_then(Value::as_str))
                            .or_else(|| item.get("channel").and_then(Value::as_str))
                            .unwrap_or(uploader.as_str())
                            .to_string();
                        PlaylistEntry {
                            index: item
                                .get("playlist_index")
                                .and_then(Value::as_u64)
                                .and_then(|n| u32::try_from(n).ok())
                                .filter(|n| *n > 0)
                                .unwrap_or(position as u32 + 1),
                            title: item
                                .get("title")
                                .and_then(Value::as_str)
                                .unwrap_or("Untitled item")
                                .to_string(),
                            uploader: entry_uploader,
                            thumbnail: thumbnail_from_json(item),
                            duration: item
                                .get("duration")
                                .and_then(Value::as_f64)
                                .or_else(|| item.get("duration").and_then(Value::as_i64).map(|n| n as f64)),
                        }
                    })
                    .collect()
            })
            .unwrap_or_default();
        let playlist_count = if is_playlist {
            Some(
                data.get("playlist_count")
                    .and_then(Value::as_u64)
                    .filter(|count| *count > 0)
                    .map(|count| count as usize)
                    .unwrap_or(entries.len()),
            )
        } else {
            None
        };

        Ok(MediaInfo {
            title,
            uploader,
            thumbnail,
            duration,
            webpage_url,
            is_playlist,
            playlist_count,
            entries,
        })
    })
    .await
    .map_err(|e| format!("Metadata task failed: {e}"))?
}

#[tauri::command]
fn start_download(
    app: AppHandle,
    state: State<'_, DownloadState>,
    job_id: String,
    url: String,
    mode: String,
    output_dir: String,
    quality: String,
    video_quality: String,
    video_container: String,
    is_playlist: bool,
    playlist_items: Option<Vec<u32>>,
) -> Result<(), String> {
    validate_url(&url)?;
    if job_id.trim().is_empty() || job_id.len() > 100 {
        return Err("Invalid download job identifier.".into());
    }
    if mode != "audio" && mode != "video" {
        return Err("Choose either music or video mode.".into());
    }
    let quality = match quality.as_str() {
        "best" => "0",
        "320k" => "320K",
        "192k" => "192K",
        _ => "0",
    };
    let video_container = match video_container.as_str() {
        "mp4" => "mp4",
        "webm" => "webm",
        _ => "mkv",
    };
    // Resolution values are allow-listed so the UI cannot inject arbitrary yt-dlp format syntax.
    let video_height = match video_quality.as_str() {
        "2160" => Some(2160),
        "1440" => Some(1440),
        "1080" => Some(1080),
        "720" => Some(720),
        "480" => Some(480),
        "360" => Some(360),
        _ => None,
    };
    let video_format = video_height
        .map(|height| format!("bv*[height<={height}]+ba/b[height<={height}]/best[height<={height}]"))
        .unwrap_or_else(|| "bv*+ba/b".to_string());

    let mut selected_items = playlist_items.unwrap_or_default();
    if is_playlist {
        if selected_items.iter().any(|item| *item == 0) {
            return Err("Playlist item numbers must start at 1.".into());
        }
        selected_items.sort_unstable();
        selected_items.dedup();
    } else if !selected_items.is_empty() {
        return Err("Playlist item selection was provided for a single media URL.".into());
    }

    let output_path = PathBuf::from(output_dir.trim());
    if output_path.as_os_str().is_empty() {
        return Err("Choose a destination folder in Settings.".into());
    }
    fs::create_dir_all(&output_path)
        .map_err(|e| format!("Couldn't create the destination folder: {e}"))?;
    if !output_path.is_dir() {
        return Err("The selected destination isn't a folder.".into());
    }

    // Never pass a shell command string: each value is a distinct process argument.
    let output_template = if is_playlist {
        "%(playlist_title)s/%(playlist_index)02d - %(title)s [%(id)s].%(ext)s"
    } else {
        "%(title)s [%(id)s].%(ext)s"
    };
    let mut cmd = command_for(&app, "yt-dlp");
    cmd.args([
        "--newline",
        "--progress",
        "--no-overwrites",
        "--no-abort-on-error",
        "--no-call-home",
        "--paths",
    ])
    .arg(&output_path)
    .args(["--output", output_template])
    .args(["--print", "after_move:__AURALIS_FILE__%(filepath)s"]);

    if is_playlist {
        cmd.arg("--yes-playlist");
        if !selected_items.is_empty() {
            let item_spec = selected_items.iter().map(|item| item.to_string()).collect::<Vec<_>>().join(",");
            cmd.arg("--playlist-items").arg(item_spec);
        }
    } else {
        cmd.arg("--no-playlist");
    }

    if let Some(location) = ffmpeg_location(&app) {
        cmd.arg("--ffmpeg-location").arg(location);
    }

    if mode == "audio" {
        cmd.args(["--format", "bestaudio/best"])
            .args(["--extract-audio", "--audio-format", "mp3", "--audio-quality", quality])
            .args(["--embed-thumbnail", "--embed-metadata", "--convert-thumbnails", "jpg"]);
    } else {
        cmd.args([
            "--format", "bv*+ba/best",
            "--embed-metadata",
            "--embed-thumbnail",
            "--convert-thumbnails", "jpg",
            "--merge-output-format", video_container,
        ]);
    }

    cmd.arg(url.trim())
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    let child = cmd.spawn().map_err(|e| {
        if e.kind() == std::io::ErrorKind::NotFound {
            engine_missing_error("yt-dlp")
        } else {
            format!("Couldn't start yt-dlp: {e}")
        }
    })?;
    register_child(&state, &job_id, child.id())?;
    emit(&app, event(&job_id, "downloading", Some(0.0), None, None, Some("Starting downloader…".into()), None));
    thread::spawn(move || run_child(app, job_id, child));
    Ok(())
}

fn register_child(state: &DownloadState, job_id: &str, pid: u32) -> Result<(), String> {
    let mut pids = state.pids.lock().map_err(|_| "Download state is unavailable.".to_string())?;
    pids.insert(job_id.to_string(), pid);
    if let Ok(mut cancelled) = state.cancelled.lock() {
        cancelled.remove(job_id);
    }
    Ok(())
}

fn run_child(app: AppHandle, job_id: String, mut child: Child) {
    let stdout = child.stdout.take();
    let stderr = child.stderr.take();
    let path_value = std::sync::Arc::new(Mutex::new(None::<String>));

    let stdout_thread = stdout.map(|pipe| {
        let app_out = app.clone();
        let job_out = job_id.clone();
        let path_out = path_value.clone();
        thread::spawn(move || {
            for line in BufReader::new(pipe).lines().flatten() {
                if let Some(path) = line.strip_prefix("__AURALIS_FILE__") {
                    if let Ok(mut slot) = path_out.lock() {
                        *slot = Some(path.to_string());
                    }
                    emit(&app_out, event(&job_out, "downloading", None, None, None, Some(format!("Saved item: {}", path)), Some(path.to_string())));
                } else if !line.trim().is_empty() {
                    emit(&app_out, event(&job_out, "downloading", None, None, None, Some(line), None));
                }
            }
        })
    });

    let stderr_thread = stderr.map(|pipe| {
        let app_err = app.clone();
        let job_err = job_id.clone();
        thread::spawn(move || {
            for line in BufReader::new(pipe).lines().flatten() {
                if let Some((progress, speed, eta)) = parse_progress(&line) {
                    emit(&app_err, event(&job_err, "downloading", Some(progress), speed, eta, None, None));
                } else if is_meaningful_log(&line) {
                    emit(&app_err, event(&job_err, "downloading", None, None, None, Some(line), None));
                }
            }
        })
    });

    let result = child.wait();
    if let Some(handle) = stdout_thread { let _ = handle.join(); }
    if let Some(handle) = stderr_thread { let _ = handle.join(); }

    let state = app.state::<DownloadState>();
    let was_cancelled = state.cancelled.lock().map(|mut values| values.remove(&job_id)).unwrap_or(false);
    if let Ok(mut pids) = state.pids.lock() {
        pids.remove(&job_id);
    }
    let filepath = path_value.lock().ok().and_then(|slot| slot.clone());

    match result {
        Ok(status) if status.success() => {
            emit(&app, event(&job_id, "completed", Some(100.0), None, None, Some("Download completed.".into()), filepath));
        }
        Ok(_) if was_cancelled => {
            emit(&app, event(&job_id, "cancelled", None, None, None, Some("Cancelled by you.".into()), None));
        }
        Ok(status) => {
            emit(&app, event(&job_id, "failed", None, None, None, Some(format!("yt-dlp exited with status {status}. Check that the source permits downloading and that FFmpeg is installed.")), None));
        }
        Err(error) => {
            emit(&app, event(&job_id, "failed", None, None, None, Some(format!("Couldn't finish the download: {error}")), None));
        }
    }
}

fn parse_progress(line: &str) -> Option<(f64, Option<String>, Option<String>)> {
    if !line.contains("[download]") || !line.contains('%') {
        return None;
    }
    let percent_token = line.split_whitespace().find(|token| token.ends_with('%'))?;
    let value = percent_token.trim_end_matches('%').parse::<f64>().ok()?;
    let speed = line
        .split_once(" at ")
        .map(|(_, rest)| rest.split(" ETA ").next().unwrap_or(rest).trim().to_string())
        .filter(|s| !s.is_empty());
    let eta = line
        .split_once(" ETA ")
        .map(|(_, rest)| rest.split_whitespace().next().unwrap_or(rest).to_string())
        .filter(|s| !s.is_empty());
    Some((value.clamp(0.0, 100.0), speed, eta))
}

fn is_meaningful_log(line: &str) -> bool {
    let line = line.trim();
    !line.is_empty() && !line.starts_with("[download]")
}

fn clean_error(stderr: &str, fallback: &str) -> String {
    let cleaned = stderr
        .lines()
        .map(str::trim)
        .filter(|line| !line.is_empty() && !line.starts_with("WARNING:"))
        .last()
        .unwrap_or("");
    if cleaned.is_empty() { fallback.to_string() } else { cleaned.to_string() }
}

#[tauri::command]
fn cancel_download(state: State<'_, DownloadState>, job_id: String) -> Result<(), String> {
    let pid = state
        .pids
        .lock()
        .map_err(|_| "Download state is unavailable.".to_string())?
        .get(&job_id)
        .copied()
        .ok_or_else(|| "This download is no longer running.".to_string())?;
    state
        .cancelled
        .lock()
        .map_err(|_| "Download state is unavailable.".to_string())?
        .insert(job_id);

    #[cfg(windows)]
    let result = {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        let mut command = Command::new("taskkill");
        command
            .creation_flags(CREATE_NO_WINDOW)
            .args(["/PID", &pid.to_string(), "/T", "/F"])
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status()
    };
    #[cfg(not(windows))]
    let result = Command::new("kill")
        .args(["-TERM", &pid.to_string()])
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status();

    match result {
        Ok(status) if status.success() => Ok(()),
        Ok(_) => Err("The operating system couldn't stop this process.".into()),
        Err(error) => Err(format!("Couldn't cancel the download: {error}")),
    }
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_dialog::init())
        .manage(DownloadState::default())
        .invoke_handler(tauri::generate_handler![
            get_default_output_dir,
            get_known_folders,
            inspect_url,
            start_download,
            cancel_download
        ])
        .run(tauri::generate_context!())
        .expect("error while running Auralis");
}
