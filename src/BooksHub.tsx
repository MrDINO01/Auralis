import { memo, useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject, type RefObject, type UIEvent } from "react";
import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";
import ePub from "epubjs";
import * as pdfjs from "pdfjs-dist";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
import {
  ArrowDownToLine, ArrowLeft, ArrowRight, BookOpen, Bookmark, CheckCircle2,
  ChevronLeft, ChevronRight, Download, ExternalLink, FileText, FolderOpen,
  Image as ImageIcon, LibraryBig, LoaderCircle, Plus, Search, Trash2, X, ZoomIn, ZoomOut,
  Maximize2, Minimize2, Printer, ListTree, PanelLeft,
} from "lucide-react";
import "./books.css";

type SourceBook = {
  id: string;
  title: string;
  author: string;
  summary: string;
  pageUrl: string;
  downloadUrl: string | null;
  coverUrl: string | null;
  published?: string;
};
type ShelfBook = {
  id: string;
  title: string;
  author: string;
  path: string;
  format: "epub" | "pdf";
  addedAt: number;
  source?: string;
  progress?: number;
  coverUrl?: string;
  publishYear?: number;
};
type ReaderHandle = { next: () => void; prev: () => void; font: (size: number) => void; destroy: () => void };

const FEED_URL = "https://standardebooks.org/feeds/atom/new-releases";
const SHELF_KEY = "auralis-books-shelf-v1";
const DOWNLOAD_DIR_KEY = "auralis-books-download-folder";
const READER_PROGRESS_KEY = "auralis-book-reading-progress-v1";
type BookLookup = { title: string; author: string; cover_url: string | null; year: number | null };
type OpenLibrarySearchResult = { key: string; title: string; author: string; year: number | null; cover_url: string | null; page_url: string; access: string; full_text_available: boolean };
type PdfSearchMatch = { page: number; snippet: string; occurrences: number };
type PdfOutlineEntry = { title: string; page: number; depth: number };

function estimatePdfPageHeight(pageWidth: number, pageHeight: number, viewportWidth: number, viewportHeight: number, zoom: number, fitMode: "width" | "page" | "actual") {
  const widthFit = Math.max(0.28, (viewportWidth - 54) / pageWidth);
  const heightFit = Math.max(0.28, (viewportHeight - 100) / pageHeight);
  const baseScale = fitMode === "page" ? Math.min(widthFit, heightFit) : fitMode === "actual" ? 1 : widthFit;
  const scale = Math.min(2.6, Math.max(0.28, baseScale * zoom));
  return Math.max(560, Math.round(pageHeight * scale) + 64);
}
type PdfNavHandle = { goToPage: (page: number) => void; search: (query: string, options?: { caseSensitive?: boolean; wholeWord?: boolean }) => Promise<PdfSearchMatch[]> };

function loadShelf(): ShelfBook[] {
  try {
    const value = JSON.parse(localStorage.getItem(SHELF_KEY) || "[]");
    return Array.isArray(value) ? value.filter((item) => item && typeof item.path === "string" && (item.format === "epub" || item.format === "pdf")) : [];
  } catch { return []; }
}
function filenameTitle(path: string) {
  const basename = path.replace(/\\/g, "/").split("/").pop() || "Untitled book";
  return basename.replace(/\.(epub|pdf)$/i, "").replace(/[._-]+/g, " ").trim() || "Untitled book";
}
function parseFeed(xml: string): SourceBook[] {
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  if (doc.querySelector("parsererror")) throw new Error("The book catalog returned an unreadable feed.");
  return [...doc.getElementsByTagName("entry")].map((entry, index) => {
    const text = (selector: string) => entry.getElementsByTagName(selector)[0]?.textContent?.trim() || "";
    const links = [...entry.getElementsByTagName("link")].map((link) => {
      const rawHref = link.getAttribute("href") || "";
      let href = "";
      try {
        const parsed = new URL(rawHref, FEED_URL);
        if (parsed.protocol === "https:" && parsed.hostname === "standardebooks.org") href = parsed.toString();
      } catch { /* Ignore malformed feed links. */ }
      return {
        rel: link.getAttribute("rel") || "alternate",
        type: (link.getAttribute("type") || "").toLowerCase(),
        href,
        title: link.getAttribute("title") || "",
      };
    }).filter((link) => Boolean(link.href));
    const page = links.find((link) => (link.type.includes("html") || link.rel === "alternate") && !link.href.endsWith(".epub"))?.href || "https://standardebooks.org/ebooks";
    const epubLink = links.find((link) => link.type.includes("epub") && (link.rel.toLowerCase().includes("enclosure") || link.href.toLowerCase().endsWith(".epub")))
      || links.find((link) => link.href.toLowerCase().endsWith(".epub") && link.rel !== "alternate");
    const author = [...entry.getElementsByTagName("author")][0]?.getElementsByTagName("name")[0]?.textContent?.trim() || "Standard Ebooks";
    const cover = links.find((link) => { const rel = link.rel.toLowerCase(); const title = link.title.toLowerCase(); return !link.href.toLowerCase().endsWith(".epub") && (link.type.startsWith("image/") || rel.includes("image") || rel.includes("cover") || title.includes("cover")); })?.href || null;
    const id = entry.getElementsByTagName("id")[0]?.textContent?.trim() || page || `release-${index}`;
    return { id, title: text("title") || "Untitled", author, summary: text("summary") || text("content"), pageUrl: page, downloadUrl: epubLink?.href || null, coverUrl: cover, published: text("published") };
  }).filter((book) => book.title && book.pageUrl.startsWith("https://standardebooks.org/"));
}

type PdfTextSpan = { key: string; text: string; left: number; top: number; fontSize: number; width: number; rotation: number };

const PdfPageCanvas = memo(function PdfPageCanvas({
  document, pageNumber, viewportWidth, viewportHeight, zoom, fitMode, searchTerm, scrollRoot, onVisible, onPageHeight,
}: {
  document: pdfjs.PDFDocumentProxy;
  pageNumber: number;
  viewportWidth: number;
  viewportHeight: number;
  zoom: number;
  fitMode: "width" | "page" | "actual";
  searchTerm: string;
  scrollRoot: RefObject<HTMLDivElement | null>;
  onVisible: (page: number) => void;
  onPageHeight: (page: number, height: number) => void;
}) {
  const wrapperRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [nearViewport, setNearViewport] = useState(false);
  const [renderError, setRenderError] = useState("");
  const [textSpans, setTextSpans] = useState<PdfTextSpan[]>([]);
  const [pageHeight, setPageHeight] = useState(0);

  useEffect(() => {
    const element = wrapperRef.current;
    if (!element) return;
    const root = scrollRoot.current;
    if (!("IntersectionObserver" in window)) { setNearViewport(true); return; }
    const lazyObserver = new IntersectionObserver((entries) => {
      const entry = entries[0];
      if (entry) setNearViewport(entry.isIntersecting);
    }, { root, rootMargin: "520px 0px" });
    const visibleObserver = new IntersectionObserver((entries) => {
      const entry = entries.find((item) => item.isIntersecting);
      if (entry && entry.intersectionRatio >= 0.35) onVisible(pageNumber);
    }, { root, threshold: [0.35, 0.55] });
    lazyObserver.observe(element);
    visibleObserver.observe(element);
    return () => { lazyObserver.disconnect(); visibleObserver.disconnect(); };
  }, [pageNumber, scrollRoot, onVisible]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!nearViewport) {
      if (canvas) { canvas.width = 0; canvas.height = 0; }
      setTextSpans([]);
      return;
    }
    if (!canvas) return;
    let cancelled = false;
    let renderTask: { cancel: () => void; promise: Promise<void> } | null = null;
    setRenderError("");
    void (async () => {
      try {
        const page = await document.getPage(pageNumber);
        if (cancelled || !canvasRef.current) return;
        const base = page.getViewport({ scale: 1 });
        const widthFit = Math.max(0.28, (viewportWidth - 54) / base.width);
        const heightFit = Math.max(0.28, (viewportHeight - 100) / base.height);
        const baseScale = fitMode === "page" ? Math.min(widthFit, heightFit) : fitMode === "actual" ? 1 : widthFit;
        const scale = Math.min(2.6, Math.max(0.28, baseScale * zoom));
        const viewport = page.getViewport({ scale });
        setPageHeight(Math.ceil(viewport.height));
        const outerPageHeight = Math.max(560, Math.ceil(viewport.height) + 64);
        onPageHeight(pageNumber, outerPageHeight);
        if (wrapperRef.current) wrapperRef.current.style.minHeight = `${outerPageHeight}px`;
        const dpr = Math.min(1.5, Math.max(1, window.devicePixelRatio || 1));
        const drawCanvas = canvasRef.current;
        const context = drawCanvas.getContext("2d", { alpha: false });
        if (!context) throw new Error("Canvas rendering is unavailable.");
        drawCanvas.width = Math.ceil(viewport.width * dpr);
        drawCanvas.height = Math.ceil(viewport.height * dpr);
        drawCanvas.style.width = `${Math.ceil(viewport.width)}px`;
        drawCanvas.style.height = `${Math.ceil(viewport.height)}px`;
        renderTask = page.render({ canvasContext: context, viewport, transform: dpr > 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined });
        await renderTask.promise;
        if (cancelled) return;
        // A real text overlay keeps PDF text selectable and copyable while the
        // canvas retains exact document appearance (including scanned pages).
        const content = await page.getTextContent();
        if (cancelled) return;
        const transform = viewport.transform;
        const spans: PdfTextSpan[] = [];
        content.items.forEach((raw: unknown, index: number) => {
          if (!raw || typeof raw !== "object" || !("str" in raw)) return;
          const item = raw as { str: string; transform?: number[]; width?: number; height?: number };
          if (!item.str || !item.transform || item.transform.length < 6) return;
          const t = item.transform;
          const a = transform[0] * t[0] + transform[2] * t[1];
          const b = transform[1] * t[0] + transform[3] * t[1];
          const c = transform[0] * t[2] + transform[2] * t[3];
          const d = transform[1] * t[2] + transform[3] * t[3];
          const e = transform[0] * t[4] + transform[2] * t[5] + transform[4];
          const f = transform[1] * t[4] + transform[3] * t[5] + transform[5];
          const fontSize = Math.max(1, Math.hypot(c, d));
          spans.push({ key: `${pageNumber}-${index}`, text: item.str, left: e, top: f - fontSize, fontSize,
            width: Math.max(2, typeof item.width === "number" ? item.width * scale : item.str.length * fontSize * 0.45), rotation: Math.atan2(b, a) * 180 / Math.PI });
        });
        setTextSpans(spans);
      } catch (error) {
        if (!cancelled) setRenderError(error instanceof Error ? error.message : "This PDF page couldn't be rendered.");
      }
    })();
    return () => { cancelled = true; try { renderTask?.cancel(); } catch { /* A render task may already be complete. */ } };
  }, [document, pageNumber, viewportWidth, viewportHeight, zoom, fitMode, nearViewport, onPageHeight]);

  const needle = searchTerm.trim().toLocaleLowerCase();
  return <section ref={wrapperRef} className="book-pdf-page" data-page-number={pageNumber} aria-label={`Page ${pageNumber}`} style={{ minHeight: pageHeight ? `${Math.max(560, pageHeight + 64)}px` : `${Math.max(560, Math.round((viewportWidth - 54) * 1.414) + 64)}px` }}>
    <div className="book-pdf-page-label">PAGE {pageNumber}</div>
    {renderError ? <div className="book-pdf-page-error"><FileText size={16}/><span>{renderError}</span></div> : <div className="book-pdf-page-canvas-wrap"><canvas ref={canvasRef} aria-label={`PDF page ${pageNumber}`} /><div className="book-pdf-text-layer" style={{ width: "100%", height: pageHeight || "100%" }} aria-label={`Selectable text on PDF page ${pageNumber}`}>{textSpans.map((span) => <span key={span.key} className={needle && span.text.toLocaleLowerCase().includes(needle) ? "is-match" : ""} style={{ left: span.left, top: span.top, width: span.width, fontSize: span.fontSize, transform: `rotate(${span.rotation}deg)` }}>{span.text}</span>)}</div></div>}
  </section>;
});

