/**
 * Lesson videos are hosted by a video provider (never in our storage).
 * Teachers paste a normal link; we keep only the provider and the video id,
 * and build the privacy-friendly embed URL ourselves (no arbitrary iframes).
 */
export type VideoProvider = "youtube" | "vimeo" | "bunny";

export interface VideoRef {
  provider: VideoProvider;
  ref: string;
}

const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;
const BUNNY_REF = /^\d{1,12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VIMEO_REF = /^\d{1,12}(:[0-9a-f]{6,20})?$/i;

export function parseVideoUrl(input: string): VideoRef | null {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const host = url.hostname.replace(/^www\.|^m\./, "");
  const parts = url.pathname.split("/").filter(Boolean);

  if (host === "youtu.be") {
    const id = parts[0] ?? "";
    return YOUTUBE_ID.test(id) ? { provider: "youtube", ref: id } : null;
  }
  if (host === "youtube.com" || host === "youtube-nocookie.com") {
    const id = parts[0] === "watch" ? (url.searchParams.get("v") ?? "") : ["embed", "shorts", "live", "v"].includes(parts[0] ?? "") ? (parts[1] ?? "") : "";
    return YOUTUBE_ID.test(id) ? { provider: "youtube", ref: id } : null;
  }
  if (host === "vimeo.com" || host === "player.vimeo.com") {
    const nums = parts.filter((p) => /^\d+$/.test(p));
    const id = nums[0];
    if (!id) return null;
    // Unlisted videos carry a privacy hash: vimeo.com/123/abc or ?h=abc
    const after = parts[parts.indexOf(id) + 1];
    const hash = url.searchParams.get("h") ?? (after && /^[0-9a-f]{6,20}$/i.test(after) ? after : null);
    const ref = hash ? `${id}:${hash}` : id;
    return VIMEO_REF.test(ref) ? { provider: "vimeo", ref } : null;
  }
  if (host === "iframe.mediadelivery.net" || host === "player.mediadelivery.net") {
    if ((parts[0] === "embed" || parts[0] === "play") && parts[1] && parts[2]) {
      const ref = `${parts[1]}/${parts[2]}`;
      return BUNNY_REF.test(ref) ? { provider: "bunny", ref } : null;
    }
  }
  return null;
}

/** Embed URL for a stored reference, or null if the reference is not valid. */
export function embedUrl(provider: string, ref: string): string | null {
  if (provider === "youtube" && YOUTUBE_ID.test(ref)) {
    return `https://www.youtube-nocookie.com/embed/${ref}?rel=0&modestbranding=1`;
  }
  if (provider === "vimeo" && VIMEO_REF.test(ref)) {
    const [id, hash] = ref.split(":");
    return `https://player.vimeo.com/video/${id}?dnt=1${hash ? `&h=${hash}` : ""}`;
  }
  if (provider === "bunny" && BUNNY_REF.test(ref)) {
    return `https://iframe.mediadelivery.net/embed/${ref}?autoplay=false&preload=false`;
  }
  return null;
}

/** A normal link to show back in the editor. */
export function watchUrl(provider: string, ref: string): string {
  if (provider === "youtube") return `https://www.youtube.com/watch?v=${ref}`;
  if (provider === "vimeo") {
    const [id, hash] = ref.split(":");
    return `https://vimeo.com/${id}${hash ? `/${hash}` : ""}`;
  }
  if (provider === "bunny") return `https://iframe.mediadelivery.net/embed/${ref}`;
  return "";
}
