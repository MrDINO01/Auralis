import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type UIEvent, type SyntheticEvent } from "react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { createPortal } from "react-dom";
import { invoke } from "@tauri-apps/api/core";
import { getVersion } from "@tauri-apps/api/app";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { convertFileSrc } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { openUrl } from "@tauri-apps/plugin-opener";
// Large workspaces load only when they are opened; the player itself remains mounted.
const BooksHub = lazy(() => import('./BooksHub'));
const NovaHub = lazy(() => import('./NovaHub'));
const EchoMusicPanel = lazy(() => import('./EchoMusicPanel'));
const EmbeddedScreenboxPlayer = lazy(() => import('./EmbeddedScreenboxPlayer'));
import { installAuralisInteractions } from "./auralisInteractions";
import { CommandPalette, MediaInsights, FileInspector, PhotoCompare } from "./OverhaulPanels";
import { DuplicateFinder, PerformanceDiagnostics, PhotoTimeline } from "./AdvancedPanels";
import {
  ArrowDownToLine,
  ArrowRight,
  AudioLines,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Clapperboard,
  Copy,
  ExternalLink,
  FileAudio2,
  FileVideo2,
  FileImage,
  FolderOpen,
  Gauge,
  FastForward,
  Rewind,
  Captions,
  Timer,
  ArrowDownAZ,
  BookOpen,
  HardDrive,
  Headphones,
  History,
  House,
  Image as ImageIcon,
  Info,
  Link2,
  ListChecks,
  Layers3,
  LoaderCircle,
  Moon,
  Minus,
  Maximize2,
  Minimize2,
  RotateCw,
  ZoomIn,
  ZoomOut,
  Music2,
  LibraryBig,
  Puzzle,
  FolderHeart,
  Disc3,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  ListMusic,
  WandSparkles,
  Heart,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  Trash2,
  X,
  Zap,
} from "lucide-react";

type Page = "home" | "nova" | "music" | "video" | "queue" | "library" | "gallery" | "books" | "converter" | "about" | "settings";
type Mode = "audio" | "video";
type Palette = "ocean" | "lavender" | "forest" | "sunset" | "cobalt" | "rose" | "midnight" | "amber" | "arctic" | "amethyst" | "sakura";
const PLAYBACK_RATES = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2] as const;
type JobStatus = "queued" | "downloading" | "completed" | "failed" | "cancelled";
type KnownFolder = { name: string; path: string };
type LocalMediaFile = { name: string; path: string; kind: "photo" | "video" | "audio" | "other"; extension: string; size: number; modified?: number | null };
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
type PlayerQueueSort = "scan" | "name" | "recent" | "largest";
type LibraryFolderKey = "music" | "videos" | "photos";
type LibraryFolders = Record<LibraryFolderKey, string>;
type VideoSort = "recent" | "name" | "largest";
type VideoLayout = "grid" | "list";
type PhotoAlbum = { id: string; name: string; paths: string[]; createdAt: number };
type LocalMusicPlaylist = { id: string; name: string; paths: string[]; createdAt: number };
function loadMusicPlaylists(): LocalMusicPlaylist[] {
  try {
    const value = JSON.parse(localStorage.getItem('auralis-local-playlists-v1') || '[]');
    return Array.isArray(value) ? value.filter((entry): entry is LocalMusicPlaylist => entry && typeof entry.id === 'string' && typeof entry.name === 'string' && Array.isArray(entry.paths)) : [];
  } catch { return []; }
}

function loadPhotoAlbums(): PhotoAlbum[] {
  try { const value = JSON.parse(localStorage.getItem("auralis-photo-albums-v1") || "[]"); return Array.isArray(value) ? value.filter((item) => item && typeof item.id === "string" && typeof item.name === "string" && Array.isArray(item.paths)) : []; } catch { return []; }
}
const defaultLibraryFolders: LibraryFolders = { music: "", videos: "", photos: "" };
const libraryFolderSpecs: { key: LibraryFolderKey; kind: "audio" | "video" | "photo"; label: string; detail: string }[] = [
  { key: "music", kind: "audio", label: "Music library", detail: "MP3, WAV, FLAC and other supported audio files" },
  { key: "videos", kind: "video", label: "Video library", detail: "MP4, MKV, MOV and other supported video files" },
  { key: "photos", kind: "photo", label: "Photo library", detail: "JPEG, PNG, WebP and other supported images" },
];
function loadLibraryFolders(): LibraryFolders {
  try {
    const parsed = JSON.parse(localStorage.getItem("auralis-library-folders") || "{}") as Partial<LibraryFolders>;
    return {
      music: typeof parsed.music === "string" ? parsed.music : "",
      videos: typeof parsed.videos === "string" ? parsed.videos : "",
      photos: typeof parsed.photos === "string" ? parsed.photos : "",
    };
  } catch { return { ...defaultLibraryFolders }; }
}
function loadVideoProgress(): Record<string, { time: number; duration: number; updatedAt?: number }> {
  try { return JSON.parse(localStorage.getItem("auralis-video-progress") || "{}") as Record<string, { time: number; duration: number; updatedAt?: number }>; }
  catch { return {}; }
}
function savedVideoProgress(path: string, progressStore: Record<string, { time: number; duration: number; updatedAt?: number }> = loadVideoProgress()) {
  const item = progressStore[path];
  if (!item || !Number.isFinite(item.time) || item.time < 5 || !Number.isFinite(item.duration) || item.duration <= 0 || item.time >= item.duration - 8) return null;
  return { time: item.time, duration: item.duration, percent: Math.min(100, Math.round((item.time / item.duration) * 100)) };
}
const cachedSearchText = new WeakMap<LocalMediaFile, string>();
function getIndexedSearchText(file: LocalMediaFile): string {
  let value = cachedSearchText.get(file);
  if (value === undefined) {
    value = `${file.name} ${file.path} ${file.extension}`.toLocaleLowerCase();
    cachedSearchText.set(file, value);
  }
  return value;
}
function dedupeMedia(files: LocalMediaFile[]) {
  const unique = new Map<string, LocalMediaFile>();
  for (const file of files) unique.set(file.path.toLocaleLowerCase(), file);
  return [...unique.values()].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }));
}
type PlayerPreferences = {
  volume: number;
  muted: boolean;
  shuffle: boolean;
  repeat: "off" | "all" | "one";
  playbackRate: number;
  queueSort: PlayerQueueSort;
  showRemainingTime: boolean;
};
const defaultPlayerPreferences: PlayerPreferences = { volume: 0.78, muted: false, shuffle: false, repeat: "off", playbackRate: 1, queueSort: "scan", showRemainingTime: false };

type EqualizerPreset = "Custom" | "Flat" | "Bass boost" | "Vocal" | "Treble" | "Rock" | "Classical" | "Electronic";
const equalizerBands = [
  { hz: 60, label: "60", type: "lowshelf" as BiquadFilterType },
  { hz: 120, label: "120", type: "peaking" as BiquadFilterType },
  { hz: 250, label: "250", type: "peaking" as BiquadFilterType },
  { hz: 500, label: "500", type: "peaking" as BiquadFilterType },
  { hz: 1000, label: "1k", type: "peaking" as BiquadFilterType },
  { hz: 2000, label: "2k", type: "peaking" as BiquadFilterType },
  { hz: 4000, label: "4k", type: "peaking" as BiquadFilterType },
  { hz: 8000, label: "8k", type: "peaking" as BiquadFilterType },
  { hz: 12000, label: "12k", type: "peaking" as BiquadFilterType },
  { hz: 16000, label: "16k", type: "highshelf" as BiquadFilterType },
] as const;
const equalizerPresets: Record<Exclude<EqualizerPreset, "Custom">, number[]> = {
  Flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  "Bass boost": [6, 5, 4, 2, 0, 0, 0, 0, 1, 2],
  Vocal: [-3, -2, 0, 2, 4, 3, 1, 0, 1, 1],
  Treble: [-2, -2, -1, 0, 0, 1, 3, 4, 5, 5],
  Rock: [4, 3, 1, -1, -2, 0, 2, 3, 4, 4],
  Classical: [4, 3, 2, 1, -1, -1, 0, 2, 3, 4],
  Electronic: [5, 4, 1, -2, 0, 2, 1, 3, 4, 5],
};
function loadEqualizerGains(): number[] {
  try {
    const value = JSON.parse(localStorage.getItem("auralis-equalizer-gains") || "null");
    if (Array.isArray(value) && value.length === equalizerBands.length) return value.map((gain) => Number.isFinite(gain) ? Math.max(-12, Math.min(12, Number(gain))) : 0);
  } catch { /* Use neutral equalization if preferences are unavailable. */ }
  return [...equalizerPresets.Flat];
}
function loadEqualizerPreset(): EqualizerPreset {
  try {
    const value = localStorage.getItem("auralis-equalizer-preset") as EqualizerPreset | null;
    if (value === "Custom") return "Custom";
    if (value !== null && Object.prototype.hasOwnProperty.call(equalizerPresets, value)) return value;
    return "Flat";
  } catch { return "Flat"; }
}
function loadPlayerPreferences(): PlayerPreferences {
  try {
    const parsed = JSON.parse(localStorage.getItem("auralis-player-preferences") || "{}") as Partial<PlayerPreferences>;
    const validRates: readonly number[] = PLAYBACK_RATES;
    return {
      volume: typeof parsed.volume === "number" ? Math.max(0, Math.min(1, parsed.volume)) : defaultPlayerPreferences.volume,
      muted: typeof parsed.muted === "boolean" ? parsed.muted : defaultPlayerPreferences.muted,
      shuffle: typeof parsed.shuffle === "boolean" ? parsed.shuffle : defaultPlayerPreferences.shuffle,
      repeat: parsed.repeat === "all" || parsed.repeat === "one" || parsed.repeat === "off" ? parsed.repeat : defaultPlayerPreferences.repeat,
      playbackRate: typeof parsed.playbackRate === "number" && validRates.includes(parsed.playbackRate) ? parsed.playbackRate : defaultPlayerPreferences.playbackRate,
      queueSort: parsed.queueSort === "name" || parsed.queueSort === "recent" || parsed.queueSort === "largest" || parsed.queueSort === "scan" ? parsed.queueSort : defaultPlayerPreferences.queueSort,
      showRemainingTime: typeof parsed.showRemainingTime === "boolean" ? parsed.showRemainingTime : defaultPlayerPreferences.showRemainingTime,
    };
  } catch { return defaultPlayerPreferences; }
}

type DownloadEvent = {
  job_id: string;
  status: string;
  progress?: number | null;
  speed?: string | null;
  eta?: string | null;
  message?: string | null;
  file_path?: string | null;
};

type NavDestination = 'home' | 'library' | 'photos' | 'player' | 'books' | 'collections' | 'spaces' | 'studio' | 'downloads' | 'queue' | 'extensions';
const navItems: { id: NavDestination; label: string; icon: typeof House; group: 'primary' | 'media' | 'tools' }[] = [
  { id: 'home', label: 'Home', icon: House, group: 'primary' },
  { id: 'library', label: 'Library', icon: LibraryBig, group: 'primary' },
  { id: 'photos', label: 'Photos', icon: ImageIcon, group: 'media' },
  { id: 'player', label: 'Media Player', icon: Disc3, group: 'media' },
  { id: 'books', label: 'Books', icon: BookOpen, group: 'media' },
  { id: 'collections', label: 'Collections', icon: FolderHeart, group: 'media' },
  { id: 'spaces', label: 'Spaces', icon: Layers3, group: 'media' },
  { id: 'studio', label: 'Studio', icon: WandSparkles, group: 'tools' },
  { id: 'downloads', label: 'Downloads', icon: ArrowDownToLine, group: 'tools' },
  { id: 'queue', label: 'Queue', icon: ListChecks, group: 'tools' },
  { id: 'extensions', label: 'Music extensions', icon: Puzzle, group: 'tools' },
];

const paletteOptions: { id: Palette; label: string; description: string }[] = [
  { id: "ocean", label: "Ocean blue", description: "Cool and focused" },
  { id: "lavender", label: "Lavender", description: "Soft violet accents" },
  { id: "forest", label: "Forest", description: "Natural green tones" },
  { id: "sunset", label: "Sunset", description: "Warm coral accents" },
  { id: "cobalt", label: "Blue & white", description: "Bold cobalt and crisp white" },
  { id: "rose", label: "Rose quartz", description: "Soft rose and berry accents" },
  { id: "midnight", label: "Midnight", description: "Deep indigo and electric blue" },
  { id: "amber", label: "Amber glow", description: "Warm gold and bronze accents" },
  { id: "arctic", label: "Arctic glass", description: "Cool ice blue and silver" },
  { id: "amethyst", label: "Amethyst dusk", description: "Deep violet and lilac" },
  { id: "sakura", label: "Sakura bloom", description: "Soft pink with plum accents" },
];

const initialJobs: DownloadJob[] = [];

function formatBytes(bytes: number) {
  if (!Number.isFinite(bytes) || bytes < 0) return "Size unavailable";
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let index = 0;
  while (value >= 1024 && index < units.length - 1) { value /= 1024; index += 1; }
  return `${value.toFixed(value >= 100 ? 0 : 1)} ${units[index]}`;
}

function replaceExtension(path: string, extension: string) {
  const slash = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));
  const dot = path.lastIndexOf(".");
  return `${dot > slash ? path.slice(0, dot) : path}.${extension}`;
}

