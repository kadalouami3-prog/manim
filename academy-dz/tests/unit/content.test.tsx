import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { normalizeMath, RichText } from "@/components/content/rich-text";
import { embedUrl, parseVideoUrl, watchUrl } from "@/lib/video";

describe("<RichText>", () => {
  it("renders Markdown with inline and display math", () => {
    const { container } = render(<RichText source={"## الدوال\n\nلدينا $f(x)=x^2$ و\n\n$$\\int_0^1 x\\,dx=\\frac12$$\n\n- أولًا\n- ثانيًا"} />);
    expect(container.querySelector("h2")?.textContent).toBe("الدوال");
    expect(container.querySelectorAll(".katex").length).toBeGreaterThanOrEqual(2);
    expect(container.querySelector(".katex-display")).not.toBeNull();
    expect(container.querySelectorAll("li")).toHaveLength(2);
  });

  it("ignores raw HTML, images and javascript links", () => {
    const { container } = render(
      <RichText source={'<script>alert(1)</script><b onclick="x()">b</b>\n\n![x](https://evil.example/x.png)\n\n[click](javascript:alert(1))'} />,
    );
    expect(container.querySelector("script, img, [onclick]")).toBeNull();
    expect(container.querySelector("a")?.getAttribute("href") ?? "").not.toMatch(/javascript/i);
  });

  it("opens external links safely", () => {
    const { container } = render(<RichText source="[مرجع](https://example.com)" />);
    const a = container.querySelector("a");
    expect(a?.getAttribute("target")).toBe("_blank");
    expect(a?.getAttribute("rel")).toContain("noopener");
  });

  it("keeps KaTeX untrusted commands inert", () => {
    const { container } = render(<RichText source={"$\\href{javascript:alert(1)}{x}$"} />);
    expect(container.querySelector("a")).toBeNull();
  });
});

describe("normalizeMath", () => {
  it("understands one-line display math and LaTeX delimiters", () => {
    expect(normalizeMath("$$x^2$$")).toBe("$$\nx^2\n$$");
    expect(normalizeMath("نضع \\(a+b\\) ثم")).toBe("نضع $a+b$ ثم");
    expect(normalizeMath("\\[\\sum_{k=1}^n k\\]")).toContain("$$\n\\sum_{k=1}^n k\n$$");
  });
});

describe("video links", () => {
  it.each([
    ["https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10", { provider: "youtube", ref: "dQw4w9WgXcQ" }],
    ["https://youtu.be/dQw4w9WgXcQ", { provider: "youtube", ref: "dQw4w9WgXcQ" }],
    ["https://youtube.com/shorts/dQw4w9WgXcQ", { provider: "youtube", ref: "dQw4w9WgXcQ" }],
    ["https://vimeo.com/76979871", { provider: "vimeo", ref: "76979871" }],
    ["https://vimeo.com/76979871/abc123def0", { provider: "vimeo", ref: "76979871:abc123def0" }],
    ["https://player.vimeo.com/video/76979871?h=abc123def0", { provider: "vimeo", ref: "76979871:abc123def0" }],
    [
      "https://iframe.mediadelivery.net/embed/12345/0b8f7a3e-2c4d-4e6f-8a9b-0c1d2e3f4a5b",
      { provider: "bunny", ref: "12345/0b8f7a3e-2c4d-4e6f-8a9b-0c1d2e3f4a5b" },
    ],
  ])("parses %s", (url, expected) => {
    expect(parseVideoUrl(url)).toEqual(expected);
  });

  it.each(["https://evil.example/watch?v=dQw4w9WgXcQ", "javascript:alert(1)", "not a url", "https://youtube.com/watch?v=short"])(
    "rejects %s",
    (url) => {
      expect(parseVideoUrl(url)).toBeNull();
    },
  );

  it("builds privacy-friendly embed URLs and round-trips links", () => {
    expect(embedUrl("youtube", "dQw4w9WgXcQ")).toBe("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0&modestbranding=1");
    expect(embedUrl("vimeo", "76979871:abc123def0")).toBe("https://player.vimeo.com/video/76979871?dnt=1&h=abc123def0");
    expect(embedUrl("youtube", "<script>")).toBeNull();
    expect(parseVideoUrl(watchUrl("vimeo", "76979871:abc123def0"))).toEqual({ provider: "vimeo", ref: "76979871:abc123def0" });
  });
});
