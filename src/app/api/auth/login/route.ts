import { db, dbReady } from "@/db";
import { users, workspaces } from "@/db/schema";
import { eq } from "drizzle-orm";
import { sessionPayload, verifyPassword, withAuthCookie } from "@/lib/auth";
import { toErrorResponse, unauthorized } from "@/lib/http";
import { loginSchema } from "@/lib/validation";
import { DEMO_EMAIL, ensureDemoWorkspace } from "@/lib/seed";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    await dbReady();
    const body = loginSchema.parse(await request.json());

    // Signing in as the demo merchant provisions the demo dataset on demand,
    // so a freshly wiped preview database still works.
    if (body.email === DEMO_EMAIL) {
      await ensureDemoWorkspace();
    }

    const rows = await db
      .select({ user: users, workspace: workspaces })
      .from(users)
      .innerJoin(workspaces, eq(workspaces.id, users.workspaceId))
      .where(eq(users.email, body.email))
      .limit(1);

    const row = rows[0];
    if (!row) throw unauthorized("No account found for that email.", "AUTH_INVALID_CREDENTIALS");
    if (!row.user.isActive) throw unauthorized("This account has been deactivated.", "AUTH_ACCOUNT_DISABLED");

    const valid = await verifyPassword(body.password, row.user.passwordHash);
    if (!valid) throw unauthorized("Incorrect password. Please try again.", "AUTH_INVALID_CREDENTIALS");

    await db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, row.user.id));

    const payload = sessionPayload({
      user: {
        id: row.user.id,
        name: row.user.name,
        email: row.user.email,
        role: row.user.role,
        workspaceId: row.user.workspaceId,
        createdAt: row.user.createdAt,
      },
      workspace: row.workspace,
    });

    return withAuthCookie(Response.json({ ok: true, data: payload }), payload.token);
  } catch (error) {
    return toErrorResponse(error);
  }
}
