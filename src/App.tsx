import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { invoke } from "@tauri-apps/api/core";
import { getVersion } from "@tauri-apps/api/app";
import { check } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import {
  ArrowDownToLine,
  ArrowRight,
  AudioLines,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CircleHelp,
  Clapperboard,
  Copy,
  Download,
  ExternalLink,
  FileAudio2,
  FileVideo2,
  FolderOpen,
  Gauge,
  HardDrive,
  Headphones,
  History,
  House,
  Info,
  Link2,
  ListChecks,
  LoaderCircle,
  Moon,
  Music2,
  Play,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Trash2,
  X,
  Zap,
} from "lucide-react";

type Page = "home" | "music" | "video" | "queue" | "library" | "settings";
type Mode = "audio" | "video";
type Palette = "ocean" | "lavender" | "forest" | "sunset";
type JobStatus = "queued" | "downloading" | "completed" | "failed" | "cancelled";
type UpdaterStatus = "idle" | "checking" | "current" | "available" | "downloading" | "error";
type KnownFolder = { name: string; path: string };
type PlaylistEntry = {
  index: number;
  title: string;
  uploader: string;
  thumbnail?: string | null;
  duration?: number | null;
};
type MediaInfo = {
  title: string;
  uploader: string;
  thumbnail?: string | null;
  duration?: number | null;
  webpage_url?: string | null;
  is_playlist: boolean;
  playlist_count?: number | null;
  entries: PlaylistEntry[];
};
type DownloadJob = {
  id: string;
  url: string;
  mode: Mode;
  title: string;
  uploader?: string;
  thumbnail?: string | null;
  progress: number;
  status: JobStatus;
  speed?: string;
  eta?: string;
  filePath?: string;
  message?: string;
  isPlaylist?: boolean;
  itemCount?: number;
  addedAt: number;
};
type DownloadEvent = {
  job_id: string;
  status: string;
  progress?: number | null;
  speed?: string | null;
  eta?: string | null;
  message?: string | null;
  file_path?: string | null;
};

const navItems: { id: Page; label: string; icon: typeof House }[] = [
  { id: "home", label: "Overview", icon: House },
  { id: "music", label: "Music", icon: Music2 },
  { id: "video", label: "Video", icon: Clapperboard },
  { id: "queue", label: "Download queue", icon: ListChecks },
  { id: "library", label: "Library", icon: HardDrive },
];

const paletteOptions: { id: Palette; label: string; description: string }[] = [
  { id: "ocean", label: "Ocean blue", description: "Cool and focused" },
  { id: "lavender", label: "Lavender", description: "Soft violet accents" },
  { id: "forest", label: "Forest", description: "Natural green tones" },
  { id: "sunset", label: "Sunset", description: "Warm coral accents" },
];

const initialJobs: DownloadJob[] = [];

