import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Opens a protected course file. Row Level Security decides whether the
 * signed-in user (or visitor, for free previews) may see the resource and
 * the storage object; the signed URL is valid for one minute only.
 */
export async function GET(_request: NextRequest, { params }: RouteContext<"/api/resources/[id]">) {
  const { id } = await params;
  const headers = { "Cache-Control": "private, no-store" };
  if (!UUID.test(id)) return new NextResponse(null, { status: 404, headers });

  const supabase = await createClient();
  const { data: resource } = await supabase.from("resources").select("storage_path, external_url").eq("id", id).maybeSingle();
  if (!resource) return new NextResponse(null, { status: 404, headers });
  if (resource.external_url) return NextResponse.redirect(resource.external_url, { status: 302, headers });
  if (!resource.storage_path) return new NextResponse(null, { status: 404, headers });

  const { data, error } = await supabase.storage.from("course-resources").createSignedUrl(resource.storage_path, 60);
  if (error || !data?.signedUrl) return new NextResponse(null, { status: 403, headers });
  return NextResponse.redirect(data.signedUrl, { status: 302, headers });
}
