"use client";

import { useRef, useState, useTransition } from "react";
import { FileText, Link2, Paperclip, Trash2, Upload } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { addResourceAction, deleteResourceAction } from "@/features/courses/actions";
import { MAX_RESOURCE_BYTES, RESOURCE_TYPES, safeFileName } from "@/features/courses/schemas";
import { useRouter } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/client";

export interface ResourceItem {
  id: string;
  title: string;
  kind: string;
  external_url: string | null;
  size_bytes: number | null;
}

function formatSize(bytes: number | null) {
  if (!bytes) return "";
  return bytes > 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function ResourceManager({ courseId, lessonId, resources }: { courseId: string; lessonId: string | null; resources: ResourceItem[] }) {
  const t = useTranslations("teacherCourses.lesson");
  const router = useRouter();
  const fileInput = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkTitle, setLinkTitle] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const [pending, startTransition] = useTransition();

  async function upload(file: File) {
    if (!RESOURCE_TYPES[file.type]) return toast.error(t("fileType"));
    if (file.size > MAX_RESOURCE_BYTES) return toast.error(t("fileTooLarge"));
    setUploading(true);
    try {
      const path = `${courseId}/${crypto.randomUUID()}-${safeFileName(file.name)}`;
      const { error } = await createClient().storage.from("course-resources").upload(path, file, { contentType: file.type, upsert: false });
      if (error) throw error;
      const title = file.name.replace(/\.[^.]+$/, "").slice(0, 200) || "file";
      const result = await addResourceAction({ type: "file", courseId, lessonId, title, storagePath: path, mimeType: file.type, sizeBytes: file.size });
      if (!result.ok) throw new Error(result.error);
      toast.success(t("resourceSaved"));
      router.refresh();
    } catch {
      toast.error(t("error"));
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  function addLink() {
    startTransition(async () => {
      const result = await addResourceAction({ type: "link", courseId, lessonId, title: linkTitle, url: linkUrl });
      if (result.ok) {
        toast.success(t("resourceSaved"));
        setLinkOpen(false);
        setLinkTitle("");
        setLinkUrl("");
        router.refresh();
      } else {
        toast.error(t("error"));
      }
    });
  }

  function remove(id: string) {
    startTransition(async () => {
      const result = await deleteResourceAction(courseId, id);
      if (result.ok) {
        toast.success(t("resourceDeleted"));
        router.refresh();
      } else {
        toast.error(t("error"));
      }
    });
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">{t("resourcesHint")}</p>
      {resources.length === 0 ? (
        <p className="text-sm">{t("noResources")}</p>
      ) : (
        <ul className="divide-y rounded-xl border">
          {resources.map((r) => (
            <li key={r.id} className="flex items-center gap-3 px-3 py-2">
              {r.kind === "link" ? <Link2 aria-hidden className="size-5 text-muted-foreground" /> : <FileText aria-hidden className="size-5 text-muted-foreground" />}
              <a href={r.kind === "link" ? (r.external_url ?? "#") : `/api/resources/${r.id}`} target="_blank" rel="noopener noreferrer" className="min-w-0 flex-1 truncate font-medium hover:underline">
                {r.title}
              </a>
              <span className="text-xs text-muted-foreground" dir="ltr">
                {formatSize(r.size_bytes)}
              </span>
              <Button size="icon" variant="ghost" className="size-9 text-danger" disabled={pending} onClick={() => remove(r.id)} aria-label={`${t("deleteResource")}: ${r.title}`}>
                <Trash2 aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <input
        ref={fileInput}
        type="file"
        className="sr-only"
        accept={Object.keys(RESOURCE_TYPES).join(",")}
        aria-label={t("addFile")}
        data-testid="resource-file"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void upload(file);
        }}
      />
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" disabled={uploading} onClick={() => fileInput.current?.click()}>
          {uploading ? <Spinner /> : <Upload aria-hidden />}
          {uploading ? t("uploading") : t("addFile")}
        </Button>
        <Button type="button" variant="ghost" onClick={() => setLinkOpen((v) => !v)} aria-expanded={linkOpen}>
          <Paperclip aria-hidden />
          {t("addLink")}
        </Button>
      </div>
      {linkOpen ? (
        <div className="grid gap-2 rounded-xl border p-3 sm:grid-cols-[1fr_1fr_auto]">
          <Input aria-label={t("linkTitle")} placeholder={t("linkTitle")} value={linkTitle} onChange={(e) => setLinkTitle(e.target.value)} maxLength={200} />
          <Input aria-label={t("linkUrl")} placeholder={t("linkUrl")} value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)} type="url" dir="ltr" />
          <Button type="button" disabled={pending || !linkTitle.trim() || !linkUrl.startsWith("https://")} onClick={addLink}>
            {t("addLink")}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
