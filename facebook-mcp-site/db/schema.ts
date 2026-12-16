import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const analyticsSnapshots = sqliteTable(
  "analytics_snapshots",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    ownerUserId: text("owner_user_id").notNull(),
    kind: text("kind").notNull(),
    capturedAt: integer("captured_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
    parametersJson: text("parameters_json").notNull(),
    payloadJson: text("payload_json").notNull(),
  },
  (table) => [
    index("idx_analytics_snapshots_owner_captured").on(
      table.ownerUserId,
      table.capturedAt,
    ),
  ],
);
