import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  AuthUnauthorizedError,
  SESSION_COOKIE_NAME,
  parseCookieHeader,
  requireAuthSession,
} from "@/server/siwe-session";

export async function GET(request?: Request): Promise<NextResponse> {
  let token: string | null | undefined = parseCookieHeader(
    request?.headers.get("cookie"),
    SESSION_COOKIE_NAME
  );

  if (!token) {
    try {
      const cookieStore = await cookies();
      token = cookieStore.get(SESSION_COOKIE_NAME)?.value ?? null;
    } catch {
      token = null;
    }
  }

  try {
    const session = await requireAuthSession(token);
    return NextResponse.json(
      {
        authenticated: true,
        session,
      },
      { status: 200 }
    );
  } catch (err) {
    const message =
      err instanceof AuthUnauthorizedError
        ? err.message
        : "Unauthorized: valid SIWE session required";

    return NextResponse.json(
      {
        authenticated: false,
        error: message,
      },
      { status: 401 }
    );
  }
}