function formatDuration(seconds?: number | null) {
  if (seconds == null || !Number.isFinite(seconds)) return "Duration unavailable";
  const s = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(s / 3600);
  const minutes = Math.floor((s % 3600) / 60);
  const remainder = s % 60;
  return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${String(remainder).padStart(2, "0")}` : `${minutes}:${String(remainder).padStart(2, "0")}`;
}

function shortPath(path?: string) {
  if (!path) return "Saved to your selected folder";
  const parts = path.replaceAll("\\", "/").split("/").filter(Boolean);
  return parts.length > 2 ? `…/${parts.slice(-2).join("/")}` : path;
}

function App() {
  const [page, setPage] = useState<Page>("home");
  const [mode, setMode] = useState<Mode>("audio");
  const [url, setUrl] = useState("");
  const [outputDir, setOutputDir] = useState("Downloads");
  const [isDark, setIsDark] = useState(false);
  const [palette, setPalette] = useState<Palette>("ocean");
  const pageContentRef = useRef<HTMLDivElement>(null);
  const [scrollControlVisible, setScrollControlVisible] = useState(false);
  const [scrollAtBottom, setScrollAtBottom] = useState(false);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<MediaInfo | null>(null);
  const [selectedPlaylistItems, setSelectedPlaylistItems] = useState<number[]>([]);
  const [jobs, setJobs] = useState<DownloadJob[]>(initialJobs);
  const [toast, setToast] = useState("");
  const [inspectError, setInspectError] = useState("");
  const [quality, setQuality] = useState("best");
  const [videoQuality, setVideoQuality] = useState("best");
  const [videoContainer, setVideoContainer] = useState("mkv");
  const [knownFolders, setKnownFolders] = useState<KnownFolder[]>([]);
  const [folderSearch, setFolderSearch] = useState("");
  const [showFolderLocations, setShowFolderLocations] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [search, setSearch] = useState("");
  const [appVersion, setAppVersion] = useState("0.5.0");
  const [updaterStatus, setUpdaterStatus] = useState<UpdaterStatus>("idle");
  const [updateMessage, setUpdateMessage] = useState("Check GitHub for the latest Auralis release.");
  const [pendingUpdate, setPendingUpdate] = useState<Awaited<ReturnType<typeof check>>>(null);
  const [updateDownloadedBytes, setUpdateDownloadedBytes] = useState(0);
  const [updateContentLength, setUpdateContentLength] = useState<number | null>(null);

  const activeCount = jobs.filter((j) => j.status === "downloading" || j.status === "queued").length;
  const completeCount = jobs.filter((j) => j.status === "completed").length;
  const visibleJobs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q ? jobs.filter((j) => `${j.title} ${j.uploader ?? ""}`.toLowerCase().includes(q)) : jobs;
  }, [jobs, search]);
  const filteredFolders = useMemo(() => {
    const q = folderSearch.trim().toLowerCase();
    return q ? knownFolders.filter((folder) => `${folder.name} ${folder.path}`.toLowerCase().includes(q)) : knownFolders;
  }, [knownFolders, folderSearch]);

  const notify = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(""), 3400);
  }, []);

  useEffect(() => {
    try {
      const savedTheme = localStorage.getItem("auralis-theme");
      if (savedTheme === "dark") setIsDark(true);
      const savedPalette = localStorage.getItem("auralis-palette");
      if (savedPalette && ["ocean", "lavender", "forest", "sunset"].includes(savedPalette)) {
        setPalette(savedPalette as Palette);
      }
      const savedJobs = localStorage.getItem("auralis-jobs");
      if (savedJobs) {
        const parsed = JSON.parse(savedJobs) as DownloadJob[];
        setJobs(parsed.map((j) => (j.status === "downloading" || j.status === "queued" ? { ...j, status: "failed", message: "The app was closed before this job finished." } : j)));
      }
      const savedDir = localStorage.getItem("auralis-output-dir");
      if (savedDir) setOutputDir(savedDir);
      const savedVideoQuality = localStorage.getItem("auralis-video-quality");
      if (savedVideoQuality && ["best", "2160", "1440", "1080", "720", "480", "360"].includes(savedVideoQuality)) setVideoQuality(savedVideoQuality);
    } catch {
      // Local preferences are optional. The app remains usable if storage is unavailable.
    }
    getVersion().then(setAppVersion).catch(() => undefined);
    let cleanup: UnlistenFn | undefined;
    listen<DownloadEvent>("download-event", (event) => {
      const e = event.payload;
      setJobs((current) => {
        const updated = current.map((job) => job.id !== e.job_id ? job : {
          ...job,
          status: (e.status as JobStatus) || job.status,
          progress: typeof e.progress === "number" ? e.progress : job.progress,
          speed: e.speed ?? job.speed,
          eta: e.eta ?? job.eta,
          message: e.message ?? job.message,
          filePath: e.file_path ?? job.filePath,
        });
        return updated;
      });
      if (e.status === "completed") notify("Download finished successfully");
      if (e.status === "failed") notify("Download failed — open the queue for details");
    }).then((unlisten) => { cleanup = unlisten; }).catch(() => {
      // Running in the browser preview? Native download events are available in the desktop build.
    });
    invoke<string>("get_default_output_dir").then((dir) => {
      setOutputDir((current) => current === "Downloads" ? dir : current);
      return invoke<KnownFolder[]>("get_known_folders");
    }).then(setKnownFolders).catch(() => undefined);
    return () => cleanup?.();
  }, [notify]);

  useEffect(() => {
    try {
      localStorage.setItem("auralis-theme", isDark ? "dark" : "light");
      localStorage.setItem("auralis-palette", palette);
      localStorage.setItem("auralis-jobs", JSON.stringify(jobs.slice(0, 80)));
      localStorage.setItem("auralis-output-dir", outputDir);
      localStorage.setItem("auralis-video-quality", videoQuality);
    } catch {
      // Preferences will be kept for this session even when persistence is unavailable.
    }
  }, [isDark, palette, jobs, outputDir, videoQuality]);

  useEffect(() => {
    const element = pageContentRef.current;
    if (!element) return;
    const refresh = () => {
      setScrollControlVisible(element.scrollHeight > element.clientHeight + 24);
      setScrollAtBottom(element.scrollTop + element.clientHeight >= element.scrollHeight - 100);
    };
    refresh();
    const observer = new ResizeObserver(refresh);
    observer.observe(element);
    if (element.firstElementChild) observer.observe(element.firstElementChild);
    return () => observer.disconnect();
  }, [page, jobs.length, preview, showAdvanced, inspectError]);

  const handlePageScroll = () => {
    const element = pageContentRef.current;
    if (!element) return;
    setScrollControlVisible(element.scrollHeight > element.clientHeight + 24);
    setScrollAtBottom(element.scrollTop + element.clientHeight >= element.scrollHeight - 100);
  };

  const movePageScroll = () => {
    const element = pageContentRef.current;
    if (!element) return;
    element.scrollTo({ top: scrollAtBottom ? 0 : element.scrollHeight, behavior: "smooth" });
  };

  const validateUrl = () => {
    const trimmed = url.trim();
    if (!trimmed) return "Paste a media link first.";
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return "Use a standard http or https link.";
      return "";
    } catch {
      return "That link doesn't look valid. Check it and try again.";
    }
  };

  const inspect = async () => {
    const validation = validateUrl();
    if (validation) { setInspectError(validation); return; }
    setBusy(true);
    setInspectError("");
    setPreview(null);
    try {
      const result = await invoke<MediaInfo>("inspect_url", { url: url.trim() });
      setPreview(result);
      setSelectedPlaylistItems(result.is_playlist ? result.entries.map((entry) => entry.index) : []);
    } catch (error) {
      const msg = String(error);
      if (msg.toLowerCase().includes("not found") || msg.toLowerCase().includes("could not locate")) {
        setInspectError("The downloader engine isn't installed yet. See README.md to add yt-dlp and FFmpeg.");
      } else {
        setInspectError(msg.replace(/^Error:\s*/, ""));
      }
    } finally {
      setBusy(false);
    }
  };

  const startDownload = async () => {
    const validation = validateUrl();
    if (validation) { setInspectError(validation); return; }
    if (!preview) { setInspectError("Inspect the link first so Auralis can identify playlists and let you choose items."); return; }
    if (preview.is_playlist && preview.entries.length > 0 && selectedPlaylistItems.length === 0) {
      setInspectError("Select at least one playlist item to continue.");
      return;
    }
    if (!outputDir.trim()) { setInspectError("Choose a destination folder in Settings first."); return; }
    const id = crypto.randomUUID();
    const selectedCount = preview.is_playlist
      ? (preview.entries.length > 0
          ? (selectedPlaylistItems.length === preview.entries.length ? (preview.playlist_count ?? preview.entries.length) : selectedPlaylistItems.length)
          : (preview.playlist_count ?? 0))
      : 1;
    const job: DownloadJob = {
      id,
      url: url.trim(),
      mode,
      title: preview.title || new URL(url.trim()).hostname.replace(/^www\./, ""),
      uploader: preview.is_playlist ? `${selectedCount} item${selectedCount === 1 ? "" : "s"} · ${preview.uploader}` : preview.uploader || "Source details will appear after inspection",
      thumbnail: preview.thumbnail,
      isPlaylist: preview.is_playlist,
      itemCount: preview.is_playlist ? selectedCount : undefined,
      progress: 0,
      status: "queued",
      addedAt: Date.now(),
    };
    const playlistItems = preview.is_playlist && selectedPlaylistItems.length < preview.entries.length
      ? selectedPlaylistItems
      : [];
    setJobs((current) => [job, ...current]);
    setPage("queue");
    setBusy(true);
    setInspectError("");
    try {
      await invoke("start_download", {
        jobId: id,
        url: url.trim(),
        mode,
        outputDir: outputDir.trim(),
        quality,
        videoQuality,
        videoContainer,
        isPlaylist: preview.is_playlist,
        playlistItems,
      });
      setJobs((current) => current.map((j) => j.id === id ? { ...j, status: "downloading" } : j));
      setUrl("");
      setPreview(null);
      setSelectedPlaylistItems([]);
      notify(preview.is_playlist ? "Added playlist to the download queue" : mode === "audio" ? "Added to the music queue" : "Added to the video queue");
    } catch (error) {
      const msg = String(error).replace(/^Error:\s*/, "");
      setJobs((current) => current.map((j) => j.id === id ? { ...j, status: "failed", message: msg } : j));
      notify(msg.toLowerCase().includes("not found") ? "Install yt-dlp and FFmpeg to enable downloads" : "Couldn't start the download");
    } finally {
      setBusy(false);
    }
  };

  const browseFolder = async () => {
    try {
      const selected = await openDialog({
        directory: true,
        multiple: false,
        title: "Choose Auralis download folder",
        ...(outputDir.trim() ? { defaultPath: outputDir.trim() } : {}),
      });
      if (typeof selected === "string" && selected.trim()) {
        setOutputDir(selected);
        setShowFolderLocations(false);
        notify("Download folder updated");
      }
    } catch (error) {
      notify(`Couldn't open the folder picker: ${String(error).replace(/^Error:\s*/, "")}`);
    }
  };

  const chooseKnownFolder = (folder: KnownFolder) => {
    setOutputDir(folder.path);
    setFolderSearch("");
    setShowFolderLocations(false);
    notify(`Download location set to ${folder.name}`);
  };

  const cancelJob = async (jobId: string) => {
    try {
      await invoke("cancel_download", { jobId });
      setJobs((current) => current.map((j) => j.id === jobId ? { ...j, status: "cancelled", message: "Cancelled by you." } : j));
      notify("Download cancelled");
    } catch (error) {
      notify(String(error).replace(/^Error:\s*/, ""));
    }
  };

  const clearFinished = () => {
    setJobs((current) => current.filter((j) => j.status === "downloading" || j.status === "queued"));
    notify("Finished items cleared from the queue");
  };

  const copyPath = async (path?: string) => {
    if (!path) return;
    try { await navigator.clipboard.writeText(path); notify("File path copied"); }
    catch { notify("Couldn't copy the file path"); }
  };

  const checkForUpdates = async () => {
    setUpdaterStatus("checking");
    setUpdateMessage("Checking the latest signed release…");
    setPendingUpdate(null);
    try {
      const version = await getVersion().catch(() => appVersion);
      setAppVersion(version);
      const update = await check();
      if (!update) {
        setUpdaterStatus("current");
        setUpdateMessage(`You're up to date — Auralis ${version}.`);
        return;
      }
      setPendingUpdate(update);
      setUpdaterStatus("available");
      setUpdateMessage(`Auralis ${update.version} is available.${update.body ? ` ${update.body}` : ""}`);
    } catch (error) {
      setUpdaterStatus("error");
      setUpdateMessage(`Couldn't check for updates. ${error instanceof Error ? error.message : String(error)}`);
    }
  };

  const installUpdate = async () => {
    if (!pendingUpdate) return;
    setUpdaterStatus("downloading");
    setUpdateDownloadedBytes(0);
    setUpdateContentLength(null);
    setUpdateMessage(`Downloading Auralis ${pendingUpdate.version}…`);
    try {
      await pendingUpdate.downloadAndInstall((event) => {
        if (event.event === "Started") {
          setUpdateContentLength(event.data.contentLength ?? null);
        } else if (event.event === "Progress") {
          setUpdateDownloadedBytes((total) => total + event.data.chunkLength);
        }
      });
      setUpdateMessage("Update installed. Restarting Auralis…");
      await relaunch();
    } catch (error) {
      setUpdaterStatus("error");
      setUpdateMessage(`Update failed. ${error instanceof Error ? error.message : String(error)}`);
    }
  };

  const updateProgress = updateContentLength && updateContentLength > 0
    ? Math.min(100, Math.round((updateDownloadedBytes / updateContentLength) * 100))
    : null;

  const pageTitle = page === "home" ? "Overview" : navItems.find((n) => n.id === page)?.label ?? "Settings";
  const pageSubtitle: Record<Page, string> = {
    home: "Everything you want to keep, in one calm workspace.",
    music: "Save audio with embedded artwork and available metadata.",
    video: "Keep supported videos at the best available source quality.",
    queue: "Track progress, check status, and manage active downloads.",
    library: "Your completed downloads, neatly collected.",
    settings: "Make Auralis feel like yours.",
  };

  return (
    <div className={`app-shell ${isDark ? "theme-dark" : "theme-light"} palette-${palette}`}>
      <aside className="sidebar">
        <div className="brand-lockup">
          <div className="brand-mark"><AudioLines size={21} strokeWidth={2.1} /></div>
          <div className="brand-copy"><span>AURALIS</span><small>MEDIA STUDIO</small></div>
          <button className="icon-button sidebar-more" aria-label="Open settings" title="Settings" onClick={() => setPage("settings")}><Settings2 size={18} /></button>
        </div>
        <div className="sidebar-divider" />
        <p className="nav-caption">WORKSPACE</p>
        <nav className="main-nav">
          {navItems.map((item) => {
            const Icon = item.icon;
            return <button key={item.id} className={`nav-item ${page === item.id ? "active" : ""}`} onClick={() => { setPage(item.id); if (item.id === "music") setMode("audio"); if (item.id === "video") setMode("video"); }}>
              <Icon size={18} strokeWidth={1.8} /><span>{item.label}</span>
              {item.id === "queue" && activeCount > 0 && <span className="nav-count">{activeCount}</span>}
              {page === item.id && <motion.span className="nav-active-line" layoutId="nav-active" transition={{ type: "spring", stiffness: 360, damping: 30 }} />}
            </button>;
          })}
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-note">
            <div className="note-icon"><ShieldCheck size={17} /></div>
            <div><strong>Made for your library</strong><p>Save media you're allowed to keep.</p></div>
          </div>
          <button className={`nav-item ${page === "settings" ? "active" : ""}`} onClick={() => setPage("settings")}><Settings2 size={18} strokeWidth={1.8} /><span>Settings</span></button>
          <div className="sidebar-user creator-card">
            <div className="avatar credit-avatar">SC</div>
            <div className="user-copy creator-copy"><strong>Shevon Charles</strong><a className="creator-email" href="mailto:shevoncharles01@gmail.com" title="Email Shevon Charles">shevoncharles01@gmail.com</a></div>
            <button className="icon-button" onClick={() => setIsDark((v) => !v)} aria-label="Toggle light or dark appearance" title={isDark ? "Switch to light" : "Switch to dark"}>{isDark ? <Sun size={17} /> : <Moon size={17} />}</button>
          </div>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="breadcrumbs"><span>Workspace</span><span className="crumb-slash">/</span><strong>{pageTitle}</strong></div>
          <div className="topbar-right">
            <div className="engine-status"><span className="status-dot" /> Local engine</div>
            <button className="icon-button top-help" title="About Auralis" onClick={() => notify("Auralis is a local-first media workspace. See README.md for setup and supported uses.")}><CircleHelp size={18} /></button>
            <button className="icon-button settings-shortcut" onClick={() => setPage("settings")} aria-label="Open settings" title="Settings"><Settings2 size={18}/></button>
          </div>
        </header>

        <div className="page-content" ref={pageContentRef} onScroll={handlePageScroll}>
          <AnimatePresence mode="wait">
            <motion.section key={page} className="page-view" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -5 }} transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}>
              <div className="page-heading">
                <div><p className="eyebrow">YOUR PERSONAL MEDIA SPACE</p><h1>{pageTitle}</h1><p className="page-description">{pageSubtitle[page]}</p></div>
                {page !== "settings" && <button className="button button-secondary button-compact" onClick={() => { setPage("home"); setUrl(""); setPreview(null); setInspectError(""); }}><Plus size={16} /> New download</button>}
              </div>

              {page === "home" && <>
                <div className="welcome-banner">
                  <div className="welcome-content"><h2>Your media.<br /><em>Your way.</em></h2><p>Bring a link. Choose your format. Let Auralis do the busy work.</p><button className="button button-primary" onClick={() => { setPage("music"); setMode("audio"); }}><ArrowDownToLine size={17} /> Start a download <ArrowRight size={15} /></button></div>
                  <div className="banner-art" aria-hidden="true"><div className="orbit orbit-one"/><div className="orbit orbit-two"/><div className="art-disc"><div className="disc-label"><AudioLines size={30}/></div></div><div className="float-card float-card-top"><Music2 size={15}/><span>Music</span><CheckCircle2 size={14}/></div><div className="float-card float-card-bottom"><Clapperboard size={15}/><span>Video</span><span className="tiny-wave"><i/><i/><i/><i/><i/></span></div><div className="spark spark-a">✳</div><div className="spark spark-b">✦</div></div>
                </div>

                <div className="section-title-row"><div><h3>Quick start</h3><p>Choose a workflow to get moving.</p></div><span className="section-hint">TWO WAYS TO SAVE</span></div>
                <div className="workflow-grid">
                  <motion.button whileHover={{ y: -3 }} whileTap={{ scale: 0.985 }} className="workflow-card music-card" onClick={() => { setPage("music"); setMode("audio"); }}><div className="workflow-icon"><Headphones size={22}/></div><div className="workflow-copy"><span className="card-kicker">AUDIO WORKFLOW</span><h3>Keep the music</h3><p>MP3 export with embedded artwork and metadata when available.</p><span className="card-link">Open music tools <ArrowRight size={14}/></span></div><div className="mini-art music-mini"><div/><div/><div/><div/><div/></div></motion.button>
                  <motion.button whileHover={{ y: -3 }} whileTap={{ scale: 0.985 }} className="workflow-card video-card" onClick={() => { setPage("video"); setMode("video"); }}><div className="workflow-icon video-icon"><Clapperboard size={22}/></div><div className="workflow-copy"><span className="card-kicker">VIDEO WORKFLOW</span><h3>Keep the moment</h3><p>Best available source streams, merged when the site provides them.</p><span className="card-link">Open video tools <ArrowRight size={14}/></span></div><div className="mini-art video-mini"><span><Play size={20} fill="currentColor"/></span><i/><i/><i/></div></motion.button>
                </div>

                <div className="section-title-row recent-heading"><div><h3>Recent activity</h3><p>Your latest downloads, without the clutter.</p></div><button className="text-button" onClick={() => setPage("queue")}>View queue <ArrowRight size={14}/></button></div>
                {jobs.length === 0 ? <div className="empty-recent"><div className="empty-icon"><History size={22}/></div><div><strong>A clean slate.</strong><p>Your completed downloads will show up here when you start saving media.</p></div><button className="button button-secondary button-compact" onClick={() => setPage("queue")}>Open queue</button></div> : <div className="recent-list">{jobs.slice(0, 4).map((job) => <JobRow key={job.id} job={job} onCancel={cancelJob} onCopy={copyPath}/>)}</div>}
              </>}

              {(page === "music" || page === "video") && <div className="download-workspace">
                <div className="form-panel">
                  <div className="panel-header"><div className={`panel-icon ${mode === "video" ? "panel-icon-video" : ""}`}>{mode === "audio" ? <Music2 size={20}/> : <Clapperboard size={20}/>}</div><div><h2>{mode === "audio" ? "Audio downloader" : "Video downloader"}</h2><p>{mode === "audio" ? "Metadata and cover art included when supplied by the source." : "Select a container, then use the best available media streams."}</p></div></div>
                  <div className="mode-switch" role="tablist" aria-label="Download type">
                    <button role="tab" aria-selected={mode === "audio"} className={mode === "audio" ? "selected" : ""} onClick={() => { setMode("audio"); setPage("music"); setPreview(null); setSelectedPlaylistItems([]); }}><AudioLines size={16}/> Music</button>
                    <button role="tab" aria-selected={mode === "video"} className={mode === "video" ? "selected" : ""} onClick={() => { setMode("video"); setPage("video"); setPreview(null); setSelectedPlaylistItems([]); }}><Clapperboard size={16}/> Video</button>
                  </div>
                  <label className="field-label" htmlFor="media-url">Media link</label>
                  <div className="url-input-wrap"><Link2 size={18}/><input id="media-url" value={url} onChange={(e) => { setUrl(e.target.value); setInspectError(""); setPreview(null); setSelectedPlaylistItems([]); }} onKeyDown={(e) => { if (e.key === "Enter") void inspect(); }} placeholder="Paste a link from a supported site…"/><button className="paste-button" onClick={async () => { try { setUrl(await navigator.clipboard.readText()); setInspectError(""); setPreview(null); setSelectedPlaylistItems([]); } catch { notify("Clipboard access wasn't available. Paste with Ctrl+V."); } }}>Paste</button></div>
                  <p className="field-hint"><Info size={13}/> Only download content you own or have permission to save.</p>
                  {inspectError && <motion.div className="inline-error" initial={{ opacity: 0, y: -3 }} animate={{ opacity: 1, y: 0 }}><Info size={15}/><span>{inspectError}</span></motion.div>}

                  <div className="preview-actions"><button className="button button-secondary" disabled={busy || !url.trim()} onClick={() => void inspect()}>{busy ? <LoaderCircle size={16} className="spin"/> : <Search size={16}/>} Inspect link</button><button className="button button-primary" disabled={busy || !url.trim() || !preview || Boolean(preview.is_playlist && preview.entries.length > 0 && selectedPlaylistItems.length === 0)} onClick={() => void startDownload()}><ArrowDownToLine size={16}/> {preview?.is_playlist ? (preview.entries.length > 0 && selectedPlaylistItems.length < preview.entries.length ? `Download ${selectedPlaylistItems.length} selected` : "Download playlist") : `Download ${mode === "audio" ? "audio" : "video"}`}</button></div>

                  <AnimatePresence>
                    {preview && !preview.is_playlist && <motion.div className="source-preview" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }}><div className="preview-thumb">{preview.thumbnail ? <img src={preview.thumbnail} alt="Media thumbnail"/> : mode === "audio" ? <Music2 size={26}/> : <Clapperboard size={26}/>}</div><div className="preview-info"><span className="success-overline"><CheckCircle2 size={13}/> SOURCE FOUND</span><strong>{preview.title}</strong><p>{preview.uploader || "Unknown creator"} <span>·</span> {formatDuration(preview.duration)}</p></div><CheckCircle2 className="preview-check" size={19}/></motion.div>}
                    {preview?.is_playlist && <motion.div className="playlist-preview" initial={{ opacity: 0, y: 7 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -5 }}>
                      <div className="playlist-heading"><div className="playlist-cover">{preview.thumbnail ? <img src={preview.thumbnail} alt="Playlist artwork"/> : <ListChecks size={23}/>}</div><div className="playlist-heading-copy"><span className="success-overline"><CheckCircle2 size={13}/> PLAYLIST FOUND</span><strong>{preview.title}</strong><p>{preview.uploader || "Unknown creator"} <span>·</span> {preview.playlist_count ?? preview.entries.length} items</p></div></div>
                      <div className="playlist-selection-bar">{preview.entries.length > 0 ? <><div><strong>{selectedPlaylistItems.length}</strong><span> of {preview.entries.length} previewed items selected</span></div><button className="text-button" onClick={() => setSelectedPlaylistItems(selectedPlaylistItems.length === preview.entries.length ? [] : preview.entries.map((entry) => entry.index))}>{selectedPlaylistItems.length === preview.entries.length ? "Clear selection" : "Select all"}</button></> : <div><strong>Full playlist available</strong><span> · {preview.playlist_count ?? "Unknown number of"} items</span></div>}</div>
                      {preview.entries.length > 0 ? <div className="playlist-item-list">{preview.entries.map((entry) => <label className={`playlist-entry ${selectedPlaylistItems.includes(entry.index) ? "is-selected" : ""}`} key={`${entry.index}-${entry.title}`}><input type="checkbox" checked={selectedPlaylistItems.includes(entry.index)} onChange={() => setSelectedPlaylistItems((current) => current.includes(entry.index) ? current.filter((index) => index !== entry.index) : [...current, entry.index].sort((a, b) => a - b))}/><div className="playlist-entry-art">{entry.thumbnail ? <img src={entry.thumbnail} alt="" loading="lazy"/> : <Music2 size={15}/>}</div><div className="playlist-entry-info"><strong><span>{entry.index}.</span> {entry.title}</strong><p>{entry.uploader || preview.uploader || "Unknown creator"} <span>·</span> {formatDuration(entry.duration)}</p></div></label>)}</div> : <div className="playlist-unavailable"><Info size={15}/><span>The source didn't return a preview list. You can still download the full playlist.</span></div>}
                      <div className="playlist-note"><Info size={13}/><span>Each saved item requests its own metadata and artwork where the source provides it. Unavailable or private entries may be skipped.</span></div>
                    </motion.div>}
                  </AnimatePresence>

                  <button className="advanced-toggle" onClick={() => setShowAdvanced((s) => !s)}><SlidersHorizontal size={15}/><span>Quality & output options</span><ChevronDown size={15} className={showAdvanced ? "rotated" : ""}/></button>
                  <AnimatePresence>{showAdvanced && <motion.div className="advanced-options" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }}>
                    <div className="settings-field"><label htmlFor="quality">Audio quality</label><select id="quality" value={quality} onChange={(e) => setQuality(e.target.value)} disabled={mode === "video"}><option value="best">Best VBR quality (recommended)</option><option value="320k">320 kbps CBR</option><option value="192k">192 kbps CBR</option></select><small>MP3 is a lossy format; converting won't add detail missing from the source.</small></div>
                    <div className="settings-field"><label htmlFor="video-quality">Maximum video quality</label><select id="video-quality" value={videoQuality} onChange={(e) => setVideoQuality(e.target.value)} disabled={mode === "audio"}><option value="best">Best available</option><option value="2160">Up to 4K · 2160p</option><option value="1440">Up to 1440p</option><option value="1080">Up to 1080p · Full HD</option><option value="720">Up to 720p · HD</option><option value="480">Up to 480p</option><option value="360">Up to 360p</option></select><small>Sets a maximum resolution. Auralis won't upscale a lower-quality source.</small></div>
                    <div className="settings-field"><label htmlFor="container">Video container</label><select id="container" value={videoContainer} onChange={(e) => setVideoContainer(e.target.value)} disabled={mode === "audio"}><option value="mkv">MKV · broad codec compatibility</option><option value="mp4">MP4 · widely supported</option><option value="webm">WebM · web codecs</option></select><small>Some format/container combinations may not be mergeable without re-encoding.</small></div>
                    <div className="settings-field full-field"><label htmlFor="output">Save location</label><div className="path-input-wrap"><FolderOpen size={16}/><input id="output" value={outputDir} onChange={(e) => setOutputDir(e.target.value)} placeholder="Search or enter a folder path"/><button type="button" className="button button-secondary button-compact browse-folder-button" onClick={() => void browseFolder()}><FolderOpen size={14}/> Browse</button></div><small>Browse to any folder, or search common locations in Settings.</small></div>
                  </motion.div>}</AnimatePresence>
                  <div className="source-note"><ShieldCheck size={16}/><p><strong>Local by design.</strong> Links are processed by the local downloader engine; Auralis doesn't upload your files to a cloud service.</p></div>
                </div>
                <aside className="aside-panel">
                  <div className="aside-topline"><span>INSIDE THE WORKFLOW</span><span className="aside-spark"><Sparkles size={14}/></span></div>
                  <h3>{mode === "audio" ? "A little more than a file." : "Quality without guesswork."}</h3>
                  <p>{mode === "audio" ? "Auralis asks yt-dlp for the best available audio, converts it to MP3, and asks the media tools to embed source-provided metadata and artwork." : "Auralis asks yt-dlp for the best available streams. When video and audio arrive separately, FFmpeg can combine them in the selected container."}</p>
                  <div className="feature-list"><div><div className="feature-check"><Check size={13}/></div><span>{mode === "audio" ? "Embedded cover art when available" : "Best available video + audio streams"}</span></div><div><div className="feature-check"><Check size={13}/></div><span>{mode === "audio" ? "Title and creator metadata" : "Source metadata preserved where supported"}</span></div><div><div className="feature-check"><Check size={13}/></div><span>Visible progress and queue controls</span></div><div><div className="feature-check"><Check size={13}/></div><span>Saved directly to your chosen folder</span></div></div>
                  <div className="aside-footer"><Zap size={16}/><span>Designed for a simple, local workflow</span></div>
                </aside>
              </div>}

              {page === "queue" && <div className="queue-view"><div className="queue-toolbar"><div className="queue-stats"><div><span className="stat-number">{activeCount}</span><span>Active</span></div><div><span className="stat-number">{completeCount}</span><span>Completed</span></div><div><span className="stat-number">{jobs.filter((j) => j.status === "failed").length}</span><span>Needs attention</span></div></div><div className="queue-actions"><div className="search-field"><Search size={16}/><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search downloads"/></div><button className="button button-secondary button-compact" onClick={clearFinished}><Trash2 size={15}/> Clear finished</button></div></div>
                {visibleJobs.length === 0 ? <EmptyState icon={<ListChecks size={25}/>} title={jobs.length ? "No matching downloads" : "Nothing in the queue yet"} text={jobs.length ? "Try another search term." : "Start with a music or video link. Your active downloads and their progress will appear here."} action="Start a download" onAction={() => { setPage("music"); setMode("audio"); }}/ > : <div className="queue-list">{visibleJobs.map((job) => <JobRow key={job.id} job={job} onCancel={cancelJob} onCopy={copyPath}/>)}</div>}
                <div className="queue-footnote"><Info size={14}/><span>Availability and quality depend on the source, its supported extractor, and current platform rules.</span></div>
              </div>}

              {page === "library" && <div className="library-view"><div className="library-intro"><div className="library-orb"><HardDrive size={25}/></div><div><h2>Your media library</h2><p>Items appear here when a download finishes successfully.</p></div></div><div className="library-filter-row"><div className="search-field"><Search size={16}/><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search your library"/></div><span>{visibleJobs.filter((j) => j.status === "completed").length} ITEMS</span></div>{visibleJobs.filter((j) => j.status === "completed").length === 0 ? <EmptyState icon={<FolderOpen size={25}/>} title="Your library is ready" text="Once you complete a download, it will appear here with its source details and saved file path." action="Download media" onAction={() => { setPage("music"); setMode("audio"); }} /> : <div className="library-grid">{visibleJobs.filter((j) => j.status === "completed").map((job) => <motion.article layout key={job.id} className="library-card"><div className="library-thumbnail">{job.thumbnail ? <img src={job.thumbnail} alt=""/> : job.mode === "audio" ? <FileAudio2 size={28}/> : <FileVideo2 size={28}/>}<span className="format-chip">{job.isPlaylist && job.itemCount ? `${job.itemCount} ITEMS` : job.mode === "audio" ? "MP3" : videoContainer.toUpperCase()}</span></div><div className="library-card-copy"><strong>{job.title}</strong><p>{job.uploader || "Unknown creator"}</p><span><CheckCircle2 size={13}/> Completed</span>{job.filePath && <button className="text-button" onClick={() => void copyPath(job.filePath)}><Copy size={13}/> Copy path</button>}</div></motion.article>)}</div>}</div>}

              {page === "settings" && <div className="settings-view">
                <section className="settings-section">
                  <div className="settings-section-heading"><div className="settings-icon"><FolderOpen size={18}/></div><div><h3>Storage</h3><p>Choose where new files should be saved.</p></div></div>
                  <div className="settings-field"><label htmlFor="settings-output">Download folder</label><div className="path-input-wrap"><FolderOpen size={16}/><input id="settings-output" value={outputDir} onChange={(e) => setOutputDir(e.target.value)} placeholder="Search or enter a folder path"/><button type="button" className="button button-secondary button-compact browse-folder-button" onClick={() => void browseFolder()}><FolderOpen size={14}/> Browse</button></div><div className="location-finder-toolbar"><button type="button" className="text-button" onClick={() => { setShowFolderLocations((visible) => !visible); setFolderSearch(""); }}><Search size={13}/>{showFolderLocations ? "Hide common locations" : "Search common locations"}</button><span>{knownFolders.length} locations</span></div><AnimatePresence>{showFolderLocations && <motion.div className="location-finder" initial={{ opacity: 0, y: -6, height: 0 }} animate={{ opacity: 1, y: 0, height: "auto" }} exit={{ opacity: 0, y: -6, height: 0 }}><div className="search-field folder-search-field"><Search size={15}/><input aria-label="Search folders" value={folderSearch} onChange={(e) => setFolderSearch(e.target.value)} placeholder="Search Downloads, Desktop, Videos…"/></div><div className="folder-results">{filteredFolders.length ? filteredFolders.map((folder) => <button type="button" key={`${folder.name}-${folder.path}`} className={`folder-result ${outputDir.toLowerCase() === folder.path.toLowerCase() ? "selected" : ""}`} onClick={() => chooseKnownFolder(folder)}><span className="folder-result-icon"><FolderOpen size={15}/></span><span className="folder-result-copy"><strong>{folder.name}</strong><small>{folder.path}</small></span>{outputDir.toLowerCase() === folder.path.toLowerCase() && <Check size={15}/>}</button>) : <div className="folder-empty"><Search size={17}/><span>No common locations match that search.</span></div>}</div><p className="folder-finder-hint">Searches common Windows folders. Use Browse to choose any folder or drive.</p></motion.div>}</AnimatePresence><small>Choose a folder you can write to. Your selection is saved on this PC.</small></div>
                </section>
                <section className="settings-section">
                  <div className="settings-section-heading"><div className="settings-icon"><Sun size={18}/></div><div><h3>Appearance</h3><p>Personalize the workspace with a light or dark finish and a color palette.</p></div></div>
                  <div className="setting-row"><div><strong>Dark appearance</strong><p>Switch the workspace to charcoal and slate.</p></div><button className={`toggle ${isDark ? "on" : ""}`} aria-label="Toggle dark appearance" aria-pressed={isDark} onClick={() => setIsDark((v) => !v)}><span/></button></div>
                  <div className="palette-setting"><div className="palette-setting-label"><strong>Accent palette</strong><span>Choose a color mood</span></div><div className="palette-picker" role="group" aria-label="Accent color palette">{paletteOptions.map((option) => <button key={option.id} type="button" className={`palette-option ${palette === option.id ? "selected" : ""}`} onClick={() => setPalette(option.id)} aria-pressed={palette === option.id}><span className={`palette-swatch swatch-${option.id}`} aria-hidden="true"/><span className="palette-option-copy"><strong>{option.label}</strong><small>{option.description}</small></span>{palette === option.id && <Check size={15} className="palette-check"/>}</button>)}</div></div>
                </section>
                <section className="settings-section">
                  <div className="settings-section-heading"><div className="settings-icon"><Gauge size={18}/></div><div><h3>Download engine</h3><p>Media extraction and post-processing are handled locally.</p></div></div>
                  <div className="engine-info-card"><div className="engine-info-icon"><AudioLines size={19}/></div><div><strong>yt-dlp</strong><p>Site support can change as platform extractors change. Update the executable regularly.</p></div><span className="engine-badge">EXTERNAL TOOL</span></div>
                  <div className="engine-info-card"><div className="engine-info-icon ffmpeg-icon"><Zap size={19}/></div><div><strong>FFmpeg</strong><p>Required for MP3 conversion and merging separate video/audio streams.</p></div><span className="engine-badge">POST-PROCESSING</span></div>
                </section>
                <section className="settings-section updater-section">
                  <div className="settings-section-heading"><div className="settings-icon"><RefreshCw size={18}/></div><div><h3>Software updates</h3><p>Check for new Auralis releases and install them without downloading a separate project ZIP.</p></div></div>
                  <div className="updater-panel">
                    <div className="updater-copy">
                      <div className="updater-version-row"><strong>Installed version</strong><span className="updater-version-pill">v{appVersion}</span></div>
                      <p className={`updater-message updater-${updaterStatus}`}>{updateMessage}</p>
                      {updaterStatus === "downloading" && <div className="updater-progress-wrap"><div className="updater-progress-track"><div className="updater-progress-fill" style={{ width: updateProgress === null ? "35%" : `${updateProgress}%` }}/></div><small>{updateProgress === null ? "Downloading update…" : `${updateProgress}% downloaded`}</small></div>}
                    </div>
                    <div className="updater-actions">
                      <button className="button button-secondary button-compact" onClick={checkForUpdates} disabled={updaterStatus === "checking" || updaterStatus === "downloading"}><RefreshCw size={15} className={updaterStatus === "checking" ? "updater-spin" : ""}/>{updaterStatus === "checking" ? "Checking…" : "Check for updates"}</button>
                      {updaterStatus === "available" && pendingUpdate && <button className="button button-primary button-compact" onClick={installUpdate}><Download size={15}/> Install v{pendingUpdate.version}</button>}
                    </div>
                  </div>
                </section>
                <section className="settings-section about-section"><div><h3>About Auralis</h3><p>A local-first media workspace. Use it only for material you own, have permission to download, or that the source explicitly makes available for download. It does not bypass DRM, private access, or other access controls.</p></div><span className="version-label">VERSION 0.5.0 · EARLY PREVIEW</span></section>
              </div>}
            </motion.section>
          </AnimatePresence>
          <footer className="app-footer"><span>© Auralis Media Studio</span><span className="footer-sep">·</span><span>Keep what you're allowed to keep.</span><span className="footer-spacer"/><span className="footer-status"><span className="status-dot"/> All systems ready</span></footer>
          <AnimatePresence>
            {scrollControlVisible && <motion.button className="scroll-navigator" type="button" onClick={movePageScroll} initial={{ opacity: 0, y: 12, scale: 0.9 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 10, scale: 0.92 }} transition={{ type: "spring", stiffness: 360, damping: 26 }} aria-label={scrollAtBottom ? "Scroll to top" : "Scroll to bottom"} title={scrollAtBottom ? "Back to top" : "Scroll down"}>{scrollAtBottom ? <ChevronUp size={17}/> : <ChevronDown size={17}/>}<span>{scrollAtBottom ? "Back to top" : "Scroll down"}</span></motion.button>}
          </AnimatePresence>
        </div>
      </main>

      <AnimatePresence>{toast && <motion.div className="toast" initial={{ opacity: 0, y: 12, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 6, scale: 0.98 }} transition={{ duration: 0.18 }}><CheckCircle2 size={17}/><span>{toast}</span><button className="icon-button" aria-label="Dismiss notification" onClick={() => setToast("")}><X size={15}/></button></motion.div>}</AnimatePresence>
    </div>
  );
}

