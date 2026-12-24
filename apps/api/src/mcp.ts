import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { AppError, INTERNAL_MESSAGE, validation } from "./errors.js";
import { paiseToRupees, rupeesToPaise } from "./money.js";
import type { Services } from "./services/index.js";
import type { Category } from "./services/categories.js";
import { parsePaidAt, type Payment } from "./services/payments.js";
import { formatLocal } from "./time.js";

const SERVER_INFO = { name: "fudd", version: "0.1.0" };

const DEFAULT_EMOJI = "📦";
const DEFAULT_COLOR = "#9A8F8A";

function text(value: unknown): CallToolResult {
  return { content: [{ type: "text", text: JSON.stringify(value, null, 2) }] };
}

function toolError(message: string): CallToolResult {
  return { isError: true, content: [{ type: "text", text: message }] };
}

/** Run a tool body; service errors become MCP tool errors with the same message. */
function run(fn: () => unknown, log: (err: unknown) => void): CallToolResult {
  try {
    return text(fn());
  } catch (err) {
    if (err instanceof AppError) return toolError(err.message);
    log(err);
    return toolError(INTERNAL_MESSAGE);
  }
}

function categoryOut(c: Category) {
  return { id: c.id, name: c.name, emoji: c.emoji, color: c.color, is_default: c.isDefault };
}

