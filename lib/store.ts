import "server-only";
import fs from "node:fs";
import path from "node:path";
import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { DataSet, KEYS, SOURCE_TABLES, TableName } from "./types";
import { DEFAULT_PLANS, DEFAULT_TASKS } from "./seed-app";

// Two interchangeable stores with the same interface:
//  - Supabase (production): set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.
//  - Local JSON file (development / no keys): .data/db.json, created from data/original.json.
// Source tables keep duplicate import rows exactly as supplied; de-duplication happens in lib/metrics.ts.

const ALL_TABLES: TableName[] = [...SOURCE_TABLES, "tasks", "campaign_plans", "activity_log"];
const ORIGINAL = path.join(process.cwd(), "data", "original.json");

function readOriginal(): DataSet {
  const src = JSON.parse(fs.readFileSync(ORIGINAL, "utf8"));
  return { ...src, tasks: DEFAULT_TASKS, campaign_plans: DEFAULT_PLANS, activity_log: [] } as DataSet;
}

export interface Store {
  kind: "supabase" | "local";
  loadAll(): Promise<DataSet>;
  insert(table: TableName, rows: Record<string, unknown>[]): Promise<void>;
  update(table: TableName, key: string, patch: Record<string, unknown>): Promise<number>;
  remove(table: TableName, key: string): Promise<number>;
  reset(): Promise<void>;
}

// ---------- local file store ----------
const LOCAL_FILE = path.join(process.cwd(), ".data", "db.json");
class LocalStore implements Store {
  kind = "local" as const;
  private read(): DataSet {
    if (!fs.existsSync(LOCAL_FILE)) {
      fs.mkdirSync(path.dirname(LOCAL_FILE), { recursive: true });
      fs.writeFileSync(LOCAL_FILE, JSON.stringify(readOriginal()));
    }
    return JSON.parse(fs.readFileSync(LOCAL_FILE, "utf8"));
  }
  private write(d: DataSet) { fs.writeFileSync(LOCAL_FILE, JSON.stringify(d)); }
  async loadAll() { return this.read(); }
  async insert(table: TableName, rows: Record<string, unknown>[]) {
    const d = this.read(); (d[table] as unknown[]).push(...rows); this.write(d);
  }
  async update(table: TableName, key: string, patch: Record<string, unknown>) {
    const d = this.read(); const k = KEYS[table]; let n = 0;
    (d[table] as Record<string, unknown>[]).forEach((r) => { if (r[k] === key) { Object.assign(r, patch); n++; } });
    this.write(d); return n;
  }
  async remove(table: TableName, key: string) {
    const d = this.read(); const k = KEYS[table];
    const before = (d[table] as unknown[]).length;
    (d as Record<string, unknown>)[table] = (d[table] as Record<string, unknown>[]).filter((r) => r[k] !== key);
    this.write(d); return before - (d[table] as unknown[]).length;
  }
  async reset() { fs.mkdirSync(path.dirname(LOCAL_FILE), { recursive: true }); this.write(readOriginal()); }
}

// ---------- Supabase store ----------
const PAGE = 1000;
class SupabaseStore implements Store {
  kind = "supabase" as const;
  constructor(private sb: SupabaseClient) {}
  private async selectAll(table: TableName) {
    // First page also returns the total count (a GET, so errors come back with a readable message).
    const first = await this.sb.from(table).select("*", { count: "exact" }).order("_row", { ascending: true }).range(0, PAGE - 1);
    if (first.error) {
      const e = first.error as { message?: string; code?: string; hint?: string; details?: string };
      const msg = e.message || e.details || e.hint || e.code || "request refused";
      const help = /does not exist|relation|42P01|PGRST205/i.test(`${msg} ${e.code}`) ? " (the tables don't exist yet: run supabase/schema.sql in the Supabase SQL Editor)"
        : /JWT|apikey|Invalid API key|401|permission|42501/i.test(`${msg} ${e.code}`) ? " (check SUPABASE_SERVICE_ROLE_KEY is the secret/service_role key)" : "";
      throw new Error(`${table}: ${msg}${help}`);
    }
    const total = first.count ?? first.data?.length ?? 0;
    const pages = Math.ceil(total / PAGE);
    const rest = await Promise.all(
      Array.from({ length: Math.max(0, pages - 1) }, (_, i) => this.sb.from(table).select("*").order("_row", { ascending: true }).range((i + 1) * PAGE, (i + 1) * PAGE + PAGE - 1)),
    );
    const rows: Record<string, unknown>[] = [...(first.data ?? [])];
    for (const r of rest) { if (r.error) throw new Error(`${table}: ${r.error.message || r.error.code}`); rows.push(...(r.data ?? [])); }
    return rows.map(({ _row, ...rest }) => rest);
  }
  async loadAll() {
    const entries = await Promise.all(ALL_TABLES.map(async (t) => [t, await this.selectAll(t)] as const));
    return Object.fromEntries(entries) as unknown as DataSet;
  }
  async insert(table: TableName, rows: Record<string, unknown>[]) {
    for (let i = 0; i < rows.length; i += 500) {
      const { error } = await this.sb.from(table).insert(rows.slice(i, i + 500));
      if (error) throw new Error(`${table}: ${error.message}`);
    }
  }
  async update(table: TableName, key: string, patch: Record<string, unknown>) {
    const { data, error } = await this.sb.from(table).update(patch).eq(KEYS[table], key).select(KEYS[table]);
    if (error) throw new Error(`${table}: ${error.message}`); return data?.length ?? 0;
  }
  async remove(table: TableName, key: string) {
    const { data, error } = await this.sb.from(table).delete().eq(KEYS[table], key).select(KEYS[table]);
    if (error) throw new Error(`${table}: ${error.message}`); return data?.length ?? 0;
  }
  async reset() {
    const d = readOriginal();
    for (const t of ALL_TABLES) {
      const { error } = await this.sb.from(t).delete().gte("_row", 0);
      if (error) throw new Error(`${t}: ${error.message}`);
    }
    for (const t of ALL_TABLES) await this.insert(t, d[t] as unknown as Record<string, unknown>[]);
  }
}

let cached: Store | null = null;
export function getStore(): Store {
  if (cached) return cached;
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  cached = url && key ? new SupabaseStore(createClient(url, key, { auth: { persistSession: false } })) : new LocalStore();
  return cached;
}
