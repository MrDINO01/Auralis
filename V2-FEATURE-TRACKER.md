# Auralis 2.0 — Master feature tracker

> **Development preview (Beta 6), NOT a finished 285-feature release.** This tracker includes the complete scope of the previous feature blueprint. Items classified as Implemented mean source-level support added or present in the baseline, **not** validated in a full Windows installer. Partial means limited support. Planned means not implemented or not verified.

## Cross-cutting feature suites

- **Auralis Spaces:** Photography, Entertainment, Listening, and custom workspaces (new preview implementation); Study and separated profile handling planned.
- **Auralis Studio:** Four accessible tool launchers reusing existing Photo, Video, Audio, and Books features (new preview navigation). Full non-destructive studio engines are planned.

## Individual feature statuses

### Auralis Home

- **001. Personalized welcome dashboard** — Implemented / baseline (verify)
- **002. Continue Watching videos** — Partial: local saved video resume cards in Nova Home (runtime verification pending)
- **003. Continue Listening to music** — Planned
- **004. Continue Reading books and PDFs** — Planned
- **005. Recently imported media** — Implemented / baseline (verify)
- **006. Recently opened files** — Implemented / baseline (verify)
- **007. Favorite photos videos albums and books** — Planned
- **008. Media statistics and library counters** — Implemented / baseline (verify)
- **009. Storage usage visualizations** — Implemented / baseline (verify)
- **010. Quick launch cards for studios** — Implemented / baseline (verify)
- **011. Universal media drag-and-drop import** — Planned
- **012. Customizable dashboard widgets** — Planned
- **013. Pinned albums folders and playlists** — Planned
- **014. Dynamic artwork backgrounds** — Planned
- **015. Private photo memories** — Partial: optional same-date photo memories by file modification time, not true EXIF capture date
- **016. Recent conversion and download history** — Partial: Media Studio saves up to 25 recent local export records; download history integration remains pending
- **017. Background task progress** — Planned
- **018. Quick access to unfinished exports** — Planned

### Liquid Glass 2.0

- **019. Unified Liquid Glass design language** — Planned
- **020. Responsive translucent sidebars** — Partial / verify
- **021. Floating glass player controls** — Planned
- **022. Animated navigation indicators** — Planned
- **023. Consistent rounded cards and spacing** — Planned
- **024. Adaptive color palettes from artwork** — Planned
- **025. Optional ambient background lighting** — Planned
- **026. Improved typography and icon sizing** — Partial / verify
- **027. Library-to-player transitions** — Planned
- **028. Thumbnail-to-fullscreen expansion** — Planned
- **029. Smooth context menus and dialogs** — Planned
- **030. Animated search and filter interactions** — Planned
- **031. Responsive button effects** — Planned
- **032. Refined progress indicators and loading states** — Planned
- **033. Drag-and-drop hover feedback** — Planned
- **034. Animated window and sidebar resizing** — Planned
- **035. Dark light and system themes** — Partial / verify
- **036. Custom accent colors** — Partial / verify
- **037. Compact standard and spacious layouts** — Implemented / baseline (verify)
- **038. Keyboard and mouse navigation** — Planned
- **039. Reduced-motion accessibility** — Implemented / baseline (verify)
- **040. Adjustable animation speed** — Implemented in source: configurable motion tempo, with reduced-motion and performance overrides

### Photos 2.0

