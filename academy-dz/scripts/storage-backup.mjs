#!/usr/bin/env node
/**
 * Copies uploaded files (Supabase Storage) to or from a folder.
 *
 *   node scripts/storage-backup.mjs download <folder>   every object of every bucket
 *   node scripts/storage-backup.mjs upload <folder>     put them back (same bucket, same path)
 *
 * Needs SUPABASE_URL and SUPABASE_SECRET_KEY (server-only key: it bypasses
 * access rules, so run this only on your machine or in GitHub Actions).
 * <folder>/objects.tsv lists bucket, path and content type of each file.
 * No dependencies: plain fetch against the Storage API.
 */
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";

const [mode, folder] = process.argv.slice(2);
const base = process.env.SUPABASE_URL?.replace(/\/$/, "");
const key = process.env.SUPABASE_SECRET_KEY;
if (!["download", "upload"].includes(mode) || !folder || !base || !key) {
  console.error("Usage: SUPABASE_URL=… SUPABASE_SECRET_KEY=… node scripts/storage-backup.mjs download|upload <folder>");
  process.exit(2);
}
const headers = { apikey: key, Authorization: `Bearer ${key}` };
const encodePath = (path) => path.split("/").map(encodeURIComponent).join("/");

async function api(path, init = {}) {
  const res = await fetch(`${base}/storage/v1${path}`, { ...init, headers: { ...headers, ...init.headers } });
  if (!res.ok) throw new Error(`${init.method ?? "GET"} ${path}: ${res.status} ${await res.text()}`);
  return res;
}

/** Every object under a prefix; folders come back with id null and are walked. */
async function listAll(bucket, prefix = "") {
  const out = [];
  for (let offset = 0; ; offset += 1000) {
    const res = await api(`/object/list/${encodeURIComponent(bucket)}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ prefix, limit: 1000, offset, sortBy: { column: "name", order: "asc" } }),
    });
    const page = await res.json();
    for (const entry of page) {
      const path = prefix ? `${prefix}${entry.name}` : entry.name;
      if (entry.id === null) out.push(...(await listAll(bucket, `${path}/`)));
      else out.push({ path, type: entry.metadata?.mimetype ?? "application/octet-stream" });
    }
    if (page.length < 1000) return out;
  }
}

if (mode === "download") {
  const buckets = await (await api("/bucket")).json();
  const index = [];
  let bytes = 0;
  for (const { id: bucket } of buckets) {
    for (const obj of await listAll(bucket)) {
      const body = Buffer.from(await (await api(`/object/${encodeURIComponent(bucket)}/${encodePath(obj.path)}`)).arrayBuffer());
      const file = join(folder, bucket, obj.path);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, body);
      index.push([bucket, obj.path, obj.type].join("\t"));
      bytes += body.length;
    }
  }
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, "objects.tsv"), index.join("\n") + (index.length ? "\n" : ""));
  console.log(`Downloaded ${index.length} file(s), ${Math.round(bytes / 1024)} KB, from ${buckets.length} bucket(s).`);
} else {
  const indexFile = join(folder, "objects.tsv");
  if (!existsSync(indexFile)) throw new Error(`${indexFile} not found`);
  const rows = readFileSync(indexFile, "utf8").split("\n").filter(Boolean);
  for (const row of rows) {
    const [bucket, path, type] = row.split("\t");
    await api(`/object/${encodeURIComponent(bucket)}/${encodePath(path)}`, {
      method: "POST",
      headers: { "content-type": type, "x-upsert": "true" },
      body: readFileSync(join(folder, bucket, path)),
    });
  }
  console.log(`Uploaded ${rows.length} file(s).`);
}