function formatPlayerTime(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const whole = Math.floor(seconds);
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const remainder = whole % 60;
  return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${String(remainder).padStart(2, "0")}` : `${minutes}:${String(remainder).padStart(2, "0")}`;
}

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

function isSafeExternalUrl(target: string) {
  try {
    const parsed = new URL(target);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function AuralisWaveform({ className = "" }: { className?: string }) {
  return <img className={className} src="/auralis-icon.png" alt="" aria-hidden="true" draggable={false} />;
}

function App() {
  const [page, setPage] = useState<Page>('nova');
  const [navDestination, setNavDestination] = useState<NavDestination>('home');
  const [novaDestination, setNovaDestination] = useState<'home'|'spaces'|'collections'|'studio'|'extensions'|'workbench'|'insights'|'backup'>('home');
  const [echoExpanded, setEchoExpanded] = useState(false);
  useEffect(() => installAuralisInteractions(), []);
  const [windowMaximized, setWindowMaximized] = useState(false);
  const [mode, setMode] = useState<Mode>("audio");
  const [url, setUrl] = useState("");
  const [outputDir, setOutputDir] = useState("Downloads");
  const [isDark, setIsDark] = useState<boolean>(() => { try { return localStorage.getItem("auralis-theme") === "dark"; } catch { return false; } });
  const [palette, setPalette] = useState<Palette>(() => { try { const saved = localStorage.getItem("auralis-palette"); return saved && ["ocean", "lavender", "forest", "sunset", "cobalt", "rose", "midnight", "amber", "arctic", "amethyst", "sakura"].includes(saved) ? saved as Palette : "cobalt"; } catch { return "cobalt"; } });
  useEffect(() => {
    const appWindow = getCurrentWindow();
    let disposed = false;
    let stopResize: (() => void) | null = null;
    const refreshWindowState = () => {
      void appWindow.isMaximized().then((value) => { if (!disposed) setWindowMaximized(value); }).catch(() => undefined);
    };
    refreshWindowState();
    void appWindow.onResized(refreshWindowState).then((stop) => {
      if (disposed) stop();
      else stopResize = stop;
    }).catch(() => undefined);
    return () => { disposed = true; stopResize?.(); };
  }, []);

  const [mediaRoot, setMediaRoot] = useState("");
  const [mediaFiles, setMediaFiles] = useState<LocalMediaFile[]>([]);
  const [libraryFolders, setLibraryFolders] = useState<LibraryFolders>(loadLibraryFolders);
  const [scanningLibraryFolder, setScanningLibraryFolder] = useState<LibraryFolderKey | null>(null);
  const [videoSort, setVideoSort] = useState<VideoSort>("recent");
  const [videoLayout, setVideoLayout] = useState<VideoLayout>("grid");
  const [photoDensity, setPhotoDensity] = useState<"compact" | "comfortable" | "large">(() => { try { const saved = localStorage.getItem("auralis-photo-density"); return saved === "compact" || saved === "large" ? saved : "comfortable"; } catch { return "comfortable"; } });
  const [photoSort, setPhotoSort] = useState<"recent" | "oldest" | "name">("recent");
  const [videoPlayerFile, setVideoPlayerFile] = useState<LocalMediaFile | null>(null);
  const [embeddedPlayerFile, setEmbeddedPlayerFile] = useState<LocalMediaFile | null>(null);
  const [videoProgress, setVideoProgress] = useState<Record<string, { time: number; duration: number; updatedAt?: number }>>(loadVideoProgress);
  const [mediaFilter, setMediaFilter] = useState<"all" | "photo" | "video" | "audio" | "favorites">("all");
  const [playerView, setPlayerView] = useState<"video" | "audio">("video");
  const [mediaFavorites, setMediaFavorites] = useState<Record<string, boolean>>(() => { try { return JSON.parse(localStorage.getItem("auralis-media-favorites-v1") || "{}"); } catch { return {}; } });
  const [photoAlbums, setPhotoAlbums] = useState<PhotoAlbum[]>(loadPhotoAlbums);
  const [localMusicPlaylists, setLocalMusicPlaylists] = useState<LocalMusicPlaylist[]>(loadMusicPlaylists);
  const [selectedPhotoAlbum, setSelectedPhotoAlbum] = useState("");
  const [mediaSearch, setMediaSearch] = useState("");
  const [commandOpen, setCommandOpen] = useState(false);
  const [inspectedFile, setInspectedFile] = useState<LocalMediaFile | null>(null);
  const [comparePhotos, setComparePhotos] = useState(false);
  const [duplicateFinderOpen, setDuplicateFinderOpen] = useState(false);
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false);
  const [photoTimelineMonth, setPhotoTimelineMonth] = useState('');
  const [navCompact, setNavCompact] = useState(() => { try { return localStorage.getItem("auralis-nav-compact") === "true"; } catch { return false; } });
  const [performanceMode, setPerformanceMode] = useState<"quality" | "balanced" | "performance">(() => { try { const saved = localStorage.getItem("auralis-performance-mode"); return saved === "quality" || saved === "performance" ? saved : "balanced"; } catch { return "balanced"; } });
  const [motionEnabled, setMotionEnabled] = useState(() => { try { return localStorage.getItem("auralis-motion-enabled") !== "false"; } catch { return true; } });
  const [motionSpeed, setMotionSpeed] = useState<number>(() => { try { const value=Number(localStorage.getItem("auralis-motion-speed")); return value >= 65 && value <= 145 ? value : 100; } catch { return 100; } });
  const [glassStrength, setGlassStrength] = useState(() => { try { const stored = localStorage.getItem("auralis-glass-strength"); const value = stored === null ? 55 : Number(stored); return Number.isFinite(value) && value >= 0 && value <= 100 ? value : 55; } catch { return 55; } });
  const [compactLibrary, setCompactLibrary] = useState(() => { try { return localStorage.getItem("auralis-library-compact") === "true"; } catch { return false; } });
  const [galleryOverview, setGalleryOverview] = useState(() => { try { return localStorage.getItem("auralis-gallery-overview") !== "false"; } catch { return true; } });
  const [debouncedMediaSearch, setDebouncedMediaSearch] = useState("");
  useEffect(() => { const handle = window.setTimeout(() => setDebouncedMediaSearch(mediaSearch), 130); return () => window.clearTimeout(handle); }, [mediaSearch]);
  useEffect(() => {
    try {
      localStorage.setItem("auralis-nav-compact", String(navCompact));
      localStorage.setItem("auralis-performance-mode", performanceMode);
      localStorage.setItem("auralis-motion-enabled", String(motionEnabled));
      localStorage.setItem("auralis-motion-speed", String(motionSpeed));
      localStorage.setItem("auralis-glass-strength", String(glassStrength));
      localStorage.setItem("auralis-library-compact", String(compactLibrary));
      localStorage.setItem("auralis-gallery-overview", String(galleryOverview));
    } catch { /* Settings remain available for this session. */ }
  }, [navCompact, performanceMode, motionEnabled, motionSpeed, glassStrength, compactLibrary, galleryOverview]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") { event.preventDefault(); setCommandOpen(value => !value); }
      if (event.key === "Escape") { setCommandOpen(false); setInspectedFile(null); setComparePhotos(false); setDuplicateFinderOpen(false); setDiagnosticsOpen(false); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const [selectedMedia, setSelectedMedia] = useState<LocalMediaFile | null>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const readAudioTime = useCallback(() => audioRef.current?.currentTime ?? 0, []);
  const audioFallbackAttempted = useRef<string | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const equalizerSourceRef = useRef<MediaElementAudioSourceNode | null>(null);
  const equalizerFiltersRef = useRef<BiquadFilterNode[]>([]);
  const equalizerElementRef = useRef<HTMLAudioElement | null>(null);
  const [audioPreviewPath, setAudioPreviewPath] = useState<string | null>(null);
  const [trackArtwork, setTrackArtwork] = useState<Record<string, string>>({});
  const trackArtworkRef = useRef<Record<string, string>>({});
  const artworkRequests = useRef(new Set<string>());
  const [equalizerOpen, setEqualizerOpen] = useState(false);
  const [equalizerEnabled, setEqualizerEnabled] = useState(() => { try { return localStorage.getItem("auralis-equalizer-enabled") !== "false"; } catch { return true; } });
  const [equalizerGains, setEqualizerGains] = useState<number[]>(loadEqualizerGains);
  const [equalizerPreset, setEqualizerPreset] = useState<EqualizerPreset>(loadEqualizerPreset);
  const [activeTrack, setActiveTrack] = useState<LocalMediaFile | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [trackCurrentTime, setTrackCurrentTime] = useState(0);
  const audioPaintTimestampRef = useRef(0);
  const handleAudioTimeUpdate = useCallback((event: SyntheticEvent<HTMLAudioElement>) => {
    const time = event.currentTarget.currentTime;
    const now = performance.now();
    // Audio progress is informative; updating the 2,400-line app tree on every event is not.
    if (now - audioPaintTimestampRef.current < 450 && time < event.currentTarget.duration - 1) return;
    audioPaintTimestampRef.current = now;
    setTrackCurrentTime(time);
  }, []);
  const [trackDuration, setTrackDuration] = useState(0);
  const [playerVolume, setPlayerVolume] = useState(() => loadPlayerPreferences().volume);
  const [playerMuted, setPlayerMuted] = useState(() => loadPlayerPreferences().muted);
  const [shuffleEnabled, setShuffleEnabled] = useState(() => loadPlayerPreferences().shuffle);
  const [repeatMode, setRepeatMode] = useState<"off" | "all" | "one">(() => loadPlayerPreferences().repeat);
  const [playbackRate, setPlaybackRate] = useState(() => loadPlayerPreferences().playbackRate);
  const [playbackRateMenuOpen, setPlaybackRateMenuOpen] = useState(false);
  const [queueSort, setQueueSort] = useState<PlayerQueueSort>(() => loadPlayerPreferences().queueSort);
  const [showRemainingTime, setShowRemainingTime] = useState(() => loadPlayerPreferences().showRemainingTime);
  const [queueSearch, setQueueSearch] = useState("");
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [activeQueuePaths, setActiveQueuePaths] = useState<string[] | null>(null);
  const [playerQueueOpen, setPlayerQueueOpen] = useState(false);
  const [sleepTimerOpen, setSleepTimerOpen] = useState(false);
  const [sleepRemainingSeconds, setSleepRemainingSeconds] = useState<number | null>(null);
  const [sleepAtTrackEnd, setSleepAtTrackEnd] = useState(false);
  const sleepDeadlineRef = useRef<number | null>(null);
  const [likedTracks, setLikedTracks] = useState<Record<string, boolean>>(() => {
    try { return JSON.parse(localStorage.getItem("auralis-liked-tracks") || "{}"); } catch { return {}; }
  });
  const [converterInput, setConverterInput] = useState("");
  const [converterOutput, setConverterOutput] = useState("");
  const [converterFormat, setConverterFormat] = useState("mp4");
  const [conversionBusy, setConversionBusy] = useState(false);
  const pageContentRef = useRef<HTMLDivElement>(null);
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
  const [appVersion, setAppVersion] = useState("2.0.0");

  const activeCount = jobs.filter((j) => j.status === "downloading" || j.status === "queued").length;
  const completeCount = jobs.filter((j) => j.status === "completed").length;
  const visibleJobs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q ? jobs.filter((j) => `${j.title} ${j.uploader ?? ""}`.toLowerCase().includes(q)) : jobs;
  }, [jobs, search]);
  const filteredMedia = useMemo(() => {
    const q = debouncedMediaSearch.trim().toLowerCase();
    const searchParts = q.split(/\s+/).filter(Boolean);
    const selectedAlbum = mediaFilter === "photo" && selectedPhotoAlbum ? photoAlbums.find((album) => album.id === selectedPhotoAlbum) : undefined;
    const albumPaths = selectedAlbum ? new Set(selectedAlbum.paths) : null;
    const result = mediaFiles.filter((file) => {
      const typeMatch = mediaFilter === "all" || mediaFilter === "favorites" || file.kind === mediaFilter;
      const favoriteMatch = mediaFilter !== "favorites" || (file.kind === "audio" ? Boolean(likedTracks[file.path]) : Boolean(mediaFavorites[file.path]));
      const albumMatch = !albumPaths || (file.kind === "photo" && albumPaths.has(file.path));
      return typeMatch && favoriteMatch && albumMatch && (!searchParts.length || searchParts.every(term => {
        if (term.startsWith("ext:")) return file.extension.toLowerCase() === term.slice(4).replace(/^\./, "");
        if (term.startsWith("type:")) return file.kind === term.slice(5);
        return getIndexedSearchText(file).includes(term);
      }));
    });
    if (mediaFilter === "video") {
      if (videoSort === "name") result.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }));
      else if (videoSort === "largest") result.sort((a, b) => b.size - a.size);
      else result.sort((a, b) => (b.modified ?? 0) - (a.modified ?? 0));
    } else if (mediaFilter === "audio") {
      if (queueSort === "name") result.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }));
      else if (queueSort === "recent") result.sort((a, b) => (b.modified ?? 0) - (a.modified ?? 0));
      else if (queueSort === "largest") result.sort((a, b) => b.size - a.size);
    } else if (mediaFilter === "photo" || mediaFilter === "favorites") {
      if (photoSort === "name") result.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }));
      else if (photoSort === "oldest") result.sort((a, b) => (a.modified ?? 0) - (b.modified ?? 0));
      else result.sort((a, b) => (b.modified ?? 0) - (a.modified ?? 0));
    }
    return result;
  }, [mediaFiles, mediaFilter, debouncedMediaSearch, videoSort, queueSort, photoSort, mediaFavorites, likedTracks, photoAlbums, selectedPhotoAlbum]);
  const filteredFolders = useMemo(() => {
    const q = folderSearch.trim().toLowerCase();
    return q ? knownFolders.filter((folder) => `${folder.name} ${folder.path}`.toLowerCase().includes(q)) : knownFolders;
  }, [knownFolders, folderSearch]);
  const notify = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(""), 3400);
  }, []);

  const openExternalUrl = useCallback(async (target: string) => {
    if (!isSafeExternalUrl(target)) {
      notify("That link isn't a valid web address.");
      return;
    }
    try {
      await openUrl(target);
    } catch (error) {
      notify(`Couldn't open the link. Copy it and open it in your browser. ${String(error).replace(/^Error:\s*/, "")}`);
    }
  }, [notify]);

  useEffect(() => {
    const content = pageContentRef.current;
    if (content) content.scrollTo({ top: 0, behavior: "auto" });
  }, [page]);

  const audioFiles = useMemo(() => mediaFiles.filter((file) => file.kind === "audio"), [mediaFiles]);
  const timelinePhotos = useMemo(() => mediaFiles.filter(file => file.kind === 'photo'), [mediaFiles]);
  const videoQueue = useMemo(() => filteredMedia.filter(file => file.kind === "video"), [filteredMedia]);
  const embeddedMediaQueue = useMemo(() => mediaFiles.filter((file): file is LocalMediaFile & {kind: 'audio' | 'video'} => file.kind === 'audio' || file.kind === 'video'), [mediaFiles]);
  const timelineVisibleMedia = useMemo(() => {
    if (mediaFilter !== 'photo' || !photoTimelineMonth) return filteredMedia;
    return filteredMedia.filter(file => {
      if (!file.modified) return photoTimelineMonth === 'unknown';
      const date = new Date(file.modified * 1000);
      return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}` === photoTimelineMonth;
    });
  }, [filteredMedia, mediaFilter, photoTimelineMonth]);

  const orderedAudioFiles = useMemo(() => {
    const files = [...audioFiles];
    if (queueSort === "name") files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }));
    if (queueSort === "recent") files.sort((a, b) => (b.modified ?? 0) - (a.modified ?? 0));
    if (queueSort === "largest") files.sort((a, b) => b.size - a.size);
    return files;
  }, [audioFiles, queueSort]);
  const visiblePlayerQueue = useMemo(() => {
    const query = queueSearch.trim().toLowerCase();
    return orderedAudioFiles.filter((track) =>
      (!query || `${track.name} ${track.path} ${track.extension}`.toLowerCase().includes(query)) &&
      (!favoritesOnly || Boolean(likedTracks[track.path]))
    );
  }, [orderedAudioFiles, queueSearch, favoritesOnly, likedTracks]);
  const playbackAudioFiles = useMemo(() => {
    if (activeQueuePaths === null) return orderedAudioFiles;
    const libraryByPath = new Map(audioFiles.map((track) => [track.path, track]));
    return activeQueuePaths.map((path) => libraryByPath.get(path)).filter((track): track is LocalMediaFile => Boolean(track));
  }, [activeQueuePaths, audioFiles, orderedAudioFiles]);
  const nextUpTrack = useMemo(() => {
    if (!activeTrack || playbackAudioFiles.length < 2 || shuffleEnabled || repeatMode === "one") return null;
    const index = playbackAudioFiles.findIndex((track) => track.path === activeTrack.path);
    if (index < 0) return playbackAudioFiles[0] ?? null;
    if (index < playbackAudioFiles.length - 1) return playbackAudioFiles[index + 1];
    return repeatMode === "all" ? playbackAudioFiles[0] : null;
  }, [activeTrack, playbackAudioFiles, repeatMode, shuffleEnabled]);

  const activateAudioContext = useCallback(() => {
    try {
      if (typeof window === "undefined" || !window.AudioContext) return;
      if (!audioContextRef.current || audioContextRef.current.state === "closed") audioContextRef.current = new window.AudioContext();
      if (audioContextRef.current.state === "suspended") void audioContextRef.current.resume().catch(() => undefined);
    } catch { /* Native media playback remains the fallback if Web Audio is unavailable. */ }
  }, []);

  const playTrack = useCallback((track: LocalMediaFile, queuePaths?: string[]) => {
    activateAudioContext();
    setActiveQueuePaths(queuePaths ?? null);
    setActiveTrack(track);
    setAudioPreviewPath(null);
    audioFallbackAttempted.current = null;
    setSelectedMedia(null);
    setTrackCurrentTime(0);
    setTrackDuration(0);
    setIsPlaying(true);
    setPlayerQueueOpen(false);
    setEqualizerOpen(false);
  }, [activateAudioContext]);

  const recoverAudioPlayback = useCallback(async () => {
    if (!activeTrack) return;
    if (audioPreviewPath) {
      setIsPlaying(false);
      notify(`The converted preview for ${activeTrack.name} also failed to load. Check that the file is readable and that FFmpeg supports its codec.`);
      return;
    }
    if (audioFallbackAttempted.current === activeTrack.path) return;
    audioFallbackAttempted.current = activeTrack.path;
    setIsPlaying(false);
    notify(`Preparing a compatible preview for ${activeTrack.name}…`);
    try {
      const preparedPath = await invoke<string>("prepare_audio_preview", { path: activeTrack.path });
      setTrackCurrentTime(0);
      setAudioPreviewPath(preparedPath);
      setIsPlaying(true);
      notify("Compatible audio preview is ready.");
    } catch (error) {
      const detail = String(error).replace(/^Error:\s*/, "");
      const ffmpegMissing = /couldn't find ffmpeg|could not find ffmpeg|not recognized as an internal|no such file or directory/i.test(detail);
      notify(ffmpegMissing
        ? `This file needs audio conversion, but FFmpeg isn't available. Install or bundle FFmpeg, then try again.`
        : `Couldn't play ${activeTrack.name}. ${detail}`);
    }
  }, [activeTrack, audioPreviewPath, notify]);

  const playNextTrack = useCallback(() => {
    if (!activeTrack || playbackAudioFiles.length === 0) return;
    const currentIndex = playbackAudioFiles.findIndex((track) => track.path === activeTrack.path);
    if (currentIndex < 0) { playTrack(playbackAudioFiles[0], activeQueuePaths ?? undefined); return; }
    let nextIndex = currentIndex + 1;
    if (shuffleEnabled && playbackAudioFiles.length > 1) {
      do { nextIndex = Math.floor(Math.random() * playbackAudioFiles.length); } while (nextIndex === currentIndex);
    } else if (nextIndex >= playbackAudioFiles.length) {
      if (repeatMode === "all") nextIndex = 0;
      else { setIsPlaying(false); return; }
    }
    playTrack(playbackAudioFiles[nextIndex], activeQueuePaths ?? undefined);
  }, [activeTrack, playbackAudioFiles, activeQueuePaths, playTrack, repeatMode, shuffleEnabled]);

  const playPreviousTrack = useCallback(() => {
    const audio = audioRef.current;
    if (audio && audio.currentTime > 3) {
      audio.currentTime = 0;
      setTrackCurrentTime(0);
      return;
    }
    if (!activeTrack || playbackAudioFiles.length === 0) return;
    const currentIndex = playbackAudioFiles.findIndex((track) => track.path === activeTrack.path);
    if (currentIndex > 0) playTrack(playbackAudioFiles[currentIndex - 1], activeQueuePaths ?? undefined);
    else if (repeatMode === "all" && playbackAudioFiles.length > 1) playTrack(playbackAudioFiles[playbackAudioFiles.length - 1], activeQueuePaths ?? undefined);
    else { if (audio) audio.currentTime = 0; setTrackCurrentTime(0); }
  }, [activeTrack, playbackAudioFiles, activeQueuePaths, playTrack, repeatMode]);

  const togglePlayerPlayback = useCallback(() => {
    if (!activeTrack) {
      if (orderedAudioFiles[0]) playTrack(orderedAudioFiles[0]);
      else notify("Choose a folder with audio files in Media Gallery first.");
      return;
    }
    const audio = audioRef.current;
    if (isPlaying) {
      audio?.pause();
      setIsPlaying(false);
      return;
    }
    if (!audio) {
      setIsPlaying(true);
      return;
    }
    // Call play() directly inside the button's user gesture. WebView2 may
    // reject playback if the first play request is deferred to a React effect.
    audio.volume = playerMuted ? 0 : playerVolume;
    if (audioContextRef.current && equalizerElementRef.current === audio && audioContextRef.current.state === "suspended") {
      void audioContextRef.current.resume().catch(() => undefined);
    }
    const promise = audio.play();
    setIsPlaying(true);
    if (promise) promise.catch((error: unknown) => {
      setIsPlaying(false);
      const name = error instanceof DOMException ? error.name : "";
      if (name === "NotAllowedError") notify("Playback was blocked by the media engine. Click Play once more to retry.");
      else void recoverAudioPlayback();
    });
  }, [activeTrack, orderedAudioFiles, isPlaying, notify, playTrack, playerMuted, playerVolume, recoverAudioPlayback]);

  const toggleLikeTrack = useCallback(() => {
    if (!activeTrack) return;
    setLikedTracks((current) => ({ ...current, [activeTrack.path]: !current[activeTrack.path] }));
  }, [activeTrack]);

  const seekPlayer = useCallback((seconds: number) => {
    const audio = audioRef.current;
    if (!audio || !Number.isFinite(audio.duration)) return;
    const time = Math.max(0, Math.min(audio.duration, audio.currentTime + seconds));
    audio.currentTime = time;
    setTrackCurrentTime(time);
  }, []);

  const adjustPlayerVolume = useCallback((delta: number) => {
    const nextVolume = Math.max(0, Math.min(1, Math.round((playerVolume + delta) * 100) / 100));
    setPlayerVolume(nextVolume);
    setPlayerMuted(nextVolume === 0);
    if (audioRef.current) audioRef.current.volume = nextVolume;
  }, [playerVolume]);

  const startSleepTimer = useCallback((minutes: number) => {
    sleepDeadlineRef.current = Date.now() + minutes * 60_000;
    setSleepRemainingSeconds(minutes * 60);
    setSleepAtTrackEnd(false);
    setSleepTimerOpen(false);
    setPlayerQueueOpen(false);
    notify(`Sleep timer set for ${minutes} minutes.`);
  }, [notify]);

  const startSleepAfterTrack = useCallback(() => {
    sleepDeadlineRef.current = null;
    setSleepRemainingSeconds(null);
    setSleepAtTrackEnd(true);
    setSleepTimerOpen(false);
    setPlayerQueueOpen(false);
    notify("Playback will stop at the end of this track.");
  }, [notify]);

  const cancelSleepTimer = useCallback(() => {
    sleepDeadlineRef.current = null;
    setSleepRemainingSeconds(null);
    setSleepAtTrackEnd(false);
    setSleepTimerOpen(false);
    notify("Sleep timer cancelled.");
  }, [notify]);


  const cycleQueueSort = useCallback(() => {
    const sorts: PlayerQueueSort[] = ["scan", "name", "recent", "largest"];
    const labels: Record<PlayerQueueSort, string> = { scan: "Library order", name: "Name A–Z", recent: "Recently modified", largest: "Largest files" };
    const next = sorts[(sorts.indexOf(queueSort) + 1) % sorts.length];
    setQueueSort(next);
    notify(`Queue sorted by ${labels[next].toLowerCase()}.`);
  }, [queueSort, notify]);

  const applyEqualizerPreset = useCallback((preset: EqualizerPreset) => {
    if (preset === "Custom") { setEqualizerPreset("Custom"); return; }
    setEqualizerPreset(preset);
    setEqualizerGains([...equalizerPresets[preset]]);
  }, []);

  const updateEqualizerBand = useCallback((index: number, gain: number) => {
    setEqualizerPreset("Custom");
    setEqualizerGains((current) => current.map((value, bandIndex) => bandIndex === index ? gain : value));
  }, []);

  const requestTrackArtwork = useCallback(async (trackPath: string) => {
    if (Object.prototype.hasOwnProperty.call(trackArtworkRef.current, trackPath) || artworkRequests.current.has(trackPath)) return;
    artworkRequests.current.add(trackPath);
    try {
      const path = await invoke<string | null>("extract_audio_cover_art", { path: trackPath });
      const src = path ? convertFileSrc(path) : "";
      trackArtworkRef.current[trackPath] = src;
      setTrackArtwork((current) => ({ ...current, [trackPath]: src }));
    } catch {
      // Missing artwork or FFmpeg simply selects the theme-matched Auralis fallback.
      trackArtworkRef.current[trackPath] = "";
      setTrackArtwork((current) => ({ ...current, [trackPath]: "" }));
    } finally {
      artworkRequests.current.delete(trackPath);
    }
  }, []);
  const handleRequestTrackArtwork = useCallback((path: string) => { void requestTrackArtwork(path); }, [requestTrackArtwork]);

  useEffect(() => {
    try { localStorage.setItem("auralis-liked-tracks", JSON.stringify(likedTracks)); } catch { /* Favorites are optional. */ }
  }, [likedTracks]);

  useEffect(() => {
    try { localStorage.setItem("auralis-media-favorites-v1", JSON.stringify(mediaFavorites)); } catch { /* Optional local preference. */ }
  }, [mediaFavorites]);

  useEffect(() => {
    try { localStorage.setItem("auralis-photo-albums-v1", JSON.stringify(photoAlbums)); } catch { /* Album metadata is optional if local storage is unavailable. */ }
    if (selectedPhotoAlbum && !photoAlbums.some((album) => album.id === selectedPhotoAlbum)) setSelectedPhotoAlbum("");
  }, [photoAlbums, selectedPhotoAlbum]);

  useEffect(() => {
    try { localStorage.setItem('auralis-local-playlists-v1', JSON.stringify(localMusicPlaylists)); } catch { /* Optional preferences. */ }
  }, [localMusicPlaylists]);
  const createLocalMusicPlaylist = () => {
    const candidates = filteredMedia.filter(file => file.kind === 'audio');
    if (!candidates.length) { notify('Filter the library to music before saving a playlist.'); return; }
    const name = window.prompt('Name your playlist:', `Playlist ${localMusicPlaylists.length + 1}`)?.trim();
    if (!name) return;
    setLocalMusicPlaylists(current => [...current, { id: `local-${Date.now()}`, name, paths: candidates.map(file => file.path), createdAt: Date.now() }]);
    notify(`Saved playlist “${name}” with ${candidates.length} tracks.`);
  };
  const playLocalMusicPlaylist = (playlist: LocalMusicPlaylist) => {
    const current = new Map(mediaFiles.filter(file => file.kind === 'audio').map(file => [file.path, file]));
    const playable = playlist.paths.map(path => current.get(path)).filter((entry): entry is LocalMediaFile => Boolean(entry));
    if (!playable.length) { notify('These songs are not currently indexed. Scan their folder first.'); return; }
    setMediaFilter('audio');
    playTrack(playable[0], playable.map(file => file.path));
    notify(`Playing “${playlist.name}” · ${playable.length} available tracks.`);
  };

  const toggleMediaFavorite = useCallback((file: LocalMediaFile) => {
    setMediaFavorites((current) => ({ ...current, [file.path]: !current[file.path] }));
  }, []);

  const createPhotoAlbum = useCallback(() => {
    const name = window.prompt("Name this photo album:", `Album ${photoAlbums.length + 1}`)?.trim();
    if (!name) return;
    const paths = filteredMedia.filter((file) => file.kind === "photo").map((file) => file.path);
    if (!paths.length) { notify("Choose or scan photos before creating an album."); return; }
    const album: PhotoAlbum = { id: `album-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, name, paths: [...new Set(paths)], createdAt: Date.now() };
    setPhotoAlbums((current) => [...current, album]);
    setSelectedPhotoAlbum(album.id);
    notify(`Created “${name}” with ${album.paths.length} photos.`);
  }, [photoAlbums.length, filteredMedia, notify]);

  const deletePhotoAlbum = useCallback(() => {
    const album = photoAlbums.find((item) => item.id === selectedPhotoAlbum);
    if (!album) return;
    if (!window.confirm(`Delete the album “${album.name}”? The original photos will not be deleted.`)) return;
    setPhotoAlbums((current) => current.filter((item) => item.id !== album.id));
    setSelectedPhotoAlbum("");
    notify(`Deleted album “${album.name}”. Photos are untouched.`);
  }, [photoAlbums, selectedPhotoAlbum, notify]);

  // Create a real Web Audio filter chain for the 10-band equalizer. Each new
  // HTMLAudioElement (track or converted preview) gets its own source node.
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    let context: AudioContext | null = null;
    let source: MediaElementAudioSourceNode | null = null;
    let filters: BiquadFilterNode[] = [];
    try {
      const AudioContextConstructor = window.AudioContext;
      if (!AudioContextConstructor) return;
      context = audioContextRef.current ?? new AudioContextConstructor();
      audioContextRef.current = context;
      source = context.createMediaElementSource(audio);
      filters = equalizerBands.map((band) => {
        const filter = context!.createBiquadFilter();
        filter.type = band.type;
        filter.frequency.value = band.hz;
        filter.Q.value = 1.05;
        return filter;
      });
      if (filters.length) {
        source.connect(filters[0]);
        for (let i = 0; i < filters.length - 1; i += 1) filters[i].connect(filters[i + 1]);
        filters[filters.length - 1].connect(context.destination);
      } else source.connect(context.destination);
      equalizerElementRef.current = audio;
      audioContextRef.current = context;
      equalizerSourceRef.current = source;
      equalizerFiltersRef.current = filters;
      filters.forEach((filter, index) => { filter.gain.value = equalizerEnabled ? equalizerGains[index] ?? 0 : 0; });
      audio.volume = playerMuted ? 0 : playerVolume;
      audio.playbackRate = playbackRate;
    } catch {
      // Keep native playback usable if Web Audio is unavailable in a WebView.
      try { source?.disconnect(); } catch { /* already disconnected */ }
      if (source && context) { try { source.connect(context.destination); } catch { /* Web Audio is unavailable; playback error handling remains active. */ } }
      filters.forEach((filter) => { try { filter.disconnect(); } catch { /* already disconnected */ } });
      equalizerSourceRef.current = null;
      equalizerFiltersRef.current = [];
      equalizerElementRef.current = null;
    }
    return () => {
      try { source?.disconnect(); } catch { /* already disconnected */ }
      filters.forEach((filter) => { try { filter.disconnect(); } catch { /* already disconnected */ } });
      if (equalizerFiltersRef.current === filters) equalizerFiltersRef.current = [];
      if (equalizerSourceRef.current === source) equalizerSourceRef.current = null;
      if (equalizerElementRef.current === audio) equalizerElementRef.current = null;
      // Reuse the context across tracks; it was unlocked in the Play gesture.

    };
  }, [activeTrack?.path, audioPreviewPath]);

  useEffect(() => {
    const context = audioContextRef.current;
    equalizerFiltersRef.current.forEach((filter, index) => {
      const gain = equalizerEnabled ? equalizerGains[index] ?? 0 : 0;
      try { filter.gain.setTargetAtTime(gain, context?.currentTime ?? 0, 0.035); } catch { filter.gain.value = gain; }
    });
    try {
      localStorage.setItem("auralis-equalizer-gains", JSON.stringify(equalizerGains));
      localStorage.setItem("auralis-equalizer-enabled", String(equalizerEnabled));
      localStorage.setItem("auralis-equalizer-preset", equalizerPreset);
    } catch { /* Equalizer preferences are optional. */ }
  }, [equalizerGains, equalizerEnabled, equalizerPreset]);

  useEffect(() => {
    if (activeTrack) void requestTrackArtwork(activeTrack.path);
  }, [activeTrack?.path, requestTrackArtwork]);

  // Incrementally fetch cover art for the visible music queue/library only,
  // keeping the work sequential so opening a large library doesn't spawn
  // hundreds of FFmpeg processes at once.
  useEffect(() => {
    const shouldPrefetchQueue = playerQueueOpen;
    const shouldPrefetchGallery = page === "gallery" && mediaFilter === "audio";
    if (!shouldPrefetchQueue && !shouldPrefetchGallery) return;
    const candidates = (shouldPrefetchQueue ? visiblePlayerQueue : filteredMedia.filter((file) => file.kind === "audio")).slice(0, 32);
    let cancelled = false;
    void (async () => {
      for (const track of candidates) {
        if (cancelled) break;
        await requestTrackArtwork(track.path);
      }
    })();
    return () => { cancelled = true; };
  }, [playerQueueOpen, page, mediaFilter, visiblePlayerQueue, filteredMedia, requestTrackArtwork]);

  useEffect(() => {
    const preferences: PlayerPreferences = { volume: playerVolume, muted: playerMuted, shuffle: shuffleEnabled, repeat: repeatMode, playbackRate, queueSort, showRemainingTime };
    try { localStorage.setItem("auralis-player-preferences", JSON.stringify(preferences)); } catch { /* Player preferences are optional. */ }
  }, [playerVolume, playerMuted, shuffleEnabled, repeatMode, playbackRate, queueSort, showRemainingTime]);

  useEffect(() => {
    if (sleepRemainingSeconds === null || sleepDeadlineRef.current === null) return;
    const tick = () => {
      const remaining = Math.max(0, Math.ceil((sleepDeadlineRef.current! - Date.now()) / 1000));
      setSleepRemainingSeconds(remaining);
      if (remaining <= 0) {
        sleepDeadlineRef.current = null;
        setSleepRemainingSeconds(null);
        setSleepAtTrackEnd(false);
        audioRef.current?.pause();
        setIsPlaying(false);
        setSleepTimerOpen(false);
        notify("Sleep timer finished. Playback paused.");
      }
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [sleepRemainingSeconds === null, notify]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || target.closest("input, textarea, select, button, [role='dialog'], [contenteditable='true']"))) return;
      if (document.querySelector("[role='dialog']")) return;
      if (event.altKey || (event.metaKey && event.key !== "ArrowLeft" && event.key !== "ArrowRight")) return;
      if ((event.ctrlKey || event.metaKey) && event.key === "ArrowLeft") { event.preventDefault(); playPreviousTrack(); return; }
      if ((event.ctrlKey || event.metaKey) && event.key === "ArrowRight") { event.preventDefault(); playNextTrack(); return; }
      if (event.ctrlKey || event.metaKey) return;
      const key = event.key.toLowerCase();
      if (key === " " && activeTrack) { event.preventDefault(); togglePlayerPlayback(); }
      else if (key === "arrowleft") { event.preventDefault(); seekPlayer(event.shiftKey ? -10 : -5); }
      else if (key === "arrowright") { event.preventDefault(); seekPlayer(event.shiftKey ? 10 : 5); }
      else if (key === "arrowup") { event.preventDefault(); adjustPlayerVolume(0.05); }
      else if (key === "arrowdown") { event.preventDefault(); adjustPlayerVolume(-0.05); }
      else if (key === "m") { event.preventDefault(); setPlayerMuted((muted) => !muted); }
      else if (key === "s") { event.preventDefault(); setShuffleEnabled((enabled) => !enabled); }
      else if (key === "r") { event.preventDefault(); setRepeatMode((mode) => mode === "off" ? "all" : mode === "all" ? "one" : "off"); }
      else if (key === "l") { event.preventDefault(); toggleLikeTrack(); }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeTrack, adjustPlayerVolume, playNextTrack, playPreviousTrack, seekPlayer, toggleLikeTrack, togglePlayerPlayback]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !activeTrack) return;
    audio.volume = playerMuted ? 0 : playerVolume;
    audio.playbackRate = playbackRate;
    if (isPlaying) {
      const playPromise = audio.play();
      if (playPromise) playPromise.catch((error: unknown) => {
        setIsPlaying(false);
        const name = error instanceof DOMException ? error.name : "";
        if (name === "NotAllowedError") {
          notify("Playback was blocked by the media engine. Press Play once more to retry.");
        } else {
          void recoverAudioPlayback();
        }
      });
    } else {
      audio.pause();
    }
  }, [activeTrack, audioPreviewPath, isPlaying, playerMuted, playerVolume, playbackRate, notify, recoverAudioPlayback]);

  useEffect(() => {
    try {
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
    try { localStorage.setItem("auralis-library-folders", JSON.stringify(libraryFolders)); } catch { /* Folder paths are optional preferences. */ }
  }, [libraryFolders]);

  // Re-authorize and re-index saved category roots on launch; Tauri's dialog asset scope is session-based.
  useEffect(() => {
    let cancelled = false;
    const roots = libraryFolders;
    const tasks = libraryFolderSpecs.filter((spec) => roots[spec.key]).map(async (spec) => {
      const path = roots[spec.key];
      try {
        await invoke("allow_media_folder_access", { path });
        const scanned = await invoke<LocalMediaFile[]>("scan_media_folder", { path });
        return scanned.filter((file) => file.kind === spec.kind);
      } catch { return [] as LocalMediaFile[]; }
    });
    Promise.all(tasks).then((groups) => {
      if (!cancelled) setMediaFiles((current) => dedupeMedia([...current, ...groups.flat()]));
    });
    return () => { cancelled = true; };
  }, []);

  const scanLibraryFolder = async (key: LibraryFolderKey, path: string, quiet = false) => {
    const spec = libraryFolderSpecs.find((item) => item.key === key)!;
    setScanningLibraryFolder(key);
    try {
      await invoke("allow_media_folder_access", { path });
      const scanned = await invoke<LocalMediaFile[]>("scan_media_folder", { path });
      const files = scanned.filter((file) => file.kind === spec.kind);
      setLibraryFolders((current) => ({ ...current, [key]: path }));
      setMediaFiles((current) => dedupeMedia([...current.filter((file) => file.kind !== spec.kind), ...files]));
      setMediaRoot(path);
      if (key === "music" && activeTrack && !files.some((file) => file.path === activeTrack.path)) {
        audioRef.current?.pause();
        setActiveTrack(null);
        setAudioPreviewPath(null);
        setIsPlaying(false);
        setTrackCurrentTime(0);
        setTrackDuration(0);
        setActiveQueuePaths(null);
      }
      if (!quiet) notify(`${spec.label}: indexed ${files.length} ${spec.kind === "audio" ? "tracks" : spec.kind === "video" ? "videos" : "photos"}.`);
    } catch (error) {
      if (!quiet) notify(`Couldn't scan ${spec.label.toLowerCase()}: ${String(error).replace(/^Error:\s*/, "")}`);
    } finally {
      setScanningLibraryFolder(null);
    }
  };

  const chooseLibraryFolder = async (key: LibraryFolderKey) => {
    const spec = libraryFolderSpecs.find((item) => item.key === key)!;
    try {
      const selected = await openDialog({ directory: true, multiple: false, title: `Choose ${spec.label.toLowerCase()} folder`, ...(libraryFolders[key] ? { defaultPath: libraryFolders[key] } : {}) });
      if (typeof selected !== "string") return;
      await scanLibraryFolder(key, selected);
    } catch (error) {
      notify(`Couldn't choose folder: ${String(error).replace(/^Error:\s*/, "")}`);
    }
  };

  const rescanLibraryFolder = async (key: LibraryFolderKey) => {
    const path = libraryFolders[key];
    if (!path) { await chooseLibraryFolder(key); return; }
    await scanLibraryFolder(key, path);
  };

  const chooseMediaFolder = async () => {
    try {
      const selected = await openDialog({ directory: true, multiple: false, title: "Choose a folder for your media gallery" });
      if (typeof selected !== "string") return;
      // Allow the asset protocol to serve media only from the folder the user selected.
      await invoke("allow_media_folder_access", { path: selected });
      setMediaRoot(selected);
      const files = await invoke<LocalMediaFile[]>("scan_media_folder", { path: selected });
      setMediaFiles((current) => dedupeMedia([...current, ...files]));
      setActiveQueuePaths(null);
      setQueueSearch("");
      setFavoritesOnly(false);
      notify(`Added ${files.length} files from the mixed media folder`);
    } catch (error) { notify(`Couldn't scan folder: ${String(error).replace(/^Error:\s*/, "")}`); }
  };

  const chooseConversionInput = async () => {
    try {
      const selected = await openDialog({ multiple: false, title: "Choose a media file to convert", filters: [{ name: "Media files", extensions: ["mp4","mkv","mov","avi","webm","mp3","wav","flac","m4a","aac","ogg","opus","jpg","jpeg","png","webp","bmp","gif","tif","tiff"] }] });
      if (typeof selected !== "string") return;
      setConverterInput(selected);
      const base = selected.replace(/[\\/][^\\/]+$/, "");
      const filename = selected.split(/[\\/]/).pop() || "converted";
      const stem = filename.replace(/\.[^.]+$/, "");
      setConverterOutput(`${base}\\${stem}.${converterFormat}`);
    } catch (error) { notify(`Couldn't choose file: ${String(error)}`); }
  };

  const chooseConversionOutput = async () => {
    try {
      const selected = await import("@tauri-apps/plugin-dialog").then(({ save }) => save({ title: "Save converted media as", defaultPath: converterOutput || `converted.${converterFormat}`, filters: [{ name: `${converterFormat.toUpperCase()} file`, extensions: [converterFormat] }] }));
      if (typeof selected === "string") setConverterOutput(selected);
    } catch (error) { notify(`Couldn't choose destination: ${String(error)}`); }
  };

  const runConversion = async () => {
    if (!converterInput || !converterOutput) return;
    setConversionBusy(true);
    try {
      const result = await invoke<string>("convert_media", { inputPath: converterInput, outputPath: converterOutput });
      notify(result || "Conversion completed successfully");
    } catch (error) { notify(`Conversion failed: ${String(error).replace(/^Error:\s*/, "")}`); }
    finally { setConversionBusy(false); }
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
      // A very fast download may already have finished while invoke() returned.
      setJobs((current) => current.map((j) => j.id === id && j.status === "queued" ? { ...j, status: "downloading" } : j));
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
    try {
      const version = await getVersion().catch(() => appVersion);
      setAppVersion(version);
      await openUrl("https://github.com/MrDINO01/Auralis/releases");
    } catch (error) {
      notify(`Could not open GitHub Releases: ${error instanceof Error ? error.message : String(error)}`);
    }
  };

  // Open the Screenbox-derived control experience INSIDE the Auralis window.
  // Existing media indexing and Auralis player remain available as fallbacks.
  const openIntegratedPlayer = (file: LocalMediaFile) => {
    if (file.kind !== 'audio' && file.kind !== 'video') return;
    audioRef.current?.pause();
    setIsPlaying(false);
    setActiveTrack(null); // Do not leave the legacy dock player running behind Screenbox.
    setVideoPlayerFile(null);
    setEmbeddedPlayerFile(file);
  };
  const activeNavName = navItems.find(item => item.id === navDestination)?.label;
  const pageTitle = page === 'nova' ? (activeNavName || 'Home') :
    page === 'gallery' ? (['library','photos','player'].includes(navDestination) ? activeNavName || 'Library' : 'Library') :
    page === 'home' ? 'Downloads' : page === 'about' ? 'About Auralis' :
    page === 'converter' ? 'Format Studio' : page === 'music' ? 'Music downloads' :
    page === 'video' ? 'Video downloads' : page === 'library' ? 'Saved downloads' :
    page === 'queue' ? 'Download queue' : page === 'books' ? 'Books' : 'Settings';
  const navigateTo = (destination: NavDestination) => {
    setNavDestination(destination);
    if (destination === 'home' || destination === 'collections' || destination === 'spaces' || destination === 'studio' || destination === 'extensions') {
      setNovaDestination(destination === 'home' ? 'home' : destination);
      setPage('nova');
      return;
    }
    if (destination === 'library' || destination === 'photos' || destination === 'player') {
      setMediaFilter(destination === 'photos' ? 'photo' : destination === 'player' ? playerView : 'all');
      setPage('gallery');
      return;
    }
    if (destination === 'books') setPage('books');
    if (destination === 'downloads') setPage('home');
    if (destination === 'queue') setPage('queue');
  };
  const sidebarButton = (item: typeof navItems[number]) => {
    const Icon = item.icon;
    return <button key={item.id} className={`nav-item auralis-nav-link ${(page !== 'settings' && navDestination === item.id) ? 'active' : ''}`} aria-current={page !== 'settings' && navDestination === item.id ? 'page' : undefined} title={item.label} onClick={() => navigateTo(item.id)}>
      <Icon size={18} strokeWidth={1.8}/><span>{item.label}</span>
      {item.id === 'queue' && activeCount > 0 && <span className="nav-count">{activeCount}</span>}
      {page !== 'settings' && navDestination === item.id && <motion.span className="nav-active-line" layoutId="nav-active" transition={{ type: 'spring', stiffness: 360, damping: 30 }} />}
    </button>;
  };
  const pageSubtitle: Record<Page, string> = {
    home: "Everything you want to keep, in one calm workspace.",
    nova: "Spaces, smart collections, creative tools and local-first music extensions.",
    music: "Save audio with embedded artwork and available metadata.",
    video: "Keep supported videos at the best available source quality.",
    queue: "Track progress, check status, and manage active downloads.",
    library: "Your completed downloads, neatly collected.",
    gallery: "Browse and play your local media inside Auralis.",
    books: "Discover openly distributed books and read your EPUB or PDF files in Auralis.",
    converter: "Convert media locally with FFmpeg when it is available.",
    about: "The purpose and open-source foundations behind Auralis.",
    settings: "Make Auralis feel like yours.",
  };

  return (
    <MotionConfig reducedMotion={!motionEnabled || performanceMode === "performance" ? "always" : "user"} transition={{ type: "spring", stiffness: (performanceMode === "quality" ? 340 : 440) * (100 / motionSpeed), damping: 36, mass: 0.76 }}>
    <div className={`app-shell ${isDark ? "theme-dark" : "theme-light"} palette-${palette} ov-mode-${performanceMode} ${motionEnabled ? "" : "ov-no-motion"} ${compactLibrary ? "ov-dense-library" : ""} ${navCompact ? "ov-nav-compact" : ""}`} style={{ "--ov-glass-blur": `${Math.round(glassStrength * (performanceMode === "performance" ? 0.04 : 0.22))}px`, "--ov-motion-duration": !motionEnabled || performanceMode === "performance" ? "1ms" : `${Math.round((performanceMode === "quality" ? 250 : 175) * motionSpeed / 100)}ms` } as CSSProperties}>
      <aside className="sidebar">
        <div className="brand-lockup">
          <div className="brand-mark" aria-label="Auralis"><AuralisWaveform className="auralis-brand-waveform" /></div>
          <div className="brand-copy"><span>AURALIS</span><small>MEDIA STUDIO</small></div>
          <button className="icon-button sidebar-more" aria-label="Open settings" title="Settings" onClick={() => setPage("settings")}><Settings2 size={18} /></button>
        </div>
        <div className="sidebar-divider" />
        <nav className="main-nav auralis-organized-nav" aria-label="Main navigation">
          <p className="nav-caption">WORKSPACE</p>
          {navItems.filter(item => item.group === 'primary').map(sidebarButton)}
          <details className="auralis-library-menu" open>
            <summary><span>YOUR LIBRARY</span><ChevronDown size={13}/></summary>
            <div className="auralis-library-links">{navItems.filter(item => item.group === 'media').map(sidebarButton)}</div>
          </details>
          <p className="nav-caption auralis-tools-caption">TOOLS</p>
          {navItems.filter(item => item.group === 'tools' && item.id !== 'queue').map(sidebarButton)}
          {activeCount > 0 && sidebarButton(navItems.find(item => item.id === 'queue')!)}
        </nav>
        <div className="sidebar-bottom"><button className="nav-item ov-sidebar-collapse" title={navCompact ? "Expand sidebar" : "Collapse sidebar"} aria-label={navCompact ? "Expand sidebar" : "Collapse sidebar"} onClick={() => setNavCompact(value=>!value)}><ChevronLeft size={18}/><span>{navCompact ? "Expand" : "Collapse"}</span></button>
          <button className={`nav-item auralis-nav-link ${page === "settings" ? "active" : ""}`} onClick={() => setPage("settings")}><Settings2 size={18} strokeWidth={1.8} /><span>Settings</span>{page === "settings" && <motion.span className="nav-active-line" layoutId="nav-active" transition={{ type: 'spring', stiffness: 360, damping: 30 }}/>}</button>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="breadcrumbs" data-tauri-drag-region><span>Workspace</span><span className="crumb-slash">/</span><strong>{pageTitle}</strong></div>
          <div className="topbar-right"><button className="ov-command-trigger" title="Search media and commands (Ctrl+K)" aria-label="Open search and commands" onClick={()=>setCommandOpen(true)}><Search size={15}/><span>Quick search</span><kbd>Ctrl K</kbd></button>
            <button className="icon-button top-help" title="About Auralis" aria-label="About Auralis" onClick={() => setPage("about")}><CircleHelp size={18} /></button>
            <button className="icon-button settings-shortcut" onClick={() => setPage("settings")} aria-label="Open settings" title="Settings"><Settings2 size={18}/></button>
            <span className="titlebar-divider" aria-hidden="true" />
            <div className="window-controls" aria-label="Window controls">
              <button className="window-control" title="Minimize" aria-label="Minimize window" onClick={() => { void getCurrentWindow().minimize().catch(() => undefined); }}><Minus size={16}/></button>
              <button className="window-control" title={windowMaximized ? "Restore" : "Maximize"} aria-label={windowMaximized ? "Restore window" : "Maximize window"} onClick={() => { const appWindow = getCurrentWindow(); void appWindow.toggleMaximize().then(() => appWindow.isMaximized()).then(setWindowMaximized).catch(() => undefined); }}>{windowMaximized ? <Copy size={13}/> : <Maximize2 size={13}/>}</button>
              <button className="window-control window-close" title="Close" aria-label="Close Auralis" onClick={() => { void getCurrentWindow().close().catch(() => undefined); }}><X size={15}/></button>
            </div>
          </div>
        </header>

        <div className="page-content" ref={pageContentRef}>
          <AnimatePresence mode="wait" initial={false}>
          <motion.section key={page} className="page-view" initial={{ opacity: 0, y: 9, scale: 0.997 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -5, scale: 0.998 }} transition={{ type: "spring", stiffness: 340, damping: 32, mass: 0.8 }}>
              {page !== "nova" && <div className="page-heading">
                <div><p className="eyebrow">YOUR PERSONAL MEDIA SPACE</p><h1>{pageTitle}</h1><p className="page-description">{pageSubtitle[page]}</p></div>
                {(["home", "music", "video", "queue", "library"] as Page[]).includes(page) && <button className="button button-secondary button-compact" onClick={() => { setPage("home"); setUrl(""); setPreview(null); setInspectError(""); }}><Plus size={16} /> New download</button>}
              </div>}

              {page === "nova" && <Suspense fallback={<div className="auralis-workspace-loading" role="status">Opening your workspace…</div>}><NovaHub startTab={novaDestination} compactNavigation files={mediaFiles} videoProgress={videoProgress} onOpen={file=>{setPage('gallery');setMediaFilter(file.kind==='photo'?'photo':file.kind==='video'?'video':file.kind==='audio'?'audio':'all');if(file.kind==='photo')setSelectedMedia(file);else if(file.kind==='video')setVideoPlayerFile(file);else if(file.kind==='audio')playTrack(file);}} onNavigate={p=>{setPage(p);if(p==='gallery'){setMediaFilter('all');setNavDestination('library');}else if(p==='books')setNavDestination('books');else if(p==='converter')setNavDestination('studio');else setNavDestination('downloads');}} onScan={()=>{setPage('gallery');void chooseMediaFolder();}}/></Suspense>}

              {page === "home" && <>
                <div className="welcome-banner">
                  <div className="welcome-content"><h2>Your media.<br /><em>Your way.</em></h2><p>Bring a link. Choose your format. Let Auralis do the busy work.</p><button className="button button-primary" onClick={() => { setPage("music"); setMode("audio"); }}><ArrowDownToLine size={17} /> Start a download <ArrowRight size={15} /></button></div>
                  <div className="banner-art" aria-hidden="true"><div className="orbit orbit-one"/><div className="orbit orbit-two"/><div className="art-disc"><div className="disc-label"><AuralisWaveform className="auralis-waveform-mark"/></div></div><div className="float-card float-card-top"><Music2 size={15}/><span>Music</span><CheckCircle2 size={14}/></div><div className="float-card float-card-bottom"><Clapperboard size={15}/><span>Video</span><span className="tiny-wave"><i/><i/><i/><i/><i/></span></div><div className="spark spark-a">✳</div><div className="spark spark-b">✦</div></div>
                </div>

                <div className="section-title-row"><div><h3>Quick start</h3><p>Choose a workflow to get moving.</p></div><span className="section-hint">TWO WAYS TO SAVE</span></div>
                <div className="workflow-grid">
                  <motion.button whileHover={{ y: -4, scale: 1.006 }} whileTap={{ scale: 0.99 }} transition={{ type: "spring", stiffness: 380, damping: 26 }} className="workflow-card music-card" onClick={() => { setPage("music"); setMode("audio"); }}><div className="workflow-icon"><Headphones size={22}/></div><div className="workflow-copy"><span className="card-kicker">AUDIO WORKFLOW</span><h3>Keep the music</h3><p>MP3 export with embedded artwork and metadata when available.</p><span className="card-link">Open music tools <ArrowRight size={14}/></span></div><div className="mini-art music-mini"><div/><div/><div/><div/><div/></div></motion.button>
                  <motion.button whileHover={{ y: -4, scale: 1.006 }} whileTap={{ scale: 0.99 }} transition={{ type: "spring", stiffness: 380, damping: 26 }} className="workflow-card video-card" onClick={() => { setPage("video"); setMode("video"); }}><div className="workflow-icon video-icon"><Clapperboard size={22}/></div><div className="workflow-copy"><span className="card-kicker">VIDEO WORKFLOW</span><h3>Keep the moment</h3><p>Best available source streams, merged when the site provides them.</p><span className="card-link">Open video tools <ArrowRight size={14}/></span></div><div className="mini-art video-mini"><span><Play size={20} fill="currentColor"/></span><i/><i/><i/></div></motion.button>
                </div>

                <div className="section-title-row recent-heading"><div><h3>Recent activity</h3><p>Your latest downloads, without the clutter.</p></div><button className="text-button" onClick={() => setPage("queue")}>View queue <ArrowRight size={14}/></button></div>
                {jobs.length === 0 ? <div className="empty-recent"><div className="empty-icon"><History size={22}/></div><div><strong>A clean slate.</strong><p>Your completed downloads will show up here when you start saving media.</p></div><button className="button button-secondary button-compact" onClick={() => setPage("queue")}>Open queue</button></div> : <div className="recent-list">{jobs.slice(0, 4).map((job) => <JobRow key={job.id} job={job} onCancel={cancelJob} onCopy={copyPath} onOpenUrl={openExternalUrl}/>)}</div>}
              </>}

              {(page === "music" || page === "video") && <div className="download-workspace download-focus">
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
                    <div className="settings-field"><label htmlFor="quality">Audio quality</label><GlassSelect id="quality" value={quality} onChange={setQuality} disabled={mode === "video"} options={[{ value: "best", label: "Best VBR quality (recommended)" }, { value: "320k", label: "320 kbps CBR" }, { value: "192k", label: "192 kbps CBR" }]} /><small>MP3 is a lossy format; converting won't add detail missing from the source.</small></div>
                    <div className="settings-field"><label htmlFor="video-quality">Maximum video quality</label><GlassSelect id="video-quality" value={videoQuality} onChange={setVideoQuality} disabled={mode === "audio"} options={[{ value: "best", label: "Best available" }, { value: "2160", label: "Up to 4K · 2160p" }, { value: "1440", label: "Up to 1440p" }, { value: "1080", label: "Up to 1080p · Full HD" }, { value: "720", label: "Up to 720p · HD" }, { value: "480", label: "Up to 480p" }, { value: "360", label: "Up to 360p" }]} /><small>Sets a maximum resolution. Auralis won't upscale a lower-quality source.</small></div>
                    <div className="settings-field"><label htmlFor="container">Video container</label><GlassSelect id="container" value={videoContainer} onChange={setVideoContainer} disabled={mode === "audio"} options={[{ value: "mkv", label: "MKV · broad codec compatibility" }, { value: "mp4", label: "MP4 · widely supported" }, { value: "webm", label: "WebM · web codecs" }]} /><small>Some format/container combinations may not be mergeable without re-encoding.</small></div>
                    <div className="settings-field full-field"><label htmlFor="output">Save location</label><div className="path-input-wrap"><FolderOpen size={16}/><input id="output" value={outputDir} onChange={(e) => setOutputDir(e.target.value)} placeholder="Search or enter a folder path"/><button type="button" className="button button-secondary button-compact browse-folder-button" onClick={() => void browseFolder()}><FolderOpen size={14}/> Browse</button></div><small>Browse to any folder, or search common locations in Settings.</small></div>
                  </motion.div>}</AnimatePresence>
                  <div className="source-note"><ShieldCheck size={16}/><p><strong>Local by design.</strong> Links are processed by the local downloader engine; Auralis doesn't upload your files to a cloud service.</p></div>
                </div>
              </div>}

              {page === "queue" && <div className="queue-view"><div className="queue-toolbar"><div className="queue-stats"><div><span className="stat-number">{activeCount}</span><span>Active</span></div><div><span className="stat-number">{completeCount}</span><span>Completed</span></div><div><span className="stat-number">{jobs.filter((j) => j.status === "failed").length}</span><span>Needs attention</span></div></div><div className="queue-actions"><div className="search-field"><Search size={16}/><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search downloads"/></div><button className="button button-secondary button-compact" onClick={clearFinished}><Trash2 size={15}/> Clear finished</button></div></div>
                {visibleJobs.length === 0 ? <EmptyState icon={<ListChecks size={25}/>} title={jobs.length ? "No matching downloads" : "Nothing in the queue yet"} text={jobs.length ? "Try another search term." : "Start with a music or video link. Your active downloads and their progress will appear here."} action="Start a download" onAction={() => { setPage("music"); setMode("audio"); }}/ > : <div className="queue-list">{visibleJobs.map((job) => <JobRow key={job.id} job={job} onCancel={cancelJob} onCopy={copyPath} onOpenUrl={openExternalUrl}/>)}</div>}
                <div className="queue-footnote"><Info size={14}/><span>Availability and quality depend on the source, its supported extractor, and current platform rules.</span></div>
              </div>}

              {page === "library" && <div className="library-view"><div className="library-intro"><div className="library-orb"><HardDrive size={25}/></div><div><h2>Your media library</h2><p>Items appear here when a download finishes successfully.</p></div></div><div className="library-filter-row"><div className="search-field"><Search size={16}/><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search your library"/></div><span>{visibleJobs.filter((j) => j.status === "completed").length} ITEMS</span></div>{visibleJobs.filter((j) => j.status === "completed").length === 0 ? <EmptyState icon={<FolderOpen size={25}/>} title="Your library is ready" text="Once you complete a download, it will appear here with its source details and saved file path." action="Download media" onAction={() => { setPage("music"); setMode("audio"); }} /> : <div className="library-grid">{visibleJobs.filter((j) => j.status === "completed").map((job) => <motion.article layout key={job.id} className="library-card"><div className="library-thumbnail">{job.thumbnail ? <img src={job.thumbnail} alt=""/> : job.mode === "audio" ? <FileAudio2 size={28}/> : <FileVideo2 size={28}/>}<span className="format-chip">{job.isPlaylist && job.itemCount ? `${job.itemCount} ITEMS` : job.mode === "audio" ? "MP3" : videoContainer.toUpperCase()}</span></div><div className="library-card-copy"><strong>{job.title}</strong><p>{job.uploader || "Unknown creator"}</p><span><CheckCircle2 size={13}/> Completed</span>{job.filePath && <button className="text-button" onClick={() => void copyPath(job.filePath)}><Copy size={13}/> Copy path</button>}</div></motion.article>)}</div>}</div>}

              {page === "gallery" && <div className={`gallery-view ${mediaFilter === "video" ? "video-library-active" : ""} ${mediaFilter === "photo" || mediaFilter === "favorites" ? "photo-library-active" : ""}`}>
                {galleryOverview && mediaFilter === "all" && <MediaInsights files={mediaFiles} onFilter={setMediaFilter} onOpen={file => file.kind === "video" ? setVideoPlayerFile(file) : file.kind === "audio" ? playTrack(file) : setSelectedMedia(file)} onCompare={()=>setComparePhotos(true)}/>}
                <div className="gallery-toolbar"><div className="search-field"><Search size={16}/><input aria-label="Search media" value={mediaSearch} onChange={(e) => setMediaSearch(e.target.value)} placeholder="Search photos, videos and music"/></div><div className="gallery-toolbar-actions">{mediaFilter === "audio" && <button className="button button-secondary button-compact" type="button" onClick={cycleQueueSort} title="Change music library sorting"><ArrowDownAZ size={15}/> Sort: {({ scan: "Default", name: "A–Z", recent: "Recent", largest: "Largest" })[queueSort]}</button>}{mediaFilter === "photo" && <><div className="photo-sort-control"><span>Sort</span><GlassSelect id="photo-sort" value={photoSort} onChange={(value) => setPhotoSort(value as "recent" | "oldest" | "name")} options={[{ value: "recent", label: "Newest first" }, { value: "oldest", label: "Oldest first" }, { value: "name", label: "Name A–Z" }]} /></div><div className="photo-sort-control photo-album-select-wrap"><span>Album</span><GlassSelect id="photo-album" value={selectedPhotoAlbum} onChange={setSelectedPhotoAlbum} options={[{ value: "", label: "All photos" }, ...photoAlbums.map((album) => ({ value: album.id, label: album.name }))]} /></div><button className="button button-secondary button-compact" type="button" onClick={createPhotoAlbum} disabled={!filteredMedia.some((file) => file.kind === "photo")} title="Create an album from the current photo results"><Plus size={15}/> New album</button>{selectedPhotoAlbum && <button className="button button-secondary button-compact" type="button" onClick={deletePhotoAlbum} title="Delete selected album only"><Trash2 size={14}/></button>}<button className="button button-secondary button-compact" type="button" onClick={() => void chooseLibraryFolder("photos")} disabled={scanningLibraryFolder !== null}><FolderOpen size={15}/> Photos folder</button></>}<button className="button button-secondary button-compact" onClick={() => void chooseMediaFolder()}><FolderOpen size={15}/> Add mixed folder</button></div></div>
                {mediaFilter === 'audio' && <div className="ov-playlists"><div><span className="ov-kicker">MY MUSIC COLLECTIONS</span><strong>Saved playlists</strong><small>Stored on this device; source audio files stay untouched.</small></div><button type="button" className="button button-secondary button-compact" onClick={createLocalMusicPlaylist} disabled={!filteredMedia.some(file=>file.kind==='audio')}><Plus size={14}/> Save visible songs as playlist</button>{localMusicPlaylists.map(playlist=><div className="ov-playlist-card" key={playlist.id}><button onClick={()=>playLocalMusicPlaylist(playlist)} title="Play this saved playlist"><Play size={14}/><span>{playlist.name}</span><small>{playlist.paths.length} songs</small></button><button className="ov-playlist-remove" title="Remove playlist (not audio files)" aria-label={`Remove ${playlist.name}`} onClick={()=>{if(window.confirm(`Remove playlist “${playlist.name}”? Your audio files remain untouched.`))setLocalMusicPlaylists(old=>old.filter(p=>p.id!==playlist.id));}}><X size={14}/></button></div>)}</div>}
                {mediaFilter === 'audio' && <div className="auralis-echo-section">
                  <button type="button" className="auralis-echo-trigger" aria-expanded={echoExpanded} onClick={() => setEchoExpanded(value => !value)}><span className="auralis-echo-trigger-mark"><Disc3 size={19}/></span><span><strong>Music · Extensions & lyrics</strong><small>Echo-inspired local providers, lyrics and playlist exchange</small></span><ChevronDown size={17}/></button>
                  {echoExpanded && <Suspense fallback={<div className="auralis-workspace-loading" role="status">Opening music tools…</div>}><EchoMusicPanel files={mediaFiles.filter(item => item.kind === 'audio')} activeTrackPath={activeTrack?.path || null} getPlaybackTime={readAudioTime} onPlay={(file) => playTrack(file)} onOpenExtensions={() => {setNovaDestination('extensions');setNavDestination('extensions');setPage('nova');}} /></Suspense>}
                </div>}
                {mediaFilter === "photo" && <div className="photo-library-heading"><div><p className="eyebrow">YOUR COLLECTION</p><h2>Photos</h2><p>{filteredMedia.length.toLocaleString()} photos · Select any image to view it full-screen</p></div><div className="photo-density-control" role="group" aria-label="Photo thumbnail size">{([{value:"compact",label:"Compact",glyph:"≡"},{value:"comfortable",label:"Comfortable",glyph:"▦"},{value:"large",label:"Large",glyph:"▣"}] as const).map((option) => <button type="button" key={option.value} className={photoDensity === option.value ? "selected" : ""} aria-pressed={photoDensity === option.value} title={`${option.label} thumbnails`} onClick={() => { setPhotoDensity(option.value); try { localStorage.setItem("auralis-photo-density", option.value); } catch { /* Optional preference. */ } }}><span aria-hidden="true">{option.glyph}</span><small>{option.label}</small></button>)}</div></div>}
                {mediaFilter !== "photo" && <div className="library-source-strip" aria-label="Choose media category folders">
                  {libraryFolderSpecs.map((spec) => <div key={spec.key} className={`library-source-chip ${libraryFolders[spec.key] ? "configured" : ""}`}><span className="library-source-icon">{spec.key === "music" ? <Music2 size={15}/> : spec.key === "videos" ? <Clapperboard size={15}/> : <ImageIcon size={15}/>}</span><span className="library-source-copy"><strong>{spec.key === "music" ? "Music" : spec.key === "videos" ? "Videos" : "Photos"}</strong><small>{libraryFolders[spec.key] ? shortPath(libraryFolders[spec.key]) : "Folder not set"}</small></span><button type="button" className="library-source-button" onClick={() => void chooseLibraryFolder(spec.key)} disabled={scanningLibraryFolder !== null}>{scanningLibraryFolder === spec.key ? <LoaderCircle size={14} className="spin"/> : <FolderOpen size={14}/>}<span>{libraryFolders[spec.key] ? "Change" : "Choose"}</span></button></div>)}
                </div>}
                {mediaFilter !== "photo" && <div className="gallery-folder-line"><FolderOpen size={14}/><span>{Object.values(libraryFolders).filter(Boolean).length ? `${Object.values(libraryFolders).filter(Boolean).length} category folder${Object.values(libraryFolders).filter(Boolean).length === 1 ? "" : "s"} configured${mediaRoot ? ` · last scanned ${shortPath(mediaRoot)}` : ""}` : (mediaRoot || "Choose dedicated folders for music, videos and photos, or add a mixed folder")}</span><span className="gallery-count">{filteredMedia.length} FILES</span></div>}
                {mediaFilter === 'photo' && <PhotoTimeline photos={timelinePhotos} value={photoTimelineMonth} onChange={setPhotoTimelineMonth}/>}
                <div className="ov-advanced-toolbar">
                  <button className="button button-secondary button-compact" type="button" onClick={() => setDuplicateFinderOpen(true)}><Search size={15}/> Find duplicates</button>
                  <button className="button button-secondary button-compact" type="button" onClick={() => setDiagnosticsOpen(true)}><Gauge size={15}/> Performance monitor</button>
                  {mediaFilter === 'photo' && <small>Ctrl + mouse wheel over gallery to adjust thumbnail size</small>}
                </div>
                {navDestination === 'player' && <section className="screenbox-bridge screenbox-integrated-heading" aria-label="Integrated media player"><div className="screenbox-bridge-copy"><span className="screenbox-eyebrow">BUILT INTO AURALIS</span><h2>Media Player <span className="screenbox-source-tag">In-app playback</span></h2><p>Your music and videos open in Auralis with the Screenbox-inspired player controls. No external application required.</p></div></section>}
                <div className="gallery-filter-tabs" role="tablist" aria-label={navDestination === 'player' ? 'Media Player library' : 'Media type'}>{(navDestination === 'player' ? ([{id:"video",label:"Videos"},{id:"audio",label:"Music"}] as const) : ([{id:"all",label:"Everything"},{id:"photo",label:"Photos"},{id:"favorites",label:"Favorites"}] as const)).map((item) => <button key={item.id} role="tab" aria-selected={mediaFilter === item.id} className={mediaFilter === item.id ? "selected" : ""} onClick={() => {setMediaFilter(item.id); if(item.id === 'video'||item.id === 'audio')setPlayerView(item.id);}}>{item.label}</button>)}</div>
                {mediaFilter === "video" && <>
                  <div className="video-library-heading"><div><p className="eyebrow">YOUR VIDEO COLLECTION</p><h2>Pick up where you left off</h2><p>Search, sort and resume local videos. Playback history stays on this device.</p></div><div className="video-library-stats"><strong>{mediaFiles.filter((file) => file.kind === "video").length}</strong><span>videos indexed</span></div></div>
                  <div className="video-library-tools"><div className="video-library-tool-note"><History size={14}/><span>Progress is remembered automatically</span></div><label className="video-sort-control"><span>Sort</span><select aria-label="Sort videos" value={videoSort} onChange={(event) => setVideoSort(event.currentTarget.value as VideoSort)}><option value="recent">Recently modified</option><option value="name">Name A–Z</option><option value="largest">Largest file</option></select></label><div className="video-layout-toggle" role="group" aria-label="Video layout"><button type="button" className={videoLayout === "grid" ? "selected" : ""} aria-pressed={videoLayout === "grid"} onClick={() => setVideoLayout("grid")} title="Grid view"><ImageIcon size={15}/></button><button type="button" className={videoLayout === "list" ? "selected" : ""} aria-pressed={videoLayout === "list"} onClick={() => setVideoLayout("list")} title="List view"><ListChecks size={15}/></button></div></div>
                  {filteredMedia.some((file) => file.kind === "video" && savedVideoProgress(file.path, videoProgress)) && <div className="continue-watching-strip"><div className="continue-watching-title"><History size={16}/><strong>Continue watching</strong></div><div className="continue-watching-items">{filteredMedia.filter((file) => file.kind === "video" && savedVideoProgress(file.path, videoProgress)).slice(0, 4).map((file) => { const progress = savedVideoProgress(file.path, videoProgress)!; return <button key={file.path} className="continue-watching-card" onClick={() => { if (navDestination === "player") { openIntegratedPlayer(file); } else { setVideoPlayerFile(file); audioRef.current?.pause(); setIsPlaying(false); } }}><span className="continue-watching-art"><Play size={16} fill="currentColor"/><i style={{ width: `${progress.percent}%` }}/></span><span className="continue-watching-copy"><strong>{file.name}</strong><small>{formatPlayerTime(progress.time)} left of {formatPlayerTime(progress.duration)}</small></span></button>; })}</div></div>}
                </>}
                {filteredMedia.length > 0 && <div className="ov-gallery-hint"><Info size={13}/><span>Right-click a media card for file details.</span>{mediaFilter === "photo" && filteredMedia.length >= 2 && <button onClick={()=>setComparePhotos(true)}>Compare two photos <ArrowRight size={13}/></button>}</div>}
                {(mediaFilter === "photo" ? timelineVisibleMedia.length : filteredMedia.length) === 0 ? <EmptyState icon={mediaFilter === "video" ? <Clapperboard size={25}/> : mediaFilter === "audio" ? <Music2 size={25}/> : <ImageIcon size={25}/>} title={mediaFilter === "video" ? "Your video library is ready" : mediaRoot ? "No matching media" : "Your personal media gallery"} text={mediaFilter === "video" ? (libraryFolders.videos ? "No videos matched this search. Try changing the search or scan the video folder again." : "Choose a dedicated video folder above or add a mixed folder to start your collection.") : (mediaRoot ? "Try another search or media filter." : "Choose dedicated category folders or add a mixed folder. Auralis scans only folders you select.")} action={mediaFilter === "video" ? "Choose video folder" : mediaFilter === "photo" ? "Choose photo folder" : (mediaRoot ? "Choose another folder" : "Choose a folder")} onAction={() => mediaFilter === "video" ? void chooseLibraryFolder("videos") : mediaFilter === "photo" ? void chooseLibraryFolder("photos") : void chooseMediaFolder()} /> : mediaFilter === "photo" ? <div onWheel={event => {
                  if (!event.ctrlKey) return;
                  event.preventDefault();
                  const sizes = ['compact', 'comfortable', 'large'] as const;
                  setPhotoDensity(current => {
                    const nextIndex = Math.max(0, Math.min(sizes.length - 1, sizes.indexOf(current) + (event.deltaY < 0 ? 1 : -1)));
                    const next = sizes[nextIndex];
                    try { localStorage.setItem('auralis-photo-density', next); } catch { /* Optional. */ }
                    return next;
                  });
                }}><VirtualizedPhotoGrid files={timelineVisibleMedia} density={photoDensity} onOpen={setSelectedMedia} onInspect={setInspectedFile}/></div> : <VirtualizedMediaCards files={filteredMedia} filter={mediaFilter === "audio" || mediaFilter === "video" || mediaFilter === "favorites" ? mediaFilter : "all"} videoLayout={videoLayout} activeTrackPath={activeTrack?.path ?? null} isPlaying={isPlaying} trackArtwork={trackArtwork} likedTracks={likedTracks} videoProgress={videoProgress} onPlayAudio={(track, paths) => { if(navDestination === "player") { openIntegratedPlayer(track); } else { playTrack(track, paths); } }} onOpenVideo={(item) => { if (navDestination === "player") { openIntegratedPlayer(item); } else { setVideoPlayerFile(item); audioRef.current?.pause(); setIsPlaying(false); } }} onOpenPhoto={setSelectedMedia} onRequestArtwork={handleRequestTrackArtwork} onArtworkError={(path) => { trackArtworkRef.current[path] = ""; setTrackArtwork((current) => ({ ...current, [path]: "" })); }} onInspect={setInspectedFile} />}
                {embeddedPlayerFile && (embeddedPlayerFile.kind === 'audio' || embeddedPlayerFile.kind === 'video') && <Suspense fallback={<div className="screenbox-loading" role="status">Opening integrated player…</div>}><EmbeddedScreenboxPlayer initialFile={{ path: embeddedPlayerFile.path, kind: embeddedPlayerFile.kind, name: embeddedPlayerFile.name, extension: embeddedPlayerFile.extension, size: embeddedPlayerFile.size }} library={embeddedMediaQueue} onClose={() => { setEmbeddedPlayerFile(null); setVideoProgress(loadVideoProgress()); }} onCopyPath={path => { void copyPath(path); }}/></Suspense>}
                {videoPlayerFile && createPortal(<div className={`app-shell auralis-modal-host ${isDark ? "theme-dark" : "theme-light"} palette-${palette} ov-mode-${performanceMode}`}><VideoPlayerModal file={videoPlayerFile} queue={videoQueue} onClose={() => setVideoPlayerFile(null)} onSelect={setVideoPlayerFile} onCopyPath={copyPath} onProgressChange={setVideoProgress} onConvert={() => { const file = videoPlayerFile; setConverterInput(file.path); const base = file.path.replace(/\.[^/.]+$/, ""); setConverterFormat("mp4"); setConverterOutput(`${base}-converted.mp4`); setVideoPlayerFile(null); setPage("converter"); notify("Selected video for MP4 conversion."); }} /></div>, document.body)}
                {selectedMedia?.kind === "photo" && createPortal(<div className={`app-shell auralis-modal-host ${isDark ? "theme-dark" : "theme-light"} palette-${palette} ov-mode-${performanceMode}`}><PhotoViewerModal file={selectedMedia} files={timelineVisibleMedia.filter((item) => item.kind === "photo")} isFavorite={Boolean(mediaFavorites[selectedMedia.path])} onToggleFavorite={toggleMediaFavorite} onClose={() => setSelectedMedia(null)} onSelect={setSelectedMedia} onCopyPath={copyPath} /></div>, document.body)}
                {selectedMedia && selectedMedia.kind !== "photo" && <div className="media-preview-backdrop" role="presentation" onClick={() => setSelectedMedia(null)}><motion.section className="media-preview-dialog" role="dialog" aria-modal="true" aria-label={selectedMedia.name} onClick={(e) => e.stopPropagation()} initial={{opacity:0,scale:.97,y:8}} animate={{opacity:1,scale:1,y:0}} exit={{opacity:0,scale:.98}}><div className="media-preview-head"><div><strong>{selectedMedia.name}</strong><small>{selectedMedia.path}</small></div><button className="icon-button" onClick={() => setSelectedMedia(null)} aria-label="Close preview"><X size={17}/></button></div>{selectedMedia.kind === "video" ? <video className="media-preview-player" src={convertFileSrc(selectedMedia.path)} controls autoPlay /> : selectedMedia.kind === "audio" ? <div className="media-audio-preview"><div className="media-audio-art no-cover"><AuralisWaveform className="auralis-waveform-mark" /></div><strong>{selectedMedia.name}</strong><p>Use the Auralis player at the bottom to control playback.</p><button className="button button-primary" onClick={() => playTrack(selectedMedia)}><Play size={15} fill="currentColor"/> Play track</button></div> : <p className="field-hint">This file type is indexed, but Auralis cannot preview it in the built-in player.</p>}<div className="media-preview-foot"><span>{formatBytes(selectedMedia.size)} · {selectedMedia.extension.toUpperCase()}</span><button className="button button-secondary button-compact" onClick={() => void copyPath(selectedMedia.path)}><Copy size={14}/> Copy path</button></div></motion.section></div>}
              </div>}

              {page === "books" && <Suspense fallback={<div className="auralis-workspace-loading" role="status">Opening Books…</div>}><BooksHub /></Suspense>}

              {page === "converter" && <div className="converter-view">
                <section className="settings-section converter-intro"><div className="converter-orb"><WandSparkles size={25}/></div><div><h2>Format Studio</h2><p>Convert files locally with FFmpeg. Source files are never uploaded.</p></div></section>
                <section className="settings-section"><div className="settings-section-heading"><div className="settings-icon"><FileVideo2 size={18}/></div><div><h3>Conversion setup</h3><p>Choose a source file and a destination format.</p></div></div><div className="converter-fields"><div className="settings-field full-field"><label>Source file</label><div className="path-input-wrap"><input readOnly value={converterInput} placeholder="Choose an audio, video or image file"/><button className="button button-secondary button-compact" onClick={() => void chooseConversionInput()}><FolderOpen size={14}/> Browse</button></div></div><div className="settings-field"><label htmlFor="conversion-format">Output format</label><GlassSelect id="conversion-format" value={converterFormat} onChange={(nextValue) => { setConverterFormat(nextValue); setConverterOutput((current) => current ? replaceExtension(current, nextValue) : current); }} options={[{ value: "mp4", label: "MP4 video" }, { value: "mkv", label: "MKV video" }, { value: "webm", label: "WebM video" }, { value: "mov", label: "MOV video" }, { value: "mp3", label: "MP3 audio" }, { value: "wav", label: "WAV audio" }, { value: "flac", label: "FLAC audio" }, { value: "m4a", label: "M4A audio" }, { value: "ogg", label: "OGG audio" }, { value: "png", label: "PNG image" }, { value: "jpg", label: "JPEG image" }, { value: "webp", label: "WebP image" }, { value: "gif", label: "GIF image" }]} /><small>Some codecs or format combinations may require re-encoding.</small></div><div className="settings-field"><label>Destination file</label><div className="path-input-wrap"><input readOnly value={converterOutput} placeholder="Choose where to save the converted file"/><button className="button button-secondary button-compact" onClick={() => void chooseConversionOutput()} disabled={!converterInput}><FolderOpen size={14}/> Save as</button></div></div></div><div className="converter-actions"><p className="field-hint"><Info size={14}/> FFmpeg must be installed or bundled for conversion to work.</p><button className="button button-primary" disabled={!converterInput || !converterOutput || conversionBusy} onClick={() => void runConversion()}>{conversionBusy ? <LoaderCircle size={16} className="spin"/> : <WandSparkles size={16}/>} {conversionBusy ? "Converting…" : "Convert file"}</button></div></section>
                <section className="settings-section"><div className="settings-section-heading"><div className="settings-icon"><ShieldCheck size={18}/></div><div><h3>Safe by design</h3><p>Conversions write to the destination you select and do not overwrite an existing file silently. If the chosen output already exists, choose a different filename.</p></div></div></section>
              </div>}

              {page === "about" && <div className="about-view">
                <section className="about-hero settings-section"><div className="about-logo" aria-label="Auralis logo"><AuralisWaveform className="auralis-waveform-mark" /></div><p className="eyebrow">PERSONAL MEDIA MANAGEMENT</p><h2>Auralis</h2><p>Your media, your way. A local-first workspace for managing media you own or are allowed to save.</p><span className="updater-version-pill">Version {appVersion}</span></section>
                <section className="settings-section about-developer"><div className="about-developer-avatar">SC</div><div><p className="eyebrow">CREATOR</p><h3>Shevon Charles</h3><p>Creator of Auralis Media Studio. Built as a local-first workspace for managing media on your PC.</p></div></section>
                <section className="settings-section"><div className="settings-section-heading"><div className="settings-icon"><Heart size={18}/></div><div><h3>Credits & principles</h3><p>Auralis uses open-source tools including React, TypeScript, Tauri, Rust, yt-dlp and FFmpeg. The in-app Media Player adapts Screenbox player controls and queue behavior (GPL-3.0; source and notices included under third_party/Screenbox). Their respective licenses and notices apply. Auralis does not bypass DRM, private access or other access controls.</p></div></div><div className="about-links"><button className="button button-secondary button-compact" onClick={() => void openExternalUrl("https://github.com/MrDINO01/Auralis")}><ExternalLink size={14}/> Source repository</button><button className="button button-secondary button-compact" onClick={() => setPage("settings")}><Settings2 size={14}/> Appearance & settings</button></div></section>
              </div>}

              {page === "settings" && <div className="settings-view">
                <section className="settings-section">
                  <div className="settings-section-heading"><div className="settings-icon"><FolderOpen size={18}/></div><div><h3>Storage</h3><p>Choose where new files should be saved.</p></div></div>
                  <div className="settings-field"><label htmlFor="settings-output">Download folder</label><div className="path-input-wrap"><FolderOpen size={16}/><input id="settings-output" value={outputDir} onChange={(e) => setOutputDir(e.target.value)} placeholder="Search or enter a folder path"/><button type="button" className="button button-secondary button-compact browse-folder-button" onClick={() => void browseFolder()}><FolderOpen size={14}/> Browse</button></div><div className="location-finder-toolbar"><button type="button" className="text-button" onClick={() => { setShowFolderLocations((visible) => !visible); setFolderSearch(""); }}><Search size={13}/>{showFolderLocations ? "Hide common locations" : "Search common locations"}</button><span>{knownFolders.length} locations</span></div><AnimatePresence>{showFolderLocations && <motion.div className="location-finder" initial={{ opacity: 0, y: -6, height: 0 }} animate={{ opacity: 1, y: 0, height: "auto" }} exit={{ opacity: 0, y: -6, height: 0 }}><div className="search-field folder-search-field"><Search size={15}/><input aria-label="Search folders" value={folderSearch} onChange={(e) => setFolderSearch(e.target.value)} placeholder="Search Downloads, Desktop, Videos…"/></div><div className="folder-results">{filteredFolders.length ? filteredFolders.map((folder) => <button type="button" key={`${folder.name}-${folder.path}`} className={`folder-result ${outputDir.toLowerCase() === folder.path.toLowerCase() ? "selected" : ""}`} onClick={() => chooseKnownFolder(folder)}><span className="folder-result-icon"><FolderOpen size={15}/></span><span className="folder-result-copy"><strong>{folder.name}</strong><small>{folder.path}</small></span>{outputDir.toLowerCase() === folder.path.toLowerCase() && <Check size={15}/>}</button>) : <div className="folder-empty"><Search size={17}/><span>No common locations match that search.</span></div>}</div><p className="folder-finder-hint">Searches common Windows folders. Use Browse to choose any folder or drive.</p></motion.div>}</AnimatePresence><small>Choose a folder you can write to. Your selection is saved on this PC.</small></div>
                </section>
                <section className="settings-section library-folder-settings">
                  <div className="settings-section-heading"><div className="settings-icon"><FolderOpen size={18}/></div><div><h3>Media library folders</h3><p>Choose separate folders for Music, Videos and Photos. Auralis scans only the folders you select and remembers them on this PC.</p></div></div>
                  <div className="library-folder-settings-grid">{libraryFolderSpecs.map((spec) => <div className="library-folder-setting-card" key={spec.key}><div className="library-folder-setting-icon">{spec.key === "music" ? <Music2 size={18}/> : spec.key === "videos" ? <Clapperboard size={18}/> : <ImageIcon size={18}/>}</div><div className="library-folder-setting-copy"><strong>{spec.label}</strong><small>{spec.detail}</small><span title={libraryFolders[spec.key] || "Not configured"}>{libraryFolders[spec.key] ? shortPath(libraryFolders[spec.key]) : "No folder selected yet"}</span></div><div className="library-folder-setting-actions"><button className="button button-secondary button-compact" onClick={() => void chooseLibraryFolder(spec.key)} disabled={scanningLibraryFolder !== null}><FolderOpen size={13}/>{libraryFolders[spec.key] ? "Change" : "Choose"}</button><button className="icon-button" onClick={() => void rescanLibraryFolder(spec.key)} disabled={!libraryFolders[spec.key] || scanningLibraryFolder !== null} title="Rescan folder" aria-label={`Rescan ${spec.label}`}>{scanningLibraryFolder === spec.key ? <LoaderCircle size={14} className="spin"/> : <RefreshCw size={14}/>}</button></div></div>)}</div>
                  <p className="library-folder-settings-note"><Info size={13}/> Category folders replace that category's current indexed files. Add mixed folder in Media Gallery to import files from an additional mixed location.</p>
                </section>
                <section className="settings-section ov-personalization">
                  <div className="settings-section-heading"><div className="settings-icon"><Gauge size={18}/></div><div><h3>Performance & motion</h3><p>Tune animations, blur intensity, layout density, and library presentation. Preferences stay on this device.</p></div></div>
                  <div className="ov-modes" role="group" aria-label="Performance preset">
                    {([['quality','Visual quality','Richer motion and glass'],['balanced','Balanced','Recommended for daily use'],['performance','Performance','Less blur and motion']] as const).map(([id,label,caption])=><button key={id} className={performanceMode===id?'selected':''} onClick={()=>setPerformanceMode(id)} aria-pressed={performanceMode===id}><strong>{label}</strong><small>{caption}</small></button>)}
                  </div>
                  <label className="ov-range-label" htmlFor="ov-glass"><span>Glass strength</span><strong>{glassStrength}%</strong></label><input id="ov-glass" className="ov-range" type="range" min="0" max="100" step="5" value={glassStrength} onChange={e=>setGlassStrength(Number(e.target.value))}/>
                  <label className="ov-check"><input type="checkbox" checked={motionEnabled} onChange={e=>setMotionEnabled(e.target.checked)}/><span><strong>Animated transitions</strong><small>Turn off to minimize motion. Also respects Windows reduced-motion settings.</small></span></label>
                  <label className="ov-range-label" htmlFor="ov-motion-speed"><span>Animation tempo</span><strong>{motionSpeed < 85 ? "Quick" : motionSpeed > 115 ? "Relaxed" : "Balanced"}</strong></label><input id="ov-motion-speed" className="ov-range" type="range" min="65" max="145" step="5" value={motionSpeed} disabled={!motionEnabled || performanceMode === "performance"} onChange={e=>setMotionSpeed(Number(e.target.value))}/>
                  <label className="ov-check"><input type="checkbox" checked={compactLibrary} onChange={e=>setCompactLibrary(e.target.checked)}/><span><strong>Compact library cards</strong><small>Fewer empty gaps in the photo, music, and video libraries.</small></span></label>
                  <label className="ov-check"><input type="checkbox" checked={galleryOverview} onChange={e=>setGalleryOverview(e.target.checked)}/><span><strong>Media overview dashboard</strong><small>Collection totals and recently modified files above your gallery.</small></span></label>
                  <label className="ov-check"><input type="checkbox" checked={navCompact} onChange={e=>setNavCompact(e.target.checked)}/><span><strong>Compact sidebar</strong><small>Give more space to media artwork.</small></span></label>
                  <p className="ov-settings-note">Shortcut: Ctrl+K opens media search and commands from anywhere in Auralis.</p>
                </section>
                <section className="settings-section">
                  <div className="settings-section-heading"><div className="settings-icon"><Sun size={18}/></div><div><h3>Appearance</h3><p>Personalize the workspace with a light or dark finish and a color palette.</p></div></div>
                  <div className="setting-row"><div><strong>{isDark ? "Dark appearance" : "Light appearance"}</strong><p>Switches every Auralis surface and icon to the selected appearance.</p></div><button className={`toggle ${isDark ? "on" : ""}`} aria-label="Toggle dark appearance" title={isDark ? "Switch to light appearance" : "Switch to dark appearance"} aria-pressed={isDark} onClick={() => setIsDark((v) => !v)}><span className="theme-toggle-icon">{isDark ? <Moon size={13} strokeWidth={2.2}/> : <Sun size={13} strokeWidth={2.2}/>}</span></button></div>
                  <div className="palette-setting"><div className="palette-setting-label"><strong>Accent palette</strong><span>Choose a color mood</span></div><div className="palette-picker" role="group" aria-label="Accent color palette">{paletteOptions.map((option) => <button key={option.id} type="button" className={`palette-option ${palette === option.id ? "selected" : ""}`} onClick={() => setPalette(option.id)} aria-pressed={palette === option.id}><span className={`palette-swatch swatch-${option.id}`} aria-hidden="true"/><span className="palette-option-copy"><strong>{option.label}</strong><small>{option.description}</small></span>{palette === option.id && <Check size={15} className="palette-check"/>}</button>)}</div></div>
                </section>
                <section className="settings-section">
                  <div className="settings-section-heading"><div className="settings-icon"><Gauge size={18}/></div><div><h3>Download engine</h3><p>Media extraction and post-processing are handled locally.</p></div></div>
                  <div className="engine-info-card"><div className="engine-info-icon"><AudioLines size={19}/></div><div><strong>yt-dlp</strong><p>Site support can change as platform extractors change. Update the executable regularly.</p></div><span className="engine-badge">EXTERNAL TOOL</span></div>
                  <div className="engine-info-card"><div className="engine-info-icon ffmpeg-icon"><Zap size={19}/></div><div><strong>FFmpeg</strong><p>Required for MP3 conversion and merging separate video/audio streams.</p></div><span className="engine-badge">POST-PROCESSING</span></div>
                </section>
                <section className="settings-section updater-section">
                  <div className="settings-section-heading"><div className="settings-icon"><RefreshCw size={18}/></div><div><h3>Software updates</h3><p>Install verified releases manually until signed in-app updates are configured.</p></div></div>
                  <div className="updater-panel">
                    <div className="updater-copy">
                      <div className="updater-version-row"><strong>Installed version</strong><span className="updater-version-pill">v{appVersion}</span></div>
                      <p className="updater-message">Open the Auralis GitHub Releases page to view available installers.</p>
                    </div>
                    <div className="updater-actions">
                      <button className="button button-secondary button-compact" onClick={checkForUpdates}><ExternalLink size={15}/>View releases</button>
                    </div>
                  </div>
                </section>
                <section className="settings-section about-section"><div><h3>About Auralis</h3><p>A local-first media workspace. Use it only for material you own, have permission to download, or that the source explicitly makes available for download. It does not bypass DRM, private access, or other access controls.</p></div><button className="button button-secondary button-compact" onClick={() => setPage("about")}>About & credits <ArrowRight size={14}/></button></section>
              </div>}
          </motion.section>
          </AnimatePresence>
        </div>
        <AnimatePresence>
          {activeTrack && <motion.section className="music-player-shell" aria-label="Music player" initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 12 }} transition={{ type: "spring", stiffness: 320, damping: 30 }}>
            <audio key={`${activeTrack.path}:${audioPreviewPath ?? "original"}`} ref={audioRef} src={convertFileSrc(audioPreviewPath ?? activeTrack.path)} preload="metadata" autoPlay crossOrigin="anonymous" onPlay={() => setIsPlaying(true)} onLoadedMetadata={(event) => { setTrackDuration(Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration : 0); event.currentTarget.playbackRate = playbackRate; event.currentTarget.volume = playerMuted ? 0 : playerVolume; }} onTimeUpdate={handleAudioTimeUpdate} onEnded={() => {
              if (sleepAtTrackEnd) { setSleepAtTrackEnd(false); setIsPlaying(false); notify("Sleep timer finished after this track."); return; }
              if (repeatMode === "one" && audioRef.current) { audioRef.current.currentTime = 0; void audioRef.current.play().catch(() => setIsPlaying(false)); return; }
              const index = playbackAudioFiles.findIndex((track) => track.path === activeTrack.path);
              if (repeatMode === "all" || shuffleEnabled || index < playbackAudioFiles.length - 1) playNextTrack(); else setIsPlaying(false);
            }} onError={() => { void recoverAudioPlayback(); }} />
            <div className="player-track-info">
              <div className={`player-artwork ${isPlaying ? "playing" : ""} ${trackArtwork[activeTrack.path] ? "has-cover" : "no-cover"}`} aria-label={trackArtwork[activeTrack.path] ? "Album cover" : "Auralis artwork fallback"}>{trackArtwork[activeTrack.path] ? <img src={trackArtwork[activeTrack.path]} alt={`Cover art for ${activeTrack.name.replace(/\.[^/.]+$/, "")}`} draggable={false} onError={() => { trackArtworkRef.current[activeTrack.path] = ""; setTrackArtwork((current) => ({ ...current, [activeTrack.path]: "" })); }}/> : <AuralisWaveform className="auralis-waveform-mark"/>}<span className="player-artwork-glow"/></div>
              <div className="player-track-copy"><strong title={activeTrack.name}>{activeTrack.name.replace(/\.[^/.]+$/, "")}</strong><span>{activeTrack.extension.toUpperCase()} · {formatBytes(activeTrack.size)} · Local library</span><small className="player-next-track">{repeatMode === "one" ? "Repeating this track" : shuffleEnabled ? "Next track: shuffle" : nextUpTrack ? `Next: ${nextUpTrack.name.replace(/\.[^/.]+$/, "")}` : "End of queue"}</small></div>
              <button className={`player-icon-button player-like ${likedTracks[activeTrack.path] ? "liked" : ""}`} onClick={toggleLikeTrack} aria-label={likedTracks[activeTrack.path] ? "Remove from favorites" : "Add to favorites"} title={likedTracks[activeTrack.path] ? "Remove from favorites (L)" : "Add to favorites (L)"}><Heart size={17} fill={likedTracks[activeTrack.path] ? "currentColor" : "none"}/></button>
            </div>
            <div className="player-center-controls">
              <div className="player-buttons">
                <button className={`player-icon-button ${shuffleEnabled ? "active" : ""}`} onClick={() => setShuffleEnabled((enabled) => !enabled)} aria-label="Toggle shuffle" title={shuffleEnabled ? "Shuffle on (S)" : "Shuffle off (S)"}><Shuffle size={16}/></button>
                <button className="player-icon-button" onClick={() => seekPlayer(-10)} aria-label="Rewind 10 seconds" title="Rewind 10 seconds (Shift + ←)"><Rewind size={16}/></button>
                <button className="player-icon-button" onClick={playPreviousTrack} aria-label="Previous track" title="Previous track (Ctrl + ←)"><SkipBack size={18} fill="currentColor"/></button>
                <button className="player-play-button" onClick={togglePlayerPlayback} aria-label={isPlaying ? "Pause" : "Play"} title={isPlaying ? "Pause (Space)" : "Play (Space)"}>{isPlaying ? <Pause size={17} fill="currentColor"/> : <Play size={17} fill="currentColor"/>}</button>
                <button className="player-icon-button" onClick={playNextTrack} aria-label="Next track" title="Next track (Ctrl + →)"><SkipForward size={18} fill="currentColor"/></button>
                <button className="player-icon-button" onClick={() => seekPlayer(10)} aria-label="Forward 10 seconds" title="Forward 10 seconds (Shift + →)"><FastForward size={16}/></button>
                <button className={`player-icon-button ${repeatMode !== "off" ? "active" : ""}`} onClick={() => setRepeatMode((mode) => mode === "off" ? "all" : mode === "all" ? "one" : "off")} aria-label={`Repeat ${repeatMode}`} title={`Repeat ${repeatMode} (R)`}>{repeatMode === "one" ? <Repeat1 size={16}/> : <Repeat size={16}/>}</button>
              </div>
              <div className="player-timeline">
                <button className="player-time-label" type="button" onClick={() => setShowRemainingTime((show) => !show)} title="Click to switch elapsed / remaining time" aria-label="Toggle elapsed or remaining time">{showRemainingTime ? `−${formatPlayerTime(Math.max(0, trackDuration - trackCurrentTime))}` : formatPlayerTime(trackCurrentTime)}</button>
                <input aria-label="Track position" type="range" min={0} max={Math.max(trackDuration, 1)} step={0.1} value={Math.min(trackCurrentTime, trackDuration || 0)} onChange={(event) => { const time = Number(event.currentTarget.value); if (audioRef.current) audioRef.current.currentTime = time; setTrackCurrentTime(time); }} style={{ "--range-progress": `${trackDuration ? (trackCurrentTime / trackDuration) * 100 : 0}%` } as CSSProperties}/>
                <span>{formatPlayerTime(trackDuration)}</span>
              </div>
            </div>
            <div className="player-extra-controls">
              <div className="player-speed-wrap"><button className={`player-icon-button player-speed-button ${playbackRate !== 1 ? "active" : ""}`} onClick={() => setPlaybackRateMenuOpen((open) => !open)} aria-haspopup="menu" aria-expanded={playbackRateMenuOpen} aria-label={`Playback speed ${playbackRate} times`} title="Playback speed"><Gauge size={15}/><span>{playbackRate}×</span></button>{playbackRateMenuOpen && <div className="player-speed-menu" role="menu" aria-label="Music playback speed">{PLAYBACK_RATES.map((speed) => <button key={speed} role="menuitemradio" aria-checked={speed === playbackRate} className={speed === playbackRate ? "selected" : ""} onClick={() => { setPlaybackRate(speed); if (audioRef.current) audioRef.current.playbackRate = speed; setPlaybackRateMenuOpen(false); }}>{speed}×</button>)}</div>}</div>
              <button className={`player-icon-button ${sleepTimerOpen || sleepRemainingSeconds !== null || sleepAtTrackEnd ? "active" : ""}`} onClick={() => { setSleepTimerOpen((open) => !open); setPlayerQueueOpen(false); setEqualizerOpen(false); }} aria-label="Sleep timer" title={sleepRemainingSeconds !== null ? `Sleep timer ${formatPlayerTime(sleepRemainingSeconds)} remaining` : sleepAtTrackEnd ? "Sleep after this track" : "Sleep timer"}><Timer size={16}/>{sleepRemainingSeconds !== null && <span className="sleep-timer-badge">{Math.ceil(sleepRemainingSeconds / 60)}m</span>}</button>
              <button className={`player-icon-button ${equalizerOpen ? "active" : ""}`} onClick={() => { setEqualizerOpen((open) => !open); setSleepTimerOpen(false); setPlayerQueueOpen(false); }} aria-label="Open audio equalizer" aria-pressed={equalizerOpen} title="10-band audio equalizer"><SlidersHorizontal size={17}/></button>
              <button className={`player-icon-button ${playerQueueOpen ? "active" : ""}`} onClick={() => { setPlayerQueueOpen((open) => !open); setSleepTimerOpen(false); setEqualizerOpen(false); }} aria-label="Toggle play queue" title="Play queue (search, sort and favorites)"><ListMusic size={18}/></button>
              <button className="player-icon-button" onClick={() => { const nextMuted = !playerMuted; setPlayerMuted(nextMuted); if (audioRef.current) audioRef.current.volume = nextMuted ? 0 : playerVolume; }} aria-label={playerMuted ? "Unmute" : "Mute"} title={playerMuted ? "Unmute (M)" : "Mute (M)"}>{playerMuted || playerVolume === 0 ? <VolumeX size={17}/> : <Volume2 size={17}/>}</button>
              <input aria-label="Volume" className="player-volume-slider" type="range" min={0} max={1} step={0.01} value={playerMuted ? 0 : playerVolume} onChange={(event) => { const volume = Number(event.currentTarget.value); setPlayerVolume(volume); setPlayerMuted(volume === 0); if (audioRef.current) audioRef.current.volume = volume; }} style={{ "--range-progress": `${(playerMuted ? 0 : playerVolume) * 100}%` } as CSSProperties}/>
            </div>
            <AnimatePresence>{equalizerOpen && <motion.div className="player-equalizer-popover" role="dialog" aria-label="Audio equalizer" initial={{ opacity: 0, y: 10, scale: .98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 7, scale: .985 }} transition={{ type: "spring", stiffness: 360, damping: 28 }}>
              <div className="player-equalizer-header"><div><strong>Equalizer</strong><span>10-band · real-time audio filters</span></div><button className="player-icon-button" onClick={() => setEqualizerOpen(false)} aria-label="Close equalizer"><X size={15}/></button></div>
              <div className="player-equalizer-toolbar"><label className="equalizer-enable"><input type="checkbox" checked={equalizerEnabled} onChange={(event) => setEqualizerEnabled(event.currentTarget.checked)}/><span>Enabled</span></label><div className="equalizer-preset-wrap"><label htmlFor="equalizer-preset">Preset</label><select id="equalizer-preset" value={equalizerPreset} onChange={(event) => applyEqualizerPreset(event.currentTarget.value as EqualizerPreset)}><option value="Custom">Custom</option>{Object.keys(equalizerPresets).map((preset) => <option key={preset} value={preset}>{preset}</option>)}</select></div><button className="player-queue-tool" type="button" onClick={() => applyEqualizerPreset("Flat")} title="Reset all bands to 0 dB">Reset</button></div>
              <div className="player-equalizer-bands">{equalizerBands.map((band, index) => <label className="equalizer-band" key={band.hz}><span className="equalizer-gain-value">{(equalizerGains[index] ?? 0) > 0 ? "+" : ""}{equalizerGains[index] ?? 0} dB</span><input type="range" aria-label={`${band.hz} Hz gain`} min={-12} max={12} step={1} value={equalizerGains[index] ?? 0} disabled={!equalizerEnabled} onChange={(event) => updateEqualizerBand(index, Number(event.currentTarget.value))} style={{ "--eq-progress": `${(((equalizerGains[index] ?? 0) + 12) / 24) * 100}%` } as CSSProperties}/><span className="equalizer-band-label">{band.label} Hz</span></label>)}</div>
              <div className="player-equalizer-footer"><span><Minus size={11}/> −12 dB</span><span>Boost / cut applies to the playing track</span><span>+12 dB <Plus size={11}/></span></div>
            </motion.div>}</AnimatePresence>
            <AnimatePresence>{sleepTimerOpen && <motion.div className="player-sleep-popover" initial={{ opacity: 0, y: 7, scale: .98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 5, scale: .98 }}><div className="player-sleep-header"><strong>Sleep timer</strong><button className="player-icon-button" onClick={() => setSleepTimerOpen(false)} aria-label="Close sleep timer"><X size={15}/></button></div><p>Pause playback automatically.</p><div className="player-sleep-options">{[15, 30, 45, 60].map((minutes) => <button key={minutes} className="player-sleep-option" onClick={() => startSleepTimer(minutes)}>{minutes} min</button>)}<button className="player-sleep-option" onClick={startSleepAfterTrack}>End of track</button></div>{(sleepRemainingSeconds !== null || sleepAtTrackEnd) && <button className="player-sleep-cancel" onClick={cancelSleepTimer}>Cancel timer {sleepRemainingSeconds !== null ? `· ${formatPlayerTime(sleepRemainingSeconds)} left` : ""}</button>}</motion.div>}</AnimatePresence>
            <AnimatePresence>{playerQueueOpen && <motion.div className="player-queue-popover" initial={{ opacity: 0, y: 9, scale: .98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 7, scale: .98 }}>
              <div className="player-queue-header"><div><strong>Play queue</strong><span>{visiblePlayerQueue.length} of {orderedAudioFiles.length} tracks · {activeQueuePaths ? "Selected queue" : favoritesOnly ? "Favorites" : "Local library"}</span></div><div className="player-queue-header-actions"><button className="player-icon-button" onClick={() => { if (visiblePlayerQueue[0]) playTrack(visiblePlayerQueue[0], visiblePlayerQueue.map((track) => track.path)); }} disabled={!visiblePlayerQueue.length} aria-label="Play filtered tracks from the top" title="Play from top"><Play size={15}/></button><button className="player-icon-button" onClick={() => setPlayerQueueOpen(false)} aria-label="Close queue"><X size={16}/></button></div></div>
              <div className="player-queue-tools"><label className="player-queue-search"><Search size={14}/><input value={queueSearch} onChange={(event) => setQueueSearch(event.currentTarget.value)} placeholder="Find a track…" aria-label="Search play queue"/><button type="button" aria-label="Clear queue search" onClick={() => setQueueSearch("")} disabled={!queueSearch}><X size={13}/></button></label><button className={`player-queue-tool ${favoritesOnly ? "active" : ""}`} onClick={() => setFavoritesOnly((value) => !value)} title={favoritesOnly ? "Show all tracks" : "Show favorites only"} aria-label={favoritesOnly ? "Show all tracks" : "Show favorites only"}><Heart size={14}/></button><button className="player-queue-tool" onClick={cycleQueueSort} title={`Sort order: ${queueSort}`} aria-label={`Change sort order, currently ${queueSort}`}><ArrowDownAZ size={14}/><span>{({ scan: "Default", name: "A–Z", recent: "Recent", largest: "Largest" })[queueSort]}</span></button></div>
              <VirtualizedPlayerQueue tracks={visiblePlayerQueue} activeTrackPath={activeTrack.path} isPlaying={isPlaying} trackArtwork={trackArtwork} likedTracks={likedTracks} emptyMessage={favoritesOnly ? "No favorite tracks match." : queueSearch ? "No tracks match your search." : "Choose a folder in Media Gallery to add local tracks."} onPlayTrack={(track) => playTrack(track, visiblePlayerQueue.map((item) => item.path))} onArtworkError={(path) => { trackArtworkRef.current[path] = ""; setTrackArtwork((current) => ({ ...current, [path]: "" })); }} onClearFilters={(favoritesOnly || queueSearch) ? () => { setFavoritesOnly(false); setQueueSearch(""); } : undefined} />
              <div className="player-queue-footer"><span>Space Play/Pause</span><span>←/→ Seek 5s</span><span>M Mute</span><span>S Shuffle</span><span>R Repeat</span></div>
            </motion.div>}</AnimatePresence>
          </motion.section>}
        </AnimatePresence>
        <footer className="app-footer"><span>© 2026 Auralis Media Studio</span><span className="footer-sep">·</span><span>Local-first media workspace</span><span className="footer-spacer"/><span className="footer-status">v{appVersion}</span></footer>
      </main>

      {commandOpen && <CommandPalette actions={[
        {id:"nova",title:"Auralis Nova 2.0",detail:"Dashboard, Spaces, smart collections, plugins and backups",icon:"folder",run:()=>setPage("nova")},
        {id:"gallery",title:"Open Media Gallery",detail:"Browse photos, videos and music",icon:"folder",run:()=>setPage("gallery")},
        {id:"photos",title:"Show Photos",detail:"Filter your photo collection",icon:"photo",run:()=>{setPage("gallery");setMediaFilter("photo");}},
        {id:"videos",title:"Show Videos",detail:"Continue watching your local videos",icon:"video",run:()=>{setPage("gallery");setMediaFilter("video");}},
        {id:"music",title:"Show Music",detail:"Browse local songs and albums",icon:"music",run:()=>{setPage("gallery");setMediaFilter("audio");}},
        {id:"favorites",title:"Show Favorites",detail:"All favorited media",icon:"photo",run:()=>{setPage("gallery");setMediaFilter("favorites");}},
        {id:"books",title:"Open Books Hub",detail:"Local PDF and EPUB collection",icon:"folder",run:()=>setPage("books")},
        {id:"queue",title:"Open Download Queue",detail:"View jobs and download status",icon:"folder",run:()=>setPage("queue")},
        {id:"settings",title:"Appearance and Performance",detail:"Tune motion, glass, and layouts",icon:"settings",run:()=>setPage("settings")},
        {id:"duplicates",title:"Find exact duplicate files",detail:"Read-only comparison of indexed media",icon:"folder",run:()=>setDuplicateFinderOpen(true)},
        {id:"diagnostics",title:"Performance monitor",detail:"Live UI frame rate and task metrics",icon:"settings",run:()=>setDiagnosticsOpen(true)},
      ]} files={mediaFiles} onOpenFile={file=>{ setPage("gallery"); setMediaFilter(file.kind==="photo"?"photo":file.kind==="video"?"video":file.kind==="audio"?"audio":"all"); if(file.kind==="photo")setSelectedMedia(file); else if(file.kind==="video")setVideoPlayerFile(file); else if(file.kind==="audio")playTrack(file); }} onClose={()=>setCommandOpen(false)}/>}
      {inspectedFile && <FileInspector file={inspectedFile} onClose={()=>setInspectedFile(null)} onCopy={path=>{void copyPath(path);}} onOpen={file=>{setPage("gallery");if(file.kind==="video")setVideoPlayerFile(file);else if(file.kind==="photo")setSelectedMedia(file);else if(file.kind==="audio")playTrack(file);}}/>}
      {comparePhotos && <PhotoCompare photos={mediaFiles.filter(file=>file.kind==="photo")} onClose={()=>setComparePhotos(false)}/>}
      {duplicateFinderOpen && <DuplicateFinder files={mediaFiles} onClose={() => setDuplicateFinderOpen(false)} onCopy={path => { void copyPath(path); }}/>} 
      {diagnosticsOpen && <PerformanceDiagnostics indexed={mediaFiles.length} onClose={() => setDiagnosticsOpen(false)}/>}
      <AnimatePresence>{toast && <motion.div className="toast" initial={{ opacity: 0, y: 12, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 6, scale: 0.98 }} transition={{ duration: 0.18 }}><CheckCircle2 size={17}/><span>{toast}</span><button className="icon-button" aria-label="Dismiss notification" onClick={() => setToast("")}><X size={15}/></button></motion.div>}</AnimatePresence>
    </div>
    </MotionConfig>
  );
}

