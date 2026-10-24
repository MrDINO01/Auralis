use serde::Serialize;
use serde_json::Value;
use std::collections::{hash_map::DefaultHasher, HashMap, HashSet};
use std::fs;
use std::hash::{Hash, Hasher};
use std::io::{BufRead, BufReader, Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use std::thread;
use std::time::{SystemTime, UNIX_EPOCH};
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
struct LocalMediaFile {
    name: String,
    path: String,
    kind: String,
    extension: String,
    size: u64,
    modified: Option<u64>,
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
        // One event roughly every quarter-second keeps the WebView responsive.
        "--progress-delta", "0.25",
        "--progress-template", "download:__AURALIS_PROGRESS__%(progress._percent_str)s|%(progress._speed_str)s|%(progress._eta_str)s",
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

    // yt-dlp normally writes its progress lines to STDOUT, not STDERR.
    // Inspect both pipes so the UI remains accurate across versions and extractors.
    let stdout_thread = stdout.map(|pipe| {
        let app_out = app.clone();
        let job_out = job_id.clone();
        let path_out = path_value.clone();
        thread::spawn(move || {
            for line in BufReader::new(pipe).lines().map_while(Result::ok) {
                if let Some(path) = line.trim().strip_prefix("__AURALIS_FILE__") {
                    if let Ok(mut slot) = path_out.lock() {
                        *slot = Some(path.to_string());
                    }
                    emit(&app_out, event(&job_out, "downloading", None, None, None, Some("Saved item; finishing…".into()), Some(path.to_string())));
                } else {
                    forward_download_line(&app_out, &job_out, &line);
                }
            }
        })
    });

    let stderr_thread = stderr.map(|pipe| {
        let app_err = app.clone();
        let job_err = job_id.clone();
        thread::spawn(move || {
            for line in BufReader::new(pipe).lines().map_while(Result::ok) {
                forward_download_line(&app_err, &job_err, &line);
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

// A single parsing path handles STDOUT, STDERR, and older yt-dlp output.
fn forward_download_line(app: &AppHandle, job_id: &str, line: &str) {
    if let Some((progress, speed, eta)) = parse_progress(line) {
        emit(app, event(job_id, "downloading", Some(progress), speed, eta, None, None));
    } else if is_processing_log(line) {
        emit(app, event(job_id, "downloading", None, None, None, Some("Finalizing media…".into()), None));
    } else if is_meaningful_log(line) {
        emit(app, event(job_id, "downloading", None, None, None, Some(line.trim().to_string()), None));
    }
}

fn parse_progress(line: &str) -> Option<(f64, Option<String>, Option<String>)> {
    let line = line.trim();
    // Explicit machine-friendly progress template avoids fragile English log parsing.
    if let Some((_, values)) = line.split_once("__AURALIS_PROGRESS__") {
        let mut fields = values.splitn(3, '|');
        let progress = parse_percentage(fields.next()?)?;
        let speed = progress_field(fields.next());
        let eta = progress_field(fields.next());
        return Some((progress, speed, eta));
    }
    // Compatibility with installations that still print standard yt-dlp lines.
    if !line.contains("[download]") || !line.contains('%') {
        return None;
    }
    let percent_token = line.split_whitespace().find(|token| token.ends_with('%'))?;
    let progress = parse_percentage(percent_token)?;
    let speed = line
        .split_once(" at ")
        .map(|(_, rest)| rest.split(" ETA ").next().unwrap_or(rest).trim().to_string())
        .filter(|text| !text.is_empty());
    let eta = line
        .split_once(" ETA ")
        .map(|(_, rest)| rest.split_whitespace().next().unwrap_or(rest).trim().to_string())
        .filter(|text| !text.is_empty());
    Some((progress, speed, eta))
}

fn parse_percentage(token: &str) -> Option<f64> {
    let value = token.trim().trim_end_matches('%').trim().parse::<f64>().ok()?;
    if value.is_finite() { Some(value.clamp(0.0, 100.0)) } else { None }
}

fn progress_field(value: Option<&str>) -> Option<String> {
    value.map(str::trim)
        .filter(|value| !value.is_empty() && *value != "NA" && *value != "N/A" && *value != "None" && *value != "--")
        .map(str::to_owned)
}

fn is_processing_log(line: &str) -> bool {
    ["[Merger]", "[ExtractAudio]", "[EmbedThumbnail]", "[Metadata]", "[VideoConvertor]", "[Fixup]", "[VideoRemuxer]", "[ModifyChapters]"].iter().any(|token| line.contains(token))
}

#[cfg(test)]
mod download_progress_tests {
    use super::{is_processing_log, parse_progress};

    #[test]
    fn machine_progress_from_stdout() {
        let (percent, speed, eta) = parse_progress("__AURALIS_PROGRESS__ 35.7%| 2.14MiB/s|00:22").unwrap();
        assert!((percent - 35.7).abs() < 0.001);
        assert_eq!(speed.as_deref(), Some("2.14MiB/s"));
        assert_eq!(eta.as_deref(), Some("00:22"));
    }

    #[test]
    fn supports_legacy_yt_dlp_format() {
        let (percent, speed, eta) = parse_progress("[download]  14.3% of 15.0MiB at 2.5MiB/s ETA 00:07").unwrap();
        assert!((percent - 14.3).abs() < 0.001);
        assert_eq!(speed.as_deref(), Some("2.5MiB/s"));
        assert_eq!(eta.as_deref(), Some("00:07"));
    }

    #[test]
    fn ignores_unrelated_lines_and_invalid_percentages() {
        assert!(parse_progress("[Merger] Merging streams").is_none());
        assert!(parse_progress("__AURALIS_PROGRESS__bad%|NA|NA").is_none());
        assert!(parse_progress("__AURALIS_PROGRESS__NaN%|NA|NA").is_none());
        assert_eq!(parse_progress("__AURALIS_PROGRESS__120%|NA|NA").unwrap().0, 100.0);
    }

    #[test]
    fn identifies_postprocessing() {
        assert!(is_processing_log("[ExtractAudio] Saving as mp3"));
        assert!(is_processing_log("[Merger] Merging formats"));
        assert!(!is_processing_log("[download] 50.0%"));
    }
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

#[tauri::command]
fn allow_pdf_file_access(app: AppHandle, path: String) -> Result<String, String> {
    // Canonicalize once so the exact path authorized by Tauri is also the path
    // used by convertFileSrc on the frontend (avoids relative path/symlink mismatches).
    let requested = PathBuf::from(&path);
    if !requested.is_file() {
        return Err("The selected PDF no longer exists. Re-import it and try again.".into());
    }
    let file = requested.canonicalize()
        .map_err(|error| format!("Couldn't resolve the selected PDF path: {error}"))?;
    let extension = file.extension().and_then(|value| value.to_str()).unwrap_or("").to_ascii_lowercase();
    if extension != "pdf" {
        return Err("The local PDF reader can only open PDF files.".into());
    }
    let metadata = fs::metadata(&file).map_err(|error| format!("Couldn't inspect the selected PDF: {error}"))?;
    if metadata.len() == 0 {
        return Err("This PDF file is empty.".into());
    }
    app.asset_protocol_scope().allow_file(&file)
        .map_err(|error| format!("Couldn't authorize this PDF for the built-in reader: {error}"))?;
    let canonical_text = file.to_string_lossy().into_owned();
    // Windows canonicalize() can return extended-length paths. Convert those to
    // ordinary drive/UNC paths for convertFileSrc, while authorizing only the same file.
    #[cfg(windows)]
    let canonical_text = if let Some(rest) = canonical_text.strip_prefix("\\\\?\\UNC\\") {
        format!("\\\\{rest}")
    } else {
        canonical_text.strip_prefix("\\\\?\\").unwrap_or(&canonical_text).to_string()
    };
    let frontend_file = PathBuf::from(&canonical_text);
    if frontend_file != file {
        app.asset_protocol_scope().allow_file(&frontend_file)
            .map_err(|error| format!("Couldn't authorize the selected PDF path for the built-in reader: {error}"))?;
    }
    Ok(canonical_text)
}

#[tauri::command]
fn allow_media_folder_access(app: AppHandle, path: String) -> Result<(), String> {
    let folder = PathBuf::from(&path);
    if !folder.is_dir() { return Err("Choose an existing media folder.".into()); }
    app.asset_protocol_scope()
        .allow_directory(folder, true)
        .map_err(|error| format!("Couldn't grant media playback access to the selected folder: {error}"))
}

#[tauri::command]
async fn extract_audio_cover_art(app: AppHandle, path: String) -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(move || -> Result<Option<String>, String> {
        let input = PathBuf::from(&path);
        if !input.is_file() { return Ok(None); }
        let metadata = match fs::metadata(&input) { Ok(value) => value, Err(_) => return Ok(None) };
        let modified_ns = metadata.modified().ok()
            .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
            .map(|duration| duration.as_nanos())
            .unwrap_or(0);
        let mut hasher = DefaultHasher::new();
        input.to_string_lossy().to_lowercase().hash(&mut hasher);
        metadata.len().hash(&mut hasher);
        modified_ns.hash(&mut hasher);
        let cache_key = hasher.finish();
        let cache_dir = match app.path().app_cache_dir() {
            Ok(path) => path.join("audio-cover-art"),
            Err(_) => return Ok(None),
        };
        if fs::create_dir_all(&cache_dir).is_err() { return Ok(None); }
        let output = cache_dir.join(format!("cover-{cache_key:016x}.jpg"));
        if output.is_file() && fs::metadata(&output).map(|m| m.len() > 0).unwrap_or(false) {
            if app.asset_protocol_scope().allow_file(&output).is_ok() {
                return Ok(Some(output.to_string_lossy().to_string()));
            }
        }
        let _ = fs::remove_file(&output);

        // Embedded artwork is exposed by FFmpeg as a video stream in many audio
        // formats (ID3/APIC, MP4 covr, FLAC picture blocks). Some files have more
        // than one video-like stream, so try a few indexed streams and stop on the
        // first valid image. Output is normalized to JPEG for consistent WebView2.
        let mut extracted = false;
        let mut last_error = String::new();
        for stream_index in 0..4 {
            let _ = fs::remove_file(&output);
            let map_specifier = format!("0:v:{stream_index}?");
            let mut command = command_for(&app, "ffmpeg");
            command.args(["-hide_banner", "-loglevel", "error", "-nostdin", "-y", "-i"])
                .arg(&input)
                .args(["-map"])
                .arg(&map_specifier)
                .args(["-frames:v", "1", "-an", "-sn", "-dn", "-vf", "scale=640:640:force_original_aspect_ratio=decrease", "-c:v", "mjpeg", "-q:v", "3"])
                .arg(&output)
                .stdout(Stdio::null())
                .stderr(Stdio::piped());
            #[cfg(windows)] {
                use std::os::windows::process::CommandExt;
                const CREATE_NO_WINDOW: u32 = 0x08000000;
                command.creation_flags(CREATE_NO_WINDOW);
            }
            let result = match command.output() {
                Ok(value) => value,
                Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
                Err(error) => { last_error = error.to_string(); continue; }
            };
            if result.status.success() && output.is_file() && fs::metadata(&output).map(|m| m.len() > 0).unwrap_or(false) {
                extracted = true;
                break;
            }
            last_error = String::from_utf8_lossy(&result.stderr).trim().to_string();
        }
        if !extracted {
            let _ = fs::remove_file(&output);
            // Missing artwork is normal and should not fail playback. Keep the
            // diagnostic only for troubleshooting; the UI uses the themed logo.
            let _ = last_error;
            return Ok(None);
        }
        if app.asset_protocol_scope().allow_file(&output).is_err() {
            let _ = fs::remove_file(&output);
            return Ok(None);
        }
        Ok(Some(output.to_string_lossy().to_string()))
    }).await.map_err(|error| format!("Cover-art extraction task failed: {error}"))?
}

fn xml_attribute(tag: &str, name: &str) -> Option<String> {
    let needle = format!("{name}=");
    let start = tag.find(&needle)? + needle.len();
    let remainder = tag[start..].trim_start();
    let quote = remainder.chars().next()?;
    if quote != '"' && quote != '\'' { return None; }
    let value = remainder.get(1..)?.split(quote).next()?.to_string();
    Some(value.replace("&amp;", "&").replace("&quot;", "\"").replace("&#39;", "'"))
}

#[tauri::command]
async fn extract_book_cover_art(app: AppHandle, path: String) -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(move || -> Result<Option<String>, String> {
        let input = PathBuf::from(&path);
        if !input.is_file() || !input.extension().and_then(|ext| ext.to_str()).is_some_and(|ext| ext.eq_ignore_ascii_case("epub")) {
            return Ok(None);
        }
        let metadata = match fs::metadata(&input) { Ok(value) => value, Err(_) => return Ok(None) };
        let modified = metadata.modified().ok().and_then(|time| time.duration_since(UNIX_EPOCH).ok()).map(|d| d.as_nanos()).unwrap_or(0);
        let mut hasher = DefaultHasher::new();
        input.to_string_lossy().to_lowercase().hash(&mut hasher);
        metadata.len().hash(&mut hasher);
        modified.hash(&mut hasher);
        let key = hasher.finish();
        let cache_dir = app.path().app_cache_dir().map_err(|e| format!("Couldn't locate the book-cover cache: {e}"))?.join("book-cover-art");
        fs::create_dir_all(&cache_dir).map_err(|e| format!("Couldn't create the book-cover cache: {e}"))?;
        if let Ok(entries) = fs::read_dir(&cache_dir) {
            for entry in entries.flatten() {
                let cached = entry.path();
                if cached.file_name().and_then(|n| n.to_str()).is_some_and(|n| n.starts_with(&format!("cover-{key:016x}.")))
                    && cached.is_file() && fs::metadata(&cached).map(|m| m.len() > 0).unwrap_or(false) {
                    if app.asset_protocol_scope().allow_file(&cached).is_ok() { return Ok(Some(cached.to_string_lossy().to_string())); }
                }
            }
        }

        let file = match fs::File::open(&input) { Ok(file) => file, Err(_) => return Ok(None) };
        let mut archive = match zip::ZipArchive::new(file) { Ok(archive) => archive, Err(_) => return Ok(None) };
        let mut container_xml = String::new();
        {
            let mut container_entry = match archive.by_name("META-INF/container.xml") { Ok(entry) => entry, Err(_) => return Ok(None) };
            if container_entry.read_to_string(&mut container_xml).is_err() { return Ok(None); }
        }
        let rootfile_tag = container_xml.find("<rootfile").and_then(|start| container_xml[start..].find('>').map(|end| &container_xml[start..start + end + 1]));
        let opf_path = match rootfile_tag.and_then(|tag| xml_attribute(tag, "full-path")) { Some(value) if !value.is_empty() => value, _ => return Ok(None) };
        let mut opf_xml = String::new();
        {
            let mut opf_entry = match archive.by_name(&opf_path) { Ok(entry) => entry, Err(_) => return Ok(None) };
            if opf_entry.read_to_string(&mut opf_xml).is_err() { return Ok(None); }
        }

        let mut items: Vec<(String, String, String, String)> = Vec::new();
        let mut offset = 0usize;
        while let Some(relative) = opf_xml[offset..].find("<item") {
            let start = offset + relative;
            let after_name = start + 5;
            if opf_xml.as_bytes().get(after_name).is_some_and(|byte| byte.is_ascii_alphanumeric() || *byte == b'-') {
                offset = after_name; continue;
            }
            let Some(end_rel) = opf_xml[start..].find('>') else { break; };
            let tag = &opf_xml[start..start + end_rel + 1];
            if let (Some(id), Some(href)) = (xml_attribute(tag, "id"), xml_attribute(tag, "href")) {
                let media_type = xml_attribute(tag, "media-type").unwrap_or_default();
                let properties = xml_attribute(tag, "properties").unwrap_or_default();
                items.push((id, href, media_type, properties));
            }
            offset = start + end_rel + 1;
        }
        let mut legacy_cover_id: Option<String> = None;
        let mut meta_offset = 0usize;
        while let Some(relative) = opf_xml[meta_offset..].find("<meta") {
            let start = meta_offset + relative;
            let Some(end_rel) = opf_xml[start..].find('>') else { break; };
            let tag = &opf_xml[start..start + end_rel + 1];
            if xml_attribute(tag, "name").is_some_and(|name| name == "cover") { legacy_cover_id = xml_attribute(tag, "content"); break; }
            meta_offset = start + end_rel + 1;
        }
        let selected = items.iter().find(|item| item.3.split_whitespace().any(|p| p == "cover-image"))
            .or_else(|| legacy_cover_id.as_ref().and_then(|id| items.iter().find(|item| &item.0 == id)))
            .or_else(|| items.iter().find(|item| item.2.starts_with("image/") && item.1.to_ascii_lowercase().contains("cover")));
        let Some((_, href, media_type, _)) = selected else { return Ok(None); };
        if !matches!(media_type.as_str(), "image/jpeg" | "image/jpg" | "image/png" | "image/webp" | "image/gif") { return Ok(None); }

        let opf_dir = opf_path.rsplit_once('/').map(|(directory, _)| directory).unwrap_or("");
        let joined = if href.starts_with('/') { href.trim_start_matches('/').to_string() } else if opf_dir.is_empty() { href.clone() } else { format!("{opf_dir}/{href}") };
        let mut safe_parts: Vec<&str> = Vec::new();
        for part in joined.split('/') {
            match part { "" | "." => {}, ".." => { safe_parts.pop(); }, _ => safe_parts.push(part) }
        }
        let member_name = safe_parts.join("/");
        let mut cover_bytes = Vec::new();
        if archive.by_name(&member_name).and_then(|mut item| {
            if item.size() > 25 * 1024 * 1024 { return Err(zip::result::ZipError::FileNotFound); }
            item.read_to_end(&mut cover_bytes).map_err(zip::result::ZipError::Io)
        }).is_err() || cover_bytes.is_empty() { return Ok(None); }
        let extension = match media_type.as_str() { "image/jpeg" | "image/jpg" => "jpg", "image/png" => "png", "image/webp" => "webp", "image/gif" => "gif", _ => return Ok(None) };
        let output = cache_dir.join(format!("cover-{key:016x}.{extension}"));
        fs::write(&output, cover_bytes).map_err(|e| format!("Couldn't cache the EPUB cover: {e}"))?;
        if app.asset_protocol_scope().allow_file(&output).is_err() { return Ok(None); }
        Ok(Some(output.to_string_lossy().to_string()))
    }).await.map_err(|error| format!("Book cover extraction task failed: {error}"))?
}

#[derive(Clone, Serialize)]
struct BookMetadataLookup {
    title: String,
    author: String,
    cover_url: Option<String>,
    year: Option<i64>,
}

#[tauri::command]
async fn lookup_book_metadata(title: String, author: Option<String>) -> Result<Option<BookMetadataLookup>, String> {
    tauri::async_runtime::spawn_blocking(move || -> Result<Option<BookMetadataLookup>, String> {
        let title = title.trim().to_string();
        if title.is_empty() { return Ok(None); }
        let mut url = reqwest::Url::parse("https://openlibrary.org/search.json").map_err(|e| e.to_string())?;
        {
            let mut query = url.query_pairs_mut();
            query.append_pair("title", &title);
            if let Some(ref author_name) = author { if !author_name.trim().is_empty() && author_name != "Imported book" { query.append_pair("author", author_name.trim()); } }
            query.append_pair("fields", "title,author_name,cover_i,first_publish_year");
            query.append_pair("limit", "5");
        }
        let client = reqwest::blocking::Client::builder().timeout(std::time::Duration::from_secs(12))
            .user_agent("Auralis Media Library/1.3 (desktop book metadata lookup)").build()
            .map_err(|e| format!("Couldn't prepare book metadata lookup: {e}"))?;
        let response = client.get(url).send().map_err(|e| format!("Couldn't reach Open Library metadata: {e}"))?
            .error_for_status().map_err(|e| format!("Open Library returned an error: {e}"))?;
        let body = response.text().map_err(|e| format!("Couldn't read book metadata: {e}"))?;
        if body.len() > 2 * 1024 * 1024 { return Err("Book metadata response exceeded the size limit.".into()); }
        let root: Value = serde_json::from_str(&body).map_err(|e| format!("Open Library returned invalid JSON: {e}"))?;
        let docs = match root.get("docs").and_then(Value::as_array) { Some(docs) => docs, None => return Ok(None) };
        let norm = |s: &str| s.to_lowercase().chars().map(|ch| if ch.is_alphanumeric() { ch } else { ' ' }).collect::<String>().split_whitespace().collect::<Vec<_>>().join(" ");
        let wanted = norm(&title);
        let mut ranked: Vec<(i32, &Value)> = docs.iter().map(|doc| {
            let got_title = doc.get("title").and_then(Value::as_str).unwrap_or("");
            let got_norm = norm(got_title);
            let cover = doc.get("cover_i").and_then(Value::as_i64).is_some();
            let mut score = if got_norm == wanted { 100 } else if !wanted.is_empty() && (got_norm.contains(&wanted) || wanted.contains(&got_norm)) { 50 } else { 0 };
            if cover { score += 20; }
            if let Some(requested_author) = author.as_deref().filter(|a| !a.trim().is_empty() && *a != "Imported book") {
                let names = doc.get("author_name").and_then(Value::as_array).map(|a| a.iter().filter_map(Value::as_str).collect::<Vec<_>>().join(" ")).unwrap_or_default();
                if norm(&names).contains(&norm(requested_author)) { score += 15; }
            }
            (score, doc)
        }).collect();
        ranked.sort_by(|a,b| b.0.cmp(&a.0));
        let Some((score, doc)) = ranked.into_iter().next().filter(|(score, _)| *score >= 50) else { return Ok(None); };
        let _ = score;
        let found_title = doc.get("title").and_then(Value::as_str).unwrap_or(&title).to_string();
        let found_author = doc.get("author_name").and_then(Value::as_array).map(|a| a.iter().filter_map(Value::as_str).collect::<Vec<_>>().join(", ")).filter(|s| !s.is_empty()).unwrap_or_else(|| author.clone().unwrap_or_default());
        let cover_url = doc.get("cover_i").and_then(Value::as_i64).map(|id| format!("https://covers.openlibrary.org/b/id/{id}-M.jpg?default=false"));
        let year = doc.get("first_publish_year").and_then(Value::as_i64);
        Ok(Some(BookMetadataLookup { title: found_title, author: found_author, cover_url, year }))
    }).await.map_err(|e| format!("Book metadata lookup failed: {e}"))?
}

#[derive(Clone, Serialize)]
struct OpenLibrarySearchResult {
    key: String,
    title: String,
    author: String,
    year: Option<i64>,
    cover_url: Option<String>,
    page_url: String,
    access: String,
    full_text_available: bool,
}

#[tauri::command]
async fn search_open_library_books(query: String) -> Result<Vec<OpenLibrarySearchResult>, String> {
    tauri::async_runtime::spawn_blocking(move || -> Result<Vec<OpenLibrarySearchResult>, String> {
        let query = query.trim().to_string();
        if query.is_empty() { return Ok(Vec::new()); }
        if query.len() > 180 { return Err("Search text is too long. Keep it under 180 characters.".into()); }
        let mut url = reqwest::Url::parse("https://openlibrary.org/search.json").map_err(|e| e.to_string())?;
        url.query_pairs_mut()
            .append_pair("q", &query)
            .append_pair("fields", "key,title,author_name,first_publish_year,cover_i,ebook_access,has_fulltext")
            .append_pair("limit", "24");
        let client = reqwest::blocking::Client::builder()
            .timeout(std::time::Duration::from_secs(15))
            .user_agent("Auralis/1.4 (open book discovery; https://openlibrary.org/developers/api)")
            .build().map_err(|e| format!("Couldn't prepare Open Library search: {e}"))?;
        let response = client.get(url).send()
            .map_err(|e| format!("Couldn't reach Open Library: {e}"))?
            .error_for_status().map_err(|e| format!("Open Library returned an error: {e}"))?;
        let body = response.text().map_err(|e| format!("Couldn't read Open Library results: {e}"))?;
        if body.len() > 8 * 1024 * 1024 { return Err("Open Library search response was unexpectedly large.".into()); }
        let root: Value = serde_json::from_str(&body).map_err(|e| format!("Open Library returned invalid JSON: {e}"))?;
        let Some(docs) = root.get("docs").and_then(Value::as_array) else { return Ok(Vec::new()); };
        let mut results = Vec::new();
        for doc in docs.iter().take(24) {
            let key = doc.get("key").and_then(Value::as_str).unwrap_or("").to_string();
            let title = doc.get("title").and_then(Value::as_str).unwrap_or("").trim().to_string();
            if title.is_empty() || !key.starts_with("/works/") { continue; }
            let author = doc.get("author_name").and_then(Value::as_array)
                .map(|items| items.iter().filter_map(Value::as_str).take(3).collect::<Vec<_>>().join(", "))
                .filter(|value| !value.is_empty()).unwrap_or_else(|| "Author not listed".into());
            let year = doc.get("first_publish_year").and_then(Value::as_i64);
            let cover_url = doc.get("cover_i").and_then(Value::as_i64)
                .map(|id| format!("https://covers.openlibrary.org/b/id/{id}-L.jpg?default=false"));
            let access = doc.get("ebook_access").and_then(Value::as_str).unwrap_or("unknown").to_string();
            let full_text_available = doc.get("has_fulltext").and_then(Value::as_bool).unwrap_or(false);
            results.push(OpenLibrarySearchResult {
                page_url: format!("https://openlibrary.org{key}"), key, title, author, year, cover_url, access, full_text_available,
            });
        }
        Ok(results)
    }).await.map_err(|error| format!("Open Library search failed: {error}"))?
}

#[tauri::command]
async fn prepare_subtitle_track(app: AppHandle, path: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || -> Result<String, String> {
        let input = PathBuf::from(&path);
        if !input.is_file() { return Err("The selected subtitle file no longer exists.".into()); }
        let extension = input.extension().and_then(|value| value.to_str()).unwrap_or("").to_ascii_lowercase();
        if !["vtt", "srt", "ass", "ssa"].contains(&extension.as_str()) {
            return Err("Choose a WebVTT, SRT, ASS or SSA subtitle file.".into());
        }
        if extension == "vtt" {
            app.asset_protocol_scope().allow_file(&input)
                .map_err(|error| format!("Couldn't authorize this subtitle file: {error}"))?;
            return Ok(input.to_string_lossy().to_string());
        }
        let metadata = fs::metadata(&input).map_err(|error| format!("Couldn't inspect the subtitle file: {error}"))?;
        if metadata.len() > 12 * 1024 * 1024 { return Err("Subtitle files larger than 12 MB aren't supported.".into()); }
        let mut hasher = DefaultHasher::new();
        input.to_string_lossy().to_lowercase().hash(&mut hasher);
        metadata.len().hash(&mut hasher);
        metadata.modified().ok().and_then(|time| time.duration_since(UNIX_EPOCH).ok()).map(|time| time.as_nanos()).unwrap_or(0).hash(&mut hasher);
        let cache_dir = app.path().app_cache_dir().map_err(|error| format!("Couldn't locate Auralis' subtitle cache: {error}"))?.join("subtitles");
        fs::create_dir_all(&cache_dir).map_err(|error| format!("Couldn't prepare the subtitle cache: {error}"))?;
        let output = cache_dir.join(format!("subtitles-{:016x}.vtt", hasher.finish()));
        if !output.is_file() || fs::metadata(&output).map(|value| value.len() == 0).unwrap_or(true) {
            let _ = fs::remove_file(&output);
            let mut command = command_for(&app, "ffmpeg");
            command.args(["-hide_banner", "-loglevel", "error", "-nostdin", "-y", "-i"])
                .arg(&input)
                .args(["-map", "0:s:0", "-c:s", "webvtt", "-f", "webvtt"])
                .arg(&output).stdout(Stdio::null()).stderr(Stdio::piped());
            #[cfg(windows)] {
                use std::os::windows::process::CommandExt;
                const CREATE_NO_WINDOW: u32 = 0x08000000;
                command.creation_flags(CREATE_NO_WINDOW);
            }
            let result = command.output().map_err(|error| {
                if error.kind() == std::io::ErrorKind::NotFound { "Couldn't find FFmpeg to convert this subtitle to WebVTT.".to_string() }
                else { format!("Couldn't start FFmpeg for subtitle conversion: {error}") }
            })?;
            if !result.status.success() || !output.is_file() || fs::metadata(&output).map(|value| value.len() == 0).unwrap_or(true) {
                let _ = fs::remove_file(&output);
                return Err(clean_error(&String::from_utf8_lossy(&result.stderr), "FFmpeg couldn't convert this subtitle file."));
            }
        }
        app.asset_protocol_scope().allow_file(&output)
            .map_err(|error| format!("Couldn't authorize the converted subtitle: {error}"))?;
        Ok(output.to_string_lossy().to_string())
    }).await.map_err(|error| format!("Subtitle conversion task failed: {error}"))?
}

#[tauri::command]
async fn prepare_audio_preview(app: AppHandle, path: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let input = PathBuf::from(&path);
        if !input.is_file() {
            return Err("The selected audio file no longer exists. Re-scan its folder and try again.".to_string());
        }
        let metadata = fs::metadata(&input).map_err(|error| format!("Couldn't inspect the audio file: {error}"))?;
        let modified_ns = metadata.modified().ok()
            .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
            .map(|duration| duration.as_nanos())
            .unwrap_or(0);
        let mut hasher = DefaultHasher::new();
        input.to_string_lossy().to_lowercase().hash(&mut hasher);
        metadata.len().hash(&mut hasher);
        modified_ns.hash(&mut hasher);
        let cache_key = hasher.finish();
        let cache_dir = app.path().app_cache_dir()
            .map_err(|error| format!("Couldn't locate Auralis' audio cache folder: {error}"))?
            .join("audio-previews");
        fs::create_dir_all(&cache_dir).map_err(|error| format!("Couldn't prepare the audio cache: {error}"))?;
        let output = cache_dir.join(format!("preview-{cache_key:016x}.mp3"));

        if !output.is_file() {
            let mut command = command_for(&app, "ffmpeg");
            command.args([
                "-hide_banner", "-loglevel", "error", "-nostdin", "-y", "-i",
            ]).arg(&input)
                .args(["-vn", "-codec:a", "libmp3lame", "-q:a", "3", "-ar", "44100", "-ac", "2"])
                .arg(&output)
                .stdout(Stdio::null())
                .stderr(Stdio::piped());
            let result = command.output().map_err(|error| {
                if error.kind() == std::io::ErrorKind::NotFound {
                    "Couldn't find FFmpeg. Install it and add it to PATH, or include ffmpeg.exe in src-tauri/resources to enable fallback playback.".to_string()
                } else {
                    format!("Couldn't start FFmpeg for audio playback: {error}")
                }
            })?;
            if !result.status.success() || !output.is_file() {
                let _ = fs::remove_file(&output);
                let stderr = String::from_utf8_lossy(&result.stderr);
                return Err(clean_error(&stderr, "FFmpeg couldn't decode this audio file into a compatible preview."));
            }
        }

        app.asset_protocol_scope().allow_file(&output)
            .map_err(|error| format!("Couldn't authorize the generated audio preview: {error}"))?;
        Ok(output.to_string_lossy().to_string())
    }).await.map_err(|error| format!("Audio preview task failed: {error}"))?
}

#[tauri::command]
async fn scan_media_folder(path: String) -> Result<Vec<LocalMediaFile>, String> {
    tauri::async_runtime::spawn_blocking(move || -> Result<Vec<LocalMediaFile>, String> {
        let root = PathBuf::from(&path);
        if !root.is_dir() { return Err("Choose an existing folder.".into()); }
        let mut pending = vec![root];
        let mut files = Vec::new();
        let photo = ["jpg", "jpeg", "png", "webp", "bmp", "gif", "tif", "tiff", "avif", "heic", "arw", "dng", "cr2", "nef", "raf"];
        let video = ["mp4", "mkv", "mov", "avi", "webm", "m4v", "mpeg", "mpg", "wmv", "flv", "ts", "m2ts", "3gp"];
        let audio = ["mp3", "wav", "flac", "m4a", "aac", "ogg", "opus", "wma", "aiff", "alac", "mid", "midi"];
        while let Some(folder) = pending.pop() {
            let entries = match fs::read_dir(&folder) { Ok(entries) => entries, Err(_) => continue };
            for entry in entries.flatten() {
                let file_type = match entry.file_type() { Ok(value) => value, Err(_) => continue };
                if file_type.is_dir() {
                    if pending.len() + files.len() < 150_000 { pending.push(entry.path()); }
                    continue;
                }
                if !file_type.is_file() { continue; }
                let file_path = entry.path();
                let extension = file_path.extension().and_then(|v| v.to_str()).unwrap_or("").to_ascii_lowercase();
                let kind = if photo.contains(&extension.as_str()) { "photo" } else if video.contains(&extension.as_str()) { "video" } else if audio.contains(&extension.as_str()) { "audio" } else { continue };
                let metadata = match entry.metadata() { Ok(value) => value, Err(_) => continue };
                let modified = metadata.modified().ok().and_then(|time| time.duration_since(std::time::UNIX_EPOCH).ok()).map(|duration| duration.as_secs());
                files.push(LocalMediaFile {
                    name: entry.file_name().to_string_lossy().to_string(),
                    path: file_path.to_string_lossy().to_string(),
                    kind: kind.to_string(), extension, size: metadata.len(), modified,
                });
                if files.len() >= 100_000 { return Err("This scan reached Auralis' 100,000-item safety limit. Choose a narrower folder and scan it separately.".into()); }
            }
        }
        files.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
        Ok(files)
    }).await.map_err(|error| format!("Media folder scan task failed: {error}"))?
}

static LAST_MEDIA_THUMBNAIL_PRUNE: AtomicU64 = AtomicU64::new(0);

fn prune_media_thumbnail_cache(cache_dir: &Path, preserve: &Path, budget_bytes: u64) {
    // Directory inspection is expensive for large caches, so throttle the sweep to once/minute.
    let now = std::time::SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_secs();
    let previous = LAST_MEDIA_THUMBNAIL_PRUNE.load(Ordering::Relaxed);
    if now.saturating_sub(previous) < 60
        || LAST_MEDIA_THUMBNAIL_PRUNE.compare_exchange(previous, now, Ordering::Relaxed, Ordering::Relaxed).is_err()
    { return; }
    let entries = match fs::read_dir(cache_dir) { Ok(value) => value, Err(_) => return };
    let mut candidates: Vec<(SystemTime, PathBuf, u64)> = Vec::new();
    let mut total_bytes = 0_u64;
    for entry in entries.flatten() {
        let path = entry.path();
        if path == preserve { continue; }
        let metadata = match entry.metadata() { Ok(value) if value.is_file() => value, _ => continue };
        let size = metadata.len();
        total_bytes = total_bytes.saturating_add(size);
        candidates.push((metadata.modified().unwrap_or(UNIX_EPOCH), path, size));
    }
    if total_bytes <= budget_bytes { return; }
    candidates.sort_by_key(|(modified, _, _)| *modified);
    for (_, path, size) in candidates {
        if total_bytes <= budget_bytes { break; }
        if fs::remove_file(&path).is_ok() { total_bytes = total_bytes.saturating_sub(size); }
    }
}

#[tauri::command]
async fn generate_media_thumbnail(app: AppHandle, path: String) -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(move || -> Result<Option<String>, String> {
        let input = PathBuf::from(&path);
        if !input.is_file() { return Ok(None); }
        let ext = input.extension().and_then(|value| value.to_str()).unwrap_or("").to_ascii_lowercase();
        let photo_exts = ["jpg", "jpeg", "png", "webp", "bmp", "gif", "tif", "tiff", "avif", "heic", "arw", "dng", "cr2", "nef", "raf"];
        let video_exts = ["mp4", "mkv", "mov", "avi", "webm", "m4v", "mpeg", "mpg", "wmv", "flv", "ts", "m2ts", "3gp"];
        let is_video = video_exts.contains(&ext.as_str());
        if !is_video && !photo_exts.contains(&ext.as_str()) { return Ok(None); }
        let metadata = match fs::metadata(&input) { Ok(value) => value, Err(_) => return Ok(None) };
        let modified = metadata.modified().ok()
            .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
            .map(|duration| duration.as_nanos()).unwrap_or(0);
        let mut hasher = DefaultHasher::new();
        input.to_string_lossy().to_lowercase().hash(&mut hasher);
        metadata.len().hash(&mut hasher);
        modified.hash(&mut hasher);
        let key = hasher.finish();
        let cache_dir = app.path().app_cache_dir()
            .map_err(|error| format!("Couldn't locate Auralis' media thumbnail cache: {error}"))?
            .join("media-thumbnails");
        fs::create_dir_all(&cache_dir).map_err(|error| format!("Couldn't create the thumbnail cache: {error}"))?;
        let output = cache_dir.join(format!("media-{key:016x}.jpg"));
        if output.is_file() && fs::metadata(&output).map(|value| value.len() > 0).unwrap_or(false) {
            prune_media_thumbnail_cache(&cache_dir, &output, 512 * 1024 * 1024);
            if app.asset_protocol_scope().allow_file(&output).is_ok() {
                return Ok(Some(output.to_string_lossy().to_string()));
            }
        }
        let _ = fs::remove_file(&output);
        let mut command = command_for(&app, "ffmpeg");
        command.args(["-hide_banner", "-loglevel", "error", "-nostdin", "-y"]);
        if is_video { command.args(["-ss", "1"]); }
        command.arg("-i").arg(&input)
            .args(["-map", "0:v:0", "-frames:v", "1", "-vf", "scale=480:480:force_original_aspect_ratio=decrease", "-q:v", "4"])
            .arg(&output).stdout(Stdio::null()).stderr(Stdio::piped());
        #[cfg(windows)] {
            use std::os::windows::process::CommandExt;
            const CREATE_NO_WINDOW: u32 = 0x08000000;
            command.creation_flags(CREATE_NO_WINDOW);
        }
        let result = match command.output() {
            Ok(value) => value,
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
            Err(_) => return Ok(None),
        };
        if !result.status.success() || !output.is_file() || fs::metadata(&output).map(|value| value.len() == 0).unwrap_or(true) {
            let _ = fs::remove_file(&output);
            return Ok(None);
        }
        prune_media_thumbnail_cache(&cache_dir, &output, 512 * 1024 * 1024);
        if app.asset_protocol_scope().allow_file(&output).is_err() {
            let _ = fs::remove_file(&output);
            return Ok(None);
        }
        Ok(Some(output.to_string_lossy().to_string()))
    }).await.map_err(|error| format!("Thumbnail generation task failed: {error}"))?
}

