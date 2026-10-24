/**
 * Queue navigation adapted for the Auralis in-window player from the playback
 * queue model in Screenbox.Core/Contexts/PlayQueueContext.cs and the commands
 * in Screenbox.Core/ViewModels/PlayerControlsViewModel.cs (GPL-3.0).
 * The platform-specific C# implementation is replaced by TypeScript because
 * UWP / LibVLCSharp controls cannot be mounted in a Tauri WebView.
 */
export type ScreenboxRepeat = 'off' | 'all' | 'one';
export type ScreenboxPlayable = { path: string; kind: 'audio' | 'video'; name: string };

export function nextQueueIndex(length: number, current: number, shuffle: boolean, repeat: ScreenboxRepeat, random = Math.random): number {
  if (length <= 0 || current < 0) return -1;
  if (repeat === 'one') return current;
  if (shuffle && length > 1) {
    const offset = 1 + Math.min(length - 2, Math.floor(random() * (length - 1)));
    return (current + offset) % length;
  }
  if (current + 1 < length) return current + 1;
  return repeat === 'all' ? 0 : -1;
}

export function previousQueueIndex(length: number, current: number, repeat: ScreenboxRepeat): number {
  if (length <= 0 || current < 0) return -1;
  if (current > 0) return current - 1;
  return repeat === 'all' ? length - 1 : 0;
}

export function readableMediaTime(time: number): string {
  if (!Number.isFinite(time) || time < 0) return '0:00';
  const seconds = Math.floor(time);
  const minutes = Math.floor(seconds / 60);
  const prefix = Math.floor(minutes / 60);
  return prefix > 0 ? `${prefix}:${String(minutes % 60).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}` : `${minutes}:${String(seconds % 60).padStart(2, '0')}`;
}
