//! The startup splash: the window's first frames, while the backend comes up on a
//! worker. It stays inside the app's own window and hands over to the real UI with a
//! short crossfade, so a slow disk or a cold network never shows an empty window.
//!
//! Animation choreography (≈750–900 ms under normal conditions):
//! • 0–100 ms  – immediate visual response, icon appears
//! • 100–450 ms – icon pop (spring scale + opacity)
//! • 350–800 ms – sequential AURALIS letter reveal (staggered spring)
//! • ≥ ready    – crossfade to the fully prepared app
//!
//! The animation never blocks initialization; the backend loads concurrently on a worker.
//! If the app is ready early, the remaining animation plays out naturally.
//! If initialization takes longer, the animation finishes and a subtle spinner shows
//! only while genuine work remains.

use std::collections::HashMap;
use std::sync::mpsc::{Receiver, TryRecvError};
use std::sync::Arc;
use std::time::{Duration, Instant};

use egui::{
    Align2, Color32, Direction, Layout, Rect, RichText, Sense, Stroke, StrokeKind,
    TextureHandle, Ui, UiBuilder, Vec2, pos2, vec2,
};

use super::{App, Channels};
use crate::audio::AudioHandle;
use crate::backend::{Backend, Resp};
use crate::media::Media;
use crate::shader::Background;
use crate::theme;

/// 0–100 ms: immediate response window
const IMMEDIATE_MS: f32 = 0.10;
/// 100–450 ms: icon spring pop
const ICON_POP_MS: f32 = 0.45;
/// 350–800 ms: letter-by-letter reveal (staggered)
const WORD_START_MS: f32 = 0.35;
const WORD_END_MS: f32 = 0.80;
/// Crossfade duration once the app is ready
const FADE_OUT_MS: f32 = 0.28;
/// Minimum total time so a fast start still reads as one coherent motion
const HOLD_MS: f32 = 0.55;

pub struct Boot {
    rx: Receiver<Result<Backend, String>>,
    app: Option<App>,
    /// The settings eframe loaded, read once: the worker can't borrow its storage.
    settings: HashMap<String, String>,
    ch: Option<Channels>,
    audio: Option<AudioHandle>,
    media: Option<Media>,
    bg: Option<Background>,
    no_tray: bool,
    icon: Option<TextureHandle>,
    error: Option<String>,
    started: Instant,
    ready_at: Option<Instant>,
}

impl Boot {
    pub fn new(
        ctx: &egui::Context,
        data_dir: std::path::PathBuf,
        settings: HashMap<String, String>,
        resp_tx: crossbeam_channel::Sender<Resp>,
        ch: Channels,
        audio: AudioHandle,
        media: Option<Media>,
        bg: Option<Background>,
        no_tray: bool,
        wake: Arc<dyn Fn() + Send + Sync>,
    ) -> Self {
        let (tx, rx) = std::sync::mpsc::channel();
        let worker_audio = audio.clone();
        let _ = std::thread::Builder::new().name("startup".into()).spawn(move || {
            let backend = Backend::new(data_dir, resp_tx, worker_audio, wake).map_err(|e| format!("{e:#}"));
            let _ = tx.send(backend);
        });
        Self {
            rx,
            app: None,
            settings,
            ch: Some(ch),
            audio: Some(audio),
            media,
            bg,
            no_tray,
            icon: icon_texture(ctx),
            error: None,
            started: Instant::now(),
            ready_at: None,
        }
    }

    /// The backend is in: build the app, add its image loader and start the fade.
    fn finish(&mut self, ctx: &egui::Context, backend: Backend) {
        ctx.add_bytes_loader(Arc::new(crate::images::HttpImages::new(backend.clone())));
        let app = App::new(
            backend,
            self.audio.take().expect("the splash keeps the audio handle"),
            self.ch.take().expect("the splash keeps the channels"),
            self.media.take(),
            self.bg.take(),
            self.no_tray,
            &self.settings,
        );
        self.app = Some(app);
        self.ready_at = Some(Instant::now());
        ctx.request_repaint();
    }

    /// Current global alpha for the splash overlay (0 = gone, 1 = fully up).
    /// This drives the crossfade to the main app, not a fake progress value.
    fn splash_alpha(&self) -> f32 {
        let now = Instant::now();
        let elapsed = now.duration_since(self.started).as_secs_f32();

        // Fade-in phase (icon pop + word reveal)
        let fade_in = theme::ease_out((elapsed / ICON_POP_MS).clamp(0.0, 1.0));

        let Some(ready) = self.ready_at else {
            return fade_in;
        };

        // Hold briefly so the animation reads as a complete motion
        let hold = (HOLD_MS - elapsed).max(0.0);
        let out_elapsed = now.duration_since(ready).as_secs_f32() - hold;
        let out = (out_elapsed / FADE_OUT_MS).clamp(0.0, 1.0);

        fade_in * (1.0 - theme::ease_out(out))
    }