- **041. Years months days events and folder timelines** — Planned
- **042. Virtualized photo grids** — Partial / verify
- **043. Adjustable thumbnail sizes** — Implemented / baseline (verify)
- **044. Smooth zoomable galleries** — Planned
- **045. Fullscreen immersive viewer** — Planned
- **046. Photo slideshow player** — Partial / verify
- **047. Slideshow durations and transitions** — Planned
- **048. Favorites ratings flags and color labels** — Partial: ratings, favorites, tags, flags (pick/reject) and five color labels in Library Workbench; camera metadata and related advanced photo tools remain pending
- **049. Photo albums and smart collections** — Implemented / baseline (verify)
- **050. Sort by capture date camera lens dimensions filename** — Partial: Workbench sorts name/date modified/size; EXIF capture date and camera/lens sorting not implemented
- **051. Batch selection and bulk actions** — Planned
- **052. Photo session and SD-card import** — Planned
- **053. Background thumbnail generation** — Partial / verify
- **054. Persistent thumbnail caching** — Partial / verify
- **055. ARW DNG CR2 CR3 NEF RAF support** — Partial / verify
- **056. Embedded RAW JPEG preview extraction** — Planned
- **057. Camera and lens EXIF metadata** — Partial / verify
- **058. ISO aperture shutter speed focal length metadata** — Planned
- **059. Image histogram** — Implemented in Photo Studio source: 32-bin RGB histogram calculated from a rendered preview (Windows QA pending)
- **060. Memory-aware high-resolution viewing** — Planned
- **061. JPEG PNG WebP HEIC TIFF format support** — Planned
- **062. Non-destructive exposure adjustments** — Planned
- **063. Brightness contrast saturation** — Implemented in Photo Studio source: live non-destructive canvas sliders (Windows QA pending)
- **064. Highlights shadows white balance** — Planned
- **065. Crop straighten flip rotate** — Partial: center crop, 90-degree rotate, horizontal/vertical flip implemented; free straightening not implemented
- **066. Before-and-after editing comparison** — Implemented in Photo Studio source: hold-to-view original (Windows QA pending)
- **067. Color presets** — Implemented in Photo Studio source: original/warm/cool/vivid/soft/monochrome presets (Windows QA pending)
- **068. Copy and paste photo adjustments** — Implemented in Photo Studio source: copy/paste adjustment recipe (Windows QA pending)
- **069. Batch export and conversion** — Partial: per-photo JPEG/PNG/WebP export with a capped 4096px renderer; batch export not implemented
- **070. Two-photo and four-photo comparison** — Implemented / baseline (verify)
- **071. Linked zoom in comparisons** — Planned
- **072. Exact duplicate detection** — Implemented / baseline (verify)
- **073. Optional visually similar photo detection** — Planned
- **074. Slideshow video export** — Planned

### Videos 2.0

- **075. Cinematic poster cards** — Planned
- **076. Multiple video library layouts** — Planned
- **077. Video thumbnail previews** — Partial / verify
- **078. Collections folders and playlists** — Planned
- **079. Continue Watching** — Partial / verify
- **080. Detailed video metadata** — Planned
- **081. Automatic orientation and aspect-ratio handling** — Planned
- **082. Background video indexing** — Partial / verify
- **083. Improved seeking and progress controls** — Partial / verify
- **084. Seek-bar hover thumbnail previews** — Planned
- **085. Frame-accurate seeking where supported** — Planned
- **086. Playback speed controls** — Partial / verify
- **087. Customizable player keyboard shortcuts** — Planned
- **088. Subtitle loading and selection** — Planned
- **089. Subtitle font size color and delay controls** — Planned
- **090. Audio-track selection where supported** — Planned
- **091. Picture-in-picture** — Partial / verify
- **092. Borderless fullscreen** — Planned
- **093. Video zoom pan rotate and fit** — Planned
- **094. Custom aspect-ratio controls** — Planned
- **095. Chapter navigation and bookmarks** — Planned
- **096. Remember playback position** — Partial / verify
- **097. Automatic next-video playback** — Planned
- **098. Screenshot capture** — Partial: FFmpeg-backed timestamped PNG frame export in Video Studio (Windows runtime QA pending)
- **099. Hardware-accelerated decoding where supported** — Planned
- **100. Playback diagnostics and dropped-frame statistics** — Planned
- **101. Auto-hiding playback controls** — Planned
- **102. Video trimming** — Partial: FFmpeg-backed MP4 trim operation with safe non-overwriting export (Windows runtime QA pending)
- **103. Video resizing and transcoding** — Partial: FFmpeg-backed resizing and MP4 conversion with output-width presets (Windows runtime QA pending)
- **104. Resolution and bitrate presets** — Partial: Video Studio supports 640/854/1280/1920/2560/3840-pixel width options; advanced bitrate presets still pending
- **105. Video-to-GIF conversion** — Partial: FFmpeg-backed short video-to-GIF export (maximum 30s; Windows runtime QA pending)
- **106. Extract audio from video** — Partial: FFmpeg-backed audio extraction from local video to MP3 (Windows runtime QA pending)
- **107. Video contact-sheet creation** — Partial: FFmpeg-backed 4×3 video contact sheet to PNG (Windows runtime QA pending)
- **108. Batch conversions** — Partial / verify
- **109. FFmpeg export presets** — Partial / verify

