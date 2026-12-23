import { db, dbReady } from "@/db";
import { users, workspaces } from "@/db/schema";
import { eq } from "drizzle-orm";
import { hashPassword, sessionPayload, withAuthCookie } from "@/lib/auth";
import { conflict, toErrorResponse } from "@/lib/http";
import { registerSchema } from "@/lib/validation";
import { seedStarterCatalog } from "@/lib/seed";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    await dbReady();
    const body = registerSchema.parse(await request.json());

    const existing = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, body.email))
      .limit(1);
    if (existing[0]) {
      throw conflict("An account already exists for that email. Try signing in instead.");
    }

    const { workspace, user } = await db.transaction(async (tx) => {
      const [createdWorkspace] = await tx
        .insert(workspaces)
        .values({
          name: body.businessName,
          email: body.email,
          currency: body.currency ?? "USD",
          defaultTaxRate: 0,
          invoicePrefix: "INV",
          lowStockThreshold: 5,
        })
        .returning();

      const [createdUser] = await tx
        .insert(users)
        .values({
          workspaceId: createdWorkspace.id,
          name: body.name,
          email: body.email,
          passwordHash: await hashPassword(body.password),
          role: "owner",
          lastLoginAt: new Date(),
        })
        .returning();

      return { workspace: createdWorkspace, user: createdUser };
    });

    // Starter catalog is seeded outside the auth transaction so a slow seed
    // can never roll back a successful signup.
    await seedStarterCatalog(workspace.id, { id: user.id, email: user.email }).catch(() => null);

    const payload = sessionPayload({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        workspaceId: user.workspaceId,
        createdAt: user.createdAt,
      },
      workspace,
    });

    return withAuthCookie(Response.json({ ok: true, data: payload }), payload.token);
  } catch (error) {
    return toErrorResponse(error);
  }
}