const PdfPageThumbnail = memo(function PdfPageThumbnail({ document, pageNumber, selected, onClick }: { document: pdfjs.PDFDocumentProxy; pageNumber: number; selected: boolean; onClick: () => void }) {
  const hostRef = useRef<HTMLButtonElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const host = hostRef.current;
    if (!host || ready) return;
    let cancelled = false;
    let task: { cancel: () => void; promise: Promise<void> } | null = null;
    const render = async () => {
      try {
        const page = await document.getPage(pageNumber);
        if (cancelled || !canvasRef.current) return;
        const base = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: Math.min(0.34, 98 / base.width) });
        const canvas = canvasRef.current;
        const ctx = canvas.getContext("2d", { alpha: false });
        if (!ctx) return;
        canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
        task = page.render({ canvasContext: ctx, viewport });
        await task.promise;
        if (!cancelled) setReady(true);
      } catch { /* The page remains selectable by its page number. */ }
    };
    if (!("IntersectionObserver" in window)) void render();
    else {
      const observer = new IntersectionObserver((entries) => {
        if (entries.some((entry) => entry.isIntersecting)) { observer.disconnect(); void render(); }
      }, { rootMargin: "220px" });
      observer.observe(host);
      return () => { cancelled = true; observer.disconnect(); try { task?.cancel(); } catch { /* ignore */ } };
    }
    return () => { cancelled = true; try { task?.cancel(); } catch { /* ignore */ } };
  }, [document, pageNumber, ready]);
  return <button ref={hostRef} className={`book-pdf-page-thumb ${selected ? "selected" : ""}`} onClick={onClick} aria-current={selected ? "page" : undefined} aria-label={`Go to PDF page ${pageNumber}`}><span className="book-pdf-thumb-paper"><canvas ref={canvasRef}/></span><span>Page {pageNumber}</span></button>;
});