type VirtualizedPlayerQueueProps = {
  tracks: LocalMediaFile[];
  activeTrackPath: string;
  isPlaying: boolean;
  trackArtwork: Record<string, string>;
  likedTracks: Record<string, boolean>;
  emptyMessage: string;
  onPlayTrack: (track: LocalMediaFile) => void;
  onArtworkError: (path: string) => void;
  onClearFilters?: () => void;
};

function VirtualizedPlayerQueue({ tracks, activeTrackPath, isPlaying, trackArtwork, likedTracks, emptyMessage, onPlayTrack, onArtworkError, onClearFilters }: VirtualizedPlayerQueueProps) {
  const listRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<number | null>(null);
  const [scroll, setScroll] = useState({ top: 0, height: 280 });
  const rowHeight = 54;
  const start = Math.max(0, Math.floor(scroll.top / rowHeight) - 3);
  const visibleCount = Math.ceil(Math.max(200, scroll.height) / rowHeight) + 6;
  const end = Math.min(tracks.length, start + visibleCount);
  const visible = tracks.slice(start, end);

  useEffect(() => {
    const element = listRef.current;
    if (!element) return;
    const measure = () => setScroll((current) => ({ top: element.scrollTop, height: element.clientHeight || current.height }));
    measure();
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    observer?.observe(element);
    return () => { observer?.disconnect(); if (frameRef.current !== null) cancelAnimationFrame(frameRef.current); };
  }, []);

  useEffect(() => {
    const element = listRef.current;
    if (element) element.scrollTop = 0;
    setScroll((current) => ({ ...current, top: 0 }));
  }, [tracks]);

  const handleScroll = (event: UIEvent<HTMLDivElement>) => {
    const element = event.currentTarget;
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    frameRef.current = requestAnimationFrame(() => {
      setScroll((current) => current.top === element.scrollTop ? current : { top: element.scrollTop, height: element.clientHeight || current.height });
      frameRef.current = null;
    });
  };

  if (!tracks.length) return <div className="player-queue-empty"><p>{emptyMessage}</p>{onClearFilters && <button className="text-button" onClick={onClearFilters}>Clear filters</button>}</div>;
  return <div ref={listRef} className="player-queue-list player-queue-list-virtual" role="region" aria-label="Filtered music queue" tabIndex={0} onScroll={handleScroll}>
    <div style={{ height: start * rowHeight }} aria-hidden="true" />
    {visible.map((track) => <button key={track.path} className={`player-queue-item ${track.path === activeTrackPath ? "current" : ""}`} onClick={() => onPlayTrack(track)} title={track.path} style={{ height: rowHeight, minHeight: rowHeight, maxHeight: rowHeight }}>
      <span className={`queue-track-art ${trackArtwork[track.path] ? "has-cover" : "no-cover"}`}>{trackArtwork[track.path] ? <img src={trackArtwork[track.path]} alt="" draggable={false} loading="lazy" decoding="async" onError={() => onArtworkError(track.path)}/> : <AuralisWaveform className="auralis-waveform-mark"/>}</span>
      <span className="queue-track-copy"><strong>{track.name.replace(/\.[^/.]+$/, "")}</strong><small>{track.extension.toUpperCase()} · {formatBytes(track.size)}{track.modified ? ` · ${new Date(track.modified * 1000).toLocaleDateString()}` : ""}</small></span>
      {likedTracks[track.path] && <Heart size={13} className="queue-favorite-mark" fill="currentColor"/>}
      {track.path === activeTrackPath ? (isPlaying ? <AudioLines size={16} className="queue-playing"/> : <Play size={15}/>) : <Play size={14}/>}
    </button>)}
    <div style={{ height: Math.max(0, tracks.length - end) * rowHeight }} aria-hidden="true" />
  </div>;
}