export function buildMcpServer(services: Services, log: (err: unknown) => void = console.error): McpServer {
  const { categories, payments, summary, timezone } = services;
  const server = new McpServer(SERVER_INFO, {
    instructions:
      `fudd records personal spending in Indian rupees. Amounts are rupees with at most 2 decimals. ` +
      `Categories can be given by name or id. Months are YYYY-MM in ${timezone}.`,
  });

  const paymentOut = (p: Payment, names?: Map<string, string>) => {
    const map = names ?? new Map(categories.list().map((c) => [c.id, c.name]));
    const paidAt = Date.parse(p.paidAt);
    return {
      id: p.id,
      amount: paiseToRupees(p.amountMinor),
      category: map.get(p.categoryId) ?? null,
      category_id: p.categoryId,
      note: p.note,
      paid_at: p.paidAt,
      paid_at_local: formatLocal(paidAt, timezone),
    };
  };

  const amountSchema = z.number().describe("Amount in rupees, at most 2 decimals, for example 480 or 59.5.");
  const categorySchema = z.string().describe("Category id or name (case-insensitive), for example Food.");
  const paidAtSchema = z
    .string()
    .describe(`When the money was spent, ISO 8601. Without an offset it is read as ${timezone} time. Default now.`);
  const monthSchema = z.string().describe("Month as YYYY-MM. Default the current month.");

  server.registerTool(
    "list_categories",
    { description: "List every spending category, in display order.", inputSchema: {} },
    async () => run(() => ({ categories: categories.list().map(categoryOut) }), log),
  );

  server.registerTool(
    "create_category",
    {
      description: "Create a spending category.",
      inputSchema: {
        name: z.string().describe("Category name, 1 to 24 characters, unique ignoring case."),
        emoji: z.string().optional().describe(`Emoji for the category. Default ${DEFAULT_EMOJI}.`),
        color: z.string().optional().describe(`Colour as #RRGGBB. Default ${DEFAULT_COLOR}.`),
      },
    },
    async ({ name, emoji, color }) =>
      run(
        () =>
          categoryOut(
            categories.create({ name, emoji: emoji ?? DEFAULT_EMOJI, color: color ?? DEFAULT_COLOR }),
          ),
        log,
      ),
  );

  server.registerTool(
    "update_category",
    {
      description: "Rename a category or change its emoji or colour.",
      inputSchema: {
        category: categorySchema,
        name: z.string().optional().describe("New name."),
        emoji: z.string().optional().describe("New emoji."),
        color: z.string().optional().describe("New colour as #RRGGBB."),
      },
    },
    async ({ category, name, emoji, color }) =>
      run(() => {
        const target = categories.resolve(category);
        return categoryOut(categories.update(target.id, { name, emoji, color }));
      }, log),
  );

  server.registerTool(
    "delete_category",
    {
      description:
        "Delete a category. Its payments move to the default category (Other). The default category can't be deleted.",
      inputSchema: { category: categorySchema },
    },
    async ({ category }) =>
      run(() => {
        const target = categories.resolve(category);
        const result = categories.remove(target.id);
        return {
          deleted: true,
          category: result.deleted.name,
          payments_moved: result.movedCount,
          moved_to: result.movedTo.name,
        };
      }, log),
  );

  server.registerTool(
    "add_payment",
    {
      description: "Record a payment (money spent).",
      inputSchema: {
        amount: amountSchema,
        category: categorySchema,
        note: z.string().optional().describe("Short note, up to 140 characters."),
        paid_at: paidAtSchema.optional(),
      },
    },
    async ({ amount, category, note, paid_at }) =>
      run(() => {
        const amountMinor = rupeesToPaise(amount);
        const target = categories.resolve(category);
        const paidAt = paid_at !== undefined ? parsePaidAt(paid_at, timezone) : undefined;
        return paymentOut(payments.create({ amountMinor, categoryId: target.id, note, paidAt }));
      }, log),
  );

  server.registerTool(
    "list_payments",
    {
      description: "List payments in a month, newest first.",
      inputSchema: {
        month: monthSchema.optional(),
        category: categorySchema.optional(),
        limit: z.number().optional().describe("Most payments to return, 1 to 500. Default 100."),
      },
    },
    async ({ month, category, limit }) =>
      run(() => {
        const max = limit ?? 100;
        if (!Number.isInteger(max) || max < 1 || max > 500) {
          throw validation("Limit must be a whole number from 1 to 500.");
        }
        const categoryId = category !== undefined ? categories.resolve(category).id : undefined;
        const result = payments.list({ month, categoryId, limit: max });
        const names = new Map(categories.list().map((c) => [c.id, c.name]));
        return {
          month: result.month,
          tz: result.tz,
          payments: result.payments.map((p) => paymentOut(p, names)),
        };
      }, log),
  );

  server.registerTool(
    "update_payment",
    {
      description: "Change a payment's amount, category, note or time.",
      inputSchema: {
        id: z.string().describe("Payment id."),
        amount: amountSchema.optional(),
        category: categorySchema.optional(),
        note: z.string().optional().describe("New note. Empty string removes it."),
        paid_at: paidAtSchema.optional(),
      },
    },
    async ({ id, amount, category, note, paid_at }) =>
      run(() => {
        payments.get(id);
        const amountMinor = amount !== undefined ? rupeesToPaise(amount) : undefined;
        const categoryId = category !== undefined ? categories.resolve(category).id : undefined;
        const paidAt = paid_at !== undefined ? parsePaidAt(paid_at, timezone) : undefined;
        return paymentOut(payments.update(id, { amountMinor, categoryId, note, paidAt }));
      }, log),
  );

  server.registerTool(
    "delete_payment",
    { description: "Delete a payment.", inputSchema: { id: z.string().describe("Payment id.") } },
    async ({ id }) =>
      run(() => {
        const deleted = payments.remove(id);
        return { deleted: true, payment: paymentOut(deleted) };
      }, log),
  );

  server.registerTool(
    "get_month_summary",
    {
      description: "Total spent in a month, payment count, average per day, and totals per category.",
      inputSchema: { month: monthSchema.optional() },
    },
    async ({ month }) =>
      run(() => {
        const s = summary.month(month);
        const byId = new Map(categories.list().map((c) => [c.id, c]));
        return {
          month: s.month,
          tz: s.tz,
          total: paiseToRupees(s.totalMinor),
          payment_count: s.paymentCount,
          days_counted: s.daysCounted,
          average_per_day: paiseToRupees(s.averagePerDayMinor),
          by_category: s.byCategory.map((c) => ({
            category: byId.get(c.categoryId)?.name ?? null,
            category_id: c.categoryId,
            total: paiseToRupees(c.totalMinor),
            count: c.paymentCount,
            share: c.share,
          })),
        };
      }, log),
  );

  return server;
}

/** Handle one MCP HTTP request in stateless mode with plain JSON responses. */
export async function handleMcpRequest(
  req: Request,
  services: Services,
  log: (err: unknown) => void = console.error,
): Promise<Response> {
  // The transport requires clients to accept both JSON and SSE. Fill in a
  // missing or wildcard Accept so simple clients (curl) work too; responses
  // are always plain JSON here.
  const accept = req.headers.get("accept") ?? "";
  if (!(accept.includes("application/json") && accept.includes("text/event-stream"))) {
    const headers = new Headers(req.headers);
    headers.set("accept", "application/json, text/event-stream");
    req = new Request(req, { headers });
  }
  const server = buildMcpServer(services, log);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);
  try {
    return await transport.handleRequest(req);
  } finally {
    // Responses are complete JSON bodies, so the per-request server can go.
    void transport.close();
    void server.close();
  }
}
