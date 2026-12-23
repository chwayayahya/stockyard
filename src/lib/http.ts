import { dbReady } from "@/db";
import { ZodError } from "zod";
import { flattenZodError } from "./validation";

/**
 * Stable machine-readable error codes. Clients only treat a 401 as a real
 * sign-out when the code starts with `AUTH_` (see src/lib/client/api.ts).
 */
export type ErrorCode =
  | "AUTH_REQUIRED"
  | "AUTH_INVALID_TOKEN"
  | "AUTH_EXPIRED"
  | "AUTH_ACCOUNT_DISABLED"
  | "AUTH_INVALID_CREDENTIALS"
  | "AUTH_FORBIDDEN"
  | "VALIDATION_FAILED"
  | "NOT_FOUND"
  | "CONFLICT"
  | "INTERNAL";

export class ApiError extends Error {
  status: number;
  code: ErrorCode;
  details?: unknown;

  constructor(status: number, message: string, details?: unknown, code?: ErrorCode) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code ?? defaultCode(status);
    this.details = details;
  }
}

function defaultCode(status: number): ErrorCode {
  if (status === 401) return "AUTH_REQUIRED";
  if (status === 403) return "AUTH_FORBIDDEN";
  if (status === 404) return "NOT_FOUND";
  if (status === 409) return "CONFLICT";
  if (status === 422) return "VALIDATION_FAILED";
  return "INTERNAL";
}

export const badRequest = (message = "Invalid request", details?: unknown) =>
  new ApiError(400, message, details);
export const unauthorized = (
  message = "Authentication required",
  code: ErrorCode = "AUTH_REQUIRED",
) => new ApiError(401, message, null, code);
export const forbidden = (message = "You do not have access to this resource") =>
  new ApiError(403, message, null, "AUTH_FORBIDDEN");
export const notFound = (message = "Resource not found") => new ApiError(404, message);
export const conflict = (message: string, details?: unknown) =>
  new ApiError(409, message, details);

/** Translates thrown values into the shared JSON error envelope. */
export function toErrorResponse(error: unknown): Response {
  if (error instanceof ApiError) {
    return Response.json(
      { ok: false, error: error.message, code: error.code, details: error.details ?? null },
      { status: error.status },
    );
  }

  if (error instanceof ZodError) {
    return Response.json(
      {
        ok: false,
        error: "Validation failed",
        code: "VALIDATION_FAILED",
        details: flattenZodError(error),
      },
      { status: 422 },
    );
  }

  const pg = error as { code?: string; detail?: string; message?: string };

  if (pg?.code === "23505") {
    return Response.json(
      {
        ok: false,
        error: "That value already exists — SKUs, invoice numbers and emails must be unique.",
        code: "CONFLICT",
        details: pg.detail ?? null,
      },
      { status: 409 },
    );
  }

  if (pg?.code === "23503") {
    return Response.json(
      {
        ok: false,
        error: "Referenced record no longer exists.",
        code: "CONFLICT",
        details: pg.detail ?? null,
      },
      { status: 409 },
    );
  }

  if (pg?.code === "23514") {
    return Response.json(
      {
        ok: false,
        error: "A value is outside its allowed range.",
        code: "VALIDATION_FAILED",
        details: pg.detail ?? null,
      },
      { status: 422 },
    );
  }

  console.error("[api] unhandled error", error);
  return Response.json(
    { ok: false, error: "Something went wrong on our side.", code: "INTERNAL", details: null },
    { status: 500 },
  );
}

/** Wraps a JSON route handler: guarantees schema bootstrap + error envelope. */
export async function jsonRoute<T>(handler: () => Promise<T>): Promise<Response> {
  try {
    await dbReady();
    const payload = await handler();
    return Response.json({ ok: true, data: payload });
  } catch (error) {
    return toErrorResponse(error);
  }
}

/** Wraps a route handler that produces its own Response (CSV, PDF, HTML). */
export async function rawRoute(handler: () => Promise<Response>): Promise<Response> {
  try {
    await dbReady();
    return await handler();
  } catch (error) {
    return toErrorResponse(error);
  }
}
