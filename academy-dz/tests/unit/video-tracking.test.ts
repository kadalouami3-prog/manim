import { describe, expect, it } from "vitest";
import { formatClock, parsePlayerMessage, resumePoint, subscribeMessages, trackedEmbedUrl, WatchTracker } from "@/lib/video-tracking";

const BUNNY = "123/0f1e2d3c-4b5a-6978-8a9b-0c1d2e3f4a5b";

describe("trackedEmbedUrl", () => {
  it("adds the start time and the API flags per provider", () => {
    expect(trackedEmbedUrl("youtube", "dQw4w9WgXcQ", 75.6, "https://academy.dz")).toBe(
      "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0&modestbranding=1&enablejsapi=1&origin=https%3A%2F%2Facademy.dz&start=75",
    );
    expect(trackedEmbedUrl("youtube", "dQw4w9WgXcQ", 0, "https://a.dz")).not.toContain("start=");
    expect(trackedEmbedUrl("vimeo", "76979871", 30, "x")).toBe("https://player.vimeo.com/video/76979871?dnt=1#t=30s");
    expect(trackedEmbedUrl("bunny", BUNNY, 12, "x")).toContain("&t=12");
  });

  it("refuses invalid references", () => {
    expect(trackedEmbedUrl("youtube", "<script>", 0, "x")).toBeNull();
    expect(trackedEmbedUrl("external", "https://evil.example", 0, "x")).toBeNull();
  });
});

describe("parsePlayerMessage", () => {
  it("reads YouTube time reports, only from YouTube", () => {
    const msg = JSON.stringify({ event: "infoDelivery", info: { currentTime: 12.5, duration: 600 } });
    expect(parsePlayerMessage("youtube", "https://www.youtube-nocookie.com", msg)).toEqual({ time: 12.5, duration: 600 });
    expect(parsePlayerMessage("youtube", "https://evil.example", msg)).toBeNull();
    expect(parsePlayerMessage("youtube", "https://www.youtube-nocookie.com", "{not json")).toBeNull();
    expect(parsePlayerMessage("youtube", "https://www.youtube-nocookie.com", JSON.stringify({ event: "infoDelivery", info: { volume: 3 } }))).toBeNull();
    expect(parsePlayerMessage("youtube", "https://www.youtube-nocookie.com", JSON.stringify({ event: "initialDelivery", info: {} }))).toMatchObject({ ready: true });
  });

  it("reads Vimeo and player.js (Bunny) events", () => {
    expect(parsePlayerMessage("vimeo", "https://player.vimeo.com", { event: "ready" })).toEqual({ ready: true });
    expect(parsePlayerMessage("vimeo", "https://player.vimeo.com", JSON.stringify({ event: "timeupdate", data: { seconds: 4, duration: 90 } }))).toEqual({ time: 4, duration: 90 });
    expect(parsePlayerMessage("bunny", "https://iframe.mediadelivery.net", { context: "player.js", event: "timeupdate", value: { seconds: 8, duration: 60 } })).toEqual({ time: 8, duration: 60 });
    expect(parsePlayerMessage("bunny", "https://iframe.mediadelivery.net", { event: "timeupdate", value: { seconds: 8 } })).toBeNull();
    expect(parsePlayerMessage("vimeo", "https://player.vimeo.com", { event: "timeupdate", data: { seconds: -1 } })).toEqual({ time: undefined, duration: undefined });
  });

  it("subscribes with the protocol each player expects", () => {
    expect(JSON.parse(subscribeMessages("youtube")[0])).toMatchObject({ event: "listening" });
    expect(JSON.parse(subscribeMessages("vimeo")[0])).toMatchObject({ method: "addEventListener", value: "timeupdate" });
    expect(JSON.parse(subscribeMessages("bunny")[0])).toMatchObject({ context: "player.js", value: "timeupdate" });
  });
});

describe("WatchTracker", () => {
  it("counts normal playback but not seeks", () => {
    const t = new WatchTracker();
    for (let s = 0; s <= 10; s += 0.5) t.observe(s);
    expect(t.pending).toBeCloseTo(10);
    t.observe(300); // seek forward
    t.observe(301);
    t.observe(20); // seek back
    t.observe(21);
    expect(t.pending).toBeCloseTo(12);
    expect(t.position).toBe(21);
    expect(t.take()).toBe(12);
    expect(t.pending).toBeCloseTo(0);
  });

  it("keeps the fraction for the next report", () => {
    const t = new WatchTracker();
    t.observe(0);
    t.observe(2.75);
    expect(t.take()).toBe(2);
    expect(t.pending).toBeCloseTo(0.75);
  });
});

describe("resumePoint / formatClock", () => {
  it("skips trivial and finished positions", () => {
    expect(resumePoint(5, 600)).toBe(0);
    expect(resumePoint(120.9, 600)).toBe(120);
    expect(resumePoint(590, 600)).toBe(0);
    expect(resumePoint(5000, null)).toBe(5000);
  });

  it("formats clock times", () => {
    expect(formatClock(75)).toBe("1:15");
    expect(formatClock(3725)).toBe("1:02:05");
  });
});
