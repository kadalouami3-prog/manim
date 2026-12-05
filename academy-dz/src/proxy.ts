import { NextResponse, type NextRequest } from "next/server";
import createIntlMiddleware from "next-intl/middleware";
import { createServerClient } from "@supabase/ssr";
import { routing } from "@/i18n/routing";
import { isGuestOnlyPath, isProtectedPath, splitLocale, withLocale } from "@/lib/auth/routes";

const handleI18nRouting = createIntlMiddleware(routing);

type CookieToSet = { name: string; value: string; options?: Parameters<NextResponse["cookies"]["set"]>[2] };

/**
 * Runs before every page request:
 *  1. refreshes the Supabase session cookie (so Server Components see a valid token),
 *  2. performs an *optimistic* redirect for signed-out users on protected pages,
 *  3. hands over to next-intl for locale detection and rewriting.
 * Real authorization happens on the server (requireUser / RLS) — never only here.
 */
export async function proxy(request: NextRequest) {
  const cookiesToSet: CookieToSet[] = [];
  let userId: string | null = null;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (url && key) {
    const supabase = createServerClient(url, key, {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(list) {
          for (const { name, value, options } of list) {
            // Forward refreshed tokens to this request's Server Components…
            request.cookies.set(name, value);
            // …and to the browser.
            cookiesToSet.push({ name, value, options });
          }
        },
      },
    });
    try {
      const { data } = await supabase.auth.getClaims();
      userId = typeof data?.claims?.sub === "string" ? data.claims.sub : null;
    } catch {
      userId = null;
    }
  }

  const { locale, path } = splitLocale(request.nextUrl.pathname);
  let response: NextResponse;

  if (!userId && isProtectedPath(path)) {
    const target = request.nextUrl.clone();
    target.pathname = withLocale(locale, "/login");
    target.search = "";
    target.searchParams.set("next", path + request.nextUrl.search);
    response = NextResponse.redirect(target);
  } else if (userId && isGuestOnlyPath(path)) {
    const target = request.nextUrl.clone();
    target.pathname = withLocale(locale, "/dashboard");
    target.search = "";
    response = NextResponse.redirect(target);
  } else {
    response = handleI18nRouting(request);
  }

  for (const { name, value, options } of cookiesToSet) {
    response.cookies.set(name, value, options);
  }
  // Pages that depend on the session must never be stored by shared caches.
  if (userId) response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export const config = {
  // Everything except route handlers (/auth/*, /api/*), Next internals and files with an extension.
  matcher: ["/((?!api/|auth/|_next/|_vercel|.*\\..*).*)"],
};