function PdfDocumentReader({
  book, initialProgress, zoom, fitMode, searchTerm, scrollRef, navRef, onProgress, onError, onPageCount, onCurrentPage, onOutline, onDocumentLoaded,
}: {
  book: ShelfBook;
  initialProgress: number;
  zoom: number;
  fitMode: "width" | "page" | "actual";
  searchTerm: string;
  scrollRef: RefObject<HTMLDivElement | null>;
  navRef: MutableRefObject<PdfNavHandle | null>;
  onProgress: (path: string, progress: number) => void;
  onError: (error: string) => void;
  onPageCount: (count: number) => void;
  onCurrentPage: (page: number) => void;
  onOutline: (outline: PdfOutlineEntry[]) => void;
  onDocumentLoaded: (document: pdfjs.PDFDocumentProxy | null) => void;
}) {
  const [pdfDocument, setPdfDocument] = useState<pdfjs.PDFDocumentProxy | null>(null);
  const [viewportWidth, setViewportWidth] = useState(760);
  const [viewportHeight, setViewportHeight] = useState(720);
  const [virtualScrollTop, setVirtualScrollTop] = useState(0);
  const [layoutPageDimensions, setLayoutPageDimensions] = useState({ width: 612, height: 792 });
  const [pageHeights, setPageHeights] = useState<Record<number, number>>({});
  const scrollFrameRef = useRef<number | null>(null);
  const estimatedPageHeight = estimatePdfPageHeight(layoutPageDimensions.width, layoutPageDimensions.height, viewportWidth, viewportHeight, zoom, fitMode);
  const pageOffsets = useMemo(() => {
    const count = pdfDocument?.numPages ?? 0;
    const offsets = new Array<number>(count + 1);
    offsets[0] = 0;
    for (let page = 1; page <= count; page += 1) offsets[page] = offsets[page - 1] + (pageHeights[page] ?? estimatedPageHeight);
    return offsets;
  }, [pdfDocument?.numPages, pageHeights, estimatedPageHeight]);
  const [loading, setLoading] = useState(true);
  const visiblePageRef = useRef(1);
  const onProgressRef = useRef(onProgress);
  const textCacheRef = useRef<Map<number, string>>(new Map());
  onProgressRef.current = onProgress;

  const handlePdfScroll = useCallback((event: UIEvent<HTMLDivElement>) => {
    const element = event.currentTarget;
    if (scrollFrameRef.current !== null) cancelAnimationFrame(scrollFrameRef.current);
    scrollFrameRef.current = requestAnimationFrame(() => {
      setVirtualScrollTop((current) => current === element.scrollTop ? current : element.scrollTop);
      scrollFrameRef.current = null;
    });
  }, []);

  useEffect(() => () => { if (scrollFrameRef.current !== null) cancelAnimationFrame(scrollFrameRef.current); }, []);

  // Zoom and viewport geometry invalidate recorded page heights. Re-estimate from
  // the current page before rendering at the new scale so the active reading spot stays put.
  useEffect(() => {
    setPageHeights({});
    const root = scrollRef.current;
    if (!pdfDocument || !root) return;
    const targetTop = Math.max(0, (visiblePageRef.current - 1) * estimatedPageHeight);
    root.scrollTop = targetTop;
    setVirtualScrollTop(targetTop);
  }, [zoom, fitMode, viewportWidth, viewportHeight]);

  useEffect(() => {
    const root = scrollRef.current;
    if (!root || !("ResizeObserver" in window)) return;
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width;
      const height = entries[0]?.contentRect.height;
      if (width && width > 0) setViewportWidth(Math.round(width));
      if (height && height > 0) setViewportHeight(Math.round(height));
    });
    observer.observe(root);
    return () => observer.disconnect();
  }, [scrollRef]);

  useEffect(() => {
    let cancelled = false;
    let loadingTask: ReturnType<typeof pdfjs.getDocument> | null = null;
    let loaded: pdfjs.PDFDocumentProxy | null = null;
    setLoading(true); setPdfDocument(null); setVirtualScrollTop(0); setLayoutPageDimensions({ width: 612, height: 792 }); setPageHeights({}); if (scrollRef.current) scrollRef.current.scrollTop = 0; onDocumentLoaded(null); textCacheRef.current.clear();
    onPageCount(0); onCurrentPage(1); onError(""); onOutline([]);
    void (async () => {
      try {
        // Local asset permissions are runtime-scoped and may not survive an app restart.
        // Re-authorize this exact user-imported PDF, not its whole parent directory.
        const permittedPath = await invoke<string>("allow_pdf_file_access", { path: book.path });
        if (cancelled) return;
        const sourceUrl = convertFileSrc(permittedPath);
        // Fetch the authorized local asset explicitly, then give PDF.js the bytes.
        // This avoids WebView range-request/CORS differences between bundled PDF.js
        // versions while keeping the permission limited to the chosen file.
        const response = await fetch(sourceUrl, { cache: "no-store" });
        if (!response.ok) throw new Error(`The local PDF could not be read (asset response ${response.status}). Check file access and try again.`);
        const bytes = await response.arrayBuffer();
        if (cancelled) return;
        if (bytes.byteLength < 5) throw new Error("This PDF file is empty or incomplete.");
        loadingTask = pdfjs.getDocument({ data: new Uint8Array(bytes), useSystemFonts: true, isEvalSupported: false });
        loadingTask.onPassword = (updatePassword: (password: string) => void) => {
          const password = window.prompt(`“${book.title}” is password-protected. Enter its password to continue:`);
          if (password === null) { void loadingTask?.destroy(); return; }
          updatePassword(password);
        };
        loaded = await loadingTask.promise;
        if (cancelled) { await loaded.destroy(); return; }
        setPdfDocument(loaded); onDocumentLoaded(loaded); onPageCount(loaded.numPages);
        const firstPage = Math.max(1, Math.min(loaded.numPages, Math.floor(initialProgress * loaded.numPages) + 1));
        let layoutWidth = 612;
        let layoutHeight = 792;
        try {
          const layoutPage = await loaded.getPage(firstPage);
          const pageSize = layoutPage.getViewport({ scale: 1 });
          layoutWidth = pageSize.width;
          layoutHeight = pageSize.height;
          setLayoutPageDimensions({ width: layoutWidth, height: layoutHeight });
        } catch { /* Keep a standard-page estimate if metadata for the first page is unusual. */ }
        visiblePageRef.current = firstPage; onCurrentPage(firstPage);
        onProgress(book.path, Math.max(0, (firstPage - 1) / Math.max(loaded.numPages, 1)));
        try {
          const rawOutline = await loaded.getOutline();
          const flattened: PdfOutlineEntry[] = [];
          const walk = async (items: any[], depth: number) => {
            for (const item of items || []) {
              if (cancelled) return;
              let page = 1;
              try {
                const dest = typeof item.dest === "string" ? await loaded!.getDestination(item.dest) : item.dest;
                if (Array.isArray(dest) && dest[0]) page = (await loaded!.getPageIndex(dest[0])) + 1;
              } catch { /* Some outline destinations are external or malformed. */ }
              flattened.push({ title: String(item.title || "Untitled section"), page, depth });
              if (Array.isArray(item.items) && item.items.length) await walk(item.items, Math.min(depth + 1, 8));
            }
          };
          await walk(rawOutline || [], 0);
          if (!cancelled) onOutline(flattened);
        } catch { if (!cancelled) onOutline([]); }
        window.setTimeout(() => {
          if (cancelled) return;
          const root = scrollRef.current;
          if (!root) return;
          const fitWidth = Math.max(0.28, (root.clientWidth - 54) / Math.max(1, layoutWidth));
          const fitHeight = Math.max(0.28, (root.clientHeight - 100) / Math.max(1, layoutHeight));
          const baseScale = fitMode === "page" ? Math.min(fitWidth, fitHeight) : fitMode === "actual" ? 1 : fitWidth;
          const approximatePageHeight = Math.max(560, Math.round(layoutHeight * baseScale * zoom) + 64);
          root.scrollTop = (firstPage - 1) * approximatePageHeight;
          setVirtualScrollTop(root.scrollTop);
        }, 90);
      } catch (error) {
        if (!cancelled) onError(error instanceof Error ? error.message : "This PDF couldn't be opened. Check that the file is readable and not damaged.");
      } finally { if (!cancelled) setLoading(false); }
    })();
    return () => { cancelled = true; onDocumentLoaded(null); void loadingTask?.destroy(); if (loaded) void loaded.destroy(); };
  }, [book.path, book.title, initialProgress, onPageCount, onCurrentPage, onError, onOutline, onProgress, onDocumentLoaded, scrollRef]);

  const onVisible = useCallback((page: number) => {
    if (!pdfDocument) return;
    visiblePageRef.current = page;
    onCurrentPage(page);
    onProgressRef.current(book.path, Math.min(1, Math.max(0, (page - 1) / Math.max(pdfDocument.numPages, 1))));
  }, [book.path, pdfDocument, onCurrentPage]);

  const onPageHeight = useCallback((page: number, height: number) => {
    // Common same-size pages use the estimate and do not need an entry in the per-page map.
    // Only store real deviations (for example, landscape pages inside a portrait PDF).
    const matchesEstimate = Math.abs(height - estimatedPageHeight) <= 2;
    setPageHeights((current) => {
      if (matchesEstimate) {
        if (!(page in current)) return current;
        const next = { ...current };
        delete next[page];
        return next;
      }
      return current[page] === height ? current : { ...current, [page]: height };
    });
  }, [estimatedPageHeight]);

  useEffect(() => {
    if (!pdfDocument) { navRef.current = null; return; }
    navRef.current = {
      goToPage: (page) => {
        const root = scrollRef.current;
        if (!root) return;
        const destination = Math.max(1, Math.min(pdfDocument.numPages, Math.floor(page)));
        const targetTop = pageOffsets[destination - 1] ?? (destination - 1) * estimatedPageHeight;
        root.scrollTo({ top: targetTop, behavior: "smooth" });
      },
      search: async (query, options = {}) => {
        const rawNeedle = query.trim();
        if (!rawNeedle) return [];
        const needle = options.caseSensitive ? rawNeedle : rawNeedle.toLocaleLowerCase();
        const results: PdfSearchMatch[] = [];
        const isWordChar = (value: string | undefined) => Boolean(value && /[\p{L}\p{N}_]/u.test(value));
        for (let pageNumber = 1; pageNumber <= pdfDocument.numPages; pageNumber += 1) {
          let pageText = textCacheRef.current.get(pageNumber);
          if (pageText === undefined) {
            const page = await pdfDocument.getPage(pageNumber);
            const content = await page.getTextContent();
            pageText = content.items.filter((item: any) => typeof item?.str === "string").map((item: any) => item.str).join(" ");
            textCacheRef.current.set(pageNumber, pageText);
          }
          const searchableText = options.caseSensitive ? pageText : pageText.toLocaleLowerCase();
          let index = 0; let count = 0; let first = -1;
          while ((index = searchableText.indexOf(needle, index)) >= 0) {
            const before = searchableText[index - 1];
            const after = searchableText[index + needle.length];
            const wordMatches = !options.wholeWord || (!isWordChar(before) && !isWordChar(after));
            if (wordMatches) { if (first < 0) first = index; count += 1; }
            index += Math.max(1, needle.length);
          }
          if (count > 0) {
            const start = Math.max(0, first - 70); const end = Math.min(pageText.length, first + needle.length + 100);
            results.push({ page: pageNumber, snippet: `${start ? "…" : ""}${pageText.slice(start, end).replace(/\s+/g, " ")}${end < pageText.length ? "…" : ""}`, occurrences: count });
          }
          if (pageNumber % 8 === 0) await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        }
        return results;
      },
    };
    return () => { navRef.current = null; };
  }, [navRef, scrollRef, pdfDocument, estimatedPageHeight, pageOffsets]);

  let topPage = 1;
  if (pdfDocument) {
    let low = 1;
    let high = pdfDocument.numPages;
    while (low <= high) {
      const middle = Math.floor((low + high) / 2);
      if ((pageOffsets[middle - 1] ?? (middle - 1) * estimatedPageHeight) <= virtualScrollTop) { topPage = middle; low = middle + 1; }
      else high = middle - 1;
    }
  }
  const firstRenderedPage = pdfDocument ? Math.max(1, topPage - 2) : 1;
  const renderedPageCount = pdfDocument ? Math.ceil(Math.max(viewportHeight, 560) / Math.max(420, Math.min(estimatedPageHeight, 1000))) + 8 : 0;
  const lastRenderedPage = pdfDocument ? Math.min(pdfDocument.numPages, firstRenderedPage + renderedPageCount - 1) : 0;
  const renderedPages = pdfDocument ? Array.from({ length: Math.max(0, lastRenderedPage - firstRenderedPage + 1) }, (_, index) => firstRenderedPage + index) : [];

  return <div className="book-pdf-viewport" ref={scrollRef} onScroll={handlePdfScroll}>
    {loading && <div className="book-reader-loading"><LoaderCircle size={20} className="books-spin"/>Opening PDF with the built-in reader…</div>}
    {pdfDocument && <>
      <div className="book-pdf-virtual-spacer" style={{ height: pageOffsets[firstRenderedPage - 1] ?? Math.max(0, firstRenderedPage - 1) * estimatedPageHeight }} aria-hidden="true"/>
      {renderedPages.map((pageNumber) => <PdfPageCanvas key={`${book.path}-${pageNumber}`} document={pdfDocument} pageNumber={pageNumber} viewportWidth={viewportWidth} viewportHeight={viewportHeight} zoom={zoom} fitMode={fitMode} searchTerm={searchTerm} scrollRoot={scrollRef} onVisible={onVisible} onPageHeight={onPageHeight}/>)}
      <div className="book-pdf-virtual-spacer" style={{ height: Math.max(0, (pageOffsets[pdfDocument.numPages] ?? pdfDocument.numPages * estimatedPageHeight) - (pageOffsets[lastRenderedPage] ?? lastRenderedPage * estimatedPageHeight)) }} aria-hidden="true"/>
    </>}
  </div>;
}

function VirtualizedPdfThumbnailList({ document, currentPage, onSelect }: { document: pdfjs.PDFDocumentProxy; currentPage: number; onSelect: (page: number) => void }) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<number | null>(null);
  const [viewport, setViewport] = useState({ height: 540, scrollTop: 0 });
  const rowHeight = 136;
  const overscan = 5;
  const first = Math.max(0, Math.floor(viewport.scrollTop / rowHeight) - overscan);
  const visibleCount = Math.ceil(Math.max(320, viewport.height) / rowHeight) + overscan * 2;
  const last = Math.min(document.numPages, first + visibleCount);
  const pages = Array.from({ length: Math.max(0, last - first) }, (_, index) => first + index + 1);
  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    const update = () => setViewport((state) => ({ height: element.clientHeight || state.height, scrollTop: element.scrollTop }));
    update();
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(update) : null;
    observer?.observe(element);
    return () => { observer?.disconnect(); if (frameRef.current !== null) cancelAnimationFrame(frameRef.current); };
  }, []);
  const onScroll = (event: UIEvent<HTMLDivElement>) => {
    const element = event.currentTarget;
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    frameRef.current = requestAnimationFrame(() => { setViewport((state) => state.scrollTop === element.scrollTop ? state : { ...state, scrollTop: element.scrollTop }); frameRef.current = null; });
  };
  return <div className="book-pdf-page-thumbnails" ref={scrollRef} onScroll={onScroll} aria-label="PDF page thumbnails">
    <div style={{ height: first * rowHeight }} aria-hidden="true"/>
    {pages.map((page) => <PdfPageThumbnail key={`${page}`} document={document} pageNumber={page} selected={currentPage === page} onClick={() => onSelect(page)}/>)}
    <div style={{ height: Math.max(0, document.numPages - last) * rowHeight }} aria-hidden="true"/>
  </div>;
}

