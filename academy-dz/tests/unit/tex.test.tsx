import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Tex } from "@/components/math/tex";

describe("<Tex>", () => {
  it("renders LaTeX to KaTeX markup with accessible MathML", () => {
    const { container } = render(<Tex math="\frac{1}{2}" />);
    expect(container.querySelector(".katex")).not.toBeNull();
    expect(container.querySelector("math")).not.toBeNull();
  });

  it("renders display math in a block element", () => {
    const { container } = render(<Tex display math="e^{i\pi}+1=0" />);
    expect(container.firstElementChild?.tagName).toBe("DIV");
    expect(container.querySelector(".katex-display")).not.toBeNull();
  });

  it("does not throw on invalid input", () => {
    expect(() => render(<Tex math="\frac{1}{" />)).not.toThrow();
  });

  it("blocks links and raw HTML (trust disabled)", () => {
    const { container } = render(<Tex math="\href{javascript:alert(1)}{x} \htmlId{a}{b}" />);
    // The commands are shown as inert source text, never as working markup.
    expect(container.querySelector("a, [href]")).toBeNull();
    expect(container.querySelector("#a")).toBeNull();
  });
});

describe("KaTeX versions", () => {
  it("the Markdown renderer uses the same KaTeX as the stylesheet", async () => {
    // A mismatch silently breaks layout (fractions collapse) because the CSS
    // targets another version's HTML structure.
    const { createRequire } = await import("node:module");
    const req = createRequire(import.meta.url);
    const own = req("katex/package.json").version;
    const viaRehype = createRequire(req.resolve("rehype-katex"))("katex/package.json").version;
    expect(viaRehype).toBe(own);
  });
});