/// On-demand seek preview with a disk cache. The UI requests frames only while
/// hovering over a seek bar; no background mass extraction is scheduled.
#[tauri::command]
async fn generate_video_scrub_preview(app: AppHandle, path: String, seconds: f64) -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let input = PathBuf::from(&path);
        if !input.is_file() || !seconds.is_finite() || seconds < 0.0 { return Ok(None); }
        let metadata = fs::metadata(&input).map_err(|err| err.to_string())?;
        let offset = (seconds / 5.0).floor() as u64 * 5;
        let modified = metadata.modified().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map(|d| d.as_nanos()).unwrap_or(0);
        let mut hasher = DefaultHasher::new();
        input.hash(&mut hasher); metadata.len().hash(&mut hasher); modified.hash(&mut hasher); offset.hash(&mut hasher);
        let cache = app.path().app_cache_dir().map_err(|e| e.to_string())?.join("scrub-previews");
        fs::create_dir_all(&cache).map_err(|e| e.to_string())?;
        let output = cache.join(format!("seek-{:016x}.jpg", hasher.finish()));
        if !output.is_file() || fs::metadata(&output).map(|m| m.len() == 0).unwrap_or(true) {
            let result = command_for(&app, "ffmpeg")
                .args(["-hide_banner", "-loglevel", "error", "-nostdin", "-y", "-ss"])
                .arg(offset.to_string()).arg("-i").arg(&input)
                .args(["-frames:v", "1", "-vf", "scale=320:180:force_original_aspect_ratio=decrease", "-q:v", "5"])
                .arg(&output).stdout(Stdio::null()).stderr(Stdio::null()).status();
            if !result.map(|status| status.success()).unwrap_or(false) || !output.is_file() { return Ok(None); }
        }
        prune_media_thumbnail_cache(&cache, &output, 128 * 1024 * 1024);
        app.asset_protocol_scope().allow_file(&output).map_err(|err| err.to_string())?;
        Ok(Some(output.to_string_lossy().to_string()))
    }).await.map_err(|err| format!("Video preview task failed: {err}"))?
}

