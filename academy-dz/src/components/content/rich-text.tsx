import Markdown, { type Components } from "react-markdown";
import rehypeKatex from "rehype-katex";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import { cn } from "@/lib/utils";

/**
 * Renders teacher-authored lesson text: Markdown (headings, lists, tables,
 * bold…) with LaTeX math between $…$ (inline) or $$…$$ (display).
 *
 * Safe for untrusted input: raw HTML is skipped, images are not rendered
 * (files go through protected resources), dangerous link protocols are
 * removed by react-markdown, and KaTeX runs with `trust: false`.
 * Works in Server Components and in the editor's live preview.
 */
const katexOptions = {
  throwOnError: false,
  trust: false,
  strict: "ignore",
  output: "htmlAndMathml",
  maxSize: 20,
  maxExpand: 500,
} as const;

const components: Components = {
  a: ({ href, children }) => {
    const external = typeof href === "string" && /^https?:\/\//i.test(href);
    return (
      <a href={href} {...(external ? { target: "_blank", rel: "noopener noreferrer nofollow ugc" } : {})}>
        {children}
      </a>
    );
  },
  table: ({ children }) => (
    <div className="overflow-x-auto">
      <table>{children}</table>
    </div>
  ),
};

/**
 * Accepts the ways teachers usually type formulas: `$$…$$` on one line becomes
 * a display block, and LaTeX's own \[…\] / \(…\) delimiters are understood.
 */
export function normalizeMath(source: string): string {
  return source
    .replace(/\\\[([\s\S]+?)\\\]/g, (_, m: string) => `\n$$\n${m.trim()}\n$$\n`)
    .replace(/\\\(([\s\S]+?)\\\)/g, (_, m: string) => `$${m.trim()}$`)
    .replace(/^[ \t]*\$\$([^\n]+?)\$\$[ \t]*$/gm, (_, m: string) => `$$\n${m.trim()}\n$$`);
}

export function RichText({ source, className }: { source: string; className?: string }) {
  return (
    <div className={cn("rich-text", className)}>
      <Markdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[[rehypeKatex, katexOptions]]}
        skipHtml
        disallowedElements={["img"]}
        components={components}
      >
        {normalizeMath(source)}
      </Markdown>
    </div>
  );
}
