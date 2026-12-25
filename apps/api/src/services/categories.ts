import { randomUUID } from "node:crypto";
import { nameKey, type DB } from "../db.js";
import { AppError, notFound, validation } from "../errors.js";

export const RECENT_WINDOW_MS = 90 * 24 * 60 * 60 * 1000;

export interface Category {
  id: string;
  name: string;
  emoji: string;
  color: string;
  isDefault: boolean;
  position: number;
  recentCount: number;
}

interface CategoryRow {
  id: string;
  name: string;
  emoji: string;
  color: string;
  is_default: number;
  position: number;
  recent_count: number;
}

export interface CategoryInput {
  name: string;
  emoji: string;
  color: string;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
  return UUID_RE.test(value);
}

/** Character count in code points, so an emoji is not counted twice. */
function charCount(value: string): number {
  return [...value].length;
}

export function cleanName(value: string): string {
  const name = value.trim();
  if (name.length === 0) throw validation("Enter a name.");
  if (charCount(name) > 24) throw validation("Name can be at most 24 characters.");
  return name;
}

export function cleanEmoji(value: string): string {
  const emoji = value.trim();
  if (emoji.length === 0) throw validation("Pick an emoji.");
  if (charCount(emoji) > 16) throw validation("Emoji can be at most 16 characters.");
  return emoji;
}

export function cleanColor(value: string): string {
  const color = value.trim();
  if (!/^#[0-9a-fA-F]{6}$/.test(color)) throw validation("Colour must look like #RRGGBB.");
  return color.toUpperCase();
}

function toCategory(row: CategoryRow): Category {
  return {
    id: row.id,
    name: row.name,
    emoji: row.emoji,
    color: row.color,
    isDefault: row.is_default === 1,
    position: row.position,
    recentCount: row.recent_count,
  };
}

const SELECT = `
  SELECT c.id, c.name, c.emoji, c.color, c.is_default, c.position,
         (SELECT COUNT(*) FROM payments p WHERE p.category_id = c.id AND p.paid_at >= ? AND p.paid_at <= ?) AS recent_count
  FROM categories c`;

export class CategoryService {
  constructor(
    private readonly db: DB,
    private readonly now: () => number,
    /** Called after every successful write. */
    private readonly changed: () => void = () => {},
  ) {}

  /** Bounds of the "last 90 days" window, in the order the SELECT expects. */
  private recentWindow(): [number, number] {
    const now = this.now();
    return [now - RECENT_WINDOW_MS, now];
  }

  list(): Category[] {
    const rows = this.db.prepare(`${SELECT} ORDER BY c.position`).all(...this.recentWindow()) as CategoryRow[];
    return rows.map(toCategory);
  }

  /** Category by id, or null. A malformed id is simply not found. */
  find(id: string): Category | null {
    if (!isUuid(id)) return null;
    const row = this.db.prepare(`${SELECT} WHERE c.id = ?`).get(...this.recentWindow(), id.toLowerCase()) as
      | CategoryRow
      | undefined;
    return row ? toCategory(row) : null;
  }

  get(id: string): Category {
    const category = this.find(id);
    if (!category) throw notFound("Category not found.");
    return category;
  }

  getDefault(): Category {
    const row = this.db.prepare(`${SELECT} WHERE c.is_default = 1`).get(...this.recentWindow()) as CategoryRow;
    return toCategory(row);
  }

  /**
   * Category by id or by name (case-insensitive), for MCP tools. Unknown values
   * are a validation error that lists the valid names.
   */
  resolve(idOrName: string): Category {
    const value = idOrName.trim();
    const byId = this.find(value);
    if (byId) return byId;
    const row = this.db
      .prepare(`${SELECT} WHERE c.name_key = ?`)
      .get(...this.recentWindow(), nameKey(value)) as CategoryRow | undefined;
    if (row) return toCategory(row);
    const names = this.list().map((c) => c.name).join(", ");
    throw validation(`No category called "${value}". Valid categories: ${names}.`);
  }

  private assertNameFree(name: string, exceptId?: string): void {
    const row = this.db.prepare(`SELECT id FROM categories WHERE name_key = ?`).get(nameKey(name)) as
      | { id: string }
      | undefined;
    if (row && row.id !== exceptId) {
      throw new AppError("category_name_taken", "A category with this name already exists.");
    }
  }

  create(input: CategoryInput): Category {
    const name = cleanName(input.name);
    const emoji = cleanEmoji(input.emoji);
    const color = cleanColor(input.color);
    const id = randomUUID();
    this.db.transaction(() => {
      this.assertNameFree(name);
      // New categories go just before the default one, which stays last.
      const def = this.db.prepare(`SELECT id, position FROM categories WHERE is_default = 1`).get() as {
        id: string;
        position: number;
      };
      this.db.prepare(`UPDATE categories SET position = position + 1 WHERE id = ?`).run(def.id);
      this.db
        .prepare(
          `INSERT INTO categories (id, name, name_key, emoji, color, is_default, position, created_at)
           VALUES (?, ?, ?, ?, ?, 0, ?, ?)`,
        )
        .run(id, name, nameKey(name), emoji, color, def.position, this.now());
    })();
    this.changed();
    return this.get(id);
  }

  update(id: string, patch: Partial<CategoryInput>): Category {
    const existing = this.get(id);
    const name = patch.name !== undefined ? cleanName(patch.name) : undefined;
    const emoji = patch.emoji !== undefined ? cleanEmoji(patch.emoji) : undefined;
    const color = patch.color !== undefined ? cleanColor(patch.color) : undefined;
    if (name === undefined && emoji === undefined && color === undefined) {
      throw validation("Send at least one field to change.");
    }
    this.db.transaction(() => {
      if (name !== undefined) {
        this.assertNameFree(name, existing.id);
        this.db
          .prepare(`UPDATE categories SET name = ?, name_key = ? WHERE id = ?`)
          .run(name, nameKey(name), existing.id);
      }
      if (emoji !== undefined) this.db.prepare(`UPDATE categories SET emoji = ? WHERE id = ?`).run(emoji, existing.id);
      if (color !== undefined) this.db.prepare(`UPDATE categories SET color = ? WHERE id = ?`).run(color, existing.id);
    })();
    this.changed();
    return this.get(existing.id);
  }

  /** Move the category's payments to the default category, then delete it. */
  remove(id: string): { deleted: Category; movedCount: number; movedTo: Category } {
    const existing = this.get(id);
    if (existing.isDefault) {
      throw new AppError("default_category", `"${existing.name}" is the default category and can't be deleted.`);
    }
    const def = this.getDefault();
    let movedCount = 0;
    this.db.transaction(() => {
      movedCount = this.db
        .prepare(`UPDATE payments SET category_id = ?, updated_at = ? WHERE category_id = ?`)
        .run(def.id, this.now(), existing.id).changes;
      this.db.prepare(`DELETE FROM categories WHERE id = ?`).run(existing.id);
      // Keep positions 0..n-1 with the default last.
      const ids = this.db.prepare(`SELECT id FROM categories ORDER BY is_default, position`).all() as { id: string }[];
      const setPos = this.db.prepare(`UPDATE categories SET position = ? WHERE id = ?`);
      ids.forEach((row, i) => setPos.run(i, row.id));
    })();
    this.changed();
    return { deleted: existing, movedCount, movedTo: this.getDefault() };
  }
}