function PdfCoverThumbnail({ book }: { book: ShelfBook }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [requested, setRequested] = useState(false);
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const start = () => setRequested(true);
    if (!("IntersectionObserver" in window)) { start(); return; }
    const observer = new IntersectionObserver((entries) => { if (entries.some((entry) => entry.isIntersecting)) { start(); observer.disconnect(); } }, { rootMargin: "400px" });
    observer.observe(host);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!requested || !canvasRef.current) return;
    let cancelled = false;
    let doc: pdfjs.PDFDocumentProxy | null = null;
    void (async () => {
      try {
        const permittedPath = await invoke<string>("allow_pdf_file_access", { path: book.path });
        const response = await fetch(convertFileSrc(permittedPath), { cache: "no-store" });
        if (!response.ok) return;
        const bytes = await response.arrayBuffer();
        doc = await pdfjs.getDocument({ data: new Uint8Array(bytes) }).promise;
        const page = await doc.getPage(1);
        const base = page.getViewport({ scale: 1 });
        const scale = Math.min(1.1, 240 / base.width);
        const viewport = page.getViewport({ scale });
        const canvas = canvasRef.current;
        const ctx = canvas?.getContext("2d", { alpha: false });
        if (!canvas || !ctx || cancelled) return;
        canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
        await page.render({ canvasContext: ctx, viewport }).promise;
      } catch { /* Generic cover design remains as a fallback. */ }
    })();
    return () => { cancelled = true; if (doc) void doc.destroy(); };
  }, [book.path, requested]);
  return <div className="books-pdf-cover-preview" ref={hostRef}><canvas ref={canvasRef} aria-label={`First page preview of ${book.title}`}/></div>;
}

