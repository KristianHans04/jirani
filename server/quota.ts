export type ProviderId = "openrouter" | "workers-ai";

const DAY = 86_400_000;
const MINUTE = 60_000;

interface Bucket {
  key: string;
  expiresAt: number;
  limit: number;
}

function bucket(
  key: string,
  interval: number,
  limit: number,
  now = Date.now(),
): Bucket {
  const slot = Math.floor(now / interval);
  return {
    key: `${key}:${interval}:${slot}`,
    expiresAt: (slot + 1) * interval,
    limit,
  };
}

export async function reserve(db: D1Database, buckets: readonly Bucket[]) {
  // Every counter advances in one SQLite statement, or none do if a bucket is exhausted.
  const values = buckets.map(() => "(?, ?, ?)").join(", ");
  const result = await db
    .prepare(
      `WITH requested(key, expires_at, ceiling) AS (VALUES ${values})
       INSERT INTO usage_buckets (key, count, expires_at)
       SELECT key, 1, expires_at FROM requested
       WHERE NOT EXISTS (
         SELECT 1 FROM requested r JOIN usage_buckets b ON b.key = r.key
         WHERE b.count >= r.ceiling
       )
       ON CONFLICT(key) DO UPDATE SET count = usage_buckets.count + 1`,
    )
    .bind(
      ...buckets.flatMap(({ key, expiresAt, limit }) => [
        key,
        expiresAt,
        limit,
      ]),
    )
    .run();
  return result.meta.changes === buckets.length;
}

export function reserveSessionCreation(
  db: D1Database,
  browserKey: string,
  networkKey?: string,
) {
  const buckets = [
    bucket("issuance:global", MINUTE, 80),
    bucket("issuance:global", DAY, 2000),
    bucket(`issuance:browser:${browserKey}`, MINUTE, 12),
  ];
  if (networkKey)
    buckets.push(bucket(`issuance:network:${networkKey}`, MINUTE, 32));
  return reserve(db, buckets);
}

export function reserveTurn(
  db: D1Database,
  sessionId: string,
  browserId: string,
) {
  return reserve(db, [
    bucket("check-in:global", MINUTE, 150),
    bucket(`check-in:browser:${browserId}`, MINUTE, 25),
    bucket(`check-in:session:${sessionId}`, MINUTE, 15),
  ]);
}

export function reserveTranscribe(
  db: D1Database,
  sessionId: string,
  browserId: string,
) {
  return reserve(db, [
    bucket("transcribe:global", MINUTE, 120),
    bucket(`transcribe:browser:${browserId}`, MINUTE, 24),
    bucket(`transcribe:session:${sessionId}`, MINUTE, 12),
  ]);
}

export function reserveInference(
  db: D1Database,
  provider: ProviderId,
  browserId: string,
  sessionId: string,
  tier: "public" | "presenter",
) {
  return reserve(db, [
    bucket(
      `inference:${provider}:global:${tier}`,
      DAY,
      tier === "presenter" ? 100 : 500,
    ),
    bucket(
      `inference:${provider}:global:${tier}`,
      MINUTE,
      tier === "presenter" ? 10 : 40,
    ),
    bucket(
      `inference:${provider}:browser:${browserId}:${tier}`,
      DAY,
      tier === "presenter" ? 30 : 30,
    ),
    bucket(`inference:${provider}:browser:${browserId}:${tier}`, MINUTE, 10),
    bucket(`inference:${provider}:session:${sessionId}`, DAY, 25),
  ]);
}

export async function circuitIsOpen(db: D1Database, provider: ProviderId) {
  const openUntil = await db
    .prepare("SELECT open_until FROM provider_circuits WHERE provider = ?")
    .bind(provider)
    .first<number>("open_until");
  return (openUntil ?? 0) > Date.now();
}

export async function recordProviderResult(
  db: D1Database,
  provider: ProviderId,
  result: "ok" | "failure" | "unavailable",
) {
  if (result === "ok") {
    await db
      .prepare(
        "DELETE FROM provider_circuits WHERE provider = ? AND open_until <= ?",
      )
      .bind(provider, Date.now())
      .run();
    return;
  }
  const now = Date.now();
  const openUntil = result === "unavailable" ? now + 10 * MINUTE : 0;
  await db
    .prepare(
      `INSERT INTO provider_circuits (provider, failures, open_until) VALUES (?, 1, ?)
       ON CONFLICT(provider) DO UPDATE SET
         failures = CASE WHEN open_until > 0 AND open_until <= ? THEN 1 ELSE failures + 1 END,
         open_until = MAX(CASE WHEN provider_circuits.open_until > ? THEN provider_circuits.open_until ELSE 0 END,
           excluded.open_until,
           CASE WHEN provider_circuits.open_until = 0 AND failures >= 1 THEN ? ELSE 0 END)`,
    )
    .bind(provider, openUntil, now, now, now + 90_000)
    .run();
}

export async function cleanupExpired(db: D1Database, now = Date.now()) {
  await db.batch([
    db
      .prepare(
        "DELETE FROM demo_sessions WHERE id IN (SELECT id FROM demo_sessions WHERE expires_at <= ? LIMIT 128)",
      )
      .bind(now),
    db
      .prepare(
        "DELETE FROM usage_buckets WHERE key IN (SELECT key FROM usage_buckets WHERE expires_at <= ? LIMIT 512)",
      )
      .bind(now),
  ]);
}
