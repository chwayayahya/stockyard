import { withClearedAuthCookie } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST() {
  return withClearedAuthCookie(Response.json({ ok: true, data: { signedOut: true } }));
}
