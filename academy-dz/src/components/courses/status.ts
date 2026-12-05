export type CourseStatus = "draft" | "pending_review" | "published" | "archived";

export const STATUS_VARIANT = { draft: "warning", pending_review: "default", published: "success", archived: "outline" } as const;
