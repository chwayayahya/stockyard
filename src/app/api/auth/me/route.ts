import { dbReady } from "@/db";
import { publicUser, requireSession } from "@/lib/auth";
import { jsonRoute } from "@/lib/http";

export const dynamic = "force-dynamic";

/** Current session. 401 with an AUTH_* code when the token is missing or invalid. */
export async function GET(request: Request) {
  await dbReady().catch(() => undefined);
  return jsonRoute(async () => publicUser(await requireSession(request)));
}
