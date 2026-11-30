//! Native Windows splash screen that appears IMMEDIATELY at process startup,
//! before eframe/egui initializes. Runs the Auralis animation on a pure black
//! background using GDI for maximum compatibility.

#[cfg(windows)]
mod windows_splash {
    use std::sync::{Arc, Mutex, OnceLock};
    use std::thread;
    use std::time::Instant;

    use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, RECT, SIZE, WPARAM, COLORREF};
    use windows::Win32::Graphics::Gdi::{
        BitBlt, CreateCompatibleDC, CreateDIBSection, DeleteDC, DeleteObject, FillRect,
        SelectObject, SetBkMode, SetTextColor, SetTextAlign, TextOutW, SRCCOPY, BLACK_BRUSH,
        BITMAPINFO, BITMAPINFOHEADER, BI_RGB, HDC, HBITMAP,
        CreateFontW, FW_BOLD, DEFAULT_CHARSET, OUT_DEFAULT_PRECIS, CLIP_DEFAULT_PRECIS,
        DEFAULT_QUALITY, TA_CENTER, TA_BASELINE, TRANSPARENT,
        InvalidateRect, PAINTSTRUCT, BeginPaint, EndPaint, GetStockObject, HBRUSH,
        MoveToEx, LineTo,
    };
    use windows::Win32::System::Com::{CoInitializeEx, CoUninitialize, COINIT_APARTMENTTHREADED};
    use windows::Win32::System::LibraryLoader::GetModuleHandleW;
    use windows::Win32::UI::WindowsAndMessaging::{
        CreateWindowExW, DefWindowProcW, DestroyWindow, DispatchMessageW, GetClientRect,
        GetMessageW, GetSystemMetrics, PostMessageW, RegisterClassExW,
        SetTimer, ShowWindow, TranslateMessage, HMENU, MSG,
        SM_CXSCREEN, SM_CYSCREEN, SW_SHOW, WM_CLOSE, WM_DESTROY, WM_QUIT,
        WM_TIMER, WNDCLASSEXW, WS_EX_LAYERED, WS_EX_TOPMOST, WS_EX_NOACTIVATE, WS_POPUP,
        WS_VISIBLE, LWA_ALPHA, SetLayeredWindowAttributes, HICON,
        LoadCursorW, IDC_ARROW,
        KillTimer,
        WNDCLASS_STYLES, WINDOW_EX_STYLE, WINDOW_STYLE,
    };
    use windows::core::{PCWSTR, HSTRING};

    // Splash window class name
    const SPLASH_CLASS: &str = "AuralisSplashClass";

    // Animation timing (in seconds)
    const IMMEDIATE_MS: f32 = 0.05;
    const ICON_POP_MS: f32 = 0.50;
    const WORD_START_MS: f32 = 0.35;
    const WORD_END_MS: f32 = 0.90;
    const FADE_OUT_MS: f32 = 0.30;
    const HOLD_MS: f32 = 0.60;

    // Global state - use isize for HWND to make it Send/Sync
    static SPLASH_STATE: OnceLock<Arc<Mutex<SplashState>>> = OnceLock::new();

    struct SplashState {
        hwnd: Option<isize>,
        ready: bool,
        should_close: bool,
    }

    impl SplashState {
        fn new() -> Self {
            Self { hwnd: None, ready: false, should_close: false }
        }
    }

    unsafe fn init_com() -> windows::core::Result<()> {
        CoInitializeEx(None, COINIT_APARTMENTTHREADED).ok()
    }

    fn splash_state() -> Arc<Mutex<SplashState>> {
        SPLASH_STATE.get_or_init(|| Arc::new(Mutex::new(SplashState::new()))).clone()
    }

    /// Set main window ready flag
    pub fn set_main_window_ready() {
        if let Ok(mut state) = splash_state().lock() {
            state.ready = true;
        }
    }

    /// Signal splash to close
    pub fn close_splash() {
        if let Ok(mut state) = splash_state().lock() {
            state.should_close = true;
            if let Some(hwnd_val) = state.hwnd {
                let hwnd = HWND(hwnd_val as *mut std::ffi::c_void);
                unsafe { let _ = PostMessageW(Some(hwnd), WM_CLOSE, WPARAM(0), LPARAM(0)); }
            }
        }
    }

    // Embedded Auralis icon PNG bytes (from appicon::PNG)
    const ICON_PNG: &[u8] = include_bytes!("../assets/icon/icon.png");

    // Decoded icon bitmap
    struct IconBitmap {
        width: i32,
        height: i32,
        hbitmap: HBITMAP,
        hdc: HDC,
    }

    impl IconBitmap {
        unsafe fn from_png_bytes(png_bytes: &[u8], dpi_scale: f32) -> Option<Self> {
            let img = image::load_from_memory(png_bytes).ok()?.into_rgba8();
            let scale = dpi_scale / 96.0;
            let target = (img.width() as f32 * scale) as u32;
            let target = target.clamp(96, 512);
            let img = if img.width() != target || img.height() != target {
                image::imageops::resize(&img, target, target, image::imageops::FilterType::Lanczos3)
            } else { img };

            let width = img.width() as i32;
            let height = img.height() as i32;
            let stride = (width * 4 + 3) & !3;

            let hdc = CreateCompatibleDC(None);
            if hdc.0.is_null() { return None; }

            let mut bmi = BITMAPINFO {
                bmiHeader: BITMAPINFOHEADER {
                    biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                    biWidth: width,
                    biHeight: -height, // top-down DIB
                    biPlanes: 1,
                    biBitCount: 32,
                    biCompression: BI_RGB.0 as u32,
                    biSizeImage: 0,
                    biXPelsPerMeter: 0,
                    biYPelsPerMeter: 0,
                    biClrUsed: 0,
                    biClrImportant: 0,
                },
                bmiColors: [windows::Win32::Graphics::Gdi::RGBQUAD::default()],
            };

            let mut bits: *mut std::ffi::c_void = std::ptr::null_mut();
            let hbitmap = CreateDIBSection(
                None,
                &mut bmi,
                windows::Win32::Graphics::Gdi::DIB_RGB_COLORS,
                &mut bits,
                None,
                0,
            ).ok()?;

            if bits.is_null() { return None; }

            let pixels = img.as_raw();
            let dst = std::slice::from_raw_parts_mut(bits as *mut u8, stride as usize * height as usize);
            for y in 0..height {
                for x in 0..width {
                    let src_idx = ((y as usize) * width as usize + x as usize) * 4;
                    let dst_idx = ((y as usize) * stride as usize + x as usize) * 4;
                    dst[dst_idx] = pixels[src_idx + 2];
                    dst[dst_idx + 1] = pixels[src_idx + 1];
                    dst[dst_idx + 2] = pixels[src_idx + 0];
                    dst[dst_idx + 3] = pixels[src_idx + 3];
                }
            }

            SelectObject(hdc, hbitmap.into());
            Some(Self { width, height, hbitmap, hdc })
        }
    }

    impl Drop for IconBitmap {
        fn drop(&mut self) {
            unsafe {
                let _ = DeleteDC(self.hdc);
                let _ = DeleteObject(self.hbitmap.into());
            }
        }
    }

    struct SplashWindow {
        hwnd: HWND,
        icon: Option<IconBitmap>,
        started: Instant,
        client_size: SIZE,
        dpi_scale: f32,
    }

    impl SplashWindow {
        unsafe fn new(hwnd: HWND) -> windows::core::Result<Self> {
            let dpi_scale = 96.0; // Simplified - could use GetDpiForWindow if needed

            let mut client_rect = RECT::default();
            GetClientRect(hwnd, &mut client_rect);
            let size = SIZE {
                cx: client_rect.right - client_rect.left,
                cy: client_rect.bottom - client_rect.top,
            };

            let icon = IconBitmap::from_png_bytes(ICON_PNG, dpi_scale);

            Ok(Self { hwnd, icon, started: Instant::now(), client_size: size, dpi_scale })
        }

        unsafe fn render(&mut self) -> windows::core::Result<bool> {
            let elapsed = self.started.elapsed().as_secs_f32();
            let state = splash_state();
            let ready = state.lock().map(|s| s.ready).unwrap_or(false);
            let should_close = state.lock().map(|s| s.should_close).unwrap_or(false);

            if should_close { return Ok(false); }

            let icon_progress = self.icon_progress(elapsed);
            let splash_alpha = if ready {
                let hold = (HOLD_MS - elapsed).max(0.0);
                let out_elapsed = elapsed - hold;
                let out = (out_elapsed / FADE_OUT_MS).clamp(0.0, 1.0);
                let fade_in = self.ease_out((elapsed / ICON_POP_MS).clamp(0.0, 1.0));
                fade_in * (1.0 - self.ease_out(out))
            } else {
                self.ease_out((elapsed / ICON_POP_MS).clamp(0.0, 1.0))
            };

            // When ready and fully faded out, signal done so the message loop exits.
            if ready && splash_alpha <= 0.001 { return Ok(false); }
            if splash_alpha <= 0.001 { return Ok(true); }

            let mut ps: PAINTSTRUCT = std::mem::zeroed();
            let hdc = BeginPaint(self.hwnd, &mut ps);

            let cx = self.client_size.cx as f32;
            let cy = self.client_size.cy as f32;
            let center_x = cx / 2.0;
            let center_y = cy / 2.0;

            // Pure black background
            let black_brush = HBRUSH(GetStockObject(BLACK_BRUSH).0);
            FillRect(hdc, &ps.rcPaint, black_brush);

            // Draw icon with spring pop
            if let Some(ref icon) = self.icon {
                let icon_base_size = 120.0 * (self.dpi_scale / 96.0);
                let animated_size = icon_base_size * (0.75 + 0.25 * icon_progress);
                let left = (center_x - animated_size / 2.0) as i32;
                let top = (center_y - 40.0 * (self.dpi_scale / 96.0) - animated_size / 2.0) as i32;

                let mem_dc = CreateCompatibleDC(Some(hdc));
                if !mem_dc.0.is_null() {
                    SelectObject(mem_dc, icon.hbitmap.into());
                    BitBlt(
                        hdc, left, top,
                        animated_size as i32, animated_size as i32,
                        Some(mem_dc), 0, 0, SRCCOPY,
                    ).ok();
                    DeleteDC(mem_dc);
                }
            }

            // AURALIS wordmark - letter by letter, staggered spring
            let word = "AURALIS";
            let word_size = 36.0 * (self.dpi_scale / 96.0);
            let word_y = center_y + 40.0 * (self.dpi_scale / 96.0);
            let letter_spacing = word_size * 0.62;
            let total_width = letter_spacing * word.len() as f32;
            let start_x = center_x - total_width / 2.0;

            SetTextColor(hdc, COLORREF(0x00FFFFFF));
            SetBkMode(hdc, TRANSPARENT);
            SetTextAlign(hdc, TA_CENTER | TA_BASELINE);

            let hfont = CreateFontW(
                -word_size as i32, 0, 0, 0,
                FW_BOLD.0 as i32, 0, 0, 0,
                DEFAULT_CHARSET,
                OUT_DEFAULT_PRECIS, CLIP_DEFAULT_PRECIS,
                DEFAULT_QUALITY,
                0u32, // DEFAULT_PITCH (fdwPitchAndFamily)
                PCWSTR::null(),
            );
            let _old_font = SelectObject(hdc, hfont.into());

            for (i, ch) in word.chars().enumerate() {
                let progress = self.letter_progress(elapsed, i);
                if progress <= 0.0 { continue; }

                let spring = if progress < 0.8 {
                    self.ease_out(progress / 0.8)
                } else {
                    1.0 + 0.04 * (1.0 - (progress - 0.8) / 0.2).powi(2) * ((progress - 0.8) / 0.2).cos() * 5.0
                };
                let letter_scale = 0.85 + 0.15 * spring;
                let letter_x = start_x + i as f32 * letter_spacing + word_size * 0.31 * (1.0 - letter_scale);
                let letter_y = word_y - 8.0 * (self.dpi_scale / 96.0) * (1.0 - spring);

                let ch_str: Vec<u16> = ch.to_string().encode_utf16().collect();
                TextOutW(hdc, letter_x as i32, letter_y as i32, &ch_str).ok();
            }

            SelectObject(hdc, _old_font);
            let _ = DeleteObject(hfont.into());

            // Subtle spinner while loading
            if !ready && elapsed > WORD_END_MS {
                let spinner_cx = center_x;
                let spinner_cy = word_y + 50.0 * (self.dpi_scale / 96.0);
                let spinner_radius = 12.0 * (self.dpi_scale / 96.0);
                let rotation = elapsed * 3.0;
                let num_segments = 8;

                for i in 0..num_segments {
                    let angle = rotation + i as f32 * 2.0 * std::f32::consts::PI / num_segments as f32;
                    let next_angle = rotation + (i + 1) as f32 * 2.0 * std::f32::consts::PI / num_segments as f32;
                    let alpha = (0.3 + 0.7 * (i as f32 / num_segments as f32)) * splash_alpha;
                    let color = COLORREF(
                        ((82.0 * alpha) as u8) as u32
                        | ((158.0 * alpha) as u32) << 8
                        | ((255.0 * alpha) as u32) << 16,
                    );
                    SetTextColor(hdc, color);

                    let x1 = spinner_cx + spinner_radius * angle.cos();
                    let y1 = spinner_cy + spinner_radius * angle.sin();
                    let x2 = spinner_cx + spinner_radius * next_angle.cos();
                    let y2 = spinner_cy + spinner_radius * next_angle.sin();

                    MoveToEx(hdc, x1 as i32, y1 as i32, None).ok();
                    LineTo(hdc, x2 as i32, y2 as i32).ok();
                }
            }

            EndPaint(self.hwnd, &mut ps);
            Ok(true)
        }

        fn ease_out(&self, t: f32) -> f32 { 1.0 - (1.0 - t).powi(3) }

        fn icon_progress(&self, elapsed: f32) -> f32 {
            if elapsed < IMMEDIATE_MS { return 0.0; }
            let t = ((elapsed - IMMEDIATE_MS) / (ICON_POP_MS - IMMEDIATE_MS)).clamp(0.0, 1.0);
            if t < 0.7 { self.ease_out(t / 0.7) }
            else {
                let progress = (t - 0.7) / 0.3;
                1.0 + 0.06 * (1.0 - progress).powi(2) * progress.cos() * 6.0
            }.clamp(0.0, 1.0)
        }

        fn letter_progress(&self, elapsed: f32, index: usize) -> f32 {
            if elapsed < WORD_START_MS { return 0.0; }
            let letter_delay = 0.045 * index as f32;
            let letter_dur = 0.22;
            let t = ((elapsed - WORD_START_MS - letter_delay) / letter_dur).clamp(0.0, 1.0);
            self.ease_out(t)
        }
    }

    unsafe extern "system" fn splash_wnd_proc(
        hwnd: HWND, msg: u32, wparam: WPARAM, lparam: LPARAM,
    ) -> LRESULT {
        match msg {
            WM_TIMER => {
                InvalidateRect(Some(hwnd), None, false);
                LRESULT(0)
            }
            WM_CLOSE => {
                PostMessageW(Some(hwnd), WM_QUIT, WPARAM(0), LPARAM(0));
                LRESULT(0)
            }
            WM_DESTROY => {
                PostMessageW(Some(hwnd), WM_QUIT, WPARAM(0), LPARAM(0));
                LRESULT(0)
            }
            _ => DefWindowProcW(hwnd, msg, wparam, lparam),
        }
    }

    pub fn run_splash() -> thread::JoinHandle<()> {
        thread::Builder::new()
            .name("auralis-splash".into())
            .spawn(|| {
                unsafe {
                    let _ = init_com();

                    let class_name = HSTRING::from(SPLASH_CLASS);
                    let wc = WNDCLASSEXW {
                        cbSize: std::mem::size_of::<WNDCLASSEXW>() as u32,
                        style: WNDCLASS_STYLES(0),
                        lpfnWndProc: Some(splash_wnd_proc),
                        cbClsExtra: 0,
                        cbWndExtra: 0,
                        hInstance: GetModuleHandleW(None).unwrap().into(),
                        hIcon: HICON::default(),
                        hCursor: LoadCursorW(None, IDC_ARROW).unwrap(),
                        hbrBackground: HBRUSH(GetStockObject(BLACK_BRUSH).0),
                        lpszMenuName: PCWSTR::null(),
                        lpszClassName: PCWSTR::from_raw(class_name.as_ptr()),
                        hIconSm: HICON::default(),
                    };
                    RegisterClassExW(&wc);

                    let screen_w = GetSystemMetrics(SM_CXSCREEN);
                    let screen_h = GetSystemMetrics(SM_CYSCREEN);
                    let splash_w = 400;
                    let splash_h = 300;
                    let x = (screen_w - splash_w) / 2;
                    let y = (screen_h - splash_h) / 2;

                    let title = HSTRING::from("Auralis");
                    let hwnd = CreateWindowExW(
                        WINDOW_EX_STYLE(WS_EX_LAYERED.0 | WS_EX_TOPMOST.0 | WS_EX_NOACTIVATE.0),
                        PCWSTR::from_raw(class_name.as_ptr()),
                        PCWSTR::from_raw(title.as_ptr()),
                        WINDOW_STYLE(WS_POPUP.0 | WS_VISIBLE.0),
                        x, y, splash_w, splash_h,
                        None,
                        Some(HMENU(std::ptr::null_mut())),
                        Some(wc.hInstance),
                        None,
                    ).expect("Failed to create splash window");

                    SetLayeredWindowAttributes(hwnd, COLORREF(0), 255, LWA_ALPHA);

                    if let Ok(mut state) = splash_state().lock() {
                        state.hwnd = Some(hwnd.0 as isize);
                    }

                    let mut splash_window = match SplashWindow::new(hwnd) {
                        Ok(sw) => sw,
                        Err(e) => { log::error!("Failed to create splash renderer: {:?}", e); return; }
                    };

                    SetTimer(Some(hwnd), 1, 16, None);
                    ShowWindow(hwnd, SW_SHOW);

                    let mut msg = MSG::default();
                    loop {
                        let result = GetMessageW(&mut msg, None, 0, 0);
                        if result.0 == 0 || result.0 == -1 { break; }

                        let should_close = splash_state().lock().map(|s| s.should_close).unwrap_or(false);
                        if should_close { break; }

                        if splash_window.render() != Ok(true) { break; }

                        TranslateMessage(&msg);
                        DispatchMessageW(&msg);
                    }

                    let _ = KillTimer(Some(hwnd), 1);
                    DestroyWindow(hwnd);
                    CoUninitialize();
                }
            })
            .expect("Failed to spawn splash thread")
    }
}

#[cfg(not(windows))]
mod windows_splash {
    pub fn run_splash() -> std::thread::JoinHandle<()> { std::thread::spawn(|| {}) }
    pub fn set_main_window_ready() {}
    pub fn close_splash() {}
}

pub use windows_splash::*;