import { NextResponse, type NextRequest } from "next/server";

/**
 * HTTP Basic Auth for the whole POS when POS_USERNAME and POS_PASSWORD are set.
 * Set both in Vercel → Project → Settings → Environment Variables.
 */
export function middleware(req: NextRequest) {
  const user = process.env.POS_USERNAME;
  const pass = process.env.POS_PASSWORD;
  if (!user || !pass) return NextResponse.next();

  const header = req.headers.get("authorization");
  if (header?.startsWith("Basic ")) {
    try {
      const decoded = atob(header.slice(6));
      const idx = decoded.indexOf(":");
      if (idx !== -1 && decoded.slice(0, idx) === user && decoded.slice(idx + 1) === pass) {
        return NextResponse.next();
      }
    } catch {
      /* malformed header → fall through to 401 */
    }
  }

  return new NextResponse("Authentication required", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="Depilex POS", charset="UTF-8"' },
  });
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|logo.png).*)"],
};