/// Read media stream metadata without decoding the entire media file.
/// This is optional: the UI handles missing FFprobe gracefully.
#[tauri::command]
async fn probe_local_media(app: AppHandle, path: String) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let input = PathBuf::from(&path);
        if !input.is_file() { return Err("The selected file no longer exists.".to_string()); }
        let result = command_for(&app, "ffprobe")
            .args(["-v", "error", "-show_format", "-show_streams", "-of", "json"])
            .arg(&input)
            .output()
            .map_err(|err| format!("FFprobe is unavailable: {err}"))?;
        if !result.status.success() {
            return Err(String::from_utf8_lossy(&result.stderr).chars().take(450).collect());
        }
        serde_json::from_slice::<Value>(&result.stdout)
            .map_err(|err| format!("Media information wasn't readable: {err}"))
    }).await.map_err(|err| format!("Media metadata task failed: {err}"))?
}

/// Compare two files by their actual bytes. Name, timestamp and size alone
/// never count as proof of duplication; this operation NEVER removes a file.
fn same_file_bytes(a: &Path, b: &Path) -> std::io::Result<bool> {
    let mut left = BufReader::new(fs::File::open(a)?);
    let mut right = BufReader::new(fs::File::open(b)?);
    let mut la = [0u8; 64 * 1024];
    let mut rb = [0u8; 64 * 1024];
    loop {
        let n = left.read(&mut la)?;
        if n != right.read(&mut rb)? || la[..n] != rb[..n] { return Ok(false); }
        if n == 0 { return Ok(true); }
    }
}