    /// Per-letter progress for the AURALIS wordmark (0..1 each).
    /// Staggered: each letter starts 45 ms after the previous, spring-eased over 220 ms.
    fn letter_progress(&self, index: usize) -> f32 {
        let elapsed = self.started.elapsed().as_secs_f32();
        if elapsed < WORD_START_MS {
            return 0.0;
        }
        let letter_delay = 0.045 * index as f32;
        let letter_dur = 0.22;
        let t = ((elapsed - WORD_START_MS - letter_delay) / letter_dur).clamp(0.0, 1.0);
        theme::ease_out(t)
    }

    /// Icon pop progress (0..1): spring scale + opacity over ~350 ms.
    fn icon_progress(&self) -> f32 {
        let elapsed = self.started.elapsed().as_secs_f32();
        if elapsed < IMMEDIATE_MS {
            return 0.0;
        }
        let t = ((elapsed - IMMEDIATE_MS) / (ICON_POP_MS - IMMEDIATE_MS)).clamp(0.0, 1.0);
        // Spring-like ease: overshoot slightly then settle
        let eased = if t < 0.7 {
            theme::ease_out(t / 0.7)
        } else {
            1.0 + 0.06 * (1.0 - (t - 0.7) / 0.3).powi(2) * ((t - 0.7) / 0.3).cos() * 6.0
        };
        eased.clamp(0.0, 1.0)
    }
}

impl eframe::App for Boot {
    fn clear_color(&self, visuals: &egui::Visuals) -> [f32; 4] {
        match &self.app {
            Some(app) => app.clear_color(visuals),
            // Before the app paints, the window is this deep blue rather than black.
            None => Color32::from_rgb(4, 13, 29).to_normalized_gamma_f32(),
        }
    }

    fn auto_save_interval(&self) -> Duration {
        self.app.as_ref().map_or(Duration::from_secs(30), |app| app.auto_save_interval())
    }

    fn logic(&mut self, ctx: &egui::Context, frame: &mut eframe::Frame) {
        if self.app.is_none() && self.error.is_none() {
            match self.rx.try_recv() {
                Ok(Ok(backend)) => self.finish(ctx, backend),
                Ok(Err(e)) => {
                    log::error!("startup: {e}");
                    self.error = Some(e);
                }
                Err(TryRecvError::Empty) => {}
                Err(TryRecvError::Disconnected) => {
                    let e = "The startup worker stopped before it was ready.".to_owned();
                    log::error!("startup: {e}");
                    self.error = Some(e);
                }
            }
        }
        if let Some(app) = &mut self.app {
            app.logic(ctx, frame);
        }
        let fading_in = self.started.elapsed().as_secs_f32() < ICON_POP_MS;
        let animating = if self.error.is_some() { fading_in } else { self.splash_alpha() > 0.0 };
        if self.app.is_none() && self.error.is_none() || animating {
            ctx.request_repaint_after(Duration::from_millis(16));
        }
    }

    fn ui(&mut self, ui: &mut Ui, frame: &mut eframe::Frame) {
        if let Some(app) = &mut self.app {
            app.ui(ui, frame);
        }
        let alpha = self.splash_alpha();
        if alpha > 0.001 {
            let ctx = ui.ctx().clone();
            let screen = ctx.content_rect();
            egui::Area::new(egui::Id::unique("startup-splash")).order(egui::Order::Foreground).fixed_pos(screen.min).show(&ctx, |ui| {
                ui.set_min_size(screen.size());
                // The splash is not a dialog, but nothing under it should take a click
                // while the app is still arriving.
                let _ = ui.allocate_exact_size(screen.size(), Sense::click_and_drag());
                splash(ui, alpha, self.icon.as_ref(), self.error.as_deref(), self);
            });
        }
    }

    fn save(&mut self, storage: &mut dyn eframe::Storage) {
        if let Some(app) = &mut self.app {
            app.save(storage);
        }
    }

    fn on_exit(&mut self, gl: Option<&eframe::glow::Context>) {
        if let Some(app) = &mut self.app {
            app.on_exit(gl);
        }
    }
}