type GlassSelectOption = { value: string; label: string };

function GlassSelect({ id, value, onChange, options, disabled = false }: { id: string; value: string; onChange: (value: string) => void; options: GlassSelectOption[]; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const selected = options.find((option) => option.value === value) ?? options[0];

  useEffect(() => {
    if (!open) return;
    const handlePointer = (event: PointerEvent) => {
      if (event.target instanceof Node && !wrapperRef.current?.contains(event.target)) setOpen(false);
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", handlePointer);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("pointerdown", handlePointer);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  return <div ref={wrapperRef} className={`glass-select-wrap ${open ? "is-open" : ""}`}>
    <button id={id} type="button" className="glass-select-trigger" role="combobox" aria-haspopup="listbox" aria-expanded={open} aria-controls={`${id}-options`} disabled={disabled} onClick={() => setOpen((current) => !current)} onKeyDown={(event) => { if (event.key === "ArrowDown" || event.key === "Enter" || event.key === " ") { event.preventDefault(); setOpen(true); } }}>
      <span>{selected?.label ?? "Choose an option"}</span><ChevronDown size={15} className={open ? "select-chevron is-open" : "select-chevron"}/>
    </button>
    <AnimatePresence>
      {open && !disabled && <motion.div id={`${id}-options`} className="glass-select-menu" role="listbox" aria-labelledby={id} initial={{ opacity: 0, y: -5, scale: .985 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -3, scale: .99 }} transition={{ duration: .14, ease: [0.2, 0.75, 0.25, 1] }}>
        {options.map((option) => <button key={option.value} type="button" role="option" aria-selected={option.value === value} className={`glass-select-option ${option.value === value ? "selected" : ""}`} onClick={() => { onChange(option.value); setOpen(false); }}><span>{option.label}</span>{option.value === value && <Check size={14}/>}</button>)}
      </motion.div>}
    </AnimatePresence>
  </div>;
}

let activeThumbnailGenerations = 0;
const thumbnailGenerationWaiters: Array<() => void> = [];
const generatedThumbnailCache = new Map<string, string | null>();
const generatedThumbnailRequests = new Map<string, Promise<string | null>>();
async function withThumbnailGenerationLimit<T>(work: () => Promise<T>): Promise<T> {
  if (activeThumbnailGenerations >= 2) await new Promise<void>((resolve) => thumbnailGenerationWaiters.push(resolve));
  activeThumbnailGenerations += 1;
  try { return await work(); }
  finally { activeThumbnailGenerations = Math.max(0, activeThumbnailGenerations - 1); thumbnailGenerationWaiters.shift()?.(); }
}
function getGeneratedThumbnail(path: string, cacheKey: string): Promise<string | null> {
  if (generatedThumbnailCache.has(cacheKey)) return Promise.resolve(generatedThumbnailCache.get(cacheKey) ?? null);
  const pending = generatedThumbnailRequests.get(cacheKey);
  if (pending) return pending;
  const task = withThumbnailGenerationLimit(() => invoke<string | null>("generate_media_thumbnail", { path }))
    .then((value) => {
      const result = value || null;
      generatedThumbnailCache.set(cacheKey, result);
      while (generatedThumbnailCache.size > 2400) generatedThumbnailCache.delete(generatedThumbnailCache.keys().next().value as string);
      return result;
    })
    .catch(() => { generatedThumbnailCache.set(cacheKey, null); while (generatedThumbnailCache.size > 2400) generatedThumbnailCache.delete(generatedThumbnailCache.keys().next().value as string); return null; })
    .finally(() => { generatedThumbnailRequests.delete(cacheKey); });
  generatedThumbnailRequests.set(cacheKey, task);
  return task;
}

function MediaFileThumbnail({ file, alt, className = "" }: { file: LocalMediaFile; alt: string; className?: string }) {
  const hostRef = useRef<HTMLSpanElement>(null);
  const [src, setSrc] = useState("");
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let cancelled = false;
    let started = false;
    setSrc(""); setFailed(false);
    const cacheKey = `${file.path.toLowerCase()}|${file.size}|${file.modified ?? 0}`;
    const load = () => {
      if (started) return;
      started = true;
      void getGeneratedThumbnail(file.path, cacheKey)
        .then((thumbnailPath) => { if (cancelled) return; if (thumbnailPath) setSrc(convertFileSrc(thumbnailPath)); else setFailed(true); })
        .catch(() => { if (!cancelled) setFailed(true); });
    };
    const element = hostRef.current;
    if (!element || !("IntersectionObserver" in window)) load();
    else {
      const observer = new IntersectionObserver((entries) => {
        if (entries.some((entry) => entry.isIntersecting)) { load(); observer.disconnect(); }
      }, { rootMargin: "180px" });
      observer.observe(element);
      return () => { cancelled = true; observer.disconnect(); };
    }
    return () => { cancelled = true; };
  }, [file.path, file.size, file.modified]);
  return <span ref={hostRef} className={`media-thumb-host ${className}`} aria-hidden={!alt}>
    {src && !failed ? <img className="media-generated-thumb" src={src} alt={alt} loading="lazy" decoding="async" draggable={false} onError={() => setFailed(true)} /> : failed ? <AuralisWaveform className="auralis-waveform-mark media-thumb-fallback"/> : <span className="media-thumb-skeleton"/>}
  </span>;
}

type PhotoDensity = "compact" | "comfortable" | "large";

function VirtualizedPhotoGrid({ files, density, onOpen, onInspect }: { files: LocalMediaFile[]; density: PhotoDensity; onOpen: (file: LocalMediaFile) => void; onInspect: (file: LocalMediaFile) => void }) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<number | null>(null);
  const [viewport, setViewport] = useState({ width: 980, height: 560, scrollTop: 0 });
  const targetSize = density === "compact" ? 142 : density === "large" ? 278 : 204;
  const gap = 6;
  const columns = Math.max(2, Math.floor((viewport.width + gap) / (targetSize + gap)));
  const tileSize = Math.max(96, Math.floor((viewport.width - gap * (columns - 1)) / columns));
  const rowStep = tileSize + gap;
  const totalRows = Math.ceil(files.length / columns);
  const startRow = Math.max(0, Math.floor(viewport.scrollTop / rowStep) - 3);
  const renderedRows = Math.ceil(Math.max(viewport.height, 360) / rowStep) + 7;
  const endRow = Math.min(totalRows, startRow + renderedRows);
  const startIndex = startRow * columns;
  const endIndex = Math.min(files.length, endRow * columns);
  const visibleFiles = files.slice(startIndex, endIndex);
  const paddingTop = startRow * rowStep;
  const paddingBottom = Math.max(0, totalRows - endRow) * rowStep;

  useEffect(() => {
    const element = viewportRef.current;
    if (!element) return;
    const measure = () => setViewport((current) => ({
      width: element.clientWidth || current.width,
      height: element.clientHeight || current.height,
      scrollTop: element.scrollTop,
    }));
    measure();
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    observer?.observe(element);
    return () => observer?.disconnect();
  }, []);

  useEffect(() => {
    const element = viewportRef.current;
    if (!element) return;
    element.scrollTop = 0;
    setViewport((current) => ({ ...current, scrollTop: 0 }));
  }, [files]);

  useEffect(() => () => { if (frameRef.current !== null) cancelAnimationFrame(frameRef.current); }, []);

  const handleScroll = (event: UIEvent<HTMLDivElement>) => {
    const element = event.currentTarget;
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    frameRef.current = requestAnimationFrame(() => {
      setViewport((current) => current.scrollTop === element.scrollTop ? current : { ...current, scrollTop: element.scrollTop });
      frameRef.current = null;
    });
  };

  return <div className={`photo-virtual-scroll density-${density}`} ref={viewportRef} onScroll={handleScroll} role="region" aria-label="Photo library grid" tabIndex={0}>
    {files.length === 0 ? <div className="photo-virtual-empty"><ImageIcon size={30}/><strong>No photos found</strong><span>Try a different search or choose another Photos folder.</span></div> : <div className="photo-virtual-spacer" style={{ paddingTop, paddingBottom }}>
      <div className="photo-virtual-grid" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, gridAutoRows: `${tileSize}px`, gap }}>
        {visibleFiles.map((file, index) => <button key={file.path} className="photo-virtual-card" type="button" title={file.name} aria-label={`View photo ${startIndex + index + 1}: ${file.name}`} onClick={() => onOpen(file)} onContextMenu={event => {event.preventDefault();onInspect(file);}}>
          <span className="photo-virtual-placeholder"><AuralisWaveform className="auralis-waveform-mark"/></span>
          <MediaFileThumbnail file={file} alt={file.name} className="photo-grid-media-thumb" />
          <span className="photo-virtual-caption"><strong>{file.name.replace(/\.[^/.]+$/, "")}</strong>{file.modified ? <small>{new Date(file.modified * 1000).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}</small> : null}</span>
        </button>)}
      </div>
    </div>}
    {files.length > 0 && <div className="photo-virtual-status">Showing {Math.min(files.length, startIndex + 1).toLocaleString()}–{endIndex.toLocaleString()} of {files.length.toLocaleString()}</div>}
  </div>;
}