#[tauri::command]
async fn find_exact_duplicates(paths: Vec<String>) -> Result<Vec<Vec<String>>, String> {
    if paths.len() > 20000 { return Err("Limit duplicate scans to 20,000 items per batch.".into()); }
    tauri::async_runtime::spawn_blocking(move || {
        let mut by_size: HashMap<u64, Vec<PathBuf>> = HashMap::new();
        for path in paths {
            let input = PathBuf::from(path);
            if let Ok(metadata) = fs::metadata(&input) {
                if metadata.is_file() && metadata.len() > 0 {
                    by_size.entry(metadata.len()).or_default().push(input);
                }
            }
        }
        let mut duplicates: Vec<Vec<String>> = Vec::new();
        for (_, mut group) in by_size {
            if group.len() < 2 { continue; }
            // Stable order is useful when reviewing possible duplicates.
            group.sort();
            let mut consumed = vec![false; group.len()];
            for i in 0..group.len() {
                if consumed[i] { continue; }
                let mut exact = vec![group[i].to_string_lossy().to_string()];
                for j in (i+1)..group.len() {
                    if consumed[j] { continue; }
                    if matches!(same_file_bytes(&group[i], &group[j]), Ok(true)) {
                        consumed[j] = true;
                        exact.push(group[j].to_string_lossy().to_string());
                    }
                }
                if exact.len() > 1 { duplicates.push(exact); }
            }
        }
        duplicates.sort_by(|a,b| a[0].cmp(&b[0]));
        Ok::<_, String>(duplicates)
    }).await.map_err(|err| format!("Duplicate scan failed: {err}"))?
}

