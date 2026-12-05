/**
 * Talking to the embedded players without loading their SDKs: each provider
 * speaks a small postMessage protocol (YouTube iframe API, Vimeo player API,
 * player.js for Bunny Stream). Everything here is pure so it can be tested.
 */
import { embedUrl } from "@/lib/video";

export const PLAYER_ORIGINS: Record<string, readonly string[]> = {
  youtube: ["https://www.youtube-nocookie.com", "https://www.youtube.com"],
  vimeo: ["https://player.vimeo.com"],
  bunny: ["https://iframe.mediadelivery.net"],
};

/** The embed URL, asking the player to start at `start` seconds and to report its time. */
export function trackedEmbedUrl(provider: string, ref: string, start: number, origin: string): string | null {
  const base = embedUrl(provider, ref);
  if (!base) return null;
  const s = Math.max(0, Math.floor(start));
  if (provider === "youtube") {
    return `${base}&enablejsapi=1&origin=${encodeURIComponent(origin)}${s ? `&start=${s}` : ""}`;
  }
  if (provider === "vimeo") return s ? `${base}#t=${s}s` : base;
  if (provider === "bunny") return s ? `${base}&t=${s}` : base;
  return base;
}

/** Messages that ask the player to start reporting its playback time. */
export function subscribeMessages(provider: string): string[] {
  if (provider === "youtube") return [JSON.stringify({ event: "listening", id: "lesson-video", channel: "widget" })];
  if (provider === "vimeo") return [JSON.stringify({ method: "addEventListener", value: "timeupdate" })];
  if (provider === "bunny") {
    return [JSON.stringify({ context: "player.js", version: "0.0.11", method: "addEventListener", value: "timeupdate", listener: "lesson-video" })];
  }
  return [];
}

export interface PlayerEvent {
  ready?: boolean;
  time?: number;
  duration?: number;
}

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : undefined);

/** Reads a message from the player; anything from another origin or of another shape is ignored. */
export function parsePlayerMessage(provider: string, origin: string, raw: unknown): PlayerEvent | null {
  if (!PLAYER_ORIGINS[provider]?.includes(origin)) return null;
  let data: unknown = raw;
  if (typeof raw === "string") {
    try {
      data = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!data || typeof data !== "object") return null;
  const m = data as Record<string, unknown>;

  if (provider === "youtube") {
    if (m.event === "onReady" || m.event === "initialDelivery") {
      const info = (m.info ?? {}) as Record<string, unknown>;
      return { ready: true, time: num(info.currentTime), duration: num(info.duration) };
    }
    if (m.event === "infoDelivery" && m.info && typeof m.info === "object") {
      const info = m.info as Record<string, unknown>;
      const ev: PlayerEvent = { time: num(info.currentTime), duration: num(info.duration) };
      return ev.time === undefined && ev.duration === undefined ? null : ev;
    }
    return null;
  }
  if (provider === "vimeo") {
    if (m.event === "ready") return { ready: true };
    if (m.event === "timeupdate" && m.data && typeof m.data === "object") {
      const d = m.data as Record<string, unknown>;
      return { time: num(d.seconds), duration: num(d.duration) };
    }
    return null;
  }
  if (provider === "bunny") {
    if (m.context !== "player.js") return null;
    if (m.event === "ready") return { ready: true };
    if (m.event === "timeupdate" && m.value && typeof m.value === "object") {
      const d = m.value as Record<string, unknown>;
      return { time: num(d.seconds), duration: num(d.duration) };
    }
    return null;
  }
  return null;
}

/**
 * Accumulates time actually watched: only small forward steps count
 * (seeking ahead, or jumping back, adds nothing). The server caps the total
 * again by real time, so this is about accuracy, not trust.
 */
export class WatchTracker {
  private last: number | null = null;
  pending = 0;
  position = 0;

  observe(time: number) {
    if (this.last !== null) {
      const step = time - this.last;
      if (step > 0 && step <= 3) this.pending += step;
    }
    this.last = time;
    this.position = time;
  }

  /** Whole seconds ready to report; the fraction stays for the next report. */
  take(): number {
    const whole = Math.floor(this.pending);
    this.pending -= whole;
    return whole;
  }
}

/** Where to resume: not in the first seconds, and not at the very end. */
export function resumePoint(position: number, duration: number | null): number {
  if (position < 10) return 0;
  if (duration && position >= duration - 15) return 0;
  return Math.floor(position);
}

export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}