type VirtualizedMediaCardsProps = {
  files: LocalMediaFile[];
  filter: "all" | "video" | "audio" | "favorites";
  videoLayout: VideoLayout;
  activeTrackPath: string | null;
  isPlaying: boolean;
  trackArtwork: Record<string, string>;
  likedTracks: Record<string, boolean>;
  videoProgress: Record<string, { time: number; duration: number; updatedAt?: number }>;
  onPlayAudio: (file: LocalMediaFile, queuePaths?: string[]) => void;
  onOpenVideo: (file: LocalMediaFile) => void;
  onOpenPhoto: (file: LocalMediaFile) => void;
  onRequestArtwork: (path: string) => void;
  onArtworkError: (path: string) => void;
  onInspect: (file: LocalMediaFile) => void;
};

function LazyAudioCover({ file, src, known, onRequest, onError }: { file: LocalMediaFile; src: string; known: boolean; onRequest: (path: string) => void; onError: (path: string) => void }) {
  const hostRef = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (known) return;
    const element = hostRef.current;
    if (!element || !("IntersectionObserver" in window)) { onRequest(file.path); return; }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) { observer.disconnect(); onRequest(file.path); }
    }, { rootMargin: "260px" });
    observer.observe(element);
    return () => observer.disconnect();
  }, [file.path, known, onRequest]);
  return <span ref={hostRef} className="media-audio-art-host">{src ? <img className="media-audio-cover" src={src} alt={`Cover art for ${file.name.replace(/\.[^/.]+$/, "")}`} loading="lazy" decoding="async" draggable={false} onError={() => onError(file.path)}/> : <span className="media-audio-logo-fallback"><AuralisWaveform className="auralis-waveform-mark"/></span>}</span>;
}

