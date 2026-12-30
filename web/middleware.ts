import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE_NAME, verifyToken } from "@/lib/auth";

export const config = {
  matcher: [
    "/",
    "/lessons",
    "/add",
    "/profile",
    "/settings",
    "/settings/:path*",
    "/review",
    "/habits",
    "/habits/:path*",
    "/ideas",
    "/ideas/:path*",
    "/work",
    "/books",
    "/books/:path*",
    "/goals",
    "/goals/:path*",
    "/ladders",
    "/ladders/:path*",
    "/people",
    "/people/:path*",
    "/money",
    "/calendar",
    "/notes",
    "/notes/:path*",
    "/wardrobe",
    "/wardrobe/:path*",
  ],
};

export async function middleware(request: NextRequest) {
  const session = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const userId = await verifyToken(session);
  if (!userId) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("next", request.nextUrl.pathname);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}