#[tauri::command]
async fn convert_media(app: AppHandle, input_path: String, output_path: String) -> Result<String, String> {
    let input = PathBuf::from(&input_path);
    let output = PathBuf::from(&output_path);
    if !input.is_file() { return Err("The source file does not exist.".into()); }
    if input == output { return Err("Choose a different output path so the original is preserved.".into()); }
    if output.exists() { return Err("The destination already exists. Choose a new filename to avoid overwriting it.".into()); }
    let input_ext = input.extension().and_then(|v| v.to_str()).unwrap_or("").to_ascii_lowercase();
    let output_ext = output.extension().and_then(|v| v.to_str()).unwrap_or("").to_ascii_lowercase();
    let allowed = ["mp4", "mkv", "mov", "avi", "webm", "mp3", "wav", "flac", "m4a", "aac", "ogg", "opus", "jpg", "jpeg", "png", "webp", "bmp", "gif", "tif", "tiff"];
    if !allowed.contains(&input_ext.as_str()) || !allowed.contains(&output_ext.as_str()) { return Err("This input or output format is not supported by the conversion tool.".into()); }
    let app_clone = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        if let Some(parent) = output.parent() { fs::create_dir_all(parent).map_err(|e| format!("Couldn't create the destination folder: {e}"))?; }
        let mut command = command_for(&app_clone, "ffmpeg");
        command.args(["-hide_banner", "-nostdin", "-n", "-i"]).arg(&input).arg(&output).stdout(Stdio::null()).stderr(Stdio::piped());
        #[cfg(windows)] { use std::os::windows::process::CommandExt; const CREATE_NO_WINDOW: u32 = 0x08000000; command.creation_flags(CREATE_NO_WINDOW); }
        let result = command.output().map_err(|error| format!("Couldn't launch FFmpeg. Make sure it is installed or bundled: {error}"))?;
        if result.status.success() { Ok(format!("Converted successfully: {}", output.file_name().and_then(|v| v.to_str()).unwrap_or("output file"))) }
        else { let stderr = String::from_utf8_lossy(&result.stderr); Err(clean_error(&stderr, "FFmpeg could not convert this file/format combination.")) }
    }).await.map_err(|error| format!("Conversion task failed: {error}"))?
}


