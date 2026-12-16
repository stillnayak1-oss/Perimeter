import type { PrismaClient } from '@prisma/client';

/**
 * Ensures monthly range partitions on `activity_points` exist for the current
 * month and the next 2 months so GPS points do not accumulate in the default partition.
 */
export async function ensureActivityPointPartitions(
  prisma: PrismaClient,
  referenceDate: Date = new Date(),
): Promise<void> {
  for (let offset = 0; offset <= 2; offset++) {
    const start = new Date(
      Date.UTC(referenceDate.getUTCFullYear(), referenceDate.getUTCMonth() + offset, 1),
    );
    const end = new Date(
      Date.UTC(referenceDate.getUTCFullYear(), referenceDate.getUTCMonth() + offset + 1, 1),
    );
    const yyyy = start.getUTCFullYear();
    const mm = String(start.getUTCMonth() + 1).padStart(2, '0');
    const tableName = `activity_points_${yyyy}_${mm}`;
    const fromStr = start.toISOString().slice(0, 10);
    const toStr = end.toISOString().slice(0, 10);

    // Note: if default partition already holds rows for this range, Postgres rejects
    // attaching a new partition cleanly; catch and ignore so boot never fails.
    try {
      await prisma.$executeRawUnsafe(
        `CREATE TABLE IF NOT EXISTS "${tableName}" PARTITION OF "activity_points" FOR VALUES FROM ('${fromStr}') TO ('${toStr}')`,
      );
    } catch {
      // Partition may already exist or overlap existing default rows
    }
  }
}

/**
 * Runs periodic database maintenance: partition creation, expired sessions,
 * GPS retention pruning, expired territory shields, and inactive territory decay.
 */
export async function runDatabaseMaintenance(
  prisma: PrismaClient,
  gpsRetentionDays: number,
): Promise<void> {
  await ensureActivityPointPartitions(prisma);

  const retentionCutoff = new Date(Date.now() - gpsRetentionDays * 86_400_000);
  await prisma.session.deleteMany({
    where: {
      OR: [{ expiresAt: { lt: new Date() } }, { revokedAt: { not: null } }],
    },
  });

  await prisma.$executeRawUnsafe(
    `DELETE FROM activity_points WHERE recorded_at < $1`,
    retentionCutoff,
  );

  // Expire capture protection shields whose protected_until timestamp has passed
  await prisma.$executeRawUnsafe(
    `UPDATE territories
     SET status = 'active'::"TerritoryStatus",
         protected_until = NULL,
         updated_at = NOW()
     WHERE status = 'protected'::"TerritoryStatus"
       AND protected_until IS NOT NULL
       AND protected_until <= NOW()`,
  );

  // Mark territories inactive for 30+ days as decaying
  await prisma.$executeRawUnsafe(
    `UPDATE territories
     SET status = 'decaying'::"TerritoryStatus",
         updated_at = NOW()
     WHERE status = 'active'::"TerritoryStatus"
       AND last_expanded_at IS NOT NULL
       AND last_expanded_at < NOW() - INTERVAL '30 days'`,
  );
}
