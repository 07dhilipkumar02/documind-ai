import { NextResponse, type NextRequest } from "next/server";

// UX gate only: the Express API is the real authority and verifies the JWT on every request.
// The cookie is set by the API. In dev (localhost:4000) cookies are shared across ports; in production the API
// is served from the same origin under /api (see deploy/Caddyfile), so the cookie is visible here either way.
const AUTH_COOKIE = "documind_token";
const AUTH_PAGES = ["/login", "/register"];

export function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const hasSession = req.cookies.has(AUTH_COOKIE);
  const isAuthPage = AUTH_PAGES.includes(pathname);

  if (!hasSession && !isAuthPage) {
    const url = new URL("/login", req.url);
    if (pathname !== "/") url.searchParams.set("next", pathname + search);
    return NextResponse.redirect(url);
  }
  if (hasSession && isAuthPage) {
    return NextResponse.redirect(new URL("/", req.url));
  }
  return NextResponse.next();
}

export const config = {
  // Everything except Next internals and static files
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|svg|webp|ico)$).*)"],
};