#[tauri::command]
async fn get_standard_ebooks_feed() -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let client = reqwest::blocking::Client::builder()
            .timeout(std::time::Duration::from_secs(25))
            .user_agent("Auralis Books/1.1 (native ebook reader)")
            .build()
            .map_err(|e| format!("Couldn't prepare the public book catalog request: {e}"))?;
        let response = client
            .get("https://standardebooks.org/feeds/atom/new-releases")
            .header(reqwest::header::ACCEPT, "application/atom+xml, application/xml, text/xml")
            .send()
            .map_err(|e| format!("Couldn't reach the public book catalog: {e}"))?
            .error_for_status()
            .map_err(|e| format!("The public book catalog returned an error: {e}"))?;
        let body = response.text().map_err(|e| format!("Couldn't read the book catalog: {e}"))?;
        if body.len() > 5 * 1024 * 1024 {
            return Err("The book catalog response was unexpectedly large.".into());
        }
        if !body.contains("<feed") && !body.contains(":feed") {
            return Err("The book provider returned data in an unexpected format.".into());
        }
        Ok(body)
    })
    .await
    .map_err(|e| format!("Book catalog request failed: {e}"))?
}

#[tauri::command]
async fn download_standard_ebook(app: AppHandle, source_url: String, destination_dir: String) -> Result<String, String> {
    let url = reqwest::Url::parse(&source_url).map_err(|_| "The book download URL is invalid.".to_string())?;
    let path = url.path();
    if url.scheme() != "https"
        || url.host_str() != Some("standardebooks.org")
        || !url.username().is_empty()
        || url.password().is_some()
        || url.query().is_some()
        || !path.contains("/ebooks/")
        || !path.contains("/downloads/")
        || !path.to_ascii_lowercase().ends_with(".epub")
    {
        return Err("For safety, Auralis only downloads direct EPUB links published by Standard Ebooks' public feed.".into());
    }

    let destination = PathBuf::from(destination_dir);
    if !destination.is_dir() {
        return Err("Choose an existing folder for your book downloads.".into());
    }
    app.asset_protocol_scope().allow_directory(destination.clone(), true)
        .map_err(|e| format!("Couldn't grant access to the selected book folder: {e}"))?;

    tauri::async_runtime::spawn_blocking(move || {
        let client = reqwest::blocking::Client::builder()
            .timeout(std::time::Duration::from_secs(90))
            .user_agent("Auralis Books/1.1 (native ebook reader)")
            .redirect(reqwest::redirect::Policy::custom(|attempt| {
                let target = attempt.url();
                let target_path = target.path();
                let allowed = target.scheme() == "https"
                    && target.host_str() == Some("standardebooks.org")
                    && target_path.contains("/ebooks/")
                    && target_path.contains("/downloads/")
                    && target_path.to_ascii_lowercase().ends_with(".epub");
                if allowed && attempt.previous().len() < 5 { attempt.follow() } else { attempt.stop() }
            }))
            .build()
            .map_err(|e| format!("Couldn't prepare the book download: {e}"))?;
        let response = client
            .get(url.clone())
            .send()
            .map_err(|e| format!("The EPUB download could not be started: {e}"))?
            .error_for_status()
            .map_err(|e| format!("The book provider returned an error: {e}"))?;
        let final_url = response.url().clone();
        if final_url.scheme() != "https"
            || final_url.host_str() != Some("standardebooks.org")
            || !final_url.path().contains("/ebooks/")
            || !final_url.path().contains("/downloads/")
            || !final_url.path().to_ascii_lowercase().ends_with(".epub")
        {
            return Err("The download redirected outside the approved public ebook source.".into());
        }
        if response.content_length().is_some_and(|size| size > 200 * 1024 * 1024) {
            return Err("This ebook is larger than Auralis' 200 MB safety limit.".into());
        }
        let bytes = response.bytes().map_err(|e| format!("Couldn't read the EPUB download: {e}"))?;
        if bytes.len() < 4 || bytes.len() > 200 * 1024 * 1024 || &bytes[0..4] != b"PK\x03\x04" {
            return Err("The source did not return a valid EPUB file. Open the official edition page to check its available formats.".into());
        }
        let mut filename = final_url.path_segments().and_then(|parts| parts.last()).unwrap_or("book.epub")
            .chars()
            .map(|ch| if ch.is_ascii_alphanumeric() || matches!(ch, '.' | '-' | '_') { ch } else { '_' })
            .collect::<String>();
        if !filename.to_ascii_lowercase().ends_with(".epub") { filename.push_str(".epub"); }
        let stem = filename.trim_end_matches(".epub").trim_end_matches(".EPUB").to_string();
        let mut target = destination.join(&filename);
        let mut suffix = 2_u32;
        while target.exists() {
            target = destination.join(format!("{stem} ({suffix}).epub"));
            suffix += 1;
            if suffix > 10_000 { return Err("Too many files with the same name exist in this folder.".into()); }
        }
        let mut file = fs::OpenOptions::new().write(true).create_new(true).open(&target)
            .map_err(|e| format!("Couldn't save the EPUB in the selected folder: {e}"))?;
        if let Err(error) = file.write_all(&bytes) {
            drop(file);
            let _ = fs::remove_file(&target);
            return Err(format!("Couldn't finish saving the EPUB: {error}"));
        }
        Ok(target.to_string_lossy().to_string())
    })
    .await
    .map_err(|e| format!("Book download task failed: {e}"))?
}


