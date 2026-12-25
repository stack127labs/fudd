import { z } from "zod";
import { validation } from "../errors.js";
import { isUuid } from "../services/categories.js";

// Shape checks for request bodies. Business rules (lengths, colour format,
// amount limits, category existence) live in the services so the MCP tools
// get the same checks and messages.

const LABELS: Record<string, string> = {
  name: "Name",
  emoji: "Emoji",
  color: "Colour",
  amountMinor: "Amount",
  categoryId: "Category",
  note: "Note",
  paidAt: "Paid at",
  code: "Setup code",
  password: "Sign-in key",
  current: "Current key",
  new: "New key",
  currency: "Currency",
  app: "App",
};

const str = (field: string) =>
  z.string({
    error: (iss) =>
      iss.input === undefined ? `${LABELS[field]} is required.` : `${LABELS[field]} must be text.`,
  });

const amount = z.number({
  error: (iss) => (iss.input === undefined ? "Amount is required." : "Amount must be a number."),
});

export const createCategoryBody = z.strictObject({
  name: str("name"),
  emoji: str("emoji"),
  color: str("color"),
});

export const updateCategoryBody = z.strictObject({
  name: str("name").optional(),
  emoji: str("emoji").optional(),
  color: str("color").optional(),
});

export const createPaymentBody = z.strictObject({
  amountMinor: amount,
  categoryId: str("categoryId"),
  note: str("note").optional(),
  paidAt: str("paidAt").optional(),
});

export const updatePaymentBody = z.strictObject({
  amountMinor: amount.optional(),
  categoryId: str("categoryId").optional(),
  note: str("note").optional(),
  paidAt: str("paidAt").optional(),
});

export const setupBody = z.strictObject({
  code: str("code"),
  password: str("password"),
  currency: str("currency").optional(),
  app: str("app").optional(),
});

export const signInBody = z.strictObject({
  password: str("password"),
  app: str("app").optional(),
});

export const passwordBody = z.strictObject({
  current: str("current"),
  new: str("new"),
});

export const createKeyBody = z.strictObject({
  name: str("name"),
});

export const settingsBody = z.strictObject({
  currency: str("currency"),
});

/** Parse a JSON body with a schema, turning the first problem into one readable sentence. */
export function parseBody<S extends z.ZodType>(schema: S, body: unknown): z.output<S> {
  if (body === null || typeof body !== "object" || Array.isArray(body)) {
    throw validation("Request body must be a JSON object.");
  }
  const result = schema.safeParse(body);
  if (result.success) return result.data;
  const issue = result.error.issues[0]!;
  if (issue.code === "unrecognized_keys") {
    throw validation(`Unknown field "${issue.keys[0]}".`);
  }
  throw validation(issue.message);
}

/** Read the JSON body of a request; bad JSON is a validation error. */
export async function readJson(req: Request): Promise<unknown> {
  const type = (req.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase();
  if (type !== "application/json") throw validation("Send the body as application/json.");
  const text = await req.text();
  if (text.trim() === "") throw validation("Request body must be a JSON object.");
  try {
    return JSON.parse(text);
  } catch {
    throw validation("Request body is not valid JSON.");
  }
}

/** A path or query id; anything that is not a UUID is a validation error. */
export function checkId(value: string): string {
  if (!isUuid(value)) throw validation("Invalid id.");
  return value;
}

export function requireSome(obj: Record<string, unknown>): void {
  if (!Object.values(obj).some((v) => v !== undefined)) {
    throw validation("Send at least one field to change.");
  }
}
