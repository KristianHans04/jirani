import { readFileSync } from "node:fs";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";

export function createTestDb() {
  const sqlite = new DatabaseSync(":memory:");
  for (const name of [
    "0001_demo.sql",
    "0002_seed_catalogue.sql",
    "0003_conversation_scope.sql",
    "0004_photography_resource.sql",
  ]) {
    sqlite.exec(
      readFileSync(new URL(`../migrations/${name}`, import.meta.url), "utf8"),
    );
  }
  function prepare(query: string) {
    const statement = sqlite.prepare(query);
    function bind(...args: SQLInputValue[]) {
      return {
        run: async () => ({
          meta: { changes: Number(statement.run(...args).changes) },
        }),
        all: async () => ({ results: statement.all(...args) }),
        first: async (column?: string) => {
          const row = statement.get(...args);
          return column ? (row?.[column] ?? null) : (row ?? null);
        },
      };
    }
    return { ...bind(), bind };
  }
  const binding = {
    prepare,
    batch: async (
      statements: ReturnType<ReturnType<typeof prepare>["bind"]>[],
    ) => {
      sqlite.exec("BEGIN");
      try {
        const pending = statements.map((statement) => statement.run());
        const result = await Promise.all(pending);
        sqlite.exec("COMMIT");
        return result;
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      }
    },
  };
  // The adapter exposes the subset of the D1 protocol in use, backed by the real SQL.
  return { db: binding as unknown as D1Database, close: () => sqlite.close() };
}