### Music 2.0

- **110. Artist pages** — Planned
- **111. Album pages** — Planned
- **112. Genre organization** — Planned
- **113. Embedded album artwork** — Planned
- **114. Music metadata extraction** — Partial / verify
- **115. Playlists and smart playlists** — Partial / verify
- **116. Favorites and recent songs** — Partial: Workbench favorites apply to audio files; a dedicated favorites/recent songs page not implemented
- **117. Search song artist album and genre** — Planned
- **118. Custom playlist covers** — Planned
- **119. Duplicate song detection** — Planned
- **120. Metadata editing** — Planned
- **121. Cinematic Now Playing** — Partial / verify
- **122. Persistent mini-player** — Planned
- **123. Advanced playback queue** — Partial / verify
- **124. Drag-to-reorder queue** — Planned
- **125. Gapless playback** — Planned
- **126. Optional crossfade** — Planned
- **127. Equalizer presets** — Planned
- **128. Volume normalization where supported** — Partial: FFmpeg loudness normalization on exported MP3 in Audio Studio, not realtime playback normalization
- **129. Shuffle and repeat** — Planned
- **130. Playback speed controls** — Partial / verify
- **131. Sleep timer** — Planned
- **132. Waveform and spectrum visualizers** — Partial: FFmpeg-backed waveform PNG export; realtime player spectrum visualizations remain pending
- **133. Optional Vinyl Mode** — Planned
- **134. Synchronized lyrics from supported sources** — Partial / verify
- **135. Local LRC lyrics import** — Implemented / baseline (verify)
- **136. Listening history and statistics** — Planned
- **137. Keyboard and media key controls** — Planned
- **138. Audio conversion and export** — Partial: Audio Studio adds MP3 trim and loudness normalized export, reuses FFmpeg media conversion (Windows runtime QA pending)

### Echo-inspired Music Extensions

- **139. Dedicated Music Extensions page** — Implemented / baseline (verify)
- **140. Extension installation and removal** — Planned
- **141. Enable and disable extensions** — Implemented / baseline (verify)
- **142. Extension permissions display** — Implemented / baseline (verify)
- **143. Extension version information** — Planned
- **144. Extension update checking** — Planned
- **145. Extension compatibility validation** — Planned
- **146. Constrained sandboxed extension execution** — Planned
- **147. Plugin error isolation** — Planned
- **148. Extension developer API** — Planned
- **149. Extension settings pages** — Planned
- **150. Local music provider** — Implemented / baseline (verify)
- **151. Authorized music provider integrations** — Planned
- **152. Unified search across providers** — Planned
- **153. Album and artist metadata providers** — Planned
- **154. Lyrics providers** — Implemented / baseline (verify)
- **155. Last.fm scrobbling** — Planned
- **156. Listening statistics extensions** — Implemented / baseline (verify)
- **157. Playlist import and export** — Planned
- **158. Optional recommendation providers** — Planned
- **159. Offline-capable provider support** — Planned
- **160. Provider account connection and disconnection** — Planned

### Books 2.0

