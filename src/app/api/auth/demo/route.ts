import { db, dbReady } from "@/db";
import { users, workspaces } from "@/db/schema";
import { eq } from "drizzle-orm";
import { sessionPayload, withAuthCookie } from "@/lib/auth";
import { toErrorResponse, unauthorized } from "@/lib/http";
import { DEMO_EMAIL, DEMO_PASSWORD, ensureDemoWorkspace } from "@/lib/seed";

export const dynamic = "force-dynamic";

/**
 * One-click demo merchant login. Seeds the demo workspace (catalog, six months
 * of invoices and stock ledger) the first time it is requested.
 */
export async function POST() {
  try {
    await dbReady();
    await ensureDemoWorkspace();

    const rows = await db
      .select({ user: users, workspace: workspaces })
      .from(users)
      .innerJoin(workspaces, eq(workspaces.id, users.workspaceId))
      .where(eq(users.email, DEMO_EMAIL))
      .limit(1);

    const row = rows[0];
    if (!row) throw unauthorized("Demo workspace could not be provisioned.");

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

    return withAuthCookie(
      Response.json({ ok: true, data: { ...payload, demoPassword: DEMO_PASSWORD } }),
      payload.token,
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