function BookReader({ book, onClose, onProgress }: { book: ShelfBook; onClose: () => void; onProgress: (path: string, progress: number) => void }) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const pdfViewportRef = useRef<HTMLDivElement>(null);
  const readerWindowRef = useRef<HTMLElement | null>(null);
  const readerRef = useRef<ReaderHandle | null>(null);
  const pdfNavRef = useRef<PdfNavHandle | null>(null);
  const [fontSize, setFontSize] = useState(100);
  const [readerError, setReaderError] = useState("");
  const [initialProgress] = useState(() => {
    try { const map = JSON.parse(localStorage.getItem(READER_PROGRESS_KEY) || "{}"); return Number(map[book.path] || book.progress || 0); } catch { return 0; }
  });
  const [pdfPageCount, setPdfPageCount] = useState(0);
  const [pdfDocumentForThumbnails, setPdfDocumentForThumbnails] = useState<pdfjs.PDFDocumentProxy | null>(null);
  const [pdfCurrentPage, setPdfCurrentPage] = useState(1);
  const [pdfPageInput, setPdfPageInput] = useState("1");
  const [pdfZoom, setPdfZoom] = useState(() => { try { const saved = JSON.parse(localStorage.getItem(`auralis-pdf-view-prefs-v1:${book.path}`) || "{}"); return typeof saved.zoom === "number" ? Math.min(3.2, Math.max(.35, saved.zoom)) : 1; } catch { return 1; } });
  const [pdfFitMode, setPdfFitMode] = useState<"width" | "page" | "actual">(() => { try { const saved = JSON.parse(localStorage.getItem(`auralis-pdf-view-prefs-v1:${book.path}`) || "{}"); return ["width", "page", "actual"].includes(saved.fitMode) ? saved.fitMode : "width"; } catch { return "width"; } });
  const [pdfPanel, setPdfPanel] = useState<"thumbnails" | "outline" | "search" | "bookmarks" | "notes" | null>(() => { try { const saved = JSON.parse(localStorage.getItem(`auralis-pdf-view-prefs-v1:${book.path}`) || "{}"); return ["thumbnails", "outline", "search", "bookmarks", "notes", null].includes(saved.panel) ? saved.panel : "thumbnails"; } catch { return "thumbnails"; } });
  const [pdfOutline, setPdfOutline] = useState<PdfOutlineEntry[]>([]);
  const [pdfSearchQuery, setPdfSearchQuery] = useState("");
  const [pdfSearchTerm, setPdfSearchTerm] = useState("");
  const [pdfSearchResults, setPdfSearchResults] = useState<PdfSearchMatch[]>([]);
  const [pdfSearchBusy, setPdfSearchBusy] = useState(false);
  const [pdfSearchCaseSensitive, setPdfSearchCaseSensitive] = useState(false);
  const [pdfSearchWholeWord, setPdfSearchWholeWord] = useState(false);
  const [pdfBookmarks, setPdfBookmarks] = useState<{ id: string; page: number; label: string }[]>(() => {
    try { const value = JSON.parse(localStorage.getItem(`auralis-pdf-bookmarks-v1:${book.path}`) || "[]"); return Array.isArray(value) ? value.filter((item) => item && typeof item.id === "string" && Number.isInteger(item.page) && item.page > 0 && typeof item.label === "string") : []; } catch { return []; }
  });
  const [pdfPageNotes, setPdfPageNotes] = useState<Record<string, string>>(() => {
    try { const value = JSON.parse(localStorage.getItem(`auralis-pdf-notes-v1:${book.path}`) || "{}"); return value && typeof value === "object" && !Array.isArray(value) ? value : {}; } catch { return {}; }
  });
  const [browserFullscreen, setBrowserFullscreen] = useState(false);
  const [nativeFullscreen, setNativeFullscreen] = useState(false);
  useEffect(() => { try { localStorage.setItem(`auralis-pdf-bookmarks-v1:${book.path}`, JSON.stringify(pdfBookmarks)); } catch { /* Optional reader metadata. */ } }, [book.path, pdfBookmarks]);
  useEffect(() => { try { localStorage.setItem(`auralis-pdf-notes-v1:${book.path}`, JSON.stringify(pdfPageNotes)); } catch { /* Notes remain available for the current session. */ } }, [book.path, pdfPageNotes]);
  useEffect(() => { try { localStorage.setItem(`auralis-pdf-view-prefs-v1:${book.path}`, JSON.stringify({ zoom: pdfZoom, fitMode: pdfFitMode, panel: pdfPanel })); } catch { /* Viewing preferences are optional. */ } }, [book.path, pdfZoom, pdfFitMode, pdfPanel]);
  const addPdfBookmark = useCallback(() => {
    if (!pdfPageCount) return;
    const label = window.prompt("Name this bookmark:", `Page ${pdfCurrentPage}`)?.trim();
    if (!label) return;
    setPdfBookmarks((current) => [...current, { id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, page: pdfCurrentPage, label }].sort((a, b) => a.page - b.page));
    setPdfPanel("bookmarks");
  }, [pdfPageCount, pdfCurrentPage]);
  const removePdfBookmark = useCallback((id: string) => setPdfBookmarks((current) => current.filter((item) => item.id !== id)), []);
  const handlePageCount = useCallback((count: number) => setPdfPageCount(count), []);
  const handleCurrentPage = useCallback((page: number) => { setPdfCurrentPage(page); setPdfPageInput(String(page)); }, []);
  const handleReaderError = useCallback((error: string) => setReaderError(error), []);
  const handleOutline = useCallback((outline: PdfOutlineEntry[]) => setPdfOutline(outline), []);
  const handlePdfDocumentLoaded = useCallback((document: pdfjs.PDFDocumentProxy | null) => setPdfDocumentForThumbnails(document), []);

  useEffect(() => {
    if (book.format !== "epub" || !viewportRef.current) return;
    let cancelled = false;
    let instance: any = null;
    let rendition: any = null;
    void (async () => {
      try {
        const response = await fetch(convertFileSrc(book.path));
        if (!response.ok) throw new Error(`Windows couldn't read this EPUB (HTTP ${response.status}). Re-import it and try again.`);
        const bytes = await response.arrayBuffer();
        if (cancelled || !viewportRef.current) return;
        instance = ePub(bytes);
        rendition = instance.renderTo(viewportRef.current, { width: "100%", height: "100%", flow: "paginated", spread: "auto" });
        rendition.themes.default({ body: { "font-family": "Georgia, serif", "line-height": "1.7", color: "#20252d", background: "#fffdf8" } });
        await instance.ready;
        let deferProgressWrites = initialProgress > 0;
        const saveEpubProgress = (location: any) => {
          if (cancelled || deferProgressWrites) return;
          const percentage = location?.start?.percentage;
          if (typeof percentage === "number" && Number.isFinite(percentage)) onProgress(book.path, Math.max(0, Math.min(1, percentage)));
        };
        rendition.on("relocated", saveEpubProgress);
        // Display a page before building the full CFI index. Location indexing can
        // be expensive for large EPUB archives, so it runs in the background.
        // When restoring progress, move to the saved location after the index is ready.
        await rendition.display();
        void instance.locations.generate(1000).then(async () => {
          if (cancelled) return;
          if (initialProgress > 0) {
            const cfi = instance.locations.cfiFromPercentage(Math.max(0, Math.min(1, initialProgress)));
            if (cfi) await rendition.display(cfi);
          }
          if (!cancelled) {
            deferProgressWrites = false;
            saveEpubProgress(rendition?.currentLocation?.());
          }
        }).catch(() => {
          // A location-map failure must not prevent reading or keep progress writes disabled.
          if (!cancelled) { deferProgressWrites = false; saveEpubProgress(rendition?.currentLocation?.()); }
        });
        if (cancelled) return;
        readerRef.current = {
          next: () => { void rendition?.next(); },
          prev: () => { void rendition?.prev(); },
          font: (size: number) => rendition?.themes?.fontSize?.(`${size}%`),
          destroy: () => { try { rendition?.destroy?.(); instance?.destroy?.(); } catch { /* Best-effort cleanup. */ } },
        };
      } catch (error) {
        if (!cancelled) setReaderError(error instanceof Error ? error.message : "This EPUB couldn't be opened. The file may be damaged or use an unsupported feature.");
      }
    })();
    return () => { cancelled = true; try { rendition?.destroy?.(); instance?.destroy?.(); } catch { /* Ignore teardown races. */ } readerRef.current = null; };
  }, [book.path, book.format, initialProgress, onProgress]);

  const exitFullscreen = useCallback(async () => {
    if (document.fullscreenElement === readerWindowRef.current) {
      try { await document.exitFullscreen(); } catch { /* Native fallback handles this below. */ }
    }
    if (nativeFullscreen) {
      try { await getCurrentWindow().setFullscreen(false); } catch { /* Window may already be restoring. */ }
    }
    setNativeFullscreen(false); setBrowserFullscreen(false);
  }, [nativeFullscreen]);

  const toggleFullscreen = useCallback(async () => {
    const shell = readerWindowRef.current;
    if (document.fullscreenElement === shell) { await exitFullscreen(); return; }
    if (nativeFullscreen) { await exitFullscreen(); return; }
    try {
      if (!shell?.requestFullscreen) throw new Error("DOM fullscreen is not available.");
      await shell.requestFullscreen({ navigationUI: "hide" });
    } catch {
      try { await getCurrentWindow().setFullscreen(true); setNativeFullscreen(true); }
      catch { setNativeFullscreen(false); }
    }
  }, [exitFullscreen, nativeFullscreen]);

  useEffect(() => {
    const update = () => setBrowserFullscreen(document.fullscreenElement === readerWindowRef.current);
    document.addEventListener("fullscreenchange", update);
    return () => document.removeEventListener("fullscreenchange", update);
  }, []);

  useEffect(() => () => { if (nativeFullscreen) void getCurrentWindow().setFullscreen(false).catch(() => undefined); }, [nativeFullscreen]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target;
      if (target instanceof HTMLElement && target.closest("input,textarea,select,button,[contenteditable='true']")) return;
      if (event.key === "Escape") {
        if (document.fullscreenElement === readerWindowRef.current || nativeFullscreen) { event.preventDefault(); void exitFullscreen(); return; }
        event.preventDefault(); onClose(); return;
      }
      if (book.format === "epub" && event.key === "ArrowRight") { event.preventDefault(); readerRef.current?.next(); }
      if (book.format === "epub" && event.key === "ArrowLeft") { event.preventDefault(); readerRef.current?.prev(); }
      if (book.format === "pdf" && (event.key === "ArrowRight" || event.key === "PageDown")) { event.preventDefault(); pdfNavRef.current?.goToPage(Math.min(pdfPageCount, pdfCurrentPage + 1)); }
      if (book.format === "pdf" && (event.key === "ArrowLeft" || event.key === "PageUp")) { event.preventDefault(); pdfNavRef.current?.goToPage(Math.max(1, pdfCurrentPage - 1)); }
      if (book.format === "pdf" && event.key === "Home" && !event.ctrlKey) { event.preventDefault(); pdfNavRef.current?.goToPage(1); }
      if (book.format === "pdf" && event.key === "End" && !event.ctrlKey) { event.preventDefault(); pdfNavRef.current?.goToPage(pdfPageCount); }
      if (book.format === "pdf" && event.ctrlKey && event.key.toLowerCase() === "f") { event.preventDefault(); setPdfPanel("search"); window.setTimeout(() => document.getElementById("book-pdf-search")?.focus(), 40); }
      if (book.format === "pdf" && event.ctrlKey && (event.key === "+" || event.key === "=")) { event.preventDefault(); setPdfZoom((value) => Math.min(3.2, Math.round((value + .1) * 100) / 100)); }
      if (book.format === "pdf" && event.ctrlKey && event.key === "-") { event.preventDefault(); setPdfZoom((value) => Math.max(.35, Math.round((value - .1) * 100) / 100)); }
      if (book.format === "pdf" && event.ctrlKey && event.key === "0") { event.preventDefault(); setPdfFitMode("width"); setPdfZoom(1); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [book.format, onClose, pdfPageCount, pdfCurrentPage, nativeFullscreen, exitFullscreen]);

  const changeFont = (delta: number) => setFontSize((current) => { const next = Math.max(80, Math.min(150, current + delta)); readerRef.current?.font(next); return next; });
  const searchPdf = async () => {
    const query = pdfSearchQuery.trim();
    if (!query) { setPdfSearchTerm(""); setPdfSearchResults([]); return; }
    setPdfSearchBusy(true); setPdfSearchTerm(query);
    try {
      const results = await pdfNavRef.current?.search(query, { caseSensitive: pdfSearchCaseSensitive, wholeWord: pdfSearchWholeWord }) || [];
      setPdfSearchResults(results);
      if (results[0]) pdfNavRef.current?.goToPage(results[0].page);
      if (!results.length) setReaderError("No text matches were found. Scanned pages require OCR, which isn't included in this reader yet.");
      else setReaderError("");
    } catch (error) { setReaderError(error instanceof Error ? error.message : "PDF text search failed."); }
    finally { setPdfSearchBusy(false); }
  };
  const goToInputPage = () => {
    const page = Number.parseInt(pdfPageInput, 10);
    if (Number.isFinite(page) && pdfPageCount > 0) pdfNavRef.current?.goToPage(Math.max(1, Math.min(pdfPageCount, page)));
    else setPdfPageInput(String(pdfCurrentPage));
  };

  return <div className={`book-reader-overlay ${nativeFullscreen ? "book-reader-native-fullscreen" : ""}`} role="dialog" aria-modal="true" aria-label={`Reading ${book.title}`}>
    <section ref={readerWindowRef} className={`book-reader-window ${browserFullscreen ? "book-reader-browser-fullscreen" : ""} ${nativeFullscreen ? "book-reader-window-fullscreen" : ""}`}>
      <header className="book-reader-toolbar">
        <button className="book-icon-button" onClick={onClose} aria-label="Back to books" title="Back to books"><ArrowLeft size={18}/></button>
        <div className="book-reader-title"><strong>{book.title}</strong><span>{book.author} · {book.format.toUpperCase()}</span></div>
        {book.format === "epub" && <div className="book-reader-font-tools"><button className="book-icon-button" onClick={() => changeFont(-5)} title="Smaller text"><ZoomOut size={16}/></button><span>{fontSize}%</span><button className="book-icon-button" onClick={() => changeFont(5)} title="Larger text"><ZoomIn size={16}/></button><button className="book-icon-button" onClick={() => readerRef.current?.prev()} title="Previous page"><ChevronLeft size={18}/></button><button className="book-icon-button" onClick={() => readerRef.current?.next()} title="Next page"><ChevronRight size={18}/></button></div>}
        {book.format === "pdf" && <div className="book-reader-pdf-toolbar">
          <div className="book-pdf-tool-group"><button className="book-icon-button" onClick={() => setPdfPanel((panel) => panel ? null : "thumbnails")} title="Toggle navigation panel" aria-pressed={Boolean(pdfPanel)}><PanelLeft size={16}/></button><button className={`book-icon-button ${pdfPanel === "thumbnails" ? "active" : ""}`} onClick={() => setPdfPanel("thumbnails")} title="Page thumbnails"><FileText size={16}/></button><button className={`book-icon-button ${pdfPanel === "outline" ? "active" : ""}`} onClick={() => setPdfPanel("outline")} title="Document outline"><ListTree size={16}/></button><button className={`book-icon-button ${pdfPanel === "search" ? "active" : ""}`} onClick={() => setPdfPanel("search")} title="Find in document"><Search size={16}/></button><button className="book-icon-button" onClick={addPdfBookmark} disabled={!pdfPageCount} title="Bookmark current page"><Bookmark size={16}/></button></div>
          <div className="book-pdf-tool-group book-pdf-page-tools"><button className="book-icon-button" disabled={pdfCurrentPage <= 1} onClick={() => pdfNavRef.current?.goToPage(pdfCurrentPage - 1)} title="Previous page"><ChevronLeft size={17}/></button><input aria-label="Current page number" value={pdfPageInput} onChange={(event) => setPdfPageInput(event.currentTarget.value.replace(/[^0-9]/g, ""))} onKeyDown={(event) => { if (event.key === "Enter") goToInputPage(); }} onBlur={goToInputPage}/><span>/ {pdfPageCount || "—"}</span><button className="book-icon-button" disabled={!pdfPageCount || pdfCurrentPage >= pdfPageCount} onClick={() => pdfNavRef.current?.goToPage(pdfCurrentPage + 1)} title="Next page"><ChevronRight size={17}/></button></div>
          <div className="book-pdf-tool-group"><button className="book-icon-button" onClick={() => setPdfZoom((value) => Math.max(.35, Math.round((value - .1) * 100) / 100))} title="Zoom out"><ZoomOut size={16}/></button><span className="book-pdf-zoom-value">{Math.round(pdfZoom * 100)}%</span><button className="book-icon-button" onClick={() => setPdfZoom((value) => Math.min(3.2, Math.round((value + .1) * 100) / 100))} title="Zoom in"><ZoomIn size={16}/></button><select value={pdfFitMode} onChange={(event) => { setPdfFitMode(event.currentTarget.value as "width" | "page" | "actual"); setPdfZoom(1); }} aria-label="PDF zoom mode"><option value="width">Fit width</option><option value="page">Fit page</option><option value="actual">Actual size</option></select><button className="book-icon-button" onClick={() => window.print()} title="Print PDF"><Printer size={16}/></button><button className="book-icon-button" onClick={() => void toggleFullscreen()} title={browserFullscreen || nativeFullscreen ? "Exit fullscreen" : "Fullscreen"}>{browserFullscreen || nativeFullscreen ? <Minimize2 size={16}/> : <Maximize2 size={16}/>}</button></div>
        </div>}
        <button className="book-icon-button" onClick={onClose} aria-label="Close reader"><X size={18}/></button>
      </header>
      {book.format === "pdf" ? <div className={`book-pdf-layout ${pdfPanel ? "with-panel" : ""}`} onWheel={(event) => { if (event.ctrlKey) { event.preventDefault(); setPdfZoom((value) => Math.min(3.2, Math.max(.35, Math.round((value + (event.deltaY < 0 ? .1 : -.1)) * 100) / 100))); } }}>
        {pdfPanel && <aside className="book-pdf-sidebar" aria-label="PDF navigation panel">
          <div className="book-pdf-sidebar-tabs"><button className={pdfPanel === "thumbnails" ? "selected" : ""} onClick={() => setPdfPanel("thumbnails")}>Pages</button><button className={pdfPanel === "outline" ? "selected" : ""} onClick={() => setPdfPanel("outline")}>Outline</button><button className={pdfPanel === "search" ? "selected" : ""} onClick={() => setPdfPanel("search")}>Search</button><button className={pdfPanel === "bookmarks" ? "selected" : ""} onClick={() => setPdfPanel("bookmarks")}>Bookmarks</button><button className={pdfPanel === "notes" ? "selected" : ""} onClick={() => setPdfPanel("notes")}>Notes</button></div>
          {pdfPanel === "bookmarks" && <div className="book-pdf-bookmarks-panel">{pdfBookmarks.length ? pdfBookmarks.map((bookmark) => <div className="book-pdf-bookmark-row" key={bookmark.id}><button className="book-pdf-bookmark-main" onClick={() => pdfNavRef.current?.goToPage(bookmark.page)}><Bookmark size={14}/><span>{bookmark.label}</span><small>p. {bookmark.page}</small></button><button className="book-icon-button danger" onClick={() => removePdfBookmark(bookmark.id)} title="Remove bookmark" aria-label={`Remove bookmark ${bookmark.label}`}><Trash2 size={13}/></button></div>) : <div className="book-pdf-sidebar-empty"><Bookmark size={18}/><span>No bookmarks yet.</span><small>Use the bookmark button to save the current page.</small></div>}</div>}
          {pdfPanel === "notes" && <div className="book-pdf-notes-panel"><div className="book-pdf-note-heading"><strong>Page {pdfCurrentPage} note</strong><span>Saved locally · not embedded in the PDF</span></div><textarea value={pdfPageNotes[String(pdfCurrentPage)] || ""} onChange={(event) => setPdfPageNotes((current) => ({ ...current, [String(pdfCurrentPage)]: event.currentTarget.value }))} placeholder="Write a note about this page…" aria-label={`Note for page ${pdfCurrentPage}`}/><div className="book-pdf-note-footer"><span>{Object.values(pdfPageNotes).filter((note) => note.trim()).length} pages with notes</span><button className="button button-secondary button-compact" onClick={() => setPdfPageNotes((current) => { const next = { ...current }; delete next[String(pdfCurrentPage)]; return next; })} disabled={!pdfPageNotes[String(pdfCurrentPage)]}>Clear note</button></div></div>}
          {pdfPanel === "thumbnails" && (pdfDocumentForThumbnails ? <VirtualizedPdfThumbnailList document={pdfDocumentForThumbnails} currentPage={pdfCurrentPage} onSelect={(page) => pdfNavRef.current?.goToPage(page)}/> : <p className="book-pdf-sidebar-empty">Page previews appear when the PDF has loaded.</p>)}
          {pdfPanel === "outline" && <div className="book-pdf-outline-list">{pdfOutline.length ? pdfOutline.map((item, index) => <button key={`${item.page}-${index}-${item.title}`} style={{ paddingLeft: `${10 + item.depth * 13}px` }} onClick={() => pdfNavRef.current?.goToPage(item.page)} title={`Go to page ${item.page}`}><span>{item.title}</span><small>{item.page}</small></button>) : <p className="book-pdf-sidebar-empty">This document has no built-in table of contents.</p>}</div>}
          {pdfPanel === "search" && <div className="book-pdf-search-panel"><form onSubmit={(event) => { event.preventDefault(); void searchPdf(); }}><div className="book-pdf-search-input"><Search size={15}/><input id="book-pdf-search" value={pdfSearchQuery} onChange={(event) => setPdfSearchQuery(event.currentTarget.value)} placeholder="Search in this PDF"/><button type="button" onClick={() => { setPdfSearchQuery(""); setPdfSearchTerm(""); setPdfSearchResults([]); }} aria-label="Clear search"><X size={13}/></button></div><div className="book-pdf-search-options"><label><input type="checkbox" checked={pdfSearchCaseSensitive} onChange={(event) => setPdfSearchCaseSensitive(event.currentTarget.checked)}/> Case sensitive</label><label><input type="checkbox" checked={pdfSearchWholeWord} onChange={(event) => setPdfSearchWholeWord(event.currentTarget.checked)}/> Whole word</label></div><button className="button button-primary button-compact" disabled={pdfSearchBusy || !pdfSearchQuery.trim()}>{pdfSearchBusy ? <LoaderCircle size={14} className="books-spin"/> : <Search size={14}/>} Find</button></form><p className="book-pdf-search-summary">{pdfSearchBusy ? "Searching actual PDF text…" : pdfSearchResults.length ? `${pdfSearchResults.length} matching pages` : "Search uses the document's text layer. Scanned pages need OCR."}</p><div className="book-pdf-search-results">{pdfSearchResults.map((result) => <button key={result.page} onClick={() => pdfNavRef.current?.goToPage(result.page)}><span>Page {result.page} · {result.occurrences} match{result.occurrences === 1 ? "" : "es"}</span><small>{result.snippet}</small></button>)}</div></div>}
        </aside>}
        <PdfDocumentReader book={book} initialProgress={initialProgress} zoom={pdfZoom} fitMode={pdfFitMode} searchTerm={pdfSearchTerm} scrollRef={pdfViewportRef} navRef={pdfNavRef} onProgress={onProgress} onError={handleReaderError} onPageCount={handlePageCount} onCurrentPage={handleCurrentPage} onOutline={handleOutline} onDocumentLoaded={handlePdfDocumentLoaded}/>
      </div> : <div className="book-epub-viewport" ref={viewportRef} />}
      {readerError && <div className="book-reader-error"><FileText size={18}/><span>{readerError}</span><button className="button button-secondary button-compact" onClick={() => setReaderError("")}>Dismiss</button></div>}
      <footer className="book-reader-footer"><span><BookOpen size={14}/> Files stay on this device</span><span>{book.format === "pdf" ? "Ctrl+F search · Ctrl+wheel zoom · Page Up/Down browse · Ctrl+0 fit width · F fullscreen · Esc exit" : "Use ← / → to navigate · Escape to return to your shelf"}</span></footer>
    </section>
  </div>;
}

