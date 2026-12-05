import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Opens a payment receipt for its payer or for staff who may view payments.
 * Row Level Security decides on both the payment and the storage object; the
 * signed URL lasts one minute.
 */
export async function GET(_request: NextRequest, { params }: RouteContext<"/api/receipts/[paymentId]">) {
  const { paymentId } = await params;
  const headers = { "Cache-Control": "private, no-store" };
  if (!UUID.test(paymentId)) return new NextResponse(null, { status: 404, headers });
  const supabase = await createClient();
  const { data: payment } = await supabase.from("payments").select("receipt_path").eq("id", paymentId).maybeSingle();
  if (!payment?.receipt_path) return new NextResponse(null, { status: 404, headers });
  const { data, error } = await supabase.storage.from("payment-receipts").createSignedUrl(payment.receipt_path, 60);
  if (error || !data?.signedUrl) return new NextResponse(null, { status: 403, headers });
  return NextResponse.redirect(data.signedUrl, { status: 302, headers });
}