/// The official mark, decoded once for the splash.
fn icon_texture(ctx: &egui::Context) -> Option<TextureHandle> {
    let img = image::load_from_memory(crate::appicon::PNG).ok()?.into_rgba8();
    let color = egui::ColorImage::from_rgba_unmultiplied([img.width() as usize, img.height() as usize], img.as_raw());
    Some(ctx.load_texture("auralis-splash", color, egui::TextureOptions::LINEAR))
}

/// Blue-and-white glass: a deep blue field, a soft glow, one translucent card,
/// the official icon with spring pop, and the AURALIS wordmark revealed letter by letter.
/// `alpha` is the crossfade to the main app, not a fake progress value.
fn splash(
    ui: &mut Ui,
    alpha: f32,
    icon: Option<&TextureHandle>,
    error: Option<&str>,
    boot: &Boot,
) {
    let rect = ui.ctx().content_rect();
    let a = |v: f32| (v * alpha).clamp(0.0, 255.0) as u8;
    let painter = ui.painter().clone();

    // Background gradient (Auralis Blue & White identity)
    let mut mesh = egui::Mesh::default();
    mesh.colored_vertex(rect.left_top(), Color32::from_rgba_unmultiplied(4, 13, 29, a(255.0)));
    mesh.colored_vertex(rect.right_top(), Color32::from_rgba_unmultiplied(6, 19, 42, a(255.0)));
    mesh.colored_vertex(rect.left_bottom(), Color32::from_rgba_unmultiplied(11, 37, 76, a(255.0)));
    mesh.colored_vertex(rect.right_bottom(), Color32::from_rgba_unmultiplied(17, 56, 112, a(255.0)));
    mesh.add_triangle(0, 1, 2);
    mesh.add_triangle(1, 3, 2);
    painter.add(egui::Shape::mesh(mesh));

    // Close button (accessible while backend loads)
    let close = Rect::from_min_size(pos2(rect.right() - 52.0, rect.top() + 18.0), Vec2::splat(34.0));
    if ui.rect_contains_pointer(close) {
        painter.circle_filled(close.center(), 17.0, Color32::from_rgba_unmultiplied(255, 255, 255, a(22.0)));
    }
    let mut cui = ui.new_child(UiBuilder::new().max_rect(close).layout(Layout::centered_and_justified(Direction::TopDown)));
    let x = cui.add(
        egui::Button::new(RichText::new("✕").font(theme::regular(15.0)).color(Color32::from_rgba_unmultiplied(226, 237, 252, a(170.0))))
            .fill(Color32::TRANSPARENT)
            .stroke(Stroke::NONE),
    );
    if x.clicked() {
        cui.ctx().send_viewport_cmd(egui::ViewportCommand::Close);
    }

    // Soft radial glow behind the card
    let center = pos2(rect.center().x, rect.center().y - 8.0);
    for (radius, strength) in [(430.0, 0.035), (300.0, 0.045), (190.0, 0.055)] {
        painter.circle_filled(center, radius, Color32::from_rgba_unmultiplied(82, 158, 255, a(strength * 255.0)));
    }

    // Glass card
    let card_w = (rect.width() - 96.0).clamp(320.0, 460.0);
    let card_h = (rect.height() - 120.0).clamp(250.0, 300.0);
    let card = Rect::from_center_size(center, vec2(card_w, card_h));
    painter.rect_filled(card.expand(28.0), 42.0, Color32::from_rgba_unmultiplied(0, 0, 0, a(26.0)));
    painter.rect_filled(card.expand(14.0), 34.0, Color32::from_rgba_unmultiplied(0, 0, 0, a(30.0)));
    painter.rect_filled(card, 28.0, Color32::from_rgba_unmultiplied(255, 255, 255, a(16.0)));
    painter.rect_stroke(card, 28.0, Stroke::new(1.0, Color32::from_rgba_unmultiplied(255, 255, 255, a(52.0))), StrokeKind::Inside);
    let sheen = Rect::from_min_size(card.min + vec2(28.0, 1.0), vec2(card.width() - 56.0, 1.0));
    painter.line_segment([sheen.left_center(), sheen.right_center()], Stroke::new(1.0, Color32::from_rgba_unmultiplied(255, 255, 255, a(78.0))));

    // Icon with spring pop animation
    let icon_progress = boot.icon_progress();
    let base_icon_size = (card_h * 0.31).clamp(64.0, 92.0);
    let icon_size = base_icon_size * (0.75 + 0.25 * icon_progress); // springs from 75% to 100%
    let icon_opacity = icon_progress;
    let icon_rect = Rect::from_center_size(pos2(card.center().x, card.top() + 46.0 + base_icon_size / 2.0), vec2(icon_size, icon_size));
    
    // Glow ring behind icon (scales with pop)
    let glow_radius = base_icon_size * 0.82 * (0.8 + 0.2 * icon_progress);
    painter.circle_filled(icon_rect.center(), glow_radius, Color32::from_rgba_unmultiplied(86, 162, 255, a(18.0 * icon_opacity)));
    
    if let Some(tex) = icon {
        let uv = Rect::from_min_max(pos2(0.0, 0.0), pos2(1.0, 1.0));
        painter.image(
            tex.id(),
            icon_rect,
            uv,
            Color32::from_rgba_unmultiplied(255, 255, 255, a(255.0 * icon_opacity)),
        );
    }

    // AURALIS wordmark — letter by letter, staggered spring
    let word = "AURALIS";
    let word_size = (card_w * 0.085).clamp(28.0, 40.0);
    let word_y = icon_rect.bottom() + 36.0;
    let total_width = word_size * word.len() as f32 * 0.62; // approximate advance
    let start_x = card.center().x - total_width / 2.0;

    for (i, ch) in word.chars().enumerate() {
        let progress = boot.letter_progress(i);
        if progress <= 0.0 {
            continue;
        }
        // Spring per letter: slight overshoot
        let spring = if progress < 0.8 {
            theme::ease_out(progress / 0.8)
        } else {
            1.0 + 0.04 * (1.0 - (progress - 0.8) / 0.2).powi(2) * ((progress - 0.8) / 0.2).cos() * 5.0
        };
        let letter_scale = 0.85 + 0.15 * spring;
        let letter_opacity = progress * alpha;
        let letter_x = start_x + i as f32 * word_size * 0.62 + word_size * 0.31 * (1.0 - letter_scale);
        let letter_y = word_y - 8.0 * (1.0 - spring); // subtle vertical pop

        let font = theme::bold(word_size * letter_scale);
        painter.text(
            pos2(letter_x, letter_y),
            Align2::CENTER_CENTER,
            ch.to_string(),
            font,
            Color32::from_rgba_unmultiplied(255, 255, 255, (246.0 * letter_opacity).clamp(0.0, 255.0) as u8),
        );
    }

    if let Some(error) = error {
        let body = Rect::from_min_max(pos2(card.left() + 30.0, word_y + 24.0), pos2(card.right() - 30.0, card.bottom() - 62.0));
        let mut eui = ui.new_child(UiBuilder::new().max_rect(body).layout(Layout::top_down(egui::Align::Center)));
        eui.add(egui::Label::new(RichText::new("Auralis couldn't start").font(theme::semibold(15.5)).color(Color32::from_rgba_unmultiplied(255, 255, 255, a(235.0)))).wrap());
        eui.add_space(4.0);
        eui.add(egui::Label::new(RichText::new(error).font(theme::regular(12.0)).color(Color32::from_rgba_unmultiplied(214, 228, 248, a(190.0)))).wrap());
        let quit = Rect::from_center_size(pos2(card.center().x, card.bottom() - 42.0), vec2(96.0, 32.0));
        let mut qui = ui.new_child(UiBuilder::new().max_rect(quit).layout(Layout::centered_and_justified(Direction::TopDown)));
        let button = egui::Button::new(RichText::new("Quit").font(theme::regular(13.0)).color(Color32::from_rgba_unmultiplied(255, 255, 255, a(240.0))))
            .fill(Color32::from_rgba_unmultiplied(255, 255, 255, a(22.0)))
            .corner_radius(10.0);
        if qui.add(button).clicked() {
            qui.ctx().send_viewport_cmd(egui::ViewportCommand::Close);
        }
    } else {
        // Subtle spinner only while backend is genuinely loading (after animation completes)
        let elapsed = boot.started.elapsed().as_secs_f32();
        let show_spinner = boot.ready_at.is_none() && elapsed > WORD_END_MS;
        if show_spinner {
            let spinner = Rect::from_center_size(pos2(card.center().x, card.bottom() - 44.0), Vec2::splat(24.0));
            let mut sui = ui.new_child(UiBuilder::new().max_rect(spinner).layout(Layout::centered_and_justified(Direction::TopDown)));
            sui.add(egui::Spinner::new().size(22.0).color(Color32::from_rgba_unmultiplied(255, 255, 255, a(224.0))));
        }
    }
}