export default function BooksHub() {
  const [tab, setTab] = useState<"shelf" | "discover" | "catalog">("shelf");
  const [shelf, setShelf] = useState<ShelfBook[]>(loadShelf);
  const [feed, setFeed] = useState<SourceBook[]>([]);
  const [feedBusy, setFeedBusy] = useState(false);
  const [feedError, setFeedError] = useState("");
  const [catalogResults, setCatalogResults] = useState<OpenLibrarySearchResult[]>([]);
  const [catalogBusy, setCatalogBusy] = useState(false);
  const [catalogError, setCatalogError] = useState("");
  const [query, setQuery] = useState("");
  const [downloadFolder, setDownloadFolder] = useState(() => { try { return localStorage.getItem(DOWNLOAD_DIR_KEY) || ""; } catch { return ""; } });
  const [downloading, setDownloading] = useState<string | null>(null);
  const [readerBook, setReaderBook] = useState<ShelfBook | null>(null);
  const [notice, setNotice] = useState("");
  const [progress, setProgress] = useState<Record<string, number>>(() => { try { return JSON.parse(localStorage.getItem(READER_PROGRESS_KEY) || "{}"); } catch { return {}; } });
  const [embeddedCovers, setEmbeddedCovers] = useState<Record<string, string>>({});
  const [coverLookupPath, setCoverLookupPath] = useState<string | null>(null);
  const [resolvedFeedCovers, setResolvedFeedCovers] = useState<Record<string, string>>({});
  const coverRequests = useRef(new Set<string>());
  const metadataLookupRequests = useRef(new Set<string>());
  const feedCoverRequests = useRef(new Set<string>());

  useEffect(() => { try { localStorage.setItem(SHELF_KEY, JSON.stringify(shelf)); } catch { /* Storage can be disabled; current session still works. */ } }, [shelf]);
  useEffect(() => { if (downloadFolder) { try { localStorage.setItem(DOWNLOAD_DIR_KEY, downloadFolder); } catch { /* Optional preference. */ } } }, [downloadFolder]);

  // Extract actual embedded EPUB cover art into the app cache; no generic art is
  // substituted when the book includes its own cover.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const found: Record<string, string> = {};
      for (const book of shelf) {
        if (cancelled) break;
        if (book.format !== "epub" || book.coverUrl || Object.prototype.hasOwnProperty.call(embeddedCovers, book.path) || coverRequests.current.has(book.path)) continue;
        coverRequests.current.add(book.path);
        try {
          const coverPath = await invoke<string | null>("extract_book_cover_art", { path: book.path });
          found[book.path] = coverPath ? convertFileSrc(coverPath) : "";
        } catch { found[book.path] = ""; }
        finally { coverRequests.current.delete(book.path); }
      }
      if (!cancelled && Object.keys(found).length) setEmbeddedCovers((current) => ({ ...current, ...found }));
    })();
    return () => { cancelled = true; };
  // This intentionally reruns only when the shelf changes; cover-state updates
  // must not restart the scan of every book.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shelf]);

  // If a local file has no embedded EPUB cover, look up a matching public
  // catalogue cover automatically. A per-path guard prevents repeat requests.
  useEffect(() => {
    void (async () => {
      const changed: Record<string, BookLookup> = {};
      let checked = 0;
      for (const book of shelf) {
        if (checked >= 16) break;
        if (book.coverUrl || metadataLookupRequests.current.has(book.path)) continue;
        if (book.format === "epub" && !Object.prototype.hasOwnProperty.call(embeddedCovers, book.path)) continue;
        if (book.format === "epub" && embeddedCovers[book.path]) continue;
        metadataLookupRequests.current.add(book.path);
        checked += 1;
        try {
          const metadata = await invoke<BookLookup | null>("lookup_book_metadata", { title: book.title, author: book.author });
          if (metadata?.cover_url) changed[book.path] = metadata;
        } catch { /* A catalogue outage should never prevent local reading. */ }
      }
      if (!Object.keys(changed).length) return;
      setShelf((current) => current.map((item) => {
        const metadata = changed[item.path];
        if (!metadata) return item;
        return { ...item, coverUrl: metadata.cover_url || item.coverUrl, author: item.author === "Imported book" && metadata.author ? metadata.author : item.author, publishYear: metadata.year || item.publishYear };
      }));
    })();
  }, [shelf, embeddedCovers]);

  const searchOpenLibrary = useCallback(async (term = query) => {
    const clean = term.trim();
    if (!clean) { setCatalogResults([]); setCatalogError("Enter a title, author or ISBN to search the catalogue."); return; }
    setCatalogBusy(true); setCatalogError("");
    try {
      const results = await invoke<OpenLibrarySearchResult[]>("search_open_library_books", { query: clean });
      setCatalogResults(Array.isArray(results) ? results : []);
      if (!results.length) setCatalogError("No matching catalogue entries were returned. Try a broader title or author.");
    } catch (error) {
      setCatalogResults([]);
      setCatalogError(typeof error === "string" ? error : error instanceof Error ? error.message : "Open Library could not be reached.");
    } finally { setCatalogBusy(false); }
  }, [query]);

  const openWeLibSearch = useCallback(async (term = query) => {
    const clean = term.trim();
    if (clean) {
      try { await navigator.clipboard?.writeText(clean); } catch { /* Clipboard access is optional. */ }
    }
    try {
      await openUrl("https://en.welib.st/");
      setNotice(clean ? `Opened WeLib. Paste “${clean}” into its search box to find that title. Use the provider's own download controls only where you are authorised to download the file.` : "Opened WeLib in your browser. Search its catalogue there, then import any file you are authorised to save.");
    } catch {
      setNotice("Couldn't open WeLib in your browser. Check your connection and try the WeLib button again.");
    }
  }, [query]);

  const openScribd = useCallback(async () => {
    try {
      await openUrl("https://www.scribd.com/");
      setNotice("Use Scribd's own Download button when the document owner makes it available. Then choose Import EPUB / PDF in Auralis to add your downloaded file to the reader.");
    } catch {
      setNotice("Couldn't open Scribd in your browser. You can still import an EPUB or PDF you already have.");
    }
  }, []);

  const loadFeed = useCallback(async (force = false) => {
    if (feed.length && !force) return;
    setFeedBusy(true); setFeedError("");
    try {
      const xml = await invoke<string>("get_standard_ebooks_feed");
      const books = parseFeed(xml);
      setFeed(books);
      if (!books.length) setFeedError("The public feed had no entries with readable book details. You can still import books you already have.");
    } catch (error) {
      setFeedError(typeof error === "string" ? error : error instanceof Error ? error.message : "The open-book catalog couldn't be reached.");
    } finally { setFeedBusy(false); }
  }, [feed.length]);
  useEffect(() => { void loadFeed(); }, [loadFeed]);

  const visibleFeed = useMemo(() => {
    const q = query.trim().toLowerCase();
    return feed.filter((book) => !q || `${book.title} ${book.author} ${book.summary}`.toLowerCase().includes(q));
  }, [feed, query]);

  // Open Library supplies real cover images for matching catalogue entries.
  // Only resolve covers for the first visible results to avoid hammering a public API.
  useEffect(() => {
    const candidates = visibleFeed.slice(0, 12).filter((book) => !book.coverUrl && !resolvedFeedCovers[book.id] && !feedCoverRequests.current.has(book.id));
    for (const book of candidates) feedCoverRequests.current.add(book.id);
    void Promise.all(candidates.map(async (book) => {
      try {
        const metadata = await invoke<BookLookup | null>("lookup_book_metadata", { title: book.title, author: book.author });
        if (metadata?.cover_url) setResolvedFeedCovers((current) => ({ ...current, [book.id]: metadata.cover_url! }));
      } catch { /* Covers are optional; keep the native Auralis fallback. */ }
    }));
  }, [visibleFeed, resolvedFeedCovers]);


  const chooseImport = async () => {
    try {
      const selected = await openDialog({ multiple: true, filters: [{ name: "Books", extensions: ["epub", "pdf"] }] });
      if (!selected) return;
      const paths = Array.isArray(selected) ? selected : [selected];
      for (const path of paths) {
        const normalized = path.replace(/\\/g, "/");
        const folder = normalized.slice(0, normalized.lastIndexOf("/")) || "/";
        await invoke("allow_media_folder_access", { path: folder });
      }
      const added: ShelfBook[] = paths.filter((path) => /\.(epub|pdf)$/i.test(path)).map((path) => ({ id: path, title: filenameTitle(path), author: "Imported book", path, format: path.toLowerCase().endsWith(".epub") ? "epub" : "pdf", addedAt: Date.now() }));
      if (!added.length) return;
      setShelf((current) => {
        const merged = new Map<string, ShelfBook>();
        for (const item of [...current, ...added]) merged.set(item.path.toLowerCase(), item);
        return [...merged.values()];
      });
      setNotice(`${added.length} book${added.length === 1 ? "" : "s"} added to your shelf.`);
    } catch (error) { setNotice(typeof error === "string" ? error : "Couldn't import those books."); }
  };

  const findBookCover = async (book: ShelfBook) => {
    setCoverLookupPath(book.path); setNotice("");
    try {
      const metadata = await invoke<BookLookup | null>("lookup_book_metadata", { title: book.title, author: book.author });
      if (!metadata?.cover_url) { setNotice(`No matching public catalogue cover was found for “${book.title}”.`); return; }
      setShelf((current) => current.map((item) => item.path === book.path ? { ...item, coverUrl: metadata.cover_url || undefined, author: item.author === "Imported book" && metadata.author ? metadata.author : item.author, publishYear: metadata.year || item.publishYear } : item));
      setNotice(`Found cover art for “${book.title}” through Open Library.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Couldn't look up a matching cover right now.");
    } finally { setCoverLookupPath(null); }
  };

  const chooseDownloadFolder = async () => {
    try {
      const folder = await openDialog({ directory: true, multiple: false, title: "Choose where downloaded books should be saved" });
      if (typeof folder === "string") { setDownloadFolder(folder); setNotice("Book download folder updated."); }
    } catch { setNotice("Couldn't select a book download folder."); }
  };

  const downloadBook = async (book: SourceBook) => {
    if (!book.downloadUrl) { setNotice("This feed entry doesn't expose a direct EPUB download. Open its official edition page instead."); return; }
    setDownloading(book.id); setNotice("");
    try {
      let destination = downloadFolder;
      if (!destination) {
        const selected = await openDialog({ directory: true, multiple: false, title: "Choose a folder for downloaded books" });
        if (typeof selected !== "string") { setDownloading(null); return; }
        destination = selected; setDownloadFolder(selected);
      }
      const path = await invoke<string>("download_standard_ebook", { sourceUrl: book.downloadUrl, destinationDir: destination });
      const newBook: ShelfBook = { id: path, title: book.title, author: book.author, path, format: "epub", addedAt: Date.now(), source: "Standard Ebooks", coverUrl: book.coverUrl || undefined, publishYear: book.published ? new Date(book.published).getFullYear() : undefined };
      setShelf((current) => [...current.filter((item) => item.path.toLowerCase() !== path.toLowerCase()), newBook]);
      setTab("shelf"); setNotice(`Added “${book.title}” to your Auralis shelf.`);
    } catch (error) { setNotice(typeof error === "string" ? error : error instanceof Error ? error.message : "The book download failed."); }
    finally { setDownloading(null); }
  };

  const updateProgress = useCallback((path: string, value: number) => {
    setProgress((current) => { const next = { ...current, [path]: value }; try { localStorage.setItem(READER_PROGRESS_KEY, JSON.stringify(next)); } catch { /* Progress remains in memory for this session. */ } return next; });
  }, []);

  const removeBook = (book: ShelfBook) => {
    setShelf((current) => current.filter((item) => item.path !== book.path));
    setNotice("Removed from your shelf. The original file was not deleted.");
  };

  return <div className="books-view">
    <section className="books-hero">
      <div className="books-hero-copy"><p className="eyebrow">YOUR PERSONAL BOOKSHELF</p><h2>Your next chapter<br/><em>starts here.</em></h2><p>A clean, ad-free book library. Discover openly distributed editions, import EPUB or PDF files, and read in Auralis.</p><div className="books-hero-actions"><button className="button button-primary" onClick={() => { setTab("discover"); void loadFeed(); }}><Search size={16}/> Discover books <ArrowRight size={15}/></button><button className="button button-secondary" onClick={() => void chooseImport()}><Plus size={16}/> Import EPUB / PDF</button></div></div>
      <div className="books-hero-art"><div className="books-book-stack"><div className="books-cover cover-one"><span>OPEN<br/>BOOKS</span><i/></div><div className="books-cover cover-two"><span>YOUR<br/>LIBRARY</span><i/></div><div className="books-cover cover-three"><BookOpen size={34}/></div></div><div className="books-orbit orbit-one"/><div className="books-orbit orbit-two"/></div>
    </section>

    <div className="books-toolbar"><div className="books-tabs" role="tablist" aria-label="Books views"><button role="tab" aria-selected={tab === "shelf"} className={tab === "shelf" ? "selected" : ""} onClick={() => setTab("shelf")}><LibraryBig size={15}/> My shelf <span>{shelf.length}</span></button><button role="tab" aria-selected={tab === "discover"} className={tab === "discover" ? "selected" : ""} onClick={() => { setTab("discover"); void loadFeed(); }}><BookOpen size={15}/> Open books</button><button role="tab" aria-selected={tab === "catalog"} className={tab === "catalog" ? "selected" : ""} onClick={() => setTab("catalog")}><Search size={15}/> Book catalog</button></div><div className="books-toolbar-actions"><button className="button button-secondary button-compact" onClick={() => void openWeLibSearch()}><ExternalLink size={13}/> Find on WeLib</button><button className="button button-secondary button-compact" onClick={() => void openScribd()}><ExternalLink size={13}/> Scribd</button><button className="button button-secondary button-compact" onClick={() => void chooseDownloadFolder()}><FolderOpen size={14}/>{downloadFolder ? "Download folder" : "Set download folder"}</button></div></div>

    {notice && <div className="books-notice" role="status"><CheckCircle2 size={15}/><span>{notice}</span><button onClick={() => setNotice("")} aria-label="Dismiss notification"><X size={14}/></button></div>}

    {tab === "shelf" ? <>
      <div className="books-shelf-heading"><div><h3>Your library</h3><p>Books stay on your device. Removing a title here never deletes the original file.</p></div><button className="book-text-button" onClick={() => setTab("discover")}>Explore open books <ArrowRight size={14}/></button></div>
      {shelf.length === 0 ? <div className="books-empty"><div className="books-empty-icon"><LibraryBig size={24}/></div><h3>Your bookshelf is waiting</h3><p>Import an EPUB/PDF or discover a freely distributed edition to add your first book.</p><div className="books-empty-actions"><button className="button button-primary" onClick={() => void chooseImport()}><Plus size={15}/> Import a book</button><button className="button button-secondary" onClick={() => { setTab("discover"); void loadFeed(); }}><Search size={15}/> Browse open books</button></div></div> : <div className="books-grid">{shelf.map((book) => { const coverSrc = book.coverUrl || embeddedCovers[book.path] || ""; return <article className="books-card" key={book.path}><button className="books-cover-button" onClick={() => setReaderBook(book)} aria-label={`Read ${book.title}`}><div className={`books-shelf-cover ${book.format === "pdf" ? "pdf-cover" : "epub-cover"} ${coverSrc ? "has-real-cover" : ""}`}>{coverSrc ? <img className="books-local-cover-image" src={coverSrc} alt={`Cover art for ${book.title}`} loading="lazy" onError={() => setShelf((current) => current.map((item) => item.path === book.path ? { ...item, coverUrl: undefined } : item))}/> : book.format === "pdf" ? <PdfCoverThumbnail book={book}/> : <span className="books-cover-mark"><BookOpen size={31}/></span>}<div className="books-cover-text-overlay"><strong>{book.title}</strong><small>{book.author}</small></div><span className="books-format-pill">{book.format.toUpperCase()}</span></div><span className="books-read-overlay"><BookOpen size={15}/> Read now</span></button><div className="books-card-details"><div><strong title={book.title}>{book.title}</strong><span>{book.author}</span><small>{book.source || "On this device"}{book.publishYear ? ` · ${book.publishYear}` : ""}</small></div><div className="books-card-actions"><button className="book-icon-button" onClick={() => setReaderBook(book)} aria-label={`Read ${book.title}`} title="Read"><BookOpen size={16}/></button>{!coverSrc && <button className="book-icon-button" disabled={coverLookupPath === book.path} onClick={() => void findBookCover(book)} aria-label={`Find cover art for ${book.title}`} title="Find public catalogue cover">{coverLookupPath === book.path ? <LoaderCircle size={14} className="books-spin"/> : <ImageIcon size={15}/>}</button>}<button className="book-icon-button danger" onClick={() => removeBook(book)} aria-label={`Remove ${book.title} from shelf`} title="Remove from shelf"><Trash2 size={15}/></button></div>{(progress[book.path] ?? book.progress ?? 0) > 0 && <div className="books-progress"><i style={{ width: `${Math.round((progress[book.path] ?? book.progress ?? 0) * 100)}%` }}/></div>}</div></article>; })}</div>}
      <div className="books-local-note"><Bookmark size={15}/><span>Library data and reading progress are stored locally. Auralis never uploads your personal book files.</span></div>
    </> : tab === "catalog" ? <>
      <div className="books-discover-heading"><div><h3>Search the book catalog</h3><p>Real bibliographic records and cover art from Open Library. Reading, borrowing and download availability depend on each record and provider terms.</p></div></div>
      <form className="books-search" onSubmit={(event) => { event.preventDefault(); void searchOpenLibrary(); }}><Search size={16}/><input value={query} onChange={(event) => setQuery(event.currentTarget.value)} placeholder="Search by book title, author or ISBN…"/><button className="button button-primary button-compact" disabled={catalogBusy || !query.trim()}>{catalogBusy ? <LoaderCircle size={14} className="books-spin"/> : <Search size={14}/>} Search</button></form>
      {catalogError && <div className={`books-feed-error ${catalogResults.length ? "catalog-notice" : ""}`}><FileText size={18}/><div><strong>{catalogResults.length ? "Catalogue note" : "No results yet"}</strong><p>{catalogError}</p></div></div>}
      {catalogBusy && <div className="books-loading"><LoaderCircle size={22} className="books-spin"/><span>Searching the public catalogue…</span></div>}
      {!catalogBusy && catalogResults.length > 0 && <div className="books-grid discover-grid">{catalogResults.map((item) => <article className="books-card discover-card" key={item.key}>
        <button className="books-cover-button" onClick={() => void openUrl(item.page_url)} aria-label={`Open catalogue record for ${item.title}`}><div className={`books-shelf-cover source-cover ${item.cover_url ? "has-real-cover" : ""}`}>{item.cover_url ? <img className="books-source-cover-image" src={item.cover_url} loading="lazy" decoding="async" alt={`Cover of ${item.title}`} onError={(event) => { event.currentTarget.style.display = "none"; }}/> : <span className="books-cover-mark"><BookOpen size={31}/></span>}<div className="books-cover-text-overlay"><strong>{item.title}</strong><small>{item.author}</small></div><span className="books-format-pill">{item.access === "public" ? "PUBLIC ACCESS" : item.access === "borrowable" ? "BORROW" : item.full_text_available ? "FULL TEXT LISTED" : "CATALOG RECORD"}</span></div><span className="books-read-overlay"><ExternalLink size={15}/> View record</span></button>
        <div className="books-card-details"><div><strong title={item.title}>{item.title}</strong><span>{item.author}</span><small>{item.year ? `First published ${item.year}` : "Publication year unavailable"}</small></div><button className="button button-secondary button-compact books-download-button" onClick={() => void openUrl(item.page_url)}><ExternalLink size={13}/> {item.access === "borrowable" ? "Borrow options" : item.access === "public" ? "Read options" : "View access"}</button></div>
      </article>)}</div>}
      <div className="books-source-note"><ShieldCheckIcon/><span>Cover art and metadata come from Open Library. Auralis links to the source record and shows access labels returned by the catalogue; it only downloads files from sources that expose an approved direct download.</span></div>
    </> : <>
      <div className="books-discover-heading"><div><h3>Open book releases</h3><p>Public-domain and openly distributed releases from Standard Ebooks, with real cover matches from Open Library where available. Use “Find on WeLib” to search that provider separately.</p></div><button className="book-icon-button" onClick={() => void loadFeed(true)} disabled={feedBusy} aria-label="Refresh catalog" title="Refresh catalog"><ArrowDownToLine size={16} className={feedBusy ? "books-spin" : ""}/></button></div>
      <div className="books-search"><Search size={16}/><input value={query} onChange={(event) => setQuery(event.currentTarget.value)} placeholder="Search these book releases by title or author…" onKeyDown={(event) => { if (event.key === "Escape") setQuery(""); }}/>{query && <button className="book-icon-button" onClick={() => setQuery("")} aria-label="Clear search"><X size={14}/></button>}</div>
      {feedBusy ? <div className="books-loading"><LoaderCircle size={22} className="books-spin"/><span>Loading the public book feed…</span></div>
      : feedError ? <div className="books-feed-error"><FileText size={18}/><div><strong>Catalog unavailable</strong><p>{feedError}</p><button className="button button-secondary button-compact" onClick={() => void openUrl(FEED_URL)}>Open source feed <ExternalLink size={13}/></button></div></div>
      : visibleFeed.length === 0 ? <div className="books-empty compact"><h3>No matching releases</h3><p>Try a different title or author.</p></div>
      : <div className="books-grid discover-grid">{visibleFeed.map((book) => {
        const sourceCover = book.coverUrl || resolvedFeedCovers[book.id] || "";
        return <article className="books-card discover-card" key={book.id}>
          <button className="books-cover-button" onClick={() => void openUrl(book.pageUrl)} aria-label={`View ${book.title} source page`}>
            <div className={`books-shelf-cover source-cover ${sourceCover ? "has-real-cover" : ""}`}>
              {sourceCover ? <img className="books-source-cover-image" src={sourceCover} alt={`Cover art for ${book.title}`} loading="lazy" decoding="async" onError={() => setResolvedFeedCovers((current) => ({ ...current, [book.id]: "" }))}/> : <span className="books-cover-mark"><BookOpen size={31}/></span>}
              <div className="books-cover-text-overlay"><strong>{book.title}</strong><small>{book.author}</small></div>
              <span className="books-format-pill">OPEN EDITION</span>
            </div>
            <span className="books-read-overlay"><ExternalLink size={15}/> View edition</span>
          </button>
          <div className="books-card-details">
            <div><strong title={book.title}>{book.title}</strong><span>{book.author}</span><small>{book.published ? new Date(book.published).getFullYear() : "Public catalog"} · Standard Ebooks</small></div>
            {book.downloadUrl ? <button className="button button-primary button-compact books-download-button" disabled={downloading === book.id} onClick={() => void downloadBook(book)}>{downloading === book.id ? <LoaderCircle size={14} className="books-spin"/> : <Download size={14}/>} {downloading === book.id ? "Downloading…" : "Get EPUB"}</button> : <button className="button button-secondary button-compact books-download-button" onClick={() => void openUrl(book.pageUrl)}>Source page <ExternalLink size={13}/></button>}
          </div>
          <div className="discover-card-actions"><button className="book-text-button" onClick={() => void openWeLibSearch(book.title)}><ExternalLink size={12}/> Find on WeLib</button></div>
        </article>;
      })}</div>}
      <div className="books-source-note"><ShieldCheckIcon/><span>The in-app download catalogue contains openly distributed editions. WeLib and Scribd are opened through their official sites: use their own download controls only when the document owner/provider permits a download, then import the saved EPUB/PDF here. Auralis does not bypass sign-in, paywalls, DRM or document download restrictions.</span></div>
      <div className="books-provider-links"><button className="book-text-button" onClick={() => void openUrl("https://openlibrary.org/")}>Open Library metadata &amp; covers <ExternalLink size={13}/></button><button className="book-text-button" onClick={() => void openUrl("https://openstax.org/subjects")}>OpenStax open textbooks <ExternalLink size={13}/></button><button className="book-text-button" onClick={() => void chooseImport()}><Plus size={13}/> Import an authorised PDF / EPUB</button><span className="books-provider-hint">Scribd only exposes downloads when the document owner enables them. Auralis opens the official provider and reads files you import afterward.</span></div>
    </>}
    {readerBook && <BookReader key={readerBook.path} book={readerBook} onClose={() => setReaderBook(null)} onProgress={updateProgress}/>}
  </div>;
}

function ShieldCheckIcon() { return <CheckCircle2 size={15} aria-hidden="true" />; }