/// Safe, non-destructive local FFmpeg operations for Auralis Studio.
/// Every operation uses a fixed argument template: no shell and no arbitrary arguments.
#[tauri::command]
async fn process_media(
    app: AppHandle,
    input_path: String,
    output_path: String,
    operation: String,
    start_seconds: Option<f64>,
    duration_seconds: Option<f64>,
    target_width: Option<u32>,
) -> Result<String, String> {
    let input = PathBuf::from(&input_path);
    let output = PathBuf::from(&output_path);
    if !input.is_file() { return Err("Select an existing local media file.".into()); }
    if input == output { return Err("The output must be different from the source.".into()); }
    if output.exists() { return Err("The output already exists. Choose another name.".into()); }
    let extension = |path: &Path| path.extension().and_then(|ext| ext.to_str()).unwrap_or("").to_ascii_lowercase();
    let in_ext = extension(&input);
    let out_ext = extension(&output);
    const VIDEO: &[&str] = &["mp4", "mov", "mkv", "webm", "avi", "m4v", "wmv", "flv", "ts"];
    const AUDIO: &[&str] = &["mp3", "wav", "flac", "m4a", "aac", "ogg", "opus", "wma"];
    let is_video = VIDEO.contains(&in_ext.as_str());
    let is_audio = AUDIO.contains(&in_ext.as_str());
    if !is_video && !is_audio { return Err("Choose a supported video or audio source file.".into()); }
    let start = start_seconds.unwrap_or(0.0);
    let duration = duration_seconds.unwrap_or(15.0);
    if !start.is_finite() || !(0.0..=86400.0).contains(&start) { return Err("Start time must be between 0 and 86400 seconds.".into()); }
    if !duration.is_finite() || !(0.1..=7200.0).contains(&duration) { return Err("Duration must be between 0.1 and 7200 seconds.".into()); }
    let width = target_width.unwrap_or(1280);
    if ![640, 854, 1280, 1920, 2560, 3840].contains(&width) { return Err("Choose a supported output resolution.".into()); }

    let mut args: Vec<String> = vec!["-hide_banner".into(), "-nostdin".into(), "-n".into()];
    let seek = || vec!["-ss".into(), format!("{start:.3}")];
    let len = || vec!["-t".into(), format!("{duration:.3}")];
    match operation.as_str() {
        "trim_video" if is_video && out_ext == "mp4" => {
            args.extend(seek()); args.extend(["-i".into(), input_path.clone()]); args.extend(len());
            args.extend(["-c:v", "libx264", "-preset", "veryfast", "-crf", "21", "-c:a", "aac", "-movflags", "+faststart"].iter().map(|s| s.to_string()));
        }
        "resize_video" if is_video && out_ext == "mp4" => {
            args.extend(["-i".into(), input_path.clone(), "-vf".into(), format!("scale={width}:-2:flags=bicubic"), "-c:v".into(), "libx264".into(), "-preset".into(), "veryfast".into(), "-crf".into(), "22".into(), "-c:a".into(), "aac".into()]);
        }
        "rotate_video" if is_video && out_ext == "mp4" => {
            args.extend(["-i", &input_path, "-vf", "transpose=clock", "-c:v", "libx264", "-preset", "veryfast", "-crf", "21", "-c:a", "aac"].iter().map(|s| s.to_string()));
        }
        "mute_video" if is_video && out_ext == "mp4" => {
            args.extend(["-i", &input_path, "-c:v", "copy", "-an"].iter().map(|s| s.to_string()));
        }
        "extract_audio" if is_video && out_ext == "mp3" => {
            args.extend(["-i", &input_path, "-vn", "-c:a", "libmp3lame", "-q:a", "2"].iter().map(|s| s.to_string()));
        }
        "trim_audio" if is_audio && out_ext == "mp3" => {
            args.extend(seek()); args.extend(["-i".into(), input_path.clone()]); args.extend(len());
            args.extend(["-vn", "-c:a", "libmp3lame", "-q:a", "2"].iter().map(|s| s.to_string()));
        }
        "normalize_audio" if is_audio && out_ext == "mp3" => {
            args.extend(["-i", &input_path, "-vn", "-af", "loudnorm=I=-16:LRA=11:TP=-1.5", "-c:a", "libmp3lame", "-q:a", "2"].iter().map(|s| s.to_string()));
        }
        "gif" if is_video && out_ext == "gif" && duration <= 30.0 => {
            args.extend(seek()); args.extend(["-i".into(), input_path.clone()]); args.extend(len());
            args.extend(["-vf", "fps=12,scale=640:-1:flags=lanczos", "-loop", "0"].iter().map(|s| s.to_string()));
        }
        "snapshot" if is_video && out_ext == "png" => {
            args.extend(seek());
            args.extend(["-i", &input_path, "-frames:v", "1"].iter().map(|s| s.to_string()));
        }
        "contact_sheet" if is_video && out_ext == "png" => {
            args.extend(["-i", &input_path, "-vf", "fps=1/12,scale=320:-1:flags=fast_bilinear,tile=4x3", "-frames:v", "1"].iter().map(|s| s.to_string()));
        }
        "waveform" if is_audio && out_ext == "png" => {
            args.extend(["-i", &input_path, "-filter_complex", "showwavespic=s=1600x400:colors=0x89b4fa", "-frames:v", "1"].iter().map(|s| s.to_string()));
        }
        _ => return Err("This operation does not support the selected source or output format.".into()),
    }
    args.push(output_path.clone());
    let app_clone = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        if let Some(parent) = output.parent() {
            if !parent.exists() { return Err("Select an existing output folder.".into()); }
        }
        let mut cmd = command_for(&app_clone, "ffmpeg");
        cmd.args(&args).stdout(Stdio::null()).stderr(Stdio::piped());
        #[cfg(windows)] { use std::os::windows::process::CommandExt; const CREATE_NO_WINDOW: u32 = 0x08000000; cmd.creation_flags(CREATE_NO_WINDOW); }
        let result = cmd.output().map_err(|error| format!("Couldn't start FFmpeg: {error}"))?;
        if result.status.success() && output.is_file() {
            Ok(output.to_string_lossy().to_string())
        } else {
            let error = String::from_utf8_lossy(&result.stderr);
            Err(clean_error(&error, "FFmpeg couldn't complete this operation."))
        }
    }).await.map_err(|error| format!("Studio task failed: {error}"))?
}



pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(DownloadState::default())
        .invoke_handler(tauri::generate_handler![
            get_default_output_dir,
            get_known_folders,
            inspect_url,
            start_download,
            cancel_download,
            scan_media_folder,
            probe_local_media,
            generate_video_scrub_preview,
            find_exact_duplicates,
            generate_media_thumbnail,
            allow_media_folder_access,
            allow_pdf_file_access,
            prepare_audio_preview,
            prepare_subtitle_track,
            extract_audio_cover_art,
            extract_book_cover_art,
            lookup_book_metadata,
            search_open_library_books,
            convert_media,
            process_media,
            get_standard_ebooks_feed,
            download_standard_ebook
        ])
        .run(tauri::generate_context!())
        .expect("error while running Auralis");
}