- **161. PDF and EPUB library** — Partial / verify
- **162. Beautiful bookshelf views** — Planned
- **163. Book cover extraction and editing** — Planned
- **164. Reading progress** — Partial / verify
- **165. Continue Reading** — Partial / verify
- **166. Reading collections and categories** — Planned
- **167. Bookmarks and favorites** — Partial / verify
- **168. Full text document search** — Partial / verify
- **169. Reading time statistics** — Planned
- **170. Reading history and sessions** — Planned
- **171. Virtualized PDF scrolling** — Planned
- **172. Single-page and continuous reading** — Planned
- **173. Two-page viewing** — Planned
- **174. Page thumbnails** — Planned
- **175. Zoom and fit controls** — Planned
- **176. Search inside books** — Planned
- **177. Text highlighting** — Planned
- **178. Notes and annotations** — Planned
- **179. Bookmarks by page** — Planned
- **180. Exportable highlights** — Planned
- **181. Side-by-side notes** — Planned
- **182. Text-to-speech** — Planned
- **183. Optional local OCR** — Planned
- **184. EPUB font size and spacing** — Planned
- **185. Dark and sepia themes** — Planned
- **186. Merge and split PDFs** — Planned
- **187. Rotate and reorder PDF pages** — Planned
- **188. Extract selected pages** — Planned
- **189. Extract images from documents** — Planned
- **190. Export annotations** — Planned
- **191. Print and Save as PDF** — Partial / verify
- **192. Study flashcards from selected text** — Planned
- **193. References and citation formatting** — Planned
- **194. Import from authorized sources** — Planned

### Instant Library Engine

- **195. Persistent SQLite media database** — Planned
- **196. Cached file metadata** — Planned
- **197. Cached album artwork** — Planned
- **198. Cached photo and video thumbnails** — Planned
- **199. Background media scanning** — Planned
- **200. Prioritized thumbnail generation** — Partial: visible-first lazy loading and a bounded two-job FFmpeg queue
- **201. Virtualized library layouts** — Partial / baseline: photo, video and audio grids use view-window rendering; measure on real libraries
- **202. Cancellation of outdated tasks** — Planned
- **203. Filesystem change detection** — Planned
- **204. Indexed search** — Partial: client-side cached title/path search with type: and ext: query filters, not an SQLite index
- **205. Lazy image decoding** — Partial / baseline: loading=lazy on thumbnail components
- **206. Memory-aware caches** — Planned
- **207. Background FFprobe analysis** — Planned
- **208. Scheduling for low UI stutter** — Partial: scroll measurement via RAF, audio progress throttling, thumbnail queue limit
- **209. Incremental library updates** — Planned
- **210. Cache repair and regeneration** — Planned
- **211. Performance benchmarking** — Partial: 12,500-entry library-analysis unit benchmark; no device FPS measurements yet
- **212. Optional FPS monitor** — Partial / verify
- **213. Memory usage diagnostics** — Partial / verify
- **214. Crash recovery** — Planned
- **215. Startup optimization** — Planned

### Download Center

- **216. Unified download queue** — Planned
- **217. Download progress and status** — Planned
- **218. Pause and cancel when supported** — Planned
- **219. Automatic filename organization** — Planned
- **220. Video and audio format selection for permitted downloads** — Planned
- **221. Download history** — Planned
- **222. Metadata and artwork saving** — Planned
- **223. Batch downloads from supported sources** — Planned
- **224. Download destination presets** — Planned
- **225. Duplicate download detection** — Planned
- **226. Error recovery and retry** — Planned
- **227. Post-download library import** — Planned
- **228. FFmpeg conversion after download** — Planned
- **229. Provider compatibility information** — Planned

### Smart Search and Organization

