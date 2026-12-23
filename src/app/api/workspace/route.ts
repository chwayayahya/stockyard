import { db } from "@/db";
import { users, workspaces } from "@/db/schema";
import { eq } from "drizzle-orm";
import { publicUser, requireOwner, requireSession } from "@/lib/auth";
import { jsonRoute } from "@/lib/http";
import { workspaceUpdateSchema } from "@/lib/validation";
import { restoreDemoCatalog, resetDemoData } from "@/lib/seed";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return jsonRoute(async () => {
    const session = await requireSession(request);
    const team = await db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        role: users.role,
        lastLoginAt: users.lastLoginAt,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(eq(users.workspaceId, session.user.workspaceId));

    return { ...publicUser(session), team };
  });
}

export async function PATCH(request: Request) {
  return jsonRoute(async () => {
    const session = await requireOwner(request);
    const body = workspaceUpdateSchema.parse(await request.json());

    const [updated] = await db
      .update(workspaces)
      .set({
        ...body,
        email: body.email === "" ? null : body.email,
        phone: body.phone === "" ? null : body.phone,
        addressLine: body.addressLine === "" ? null : body.addressLine,
        city: body.city === "" ? null : body.city,
        country: body.country === "" ? null : body.country,
        taxId: body.taxId === "" ? null : body.taxId,
        invoiceFooter: body.invoiceFooter === "" ? null : body.invoiceFooter,
        updatedAt: new Date(),
      })
      .where(eq(workspaces.id, session.workspace.id))
      .returning();

    return { workspace: updated };
  });
}

/** Wipes demo trading data and restores the seeded catalog. */
export async function POST(request: Request) {
  return jsonRoute(async () => {
    const session = await requireOwner(request);
    const { user } = session;
    await resetDemoData(user.workspaceId);
    const { products: productCount } = await restoreDemoCatalog(user.workspaceId, {
      id: user.id,
      email: user.email,
    });
    return { reset: true, productCount };
  });
}