function VirtualizedMediaCards({ files, filter, videoLayout, activeTrackPath, isPlaying, trackArtwork, likedTracks, videoProgress, onPlayAudio, onOpenVideo, onOpenPhoto, onRequestArtwork, onArtworkError, onInspect }: VirtualizedMediaCardsProps) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<number | null>(null);
  const [viewport, setViewport] = useState({ width: 980, height: 560, scrollTop: 0 });
  const listMode = filter === "video" && videoLayout === "list";
  const targetWidth = filter === "audio" ? 250 : filter === "video" ? 220 : 190;
  const gap = listMode ? 7 : 14;
  const rowHeight = listMode ? 86 : filter === "audio" ? 286 : filter === "video" ? 204 : 224;
  const columns = listMode ? 1 : Math.max(1, Math.floor((viewport.width + gap) / (targetWidth + gap)));
  const totalRows = Math.ceil(files.length / columns);
  const step = rowHeight + gap;
  const startRow = Math.max(0, Math.floor(viewport.scrollTop / step) - 4);
  const visibleRows = Math.ceil(Math.max(320, viewport.height) / step) + 8;
  const endRow = Math.min(totalRows, startRow + visibleRows);
  const startIndex = startRow * columns;
  const endIndex = Math.min(files.length, endRow * columns);
  const visibleFiles = files.slice(startIndex, endIndex);
  useEffect(() => {
    const element = viewportRef.current;
    if (!element) return;
    const measure = () => setViewport((current) => ({ width: element.clientWidth || current.width, height: element.clientHeight || current.height, scrollTop: element.scrollTop }));
    measure();
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    observer?.observe(element);
    return () => { observer?.disconnect(); if (frameRef.current !== null) cancelAnimationFrame(frameRef.current); };
  }, []);
  useEffect(() => {
    const element = viewportRef.current;
    if (!element) return;
    element.scrollTop = 0;
    setViewport((current) => ({ ...current, scrollTop: 0 }));
  }, [files, filter, videoLayout]);
  const handleScroll = (event: UIEvent<HTMLDivElement>) => {
    const element = event.currentTarget;
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    frameRef.current = requestAnimationFrame(() => { setViewport((current) => current.scrollTop === element.scrollTop ? current : { ...current, scrollTop: element.scrollTop }); frameRef.current = null; });
  };
  const clearError = (path: string) => onArtworkError(path);
  const audioQueuePaths = useMemo(() => files.filter(file=>file.kind === "audio").map(file=>file.path),[files]);
  return <div className={`virtualized-media-scroll ${listMode ? "virtualized-media-list" : ""}`} ref={viewportRef} onScroll={handleScroll} role="region" aria-label={filter === "video" ? "Video library" : filter === "audio" ? "Music library" : "Media library"} tabIndex={0}>
    {!files.length ? <div className="photo-virtual-empty"><ImageIcon size={30}/><strong>No media found</strong><span>Try changing your search or scan the selected folder again.</span></div> : <>
      <div style={{ height: startRow * step }} aria-hidden="true"/>
      <div className={`media-grid virtualized-media-grid ${filter === "video" ? `video-media-grid layout-${videoLayout}` : ""} ${filter === "audio" ? "audio-library-grid" : ""}`} style={{ gridTemplateColumns: listMode ? "minmax(0,1fr)" : `repeat(${columns},minmax(0,1fr))`, gridAutoRows: `${rowHeight}px`, gap }}>
        {visibleFiles.map((file) => {
          const progress = file.kind === "video" ? savedVideoProgress(file.path, videoProgress) : null;
          const title = file.name.replace(/\.[^/.]+$/, "");
          return <button key={file.path} onContextMenu={event => { event.preventDefault(); onInspect(file); }} className={`media-card ${file.kind === "video" ? "video-library-card" : ""} ${activeTrackPath === file.path && isPlaying ? "is-playing" : ""}`} onClick={() => file.kind === "video" ? onOpenVideo(file) : file.kind === "audio" ? onPlayAudio(file, audioQueuePaths) : onOpenPhoto(file)} title={file.path} aria-label={file.kind === "audio" ? `Play ${file.name}` : file.kind === "video" ? `Watch ${file.name}` : `Preview ${file.name}`}>
            <div className={`media-card-art media-${file.kind}`}>
              {file.kind === "video" ? <><MediaFileThumbnail file={file} alt={`Preview of ${file.name}`} className="media-card-generated-preview"/><span className="video-card-play"><Play size={16} fill="currentColor"/></span></>
              : file.kind === "audio" ? <><LazyAudioCover file={file} src={trackArtwork[file.path] || ""} known={Object.prototype.hasOwnProperty.call(trackArtwork, file.path)} onRequest={onRequestArtwork} onError={clearError}/><span className="media-play-overlay"><Play size={16} fill="currentColor"/></span></>
              : file.kind === "photo" ? <MediaFileThumbnail file={file} alt={file.name} className="media-card-generated-preview"/> : <FileImage size={28}/>}
              <span>{file.extension || "FILE"}</span>
            </div>
            <div className="media-card-copy"><strong>{title}</strong><span>{file.kind === "video" ? `${formatBytes(file.size)}${progress ? ` · Resume ${progress.percent}%` : " · Play video"}` : file.kind === "audio" ? (activeTrackPath === file.path && isPlaying ? "Now playing" : `${formatBytes(file.size)} · Play`) : formatBytes(file.size)}</span>{progress && <span className="video-card-progress"><i style={{ width: `${progress.percent}%` }}/></span>}{file.kind === "audio" && likedTracks[file.path] && <span className="media-card-liked"><Heart size={11} fill="currentColor"/> Favorite</span>}</div>
          </button>;
        })}
      </div>
      <div style={{ height: Math.max(0, totalRows - endRow) * step }} aria-hidden="true"/>
      <div className="photo-virtual-status">Showing {Math.min(files.length, startIndex + 1).toLocaleString()}–{endIndex.toLocaleString()} of {files.length.toLocaleString()}</div>
    </>}
  </div>;
}

