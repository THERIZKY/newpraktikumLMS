import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";

const connectionString = process.env.DIRECT_URL || process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DIRECT_URL atau DATABASE_URL belum dikonfigurasi.");
}

const pool = new Pool({ connectionString });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

const WEEKLY_COMPONENT_NAME = "Penilaian Mingguan";

async function main() {
  const practicums = await prisma.practicum.findMany({
    select: {
      id: true,
      code: true,
      name: true,
      gradingComponents: {
        select: {
          id: true,
          name: true,
          weight: true,
          isSystemLocked: true,
          systemType: true,
        },
      },
    },
  });

  let createdCount = 0;
  let skippedCount = 0;

  for (const practicum of practicums) {
    const existingWeekly = practicum.gradingComponents.find(
      (gc) => gc.systemType === "WEEKLY_ACCUMULATION" || gc.isSystemLocked
    );

    if (existingWeekly) {
      skippedCount++;
      continue;
    }

    const totalExistingWeight = practicum.gradingComponents.reduce(
      (sum, gc) => sum + Number(gc.weight),
      0
    );

    // If existing components already sum to >= 100% (1.0), start at 0 so total weight remains valid
    const initialWeight =
      totalExistingWeight >= 0.9999
        ? 0
        : Math.max(0, Math.round((1 - totalExistingWeight) * 10000) / 10000);

    await prisma.gradingComponent.create({
      data: {
        practicumId: practicum.id,
        name: WEEKLY_COMPONENT_NAME,
        weight: initialWeight,
        order: 0,
        isPerSession: false,
        aggregationMethod: null,
        maxScore: 100,
        isSystemLocked: true,
        systemType: "WEEKLY_ACCUMULATION",
      },
    });

    createdCount++;
    console.log(
      `[BACKFILL] Created "${WEEKLY_COMPONENT_NAME}" (weight=${Math.round(
        initialWeight * 100
      )}%) for ${practicum.code} — ${practicum.name}`
    );
  }

  console.log(
    `Backfill selesai: ${createdCount} praktikum ditambahkan, ${skippedCount} sudah memiliki komponen sistem.`
  );
}

main()
  .catch((err) => {
    console.error("Backfill gagal:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
    await pool.end();
  });