function JobRow({ job, onCancel, onCopy }: { job: DownloadJob; onCancel: (id: string) => void; onCopy: (path?: string) => void }) {
  const isActive = job.status === "downloading" || job.status === "queued";
  const statusLabel: Record<JobStatus, string> = { queued: "Queued", downloading: "Downloading", completed: "Completed", failed: "Failed", cancelled: "Cancelled" };
  return <motion.article layout className={`job-row ${job.status}`}>
    <div className={`job-art ${job.mode === "video" ? "job-art-video" : ""}`}>{job.thumbnail ? <img src={job.thumbnail} alt=""/> : job.mode === "audio" ? <Music2 size={21}/> : <Clapperboard size={21}/>}<span>{job.mode === "audio" ? "MP3" : "VIDEO"}</span></div>
    <div className="job-main"><div className="job-title-line"><strong title={job.title}>{job.title}</strong><span className={`job-status status-${job.status}`}><i/>{statusLabel[job.status]}</span></div><p>{job.uploader || job.url}</p>{isActive ? <div className="progress-line"><div className="progress-track"><motion.div className="progress-fill" animate={{ width: `${Math.min(100, Math.max(0, job.progress))}%` }} transition={{ duration: 0.3 }}/></div><span>{Math.round(job.progress)}%</span></div> : job.status === "failed" ? <p className="job-message">{job.message || "The source could not be downloaded."}</p> : <p className="job-subline">{job.status === "completed" ? shortPath(job.filePath) : job.message || "This item is no longer active."}</p>}</div>
    <div className="job-metrics">{isActive ? <><span>{job.speed || "Waiting for source"}</span><small>{job.eta ? `ETA ${job.eta}` : job.status === "queued" ? "Waiting" : "Estimating…"}</small></> : job.status === "completed" ? <button className="icon-button" title="Copy saved path" onClick={() => onCopy(job.filePath)}><Copy size={16}/></button> : <button className="icon-button" title="View source" onClick={() => { if (job.url) window.open(job.url, "_blank", "noopener,noreferrer"); }}><ExternalLink size={16}/></button>}</div>
    <div className="job-options">{isActive ? <button className="icon-button danger-hover" title="Cancel download" onClick={() => onCancel(job.id)}><X size={17}/></button> : <span className="job-date">{new Date(job.addedAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</span>}</div>
  </motion.article>;
}

function EmptyState({ icon, title, text, action, onAction }: { icon: ReactNode; title: string; text: string; action: string; onAction: () => void }) {
  return <div className="empty-state"><div className="empty-illustration"><div className="empty-ring ring-one"/><div className="empty-ring ring-two"/><div className="empty-symbol">{icon}</div><span className="empty-dot dot-one"/><span className="empty-dot dot-two"/></div><h3>{title}</h3><p>{text}</p><button className="button button-primary" onClick={onAction}>{action}<ArrowRight size={15}/></button></div>;
}

export default App;
