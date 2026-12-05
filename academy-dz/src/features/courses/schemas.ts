import { z } from "zod";

/** Splits "a, b، c" into clean, unique keywords (max 20, 40 chars each). */
export function parseTags(raw: string): string[] {
  const tags = raw
    .split(/[,،;\n]/)
    .map((t) => t.trim().replace(/\s+/g, " ").slice(0, 40))
    .filter(Boolean);
  return [...new Set(tags)].slice(0, 20);
}

const optionalPrice = z
  .string()
  .trim()
  .transform((v, ctx) => {
    if (v === "") return null;
    const n = Number(v);
    if (!Number.isInteger(n) || n < 0 || n > 1_000_000) {
      ctx.addIssue({ code: "custom", message: "price" });
      return z.NEVER;
    }
    return n;
  });

export const courseSchema = z
  .object({
    title: z.string().trim().min(3).max(200),
    subtitle: z.string().trim().max(300),
    levelId: z.uuid(),
    subjectId: z.uuid(),
    streamIds: z.array(z.uuid()).max(12),
    description: z.string().trim().max(20000),
    accessType: z.enum(["free", "premium"]),
    included: z.boolean(),
    price: optionalPrice,
    tags: z.string().max(1000).transform(parseTags),
  })
  .transform((c) => (c.accessType === "free" ? { ...c, included: true, price: null } : c));

export type CourseValues = z.output<typeof courseSchema>;

export function courseFromForm(fd: FormData) {
  return courseSchema.safeParse({
    title: String(fd.get("title") ?? ""),
    subtitle: String(fd.get("subtitle") ?? ""),
    levelId: String(fd.get("levelId") ?? ""),
    subjectId: String(fd.get("subjectId") ?? ""),
    streamIds: fd.getAll("streamIds").map(String),
    description: String(fd.get("description") ?? ""),
    accessType: String(fd.get("accessType") ?? "free"),
    included: fd.get("included") === "on",
    price: String(fd.get("price") ?? ""),
    tags: String(fd.get("tags") ?? ""),
  });
}

export const lessonSchema = z.object({
  lessonId: z.uuid(),
  courseId: z.uuid(),
  title: z.string().trim().min(1).max(200),
  summary: z.string().trim().max(2000),
  sectionId: z.union([z.literal(""), z.uuid()]),
  chapterId: z.union([z.literal(""), z.uuid()]),
  durationMinutes: z
    .string()
    .trim()
    .transform((v, ctx) => {
      if (v === "") return null;
      const n = Number(v);
      if (!Number.isInteger(n) || n < 0 || n > 1440) {
        ctx.addIssue({ code: "custom", message: "duration" });
        return z.NEVER;
      }
      return n;
    }),
  published: z.boolean(),
  freePreview: z.boolean(),
  body: z.string().max(200000),
  videoUrl: z.string().trim().max(500),
});

export type LessonInput = z.input<typeof lessonSchema>;

/** Storage object names: {courseId}/{random}-{safe name}. */
export function safeFileName(name: string): string {
  const dot = name.lastIndexOf(".");
  const ext = dot > 0 ? name.slice(dot + 1).toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 8) : "";
  const base = (dot > 0 ? name.slice(0, dot) : name)
    .normalize("NFKD")
    .replace(/[^A-Za-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return `${base || "file"}${ext ? `.${ext}` : ""}`;
}

export const RESOURCE_TYPES: Record<string, "pdf" | "image" | "document"> = {
  "application/pdf": "pdf",
  "image/jpeg": "image",
  "image/png": "image",
  "image/webp": "image",
  "application/msword": "document",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "document",
  "application/vnd.ms-powerpoint": "document",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "document",
};
export const MAX_RESOURCE_BYTES = 100 * 1024 * 1024;
export const COVER_TYPES = ["image/jpeg", "image/png", "image/webp"];
export const MAX_COVER_BYTES = 5 * 1024 * 1024;