- **230. Universal Ctrl+K command center** — Partial / verify
- **231. Search all media libraries** — Partial: cross-media Workbench with text, kind, size, date, extension, notes, ratings, favorites and saved searches; not indexed document contents
- **232. Search indexed file metadata** — Partial: cached name/path/extension query and advanced `ext:`/`type:` filters; not full metadata search
- **233. Search indexed PDF text** — Planned
- **234. Global favorites** — Partial: file-level favorites stored locally via the Workbench; not yet unified with all existing player favorites
- **235. User-defined tags** — Implemented / baseline (verify)
- **236. Smart collections** — Implemented / baseline (verify)
- **237. Camera date folder artist format filters** — Partial: advanced smart collection filters (extension, month modified, size, tags, rating); camera/artist not complete
- **238. Duplicate file reports** — Partial: Workbench duplicate candidate finder using matching size and normalized filename; hash verification not implemented
- **239. Storage analyzer** — Implemented / baseline (verify)
- **240. Missing-file detection** — Planned
- **241. Relink moved files** — Planned
- **242. Bulk rename tools** — Planned
- **243. Cross-library collections** — Partial: existing smart/manual Nova collections across all indexed media types

### Windows and Android

- **244. Android companion application** — Planned
- **245. Local Wi-Fi file transfer** — Planned
- **246. QR-code device pairing** — Planned
- **247. Remote music controls** — Planned
- **248. Optional favorites and playlists sync** — Planned
- **249. Resume media across paired devices** — Planned
- **250. User-selected folder sharing** — Planned
- **251. Local network streaming** — Planned
- **252. Connection management dashboard** — Planned
- **253. Secure device authentication** — Planned
- **254. Encrypted transfers** — Planned
- **255. Casting to supported displays** — Planned

### Security Privacy and Reliability

- **256. Offline-first libraries** — Planned
- **257. No required account for local playback** — Planned
- **258. User-controlled data collection** — Planned
- **259. Confirmation before destructive file changes** — Planned
- **260. Local database backup and restore** — Partial / verify
- **261. Non-destructive photo editing** — Planned
- **262. Optional encrypted vault** — Planned
- **263. Clear extension permissions** — Planned
- **264. Secure provider credential handling** — Planned
- **265. Safe updates** — Planned
- **266. Signed installers and update packages** — Planned
- **267. Interrupted import and export recovery** — Planned
- **268. Consent-based crash reporting** — Planned
- **269. Third-party license documentation** — Planned
- **270. Automated build and regression testing** — Planned

### Signature Features

- **271. Auralis Drop universal importer** — Planned
- **272. Private Auralis Memories** — Planned
- **273. Auralis Focus reading and listening mode** — Planned
- **274. Auralis Inspector technical panel** — Planned
- **275. Auralis Tasks background operations** — Planned
- **276. Auralis Repair tools** — Planned
- **277. Auralis Backup** — Planned
- **278. Auralis Share portable collections** — Planned
- **279. Auralis Extensions** — Planned
- **280. Optional local AI search** — Planned
- **281. User-selectable recommendations** — Planned
- **282. Portable settings export** — Implemented / baseline (verify)
- **283. Custom keyboard shortcuts** — Planned
- **284. Media conversion presets** — Planned
- **285. Guided first-run setup** — Planned

**Total distinct enumerated capabilities in this normalized tracker: 285.** The earlier brainstorm used 285 ordinal numbers including overlapping Studio/Spaces concepts; those additional cross-cutting concepts are described above. No claim is made that 285 features are complete.

## UI rules for an uncluttered v2.0

- Four primary Nova tabs: Home, Spaces, Collections, Studio. Put Extensions and Data & backup in More.
- Do not add an always-visible action if it is irrelevant to the current page.
- Keep advanced controls inside context panels/dialogs, not next to every thumbnail.
- Limit initial dashboard content to six most recent indexed items.
- Preserve original Auralis icon files, media files, and stable v1.5.4 installer.
- Keep animations subtle, use reduced-motion mode, and test performance with large libraries.

## Release gate

Do not publish as a stable 2.0 until all intended release features are implemented, compiled, tested, and documented. Android, arbitrary Echo extension execution, signed auto-updates, encryption vault, AI search, and network sync are **not** delivered by this preview.