type PhotoViewerModalProps = {
  file: LocalMediaFile;
  files: LocalMediaFile[];
  onClose: () => void;
  onSelect: (file: LocalMediaFile) => void;
  onCopyPath: (path?: string) => void;
  isFavorite: boolean;
  onToggleFavorite: (file: LocalMediaFile) => void;
};

function PhotoViewerModal({ file, files, onClose, onSelect, onCopyPath, isFavorite, onToggleFavorite }: PhotoViewerModalProps) {
  const shellRef = useRef<HTMLElement | null>(null);
  const dragRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [slideshow, setSlideshow] = useState(false);
  const [slideshowInterval, setSlideshowInterval] = useState(5);
  const [editsOpen, setEditsOpen] = useState(false);
  const [imageEdits, setImageEdits] = useState<{ brightness: number; contrast: number; saturation: number }>({ brightness: 100, contrast: 100, saturation: 100 });
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dimensions, setDimensions] = useState("");
  const [browserFullscreen, setBrowserFullscreen] = useState(false);
  const [nativeFullscreen, setNativeFullscreen] = useState(false);
  const [fullscreenFallback, setFullscreenFallback] = useState(false);
  const currentIndex = Math.max(0, files.findIndex((photo) => photo.path === file.path));
  const currentFile = files[currentIndex] ?? file;
  const previous = currentIndex > 0 ? files[currentIndex - 1] : null;
  const next = currentIndex < files.length - 1 ? files[currentIndex + 1] : null;
  const isRawPhoto = /^(arw|dng|cr2|nef|raf)$/i.test(currentFile.extension);
  const [rawPreview, setRawPreview] = useState<string | null>(null);
  const source = isRawPhoto ? (rawPreview || '') : convertFileSrc(currentFile.path);
  useEffect(() => {
    let alive = true;
    setRawPreview(null);
    if (isRawPhoto) void getGeneratedThumbnail(currentFile.path, `${currentFile.path.toLowerCase()}|${currentFile.size}|${currentFile.modified ?? 0}`).then(path => {
      if (alive) setRawPreview(path ? convertFileSrc(path) : null);
    });
    return () => { alive = false; };
  }, [currentFile.path, currentFile.size, currentFile.modified, isRawPhoto]);

  useEffect(() => {
    try {
      const all = JSON.parse(localStorage.getItem('auralis-photo-adjustments-v1') || '{}');
      const entry = all[currentFile.path];
      setImageEdits(entry && typeof entry.brightness === 'number' && typeof entry.contrast === 'number' && typeof entry.saturation === 'number' ? entry : { brightness: 100, contrast: 100, saturation: 100 });
    } catch { setImageEdits({ brightness: 100, contrast: 100, saturation: 100 }); }
  }, [currentFile.path]);
  const updateImageEdit = (key: 'brightness' | 'contrast' | 'saturation', value: number) => {
    setImageEdits(old => {
      const next = { ...old, [key]: value };
      try {
        const stored = JSON.parse(localStorage.getItem('auralis-photo-adjustments-v1') || '{}');
        stored[currentFile.path] = next;
        localStorage.setItem('auralis-photo-adjustments-v1', JSON.stringify(stored));
      } catch { /* Only the preview is affected this session. */ }
      return next;
    });
  };
  useEffect(() => {
    if (!slideshow || files.length < 2) return;
    const id = window.setInterval(() => {
      const index = files.findIndex(item => item.path === currentFile.path);
      onSelect(files[(index + 1) % files.length]);
    }, slideshowInterval * 1000);
    return () => window.clearInterval(id);
  }, [slideshow, slideshowInterval, files, currentFile.path, onSelect]);

  useEffect(() => {
    setZoom(1);
    setRotation(0);
    setPan({ x: 0, y: 0 });
    setDimensions("");
  }, [currentFile.path]);

  // Warm only the immediate neighbours' resources. Avoid explicit full-resolution
  // decode here so very large photos do not inflate memory while browsing.
  useEffect(() => {
    const candidates = [previous, next].filter((item): item is LocalMediaFile => Boolean(item));
    const images: HTMLImageElement[] = [];
    for (const candidate of candidates) {
      const image = new Image();
      image.decoding = "async";
      image.fetchPriority = "low";
      image.src = convertFileSrc(candidate.path);
      images.push(image);
    }
    return () => { images.length = 0; };
  }, [currentFile.path, previous?.path, next?.path]);

  useEffect(() => {
    const update = () => setBrowserFullscreen(document.fullscreenElement === shellRef.current);
    document.addEventListener("fullscreenchange", update);
    return () => document.removeEventListener("fullscreenchange", update);
  }, []);

  const toggleFullscreen = useCallback(async () => {
    if (fullscreenFallback && !nativeFullscreen && document.fullscreenElement !== shellRef.current) {
      setFullscreenFallback(false);
      return;
    }
    const shell = shellRef.current;
    if (document.fullscreenElement === shell) {
      try { await document.exitFullscreen(); } catch { /* Use native fallback below. */ }
      setFullscreenFallback(false);
      return;
    }
    if (nativeFullscreen) {
      try { await getCurrentWindow().setFullscreen(false); setNativeFullscreen(false); setFullscreenFallback(false); }
      catch { setFullscreenFallback(true); }
      return;
    }
    if (shell?.requestFullscreen) {
      try { await shell.requestFullscreen({ navigationUI: "hide" }); setFullscreenFallback(false); return; }
      catch { /* Tauri/WebView can deny DOM fullscreen; use native fullscreen. */ }
    }
    try { await getCurrentWindow().setFullscreen(true); setNativeFullscreen(true); setFullscreenFallback(false); }
    catch { setFullscreenFallback(true); }
  }, [nativeFullscreen, fullscreenFallback]);

  const closeViewer = useCallback(async () => {
    if (document.fullscreenElement === shellRef.current) {
      try { await document.exitFullscreen(); } catch { /* Closing is still safe. */ }
    }
    if (nativeFullscreen) {
      try { await getCurrentWindow().setFullscreen(false); } catch { /* The window might already be restoring. */ }
    }
    setNativeFullscreen(false);
    setBrowserFullscreen(false);
    setFullscreenFallback(false);
    onClose();
  }, [nativeFullscreen, onClose]);

  const moveSelection = useCallback((target: LocalMediaFile | null) => {
    if (target) onSelect(target);
  }, [onSelect]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (document.fullscreenElement === shellRef.current) { event.preventDefault(); void document.exitFullscreen().catch(() => undefined); return; }
        if (nativeFullscreen) { event.preventDefault(); void getCurrentWindow().setFullscreen(false).then(() => { setNativeFullscreen(false); setFullscreenFallback(false); }).catch(() => setFullscreenFallback(true)); return; }
        if (fullscreenFallback) { event.preventDefault(); setFullscreenFallback(false); return; }
        event.preventDefault(); void closeViewer(); return;
      }
      const target = event.target;
      if (target instanceof HTMLElement && target.closest("input,textarea,select,[contenteditable='true']")) return;
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key === "ArrowLeft") { event.preventDefault(); moveSelection(previous); }
      else if (event.key === "ArrowRight") { event.preventDefault(); moveSelection(next); }
      else if (event.key.toLowerCase() === "f") { event.preventDefault(); void toggleFullscreen(); }
      else if (event.key === "+" || event.key === "=") { event.preventDefault(); setZoom((value) => Math.min(4, Math.round((value + 0.25) * 100) / 100)); }
      else if (event.key === "-") { event.preventDefault(); setZoom((value) => Math.max(1, Math.round((value - 0.25) * 100) / 100)); if (zoom <= 1.25) setPan({ x: 0, y: 0 }); }
      else if (event.key.toLowerCase() === "r") { event.preventDefault(); setRotation((value) => (value + 90) % 360); }
      else if (event.key === "0") { setZoom(1); setRotation(0); setPan({ x: 0, y: 0 }); }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [previous, next, closeViewer, moveSelection, toggleFullscreen, nativeFullscreen, fullscreenFallback, zoom]);

  const zoomIn = () => setZoom((value) => Math.min(4, Math.round((value + 0.25) * 100) / 100));
  const zoomOut = () => { setZoom((value) => Math.max(1, Math.round((value - 0.25) * 100) / 100)); if (zoom <= 1.25) setPan({ x: 0, y: 0 }); };

  return <div className={`photo-viewer-backdrop ${nativeFullscreen || fullscreenFallback ? "native-photo-fullscreen-backdrop" : ""}`} role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) void closeViewer(); }}>
    <motion.section ref={shellRef} className={`photo-viewer-dialog ${nativeFullscreen || fullscreenFallback ? "photo-viewer-fullscreen-fallback" : ""} ${browserFullscreen ? "photo-viewer-browser-fullscreen" : ""}`} role="dialog" aria-modal="true" aria-label={`Photo viewer: ${currentFile.name}`} initial={{ opacity: 0, scale: 0.985, y: 8 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.99 }} transition={{ type: "spring", stiffness: 300, damping: 30 }} onMouseDown={(event) => event.stopPropagation()}>
      <header className="photo-viewer-header"><div className="photo-viewer-brand"><span className="photo-viewer-brand-mark"><AuralisWaveform className="auralis-waveform-mark"/></span><div className="photo-viewer-title"><strong>{currentFile.name}</strong><small>{currentIndex + 1} of {Math.max(files.length, 1)}{dimensions ? ` · ${dimensions}` : ""}{currentFile.modified ? ` · ${new Date(currentFile.modified * 1000).toLocaleDateString()}` : ""}</small></div></div><div className="photo-viewer-header-actions"><button className={`photo-viewer-icon-button ${isFavorite ? "is-favorite" : ""}`} type="button" title={isFavorite ? "Remove from favorites" : "Add to favorites"} aria-label={isFavorite ? "Remove from favorites" : "Add to favorites"} aria-pressed={isFavorite} onClick={() => onToggleFavorite(currentFile)}><Heart size={17} fill={isFavorite ? "currentColor" : "none"}/></button><button className="photo-viewer-icon-button" type="button" title="Copy photo path" aria-label="Copy photo path" onClick={() => onCopyPath(currentFile.path)}><Copy size={17}/></button><button className="photo-viewer-icon-button" type="button" title={browserFullscreen || nativeFullscreen || fullscreenFallback ? "Exit fullscreen (F or Esc)" : "Fullscreen (F)"} aria-label="Toggle fullscreen" onClick={() => void toggleFullscreen()}>{browserFullscreen || nativeFullscreen || fullscreenFallback ? <Minimize2 size={18}/> : <Maximize2 size={18}/>}</button><button className="photo-viewer-icon-button close" type="button" title="Close viewer (Esc)" aria-label="Close photo viewer" onClick={() => void closeViewer()}><X size={18}/></button></div></header>
      <div className={`photo-viewer-stage ${zoom > 1 ? "zoomed" : ""}`} onWheel={(event) => { if (event.ctrlKey) { event.preventDefault(); if (event.deltaY < 0) zoomIn(); else zoomOut(); } }}>
        {previous && <button className="photo-viewer-nav previous" type="button" aria-label="Previous photo" title="Previous photo (←)" onClick={() => moveSelection(previous)}><ChevronLeft size={24}/></button>}
        <div className="photo-viewer-image-viewport" onPointerDown={(event) => { if (zoom <= 1) return; dragRef.current = { x: event.clientX, y: event.clientY, panX: pan.x, panY: pan.y }; event.currentTarget.setPointerCapture(event.pointerId); }} onPointerMove={(event) => { if (!dragRef.current) return; setPan({ x: dragRef.current.panX + event.clientX - dragRef.current.x, y: dragRef.current.panY + event.clientY - dragRef.current.y }); }} onPointerUp={() => { dragRef.current = null; }} onPointerCancel={() => { dragRef.current = null; }} onDoubleClick={() => { if (zoom === 1) zoomIn(); else { setZoom(1); setPan({ x: 0, y: 0 }); } }}>
          {source ? <img key={currentFile.path} src={source} alt={currentFile.name} decoding="async" fetchPriority="high" draggable={false} onLoad={(event) => setDimensions(`${event.currentTarget.naturalWidth} × ${event.currentTarget.naturalHeight}`)} onError={() => setDimensions("Preview unavailable")} style={{ filter: `brightness(${imageEdits.brightness}%) contrast(${imageEdits.contrast}%) saturate(${imageEdits.saturation}%)`, transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom}) rotate(${rotation}deg)` }} /> : <div className="ov-raw-hint">Generating RAW preview with FFmpeg… If this camera format is unsupported, convert it to JPEG or TIFF first.</div>}
        </div>
        {next && <button className="photo-viewer-nav next" type="button" aria-label="Next photo" title="Next photo (→)" onClick={() => moveSelection(next)}><ChevronRight size={24}/></button>}
      </div>
      {editsOpen && <div className="ov-photo-edits"><span>Non-destructive preview adjustments · Original file untouched</span>{([['brightness','Brightness'],['contrast','Contrast'],['saturation','Saturation']] as const).map(([key,label])=><label key={key}>{label}<input aria-label={label} type="range" min={0} max={200} value={imageEdits[key]} onChange={e=>updateImageEdit(key,Number(e.target.value))}/><strong>{imageEdits[key]}%</strong></label>)}<button onClick={()=>{updateImageEdit('brightness',100);updateImageEdit('contrast',100);updateImageEdit('saturation',100);}}>Reset adjustments</button></div>}
      <footer className="photo-viewer-controls"><div className="photo-viewer-controls-left"><button className="photo-viewer-control-button" onClick={()=>setSlideshow(v=>!v)} title="Automatically advance photos">{slideshow ? <Pause size={15}/> : <Play size={15}/>} {slideshow?'Stop':'Slideshow'}</button><select className="ov-slide-speed" aria-label="Slideshow interval" value={slideshowInterval} onChange={e=>setSlideshowInterval(Number(e.target.value))}>{[3,5,8,12].map(n=><option value={n} key={n}>{n}s</option>)}</select><button className="photo-viewer-control-button" onClick={()=>setEditsOpen(v=>!v)} title="Preview non-destructive adjustments"><WandSparkles size={16}/> Adjust</button><button className="photo-viewer-control-button" type="button" onClick={zoomOut} disabled={zoom <= 1} title="Zoom out (−)"><ZoomOut size={17}/></button><span className="photo-viewer-zoom-label">{Math.round(zoom * 100)}%</span><button className="photo-viewer-control-button" type="button" onClick={zoomIn} disabled={zoom >= 4} title="Zoom in (+)"><ZoomIn size={17}/></button><span className="photo-viewer-control-divider"/><button className="photo-viewer-control-button" type="button" onClick={() => setRotation((value) => (value + 90) % 360)} title="Rotate right (R)"><RotateCw size={17}/></button><button className="photo-viewer-control-button" type="button" onClick={() => { setZoom(1); setRotation(0); setPan({ x: 0, y: 0 }); }} title="Reset view (0)">Reset</button></div><div className="photo-viewer-controls-right"><span>{formatBytes(currentFile.size)} · {currentFile.extension.toUpperCase()}</span></div></footer>
    </motion.section>
  </div>;
}

type VideoPlayerModalProps = {
  file: LocalMediaFile;
  queue: LocalMediaFile[];
  onClose: () => void;
  onSelect: (file: LocalMediaFile) => void;
  onCopyPath: (path?: string) => void;
  onProgressChange: (progress: Record<string, { time: number; duration: number; updatedAt?: number }>) => void;
  onConvert: () => void;
};

type VideoPlayerPreferences = { volume: number; muted: boolean; rate: number; loop: boolean };
function loadVideoPlayerPreferences(): VideoPlayerPreferences {
  try {
    const raw = JSON.parse(localStorage.getItem("auralis-video-player-preferences-v1") || "{}") as Partial<VideoPlayerPreferences>;
    return { volume: typeof raw.volume === "number" ? Math.max(0, Math.min(1, raw.volume)) : 0.85, muted: Boolean(raw.muted), rate: typeof raw.rate === "number" && [0.5,0.75,1,1.25,1.5,1.75,2].includes(raw.rate) ? raw.rate : 1, loop: Boolean(raw.loop) };
  } catch { return { volume: 0.85, muted: false, rate: 1, loop: false }; }
}

function VideoPlayerModal({ file, queue, onClose, onSelect, onCopyPath, onProgressChange, onConvert }: VideoPlayerModalProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const shellRef = useRef<HTMLElement | null>(null);
  const lastProgressSave = useRef(0);
  const stageClickTimer = useRef<number | null>(null);
  const controlsHideTimer = useRef<number | null>(null);
  const savedVideoPrefs = useRef<VideoPlayerPreferences>(loadVideoPlayerPreferences());
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [volume, setVolume] = useState(savedVideoPrefs.current.volume);
  const [muted, setMuted] = useState(savedVideoPrefs.current.muted);
  const [rate, setRate] = useState(savedVideoPrefs.current.rate);
  const [loopCurrent, setLoopCurrent] = useState(savedVideoPrefs.current.loop);
  const [subtitlePath, setSubtitlePath] = useState<string | null>(null);
  const [subtitlesEnabled, setSubtitlesEnabled] = useState(true);
  const aspectMode = "contain" as const;
  const [showControls, setShowControls] = useState(true);
  const [showMediaInfo, setShowMediaInfo] = useState(false);
  const [error, setError] = useState("");
  const [videoSize, setVideoSize] = useState("");
  const [rateMenuOpen, setRateMenuOpen] = useState(false);
  const [seekHover, setSeekHover] = useState<{ time: number; percent: number } | null>(null);
  const [seekPreview, setSeekPreview] = useState<{ bucket: number; src: string } | null>(null);
  const scrubCache = useRef(new Map<string, string>());
  useEffect(() => {
    if (!seekHover) return;
    const bucket = Math.floor(seekHover.time / 5) * 5;
    const cacheKey = `${file.path}|${file.modified ?? 0}|${bucket}`;
    const cached = scrubCache.current.get(cacheKey);
    if (cached) { setSeekPreview({ bucket, src: cached }); return; }
    setSeekPreview(null);
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void invoke<string | null>('generate_video_scrub_preview', { path: file.path, seconds: bucket }).then(preview => {
        if (cancelled || !preview) return;
        const src = convertFileSrc(preview);
        scrubCache.current.set(cacheKey, src);
        while (scrubCache.current.size > 200) scrubCache.current.delete(scrubCache.current.keys().next().value as string);
        setSeekPreview({ bucket, src });
      }).catch(() => undefined);
    }, 320);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [file.path, file.modified, seekHover ? Math.floor(seekHover.time / 5) : -1]);
  const handleSeekPointer = (event: React.MouseEvent<HTMLInputElement>) => {
    if (!duration) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const percent = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    setSeekHover({ time: percent * duration, percent: percent * 100 });
  };
  const [miniPlayer, setMiniPlayer] = useState(false);
  const [nativeFullscreen, setNativeFullscreen] = useState(false);
  const [browserFullscreen, setBrowserFullscreen] = useState(false);
  const currentIndex = queue.findIndex((item) => item.path === file.path);
  const previous = currentIndex > 0 ? queue[currentIndex - 1] : null;
  const next = currentIndex >= 0 && currentIndex < queue.length - 1 ? queue[currentIndex + 1] : null;
  const sourceUrl = convertFileSrc(file.path);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    setCurrentTime(0);
    setDuration(0);
    setIsPlaying(false);
    setError("");
    setVideoSize("");
    setSubtitlePath(null);
    setSubtitlesEnabled(true);
    setShowMediaInfo(false);
    setShowControls(true);
    video.volume = volume;
    video.muted = muted;
    video.playbackRate = rate;
    video.loop = loopCurrent;
    const stored = loadVideoProgress()[file.path];
    const restoreTime = stored && stored.time > 5 && stored.duration > 0 && stored.time < stored.duration - 8 ? stored.time : 0;
    const onMetadata = () => {
      setDuration(Number.isFinite(video.duration) ? video.duration : 0);
      setVideoSize(video.videoWidth && video.videoHeight ? `${video.videoWidth} × ${video.videoHeight}` : "Video");
      if (restoreTime > 0 && restoreTime < video.duration - 8) {
        video.currentTime = restoreTime;
        setCurrentTime(restoreTime);
      }
      video.loop = loopCurrent;
      video.play().then(() => { setIsPlaying(true); setError(""); }).catch(() => { setIsPlaying(false); });
    };
    video.addEventListener("loadedmetadata", onMetadata);
    // Explicit load makes the metadata handler reliable when switching to another video
    // without remounting the fullscreen player shell.
    video.load();
    return () => video.removeEventListener("loadedmetadata", onMetadata);
    // Player preferences intentionally remain stable while only the selected path changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file.path]);

  useEffect(() => {
    const video = videoRef.current;
    if (video) { video.volume = volume; video.muted = muted; video.playbackRate = rate; }
  }, [volume, muted, rate]);

  useEffect(() => {
    const video = videoRef.current;
    if (video) {
      video.volume = volume;
      video.muted = muted;
      video.playbackRate = rate;
      video.loop = loopCurrent;
      const updateTracks = () => {
        for (let index = 0; index < video.textTracks.length; index += 1) {
          const track = video.textTracks[index];
          if (track.kind === "subtitles" || track.kind === "captions") track.mode = subtitlePath && subtitlesEnabled ? "showing" : "disabled";
        }
      };
      video.addEventListener("loadedmetadata", updateTracks);
      updateTracks();
      return () => video.removeEventListener("loadedmetadata", updateTracks);
    }
  }, [volume, muted, rate, loopCurrent, subtitlePath, subtitlesEnabled]);

  useEffect(() => {
    try { localStorage.setItem("auralis-video-player-preferences-v1", JSON.stringify({ volume, muted, rate, loop: loopCurrent } satisfies VideoPlayerPreferences)); } catch { /* Optional preferences. */ }
  }, [volume, muted, rate, loopCurrent]);

  const revealControls = useCallback(() => {
    setShowControls(true);
    if (controlsHideTimer.current !== null) window.clearTimeout(controlsHideTimer.current);
    if (isPlaying && (browserFullscreen || nativeFullscreen)) {
      controlsHideTimer.current = window.setTimeout(() => setShowControls(false), 2600);
    }
  }, [isPlaying, browserFullscreen, nativeFullscreen]);

  useEffect(() => {
    if (controlsHideTimer.current !== null) window.clearTimeout(controlsHideTimer.current);
    if (isPlaying && (browserFullscreen || nativeFullscreen)) {
      controlsHideTimer.current = window.setTimeout(() => setShowControls(false), 2600);
    } else setShowControls(true);
    return () => { if (controlsHideTimer.current !== null) window.clearTimeout(controlsHideTimer.current); };
  }, [isPlaying, browserFullscreen, nativeFullscreen]);

  const chooseSubtitles = useCallback(async () => {
    try {
      const selected = await openDialog({ multiple: false, title: "Choose subtitles", filters: [{ name: "Subtitle files", extensions: ["vtt", "srt", "ass", "ssa"] }] });
      if (typeof selected !== "string") return;
      const normalized = selected.replace(/\\/g, "/");
      const folder = normalized.slice(0, normalized.lastIndexOf("/")) || "/";
      await invoke("allow_media_folder_access", { path: folder });
      const prepared = await invoke<string>("prepare_subtitle_track", { path: selected });
      setSubtitlePath(convertFileSrc(prepared));
      setSubtitlesEnabled(true);
      setError("");
    } catch (reason) {
      setError(typeof reason === "string" ? reason : reason instanceof Error ? reason.message : "Couldn't load that subtitle file.");
    }
  }, []);


  useEffect(() => {
    const updateFullscreenState = () => setBrowserFullscreen(document.fullscreenElement === shellRef.current);
    document.addEventListener("fullscreenchange", updateFullscreenState);
    return () => document.removeEventListener("fullscreenchange", updateFullscreenState);
  }, []);

  const toggleFullscreen = useCallback(async () => {
    setMiniPlayer(false);
    if (document.fullscreenElement) {
      try { await document.exitFullscreen(); } catch { /* Native fallback below is not needed when already in browser fullscreen. */ }
      return;
    }
    if (nativeFullscreen) {
      try { await getCurrentWindow().setFullscreen(false); setNativeFullscreen(false); }
      catch { setError("Auralis couldn't exit fullscreen. Press Esc or use the restore button again."); }
      return;
    }
    const element = shellRef.current;
    if (element?.requestFullscreen) {
      try { await element.requestFullscreen(); return; }
      catch { /* Embedded WebView may deny element fullscreen; use the native window API next. */ }
    }
    try {
      await getCurrentWindow().setFullscreen(true);
      setNativeFullscreen(true);
    } catch {
      setError("Fullscreen isn't available in this window. You can still maximize Auralis and continue playback.");
    }
  }, [nativeFullscreen]);

  const closePlayer = useCallback(async () => {
    if (document.fullscreenElement) {
      try { await document.exitFullscreen(); } catch { /* Continue closing even if fullscreen has already exited. */ }
    }
    if (nativeFullscreen) {
      try { await getCurrentWindow().setFullscreen(false); } catch { /* Window may already be closing. */ }
    }
    setNativeFullscreen(false);
    setBrowserFullscreen(false);
    onClose();
  }, [nativeFullscreen, onClose]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      if (browserFullscreen || nativeFullscreen) revealControls();
      // Escape exits a fullscreen mode first; a second press closes the player.
      if (key === "escape") {
        if (document.fullscreenElement || browserFullscreen) { event.preventDefault(); if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined); setBrowserFullscreen(false); return; }
        if (nativeFullscreen) { event.preventDefault(); void getCurrentWindow().setFullscreen(false).then(() => setNativeFullscreen(false)).catch(() => setError("Could not leave native fullscreen.")); return; }
        event.preventDefault(); void closePlayer(); return;
      }
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || target.closest("input,textarea,button,select,[contenteditable='true']"))) return;
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      const video = videoRef.current;
      if (!video) return;
      if (key === " " || key === "k") { event.preventDefault(); if (video.paused) video.play().then(() => { setIsPlaying(true); setError(""); }).catch(() => setError("Playback could not start. Check the file format or convert it to MP4 (H.264/AAC).")); else video.pause(); }
      else if (key === "arrowleft" || key === "j") { event.preventDefault(); video.currentTime = Math.max(0, video.currentTime - (event.shiftKey ? 30 : 10)); }
      else if (key === "arrowright" || key === "l") { event.preventDefault(); video.currentTime = Math.min(video.duration || Infinity, video.currentTime + (event.shiftKey ? 30 : 10)); }
      else if (key === "m") setMuted((value) => !value);
      else if (key === "f") { event.preventDefault(); void toggleFullscreen(); }
      else if (key === "n" && next) onSelect(next);
      else if (key === "p" && previous) onSelect(previous);
      else if (key === "s") { event.preventDefault(); if (!subtitlePath) void chooseSubtitles(); else setSubtitlesEnabled((value) => !value); }
      else if (key === "i") { event.preventDefault(); setShowMediaInfo((value) => !value); }
      else if (key === "0") video.currentTime = 0;
      else if (/^[1-9]$/.test(key) && Number.isFinite(video.duration)) video.currentTime = video.duration * (Number(key) / 10);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [file.path, next, closePlayer, onSelect, previous, nativeFullscreen, browserFullscreen, toggleFullscreen, subtitlePath, chooseSubtitles, revealControls]);

  const saveProgress = (video: HTMLVideoElement) => {
    setCurrentTime(video.currentTime);
    if (!Number.isFinite(video.duration) || video.duration <= 0) return;
    const progress = loadVideoProgress();
    if (video.currentTime >= video.duration - 8) {
      delete progress[file.path];
      try { localStorage.setItem("auralis-video-progress", JSON.stringify(progress)); } catch { /* Playback history is optional. */ }
      onProgressChange(progress);
      return;
    }
    if (Date.now() - lastProgressSave.current < 5000) return;
    lastProgressSave.current = Date.now();
    progress[file.path] = { time: video.currentTime, duration: video.duration, updatedAt: Date.now() };
    const entries = Object.entries(progress).sort((a, b) => (b[1].updatedAt ?? 0) - (a[1].updatedAt ?? 0)).slice(0, 250);
    const compactProgress = Object.fromEntries(entries);
    try { localStorage.setItem("auralis-video-progress", JSON.stringify(compactProgress)); } catch { /* Playback history is optional. */ }
    onProgressChange(compactProgress);
  };

  const togglePlayback = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) video.play().then(() => { setIsPlaying(true); setError(""); }).catch(() => setError("Playback couldn't start. This file may use a codec that WebView2 doesn't support. Try converting it to MP4 (H.264/AAC) in Format Studio."));
    else video.pause();
  };
  const handleStageClick = () => {
    if (stageClickTimer.current !== null) window.clearTimeout(stageClickTimer.current);
    stageClickTimer.current = window.setTimeout(() => { togglePlayback(); stageClickTimer.current = null; }, 220);
  };
  useEffect(() => () => { if (stageClickTimer.current !== null) window.clearTimeout(stageClickTimer.current); if (controlsHideTimer.current !== null) window.clearTimeout(controlsHideTimer.current); }, []);
  const seek = (delta: number) => { const video = videoRef.current; if (video && Number.isFinite(video.duration)) video.currentTime = Math.max(0, Math.min(video.duration, video.currentTime + delta)); };
  const percent = duration > 0 ? Math.min(100, Math.max(0, currentTime / duration * 100)) : 0;
  const videoPositionLabel = videoSize ? `${videoSize} · ${file.extension.toUpperCase()} · ${formatBytes(file.size)}` : `${file.extension.toUpperCase()} · ${formatBytes(file.size)}`;

  return <div className={`video-player-backdrop ${nativeFullscreen ? "native-fullscreen" : ""} ${miniPlayer ? "is-mini-player" : ""}`} role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) void closePlayer(); }}>
    <motion.section ref={shellRef} onMouseMove={revealControls} onMouseEnter={revealControls} className={`video-player-dialog ${nativeFullscreen ? "native-video-fullscreen" : ""} ${browserFullscreen ? "browser-video-fullscreen" : ""} ${miniPlayer ? "mini-video-player" : ""} ${!showControls ? "controls-hidden" : ""}`} role="dialog" aria-modal="true" aria-label={`Video player: ${file.name}`} initial={{ opacity: 0, scale: .975, y: 12 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: .985, y: 6 }} transition={{ type: "spring", stiffness: 260, damping: 28 }}>
      <header className="video-player-header"><div className="video-player-title-mark"><AuralisWaveform className="auralis-waveform-mark"/></div><div className="video-player-heading"><strong>{file.name.replace(/\.[^/.]+$/, "")}</strong><small>{videoPositionLabel}</small></div><div className="video-player-header-actions"><button className="player-icon-button" title={subtitlePath ? (subtitlesEnabled ? "Turn subtitles off (S)" : "Turn subtitles on (S)") : "Load subtitles (S)"} onClick={() => subtitlePath ? setSubtitlesEnabled((value) => !value) : void chooseSubtitles()}><Captions size={16}/></button>{document.pictureInPictureEnabled && <button className="player-icon-button" title="Picture in picture" aria-label="Picture in picture" onClick={() => { const player = videoRef.current; if (player?.requestPictureInPicture) void player.requestPictureInPicture().catch(() => setError('Picture in picture is not available for this video.')); }}><Maximize2 size={15}/></button>}<button className={`player-icon-button ${showMediaInfo ? "active" : ""}`} title="Media information (I)" aria-pressed={showMediaInfo} onClick={() => setShowMediaInfo((value) => !value)}><Info size={15}/></button><button className="player-icon-button" title="Copy file path" onClick={() => onCopyPath(file.path)}><Copy size={15}/></button><button className="player-icon-button" title="Convert to MP4" onClick={onConvert}><WandSparkles size={15}/></button><span className="video-window-control-divider" aria-hidden="true"/><button className="player-icon-button video-window-control" title="Minimize to compact player" aria-label="Minimize video player" onClick={() => { setShowControls(true); setMiniPlayer(true); }}><Minus size={16}/></button><button className="player-icon-button video-window-control" title={miniPlayer ? "Restore player" : (browserFullscreen || nativeFullscreen ? "Exit fullscreen" : "Maximize player")} aria-label={miniPlayer ? "Restore video player" : (browserFullscreen || nativeFullscreen ? "Exit fullscreen" : "Maximize video player")} onClick={() => { if (miniPlayer) setMiniPlayer(false); else void toggleFullscreen(); }}>{miniPlayer ? <Maximize2 size={16}/> : browserFullscreen || nativeFullscreen ? <Minimize2 size={16}/> : <Maximize2 size={16}/>}</button><button className="player-icon-button" title="Close player (Esc)" aria-label="Close video player" onClick={() => void closePlayer()}><X size={18}/></button></div></header>
      <div className="video-player-stage" onMouseMove={revealControls} onDoubleClick={(event) => { if (!(event.target instanceof HTMLElement) || !event.target.closest("button")) { if (stageClickTimer.current !== null) window.clearTimeout(stageClickTimer.current); stageClickTimer.current = null; void toggleFullscreen(); } }}>
        <video ref={videoRef} src={sourceUrl} playsInline preload="metadata" loop={loopCurrent} style={{ objectFit: aspectMode }} onPlay={() => { setIsPlaying(true); setError(""); revealControls(); }} onPause={() => setIsPlaying(false)} onTimeUpdate={(event) => saveProgress(event.currentTarget)} onDurationChange={(event) => setDuration(Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration : 0)} onLoadedMetadata={(event) => { const video = event.currentTarget; setDuration(Number.isFinite(video.duration) ? video.duration : 0); setVideoSize(video.videoWidth && video.videoHeight ? `${video.videoWidth} × ${video.videoHeight}` : "Video"); }} onError={(event) => { const mediaError = event.currentTarget.error; setIsPlaying(false); const detail = mediaError?.message?.trim(); const message = mediaError?.code === 1 ? "Playback was cancelled before the video finished loading." : mediaError?.code === 2 ? "The video couldn't be read. Check that the file still exists and that Windows permits Auralis to access its folder." : mediaError?.code === 3 ? "The video opened, but WebView2 couldn't decode its video or audio codec. Try converting it to MP4 (H.264/AAC) in Format Studio." : mediaError?.code === 4 ? "This container or codec isn't supported by the built-in Windows playback engine. Try converting it to MP4 (H.264/AAC) in Format Studio." : "The video couldn't be played. Check the file and its codec, then try again."; setError(detail ? `${message} (${detail})` : message); }} onEnded={() => { const progress = loadVideoProgress(); delete progress[file.path]; try { localStorage.setItem("auralis-video-progress", JSON.stringify(progress)); } catch { /* optional */ } onProgressChange(progress); if (next) onSelect(next); else setIsPlaying(false); }} onClick={handleStageClick}>{subtitlePath && <track key={subtitlePath} kind="subtitles" src={subtitlePath} srcLang="und" label="External subtitles" default={subtitlesEnabled}/>}</video>
        {!isPlaying && !error && <button className="video-stage-play" onClick={togglePlayback} aria-label="Play video"><Play size={26} fill="currentColor"/></button>}
        {showMediaInfo && <div className="video-media-info-panel"><div><span>FILE</span><strong>{file.name}</strong></div><div><span>RESOLUTION</span><strong>{videoSize || "Unknown"}</strong></div><div><span>DURATION</span><strong>{formatPlayerTime(duration)}</strong></div><div><span>SIZE</span><strong>{formatBytes(file.size)}</strong></div><div><span>CONTAINER</span><strong>{file.extension.toUpperCase()}</strong></div><div><span>SUBTITLES</span><strong>{subtitlePath ? (subtitlesEnabled ? "Enabled" : "Disabled") : "None loaded"}</strong></div></div>}
        {error && <div className="video-playback-error"><div className="video-error-icon"><Info size={22}/></div><strong>Can't play this video</strong><p>{error}</p><button className="button button-primary" onClick={onConvert}><WandSparkles size={15}/> Open Format Studio</button></div>}
      </div>
      <div className="video-player-controls">
        <div className="video-timeline"><span>{formatPlayerTime(currentTime)}</span><div className="ov-seek-wrapper" onMouseLeave={()=>setSeekHover(null)}>{seekHover && <div className="ov-seek-tooltip" style={{left:`${seekHover.percent}%`}}>{seekPreview && seekPreview.bucket === Math.floor(seekHover.time / 5) * 5 ? <img src={seekPreview.src} alt="Video frame preview"/> : <span className="ov-seek-loading">Loading frame…</span>}<strong>{formatPlayerTime(seekHover.time)}</strong></div>}<input onMouseMove={handleSeekPointer} aria-label="Video position" type="range" min={0} max={duration || 0} step={0.1} value={Math.min(currentTime, duration || 0)} onChange={(event) => { if (videoRef.current) videoRef.current.currentTime = Number(event.currentTarget.value); }} style={{ "--range-progress": `${percent}%` } as CSSProperties}/></div><span>{formatPlayerTime(duration)}</span></div>
        <div className="video-controls-row"><div className="video-controls-group"><button className="player-icon-button" title="Back 10 seconds (J/←)" onClick={() => seek(-10)}><Rewind size={17}/></button><button className="player-icon-button" title="Previous video (P)" onClick={() => previous && onSelect(previous)} disabled={!previous}><SkipBack size={17}/></button><button className="video-main-play" title={isPlaying ? "Pause (Space)" : "Play (Space)"} onClick={togglePlayback}>{isPlaying ? <Pause size={19} fill="currentColor"/> : <Play size={19} fill="currentColor"/>}</button><button className="player-icon-button" title="Next video (N)" onClick={() => next && onSelect(next)} disabled={!next}><SkipForward size={17}/></button><button className="player-icon-button" title="Forward 10 seconds (L/→)" onClick={() => seek(10)}><FastForward size={17}/></button></div><div className="video-controls-group video-secondary-controls"><div className="video-speed-wrap"><button className={`player-icon-button video-speed-button ${rate !== 1 ? "active" : ""}`} title="Playback speed" onClick={() => setRateMenuOpen((value) => !value)}><Gauge size={16}/><span>{rate}×</span></button>{rateMenuOpen && <div className="video-speed-menu">{PLAYBACK_RATES.map((speed) => <button key={speed} className={speed === rate ? "selected" : ""} onClick={() => { setRate(speed); setRateMenuOpen(false); }}>{speed}×</button>)}</div>}</div><button className="player-icon-button" title={muted ? "Unmute (M)" : "Mute (M)"} onClick={() => setMuted((value) => !value)}>{muted || volume === 0 ? <VolumeX size={17}/> : <Volume2 size={17}/>}</button><input className="video-volume" aria-label="Video volume" type="range" min={0} max={1} step={0.01} value={muted ? 0 : volume} style={{ "--range-progress": `${(muted ? 0 : volume) * 100}%` } as CSSProperties} onChange={(event) => { const value = Number(event.currentTarget.value); setVolume(value); setMuted(value === 0); }}/><button className={`player-icon-button ${loopCurrent ? "active" : ""}`} title={loopCurrent ? "Repeat off" : "Repeat current video"} aria-pressed={loopCurrent} onClick={() => setLoopCurrent((value) => !value)}><Repeat size={16}/></button></div></div>
      </div>
    </motion.section>
  </div>;
}

function JobRow({ job, onCancel, onCopy, onOpenUrl }: { job: DownloadJob; onCancel: (id: string) => void; onCopy: (path?: string) => void; onOpenUrl: (url: string) => void | Promise<void> }) {
  const isActive = job.status === "downloading" || job.status === "queued";
  const statusLabel: Record<JobStatus, string> = { queued: "Queued", downloading: "Downloading", completed: "Completed", failed: "Failed", cancelled: "Cancelled" };
  const progress = Number.isFinite(job.progress) ? Math.max(0, Math.min(100, job.progress)) : 0;
  const hasMeasuredProgress = progress > 0;
  const isFinishing = isActive && progress >= 99.95;
  const isIndeterminate = isActive && !hasMeasuredProgress;
  const liveMessage = job.status === "queued" ? "Waiting in queue" : isFinishing ? "Processing media" : hasMeasuredProgress ? "Downloading" : "Connecting to source";
  const downloadDetails = isFinishing ? "Finishing conversion and metadata…" : job.isPlaylist ? `Current playlist item${job.itemCount ? ` · ${job.itemCount} selected` : ""}` : "Live transfer";
  return <article className={`job-row auralis-download-card ${job.status}`}>
    <div className={`job-art ${job.mode === "video" ? "job-art-video" : ""}`}>{job.thumbnail ? <img src={job.thumbnail} alt="" loading="lazy"/> : job.mode === "audio" ? <Music2 size={22}/> : <Clapperboard size={22}/>}<span>{job.mode === "audio" ? "AUDIO" : "VIDEO"}</span></div>
    <div className="job-main">
      <div className="job-title-line"><strong title={job.title}>{job.title}</strong><span className={`job-status status-${job.status}`}><i/>{statusLabel[job.status]}</span></div>
      <p className="job-source" title={job.uploader || job.url}>{job.uploader || job.url}</p>
      {isActive ? <div className="auralis-download-meter">
        <div className="auralis-download-meter-heading"><span>{liveMessage}</span><strong className="auralis-download-percentage">{job.status === "queued" ? "—" : hasMeasuredProgress ? `${progress.toFixed(1)}%` : "…"}</strong></div>
        <div className={`auralis-download-track${isIndeterminate ? " is-indeterminate" : ""}`} role="progressbar" aria-label={`Download progress for ${job.title}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={isIndeterminate ? undefined : progress} aria-valuetext={isIndeterminate ? "Waiting for progress" : `${progress.toFixed(1)} percent`}>
          <div className="auralis-download-fill" style={isIndeterminate ? undefined : { width: `${progress}%` }}/>
        </div>
        <div className="auralis-download-meta"><span>{downloadDetails}</span><span>{isFinishing ? "Almost done" : job.speed ? `${job.speed}${job.eta ? ` · ${job.eta} left` : ""}` : job.status === "queued" ? "Waiting" : "Calculating speed…"}</span></div>
      </div> : job.status === "failed" ? <p className="job-message" title={job.message}>{job.message || "The source could not be downloaded."}</p> : <p className="job-subline">{job.status === "completed" ? shortPath(job.filePath) : job.message || "This item is no longer active."}</p>}
    </div>
    <div className="job-metrics">{isActive ? <span className="auralis-live-dot">{job.status === "queued" ? "Pending" : "Active"}</span> : job.status === "completed" ? <button className="icon-button" title="Copy saved path" onClick={() => onCopy(job.filePath)}><Copy size={16}/></button> : <button className="icon-button" title="View source" onClick={() => { if (job.url) void onOpenUrl(job.url); }}><ExternalLink size={16}/></button>}</div>
    <div className="job-options">{isActive ? <button className="icon-button danger-hover" title="Cancel download" aria-label={`Cancel ${job.title}`} onClick={() => onCancel(job.id)}><X size={17}/></button> : <span className="job-date">{new Date(job.addedAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</span>}</div>
  </article>;
}

function EmptyState({ icon, title, text, action, onAction }: { icon: ReactNode; title: string; text: string; action: string; onAction: () => void }) {
  return <div className="empty-state"><div className="empty-illustration"><div className="empty-ring ring-one"/><div className="empty-ring ring-two"/><div className="empty-symbol">{icon}</div><span className="empty-dot dot-one"/><span className="empty-dot dot-two"/></div><h3>{title}</h3><p>{text}</p><button className="button button-primary" onClick={onAction}>{action}<ArrowRight size={15}/></button></div>;
}

export default App;
