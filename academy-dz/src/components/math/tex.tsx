import katex from "katex";
import { cn } from "@/lib/utils";

/**
 * Renders LaTeX with KaTeX on the server (no client JavaScript needed).
 * `trust: false` blocks \href, \url, \includegraphics and raw HTML, so it is
 * safe for teacher-authored content; invalid input renders as red source text.
 */
export function Tex({ math, display = false, className }: { math: string; display?: boolean; className?: string }) {
  const html = katex.renderToString(math, {
    displayMode: display,
    throwOnError: false,
    trust: false,
    strict: "ignore",
    output: "htmlAndMathml",
    maxSize: 20,
    maxExpand: 500,
  });
  const Tag = display ? "div" : "span";
  return <Tag className={cn(display ? "my-2" : undefined, className)} dangerouslySetInnerHTML={{ __html: html }} />;
}
