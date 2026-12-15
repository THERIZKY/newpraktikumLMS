"use server";

import { updateTag, revalidateTag, revalidatePath } from "next/cache";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { AggregationMethod, Semester } from "@prisma/client";
import { sanitizeData } from "@/lib/serialize";
import { validateSessionAssistantAssignment } from "@/lib/assistants";
import { isWeeklySystemComponent, WEEKLY_COMPONENT_NAME } from "@/lib/grading";

export async function createPracticumAction(formData: {
  laboratoryId: string;
  name: string;
  code: string;
  description?: string;
  academicYear: string;
  semester: Semester;
  totalSessions: number;
  allowPerSessionAssistant?: boolean;
}) {
  const session = await auth();
  if (!session?.user || !["SYSTEM_ADMIN", "LAB_ADMIN"].includes(session.user.role)) {
    throw new Error("Akses ditolak.");
  }

  const normalizedCode = formData.code.trim().toUpperCase();
  const normalizedName = formData.name.trim();
  const academicYear = formData.academicYear.trim();

  if (!normalizedCode || !normalizedName || !academicYear) {
    throw new Error("Nama, kode praktikum, dan tahun akademik wajib diisi.");
  }

  const lab = await prisma.laboratory.findUnique({
    where: { id: formData.laboratoryId },
    select: { id: true, adminId: true },
  });
  if (!lab) {
    throw new Error("Laboratorium tidak ditemukan.");
  }
  if (session.user.role === "LAB_ADMIN" && lab.adminId !== session.user.id) {
    throw new Error("Anda hanya dapat membuka praktikum pada laboratorium yang ditugaskan ke akun Anda.");
  }

  const duplicate = await prisma.practicum.findUnique({
    where: {
      laboratoryId_code_academicYear_semester: {
        laboratoryId: formData.laboratoryId,
        code: normalizedCode,
        academicYear,
        semester: formData.semester,
      },
    },
  });
  if (duplicate) {
    throw new Error(
      `Praktikum dengan kode ${normalizedCode} pada semester ${formData.semester} ${academicYear} sudah terdaftar di laboratorium ini.`
    );
  }

  const practicum = await prisma.practicum.create({
    data: {
      laboratoryId: formData.laboratoryId,
      name: normalizedName,
      code: normalizedCode,
      description: formData.description?.trim() || null,
      academicYear,
      semester: formData.semester,
      totalSessions: Math.max(1, Math.min(30, Number(formData.totalSessions) || 10)),
      allowPerSessionAssistant: Boolean(formData.allowPerSessionAssistant),
    },
  });

  // Default Standard Grading Components (including locked system weekly accumulation column)
  await prisma.gradingComponent.createMany({
    data: [
      {
        practicumId: practicum.id,
        name: WEEKLY_COMPONENT_NAME,
        weight: 0.5,
        order: 0,
        isPerSession: false,
        aggregationMethod: null,
        maxScore: 100,
        isSystemLocked: true,
        systemType: "WEEKLY_ACCUMULATION",
      },
      {
        practicumId: practicum.id,
        name: "Tugas Akhir / Responsi",
        weight: 0.5,
        order: 1,
        isPerSession: false,
        maxScore: 100,
      },
    ],
  });

  // Default Grade Letter Mappings (A, AB, B, BC, C, D, E)
  await prisma.gradeLetterMapping.createMany({
    data: [
      { practicumId: practicum.id, letter: "A", minScore: 85, maxScore: 100, gradePoint: 4.0, order: 1 },
      { practicumId: practicum.id, letter: "AB", minScore: 80, maxScore: 84.99, gradePoint: 3.5, order: 2 },
      { practicumId: practicum.id, letter: "B", minScore: 70, maxScore: 79.99, gradePoint: 3.0, order: 3 },
      { practicumId: practicum.id, letter: "BC", minScore: 65, maxScore: 69.99, gradePoint: 2.5, order: 4 },
      { practicumId: practicum.id, letter: "C", minScore: 60, maxScore: 64.99, gradePoint: 2.0, order: 5 },
      { practicumId: practicum.id, letter: "D", minScore: 50, maxScore: 59.99, gradePoint: 1.0, order: 6 },
      { practicumId: practicum.id, letter: "E", minScore: 0, maxScore: 49.99, gradePoint: 0.0, order: 7 },
    ],
  });

  // Audit Log
  await prisma.auditLog.create({
    data: {
      userId: session.user.id,
      action: "CREATE_PRACTICUM",
      entityType: "Practicum",
      entityId: practicum.id,
      newValues: { name: practicum.name, code: practicum.code, year: practicum.academicYear },
    },
  });

  updateTag("practicums");
  updateTag("labs");
  updateTag(`lab-${formData.laboratoryId}`);
  updateTag("grades-overview");
  updateTag("system-stats");
  updateTag("audit-logs");
  if (lab.adminId) {
    updateTag(`lab-admin-stats-${lab.adminId}`);
    revalidateTag(`lab-admin-stats-${lab.adminId}`, "max");
  }
  revalidateTag("practicums", "max");
  revalidateTag("audit-logs", "max");

  return { success: true, data: practicum };
}

export async function saveGradingComponentAction(formData: {
  id?: string;
  practicumId: string;
  name: string;
  weight: number;
  order: number;
  isPerSession: boolean;
  aggregationMethod?: AggregationMethod;
  maxScore: number;
}) {
  const session = await auth();
  if (!session?.user || !["SYSTEM_ADMIN", "LAB_ADMIN"].includes(session.user.role)) {
    throw new Error("Akses ditolak.");
  }

  const name = formData.name.trim();
  if (!name) {
    throw new Error("Nama komponen penilaian tidak boleh kosong.");
  }
  if (!Number.isFinite(formData.weight) || formData.weight < 0 || formData.weight > 1) {
    throw new Error("Bobot nilai harus antara 0% hingga 100%.");
  }
  if (!Number.isFinite(formData.maxScore) || formData.maxScore <= 0) {
    throw new Error("Skor maksimal harus lebih dari 0.");
  }

  const practicum = await prisma.practicum.findUnique({
    where: { id: formData.practicumId },
    include: { laboratory: { select: { adminId: true } } },
  });
  if (!practicum) {
    throw new Error("Praktikum tidak ditemukan.");
  }
  if (
    session.user.role === "LAB_ADMIN" &&
    practicum.laboratory.adminId !== session.user.id
  ) {
    throw new Error("Anda hanya dapat mengubah skema penilaian laboratorium yang Anda kelola.");
  }

  let component;
  if (formData.id) {
    const existing = await prisma.gradingComponent.findFirst({
      where: { id: formData.id, practicumId: formData.practicumId },
    });
    if (!existing) {
      throw new Error("Komponen penilaian tidak ditemukan pada praktikum ini.");
    }

    if (isWeeklySystemComponent(existing)) {
      if (name !== existing.name) {
        throw new Error(
          `Nama komponen sistem "${existing.name}" tidak dapat diubah.`
        );
      }
      // System-locked weekly column only allows weight (%) changes
      component = await prisma.gradingComponent.update({
        where: { id: formData.id },
        data: {
          weight: formData.weight,
        },
      });
    } else {
      if (formData.weight <= 0) {
        throw new Error("Bobot nilai komponen kustom harus antara 1% hingga 100%.");
      }
      if (name.toLowerCase() === WEEKLY_COMPONENT_NAME.toLowerCase()) {
        throw new Error(
          `Nama "${WEEKLY_COMPONENT_NAME}" dicadangkan untuk kolom sistem otomatis.`
        );
      }
      component = await prisma.gradingComponent.update({
        where: { id: formData.id },
        data: {
          name,
          weight: formData.weight,
          order: formData.order,
          isPerSession: formData.isPerSession,
          aggregationMethod: formData.isPerSession ? formData.aggregationMethod || "AVERAGE" : null,
          maxScore: formData.maxScore,
        },
      });
    }
  } else {
    if (formData.weight <= 0) {
      throw new Error("Bobot nilai harus antara 1% hingga 100%.");
    }
    if (name.toLowerCase() === WEEKLY_COMPONENT_NAME.toLowerCase()) {
      throw new Error(
        `Nama "${WEEKLY_COMPONENT_NAME}" dicadangkan untuk kolom sistem otomatis.`
      );
    }
    component = await prisma.gradingComponent.create({
      data: {
        practicumId: formData.practicumId,
        name,
        weight: formData.weight,
        order: formData.order,
        isPerSession: formData.isPerSession,
        aggregationMethod: formData.isPerSession ? formData.aggregationMethod || "AVERAGE" : null,
        maxScore: formData.maxScore,
      },
    });
  }

  updateTag(`grading-schema-${formData.practicumId}`);
  updateTag(`grading-matrix-${formData.practicumId}`);
  updateTag(`grades-practicum-${formData.practicumId}`);
  updateTag(`practicum-${formData.practicumId}`);
  updateTag("grades-overview");
  updateTag("practicums");
  revalidateTag(`practicum-${formData.practicumId}`, "max");
  revalidateTag(`grades-practicum-${formData.practicumId}`, "max");
  revalidateTag("grades-overview", "max");
  revalidatePath(`/practicums/${formData.practicumId}`);
  revalidatePath(`/practicums/${formData.practicumId}/grades`);

  return { success: true, data: sanitizeData(component) };
}

export async function deleteGradingComponentAction(componentId: string, practicumId: string) {
  const session = await auth();
  if (!session?.user || !["SYSTEM_ADMIN", "LAB_ADMIN"].includes(session.user.role)) {
    throw new Error("Akses ditolak.");
  }

  const practicum = await prisma.practicum.findUnique({
    where: { id: practicumId },
    include: { laboratory: { select: { adminId: true } } },
  });
  if (!practicum) {
    throw new Error("Praktikum tidak ditemukan.");
  }
  if (
    session.user.role === "LAB_ADMIN" &&
    practicum.laboratory.adminId !== session.user.id
  ) {
    throw new Error("Anda hanya dapat menghapus komponen penilaian laboratorium yang Anda kelola.");
  }

  const existing = await prisma.gradingComponent.findFirst({
    where: { id: componentId, practicumId },
  });
  if (!existing) {
    throw new Error("Komponen penilaian tidak ditemukan pada praktikum ini.");
  }
  if (isWeeklySystemComponent(existing)) {
    throw new Error(
      `Komponen sistem "${existing.name}" tidak dapat dihapus.`
    );
  }

  await prisma.gradingComponent.delete({
    where: { id: componentId },
  });

  updateTag(`grading-schema-${practicumId}`);
  updateTag(`grading-matrix-${practicumId}`);
  updateTag(`grades-practicum-${practicumId}`);
  updateTag(`practicum-${practicumId}`);
  updateTag("grades-overview");
  updateTag("practicums");
  revalidateTag(`practicum-${practicumId}`, "max");
  revalidateTag(`grades-practicum-${practicumId}`, "max");
  revalidateTag("grades-overview", "max");
  revalidatePath(`/practicums/${practicumId}`);
  revalidatePath(`/practicums/${practicumId}/grades`);

  return { success: true };
}

export async function addPracticumParticipantsAction(payload: {
  practicumId: string;
  studentIds?: string[];
  identifiers?: string[];
}) {
  const session = await auth();
  if (!session?.user || !["SYSTEM_ADMIN", "LAB_ADMIN"].includes(session.user.role)) {
    throw new Error("Akses ditolak.");
  }

  const practicum = await prisma.practicum.findUnique({
    where: { id: payload.practicumId },
    include: {
      laboratory: { select: { adminId: true } },
      classes: { select: { id: true } },
    },
  });
  if (!practicum) {
    throw new Error("Praktikum tidak ditemukan.");
  }
  if (
    session.user.role === "LAB_ADMIN" &&
    practicum.laboratory.adminId !== session.user.id
  ) {
    throw new Error(
      "Anda hanya dapat mengelola peserta pada laboratorium yang ditugaskan ke akun Anda."
    );
  }

  let matchedStudents: { id: string; username: string; nim: string | null }[] = [];
  const notFoundIdentifiers: string[] = [];

  if (payload.identifiers && payload.identifiers.length > 0) {
    const cleanList = Array.from(
      new Set(payload.identifiers.map((s) => s.trim()).filter(Boolean))
    );
    const lowerMap = new Map(cleanList.map((raw) => [raw.toLowerCase(), raw]));

    const candidates = await prisma.user.findMany({
      where: {
        role: "STUDENT",
        isActive: true,
        OR: [
          { nim: { in: cleanList, mode: "insensitive" } },
          { username: { in: cleanList, mode: "insensitive" } },
        ],
      },
      select: { id: true, username: true, nim: true },
    });

    matchedStudents = candidates;

    const matchedKeys = new Set<string>();
    for (const c of candidates) {
      matchedKeys.add(c.username.toLowerCase());
      if (c.nim) matchedKeys.add(c.nim.toLowerCase());
    }
    for (const [lower, raw] of lowerMap.entries()) {
      if (!matchedKeys.has(lower)) {
        notFoundIdentifiers.push(raw);
      }
    }

    if (matchedStudents.length === 0) {
      throw new Error(
        `Tidak ada NIM/Username yang terdaftar sebagai mahasiswa aktif di sistem (${notFoundIdentifiers
          .slice(0, 5)
          .join(", ")}${
          notFoundIdentifiers.length > 5 ? "..." : ""
        }). Minta System Admin membuat akun mahasiswa tersebut terlebih dahulu di menu Kelola Pengguna.`
      );
    }
  } else if (payload.studentIds && payload.studentIds.length > 0) {
    const uniqueIds = Array.from(new Set(payload.studentIds.filter(Boolean)));
    matchedStudents = await prisma.user.findMany({
      where: {
        id: { in: uniqueIds },
        role: "STUDENT",
        isActive: true,
      },
      select: { id: true, username: true, nim: true },
    });

    if (matchedStudents.length === 0) {
      throw new Error(
        "Mahasiswa tidak ditemukan pada daftar System Admin atau berstatus nonaktif."
      );
    }
  } else {
    throw new Error("Pilih minimal satu mahasiswa untuk ditambahkan ke praktikum.");
  }

  const existing = await prisma.practicumParticipant.findMany({
    where: {
      practicumId: payload.practicumId,
      studentId: { in: matchedStudents.map((s) => s.id) },
    },
    select: { studentId: true },
  });
  const existingSet = new Set(existing.map((e) => e.studentId));
  const toCreate = matchedStudents.filter((s) => !existingSet.has(s.id));

  if (toCreate.length > 0) {
    await prisma.practicumParticipant.createMany({
      data: toCreate.map((s) => ({
        practicumId: payload.practicumId,
        studentId: s.id,
        addedById: session.user.id,
      })),
      skipDuplicates: true,
    });

    await prisma.auditLog.create({
      data: {
        userId: session.user.id,
        action: "ADD_PRACTICUM_PARTICIPANTS",
        entityType: "Practicum",
        entityId: payload.practicumId,
        newValues: {
          addedCount: toCreate.length,
          students: toCreate.map((s) => s.nim || s.username),
        },
      },
    });
  }

  updateTag(`practicum-participants-${payload.practicumId}`);
  updateTag(`practicum-${payload.practicumId}`);
  updateTag("practicums");
  updateTag("audit-logs");
  for (const cls of practicum.classes) {
    updateTag(`class-students-${cls.id}`);
    revalidateTag(`class-students-${cls.id}`, "max");
  }
  for (const s of toCreate) {
    revalidateTag(`student-dashboard-${s.id}`, "max");
    revalidateTag(`enrollments-${s.id}`, "max");
  }
  revalidateTag(`practicum-${payload.practicumId}`, "max");
  revalidateTag("practicums", "max");
  revalidateTag("audit-logs", "max");

  return {
    success: true,
    addedCount: toCreate.length,
    alreadyExistsCount: existingSet.size,
    notFoundIdentifiers,
  };
}

export async function removePracticumParticipantsAction(payload: {
  practicumId: string;
  studentIds: string[];
}) {
  const session = await auth();
  if (!session?.user || !["SYSTEM_ADMIN", "LAB_ADMIN"].includes(session.user.role)) {
    throw new Error("Akses ditolak.");
  }

  const uniqueIds = Array.from(new Set(payload.studentIds.filter(Boolean)));
  if (uniqueIds.length === 0) {
    throw new Error("Pilih minimal satu peserta untuk dikeluarkan dari praktikum.");
  }

  const practicum = await prisma.practicum.findUnique({
    where: { id: payload.practicumId },
    include: {
      laboratory: { select: { adminId: true } },
      classes: { select: { id: true } },
    },
  });
  if (!practicum) {
    throw new Error("Praktikum tidak ditemukan.");
  }
  if (
    session.user.role === "LAB_ADMIN" &&
    practicum.laboratory.adminId !== session.user.id
  ) {
    throw new Error(
      "Anda hanya dapat mengelola peserta pada laboratorium yang ditugaskan ke akun Anda."
    );
  }

  const removedCount = await prisma.$transaction(async (tx) => {
    // Also remove from any class shifts within this practicum so rosters remain consistent
    await tx.studentEnrollment.deleteMany({
      where: {
        studentId: { in: uniqueIds },
        practicumClass: { practicumId: payload.practicumId },
      },
    });

    const deleted = await tx.practicumParticipant.deleteMany({
      where: {
        practicumId: payload.practicumId,
        studentId: { in: uniqueIds },
      },
    });

    await tx.auditLog.create({
      data: {
        userId: session.user.id,
        action: "REMOVE_PRACTICUM_PARTICIPANTS",
        entityType: "Practicum",
        entityId: payload.practicumId,
        oldValues: { removedCount: deleted.count },
      },
    });

    return deleted.count;
  });

  updateTag(`practicum-participants-${payload.practicumId}`);
  updateTag(`practicum-${payload.practicumId}`);
  updateTag(`grading-matrix-${payload.practicumId}`);
  updateTag("practicums");
  updateTag("grades-overview");
  updateTag("audit-logs");
  for (const cls of practicum.classes) {
    updateTag(`class-${cls.id}`);
    updateTag(`class-students-${cls.id}`);
    updateTag(`grades-class-${cls.id}`);
    revalidateTag(`class-${cls.id}`, "max");
  }
  for (const studentId of uniqueIds) {
    revalidateTag(`student-dashboard-${studentId}`, "max");
    revalidateTag(`student-grades-${studentId}`, "max");
    revalidateTag(`enrollments-${studentId}`, "max");
  }
  revalidateTag(`practicum-${payload.practicumId}`, "max");
  revalidateTag("practicums", "max");
  revalidateTag("audit-logs", "max");

  return { success: true, removedCount };
}

async function getManagedPracticumForAssistantChange(practicumId: string) {
  const session = await auth();
  if (!session?.user || !["SYSTEM_ADMIN", "LAB_ADMIN"].includes(session.user.role)) {
    throw new Error("Akses ditolak.");
  }

  const practicum = await prisma.practicum.findUnique({
    where: { id: practicumId },
    include: {
      laboratory: { select: { id: true, adminId: true } },
      classes: {
        select: {
          id: true,
          sessions: { select: { id: true } },
          studentEnrollments: {
            where: { status: "ACTIVE" },
            select: { studentId: true },
          },
        },
      },
      assistantAssignments: { select: { assistantId: true } },
    },
  });
  if (!practicum) {
    throw new Error("Praktikum tidak ditemukan.");
  }
  if (
    session.user.role === "LAB_ADMIN" &&
    practicum.laboratory.adminId !== session.user.id
  ) {
    throw new Error("Anda hanya dapat mengelola asisten pada laboratorium yang Anda kelola.");
  }

  return { session, practicum };
}

function invalidatePracticumAssistantTags(
  practicum: Awaited<ReturnType<typeof getManagedPracticumForAssistantChange>>["practicum"],
  assistantIds: string[]
) {
  updateTag(`practicum-${practicum.id}`);
  updateTag(`practicum-assistants-${practicum.id}`);
  updateTag(`grading-matrix-${practicum.id}`);
  updateTag(`lab-${practicum.laboratory.id}`);
  updateTag("labs");
  updateTag("practicums");
  updateTag("grades-overview");
  updateTag("submissions");
  updateTag(`submissions-practicum-${practicum.id}`);
  updateTag("audit-logs");

  revalidateTag(`practicum-${practicum.id}`, "max");
  revalidateTag("practicums", "max");
  revalidateTag("submissions", "max");
  revalidateTag("audit-logs", "max");

  if (practicum.laboratory.adminId) {
    revalidateTag(`lab-admin-stats-${practicum.laboratory.adminId}`, "max");
  }

  const studentIds = new Set<string>();
  for (const cls of practicum.classes) {
    updateTag(`class-${cls.id}`);
    revalidateTag(`class-${cls.id}`, "max");
    for (const s of cls.sessions) {
      updateTag(`session-${s.id}`);
      revalidateTag(`session-${s.id}`, "max");
    }
    for (const enr of cls.studentEnrollments) {
      studentIds.add(enr.studentId);
    }
  }
  for (const assistantId of new Set(assistantIds)) {
    revalidateTag(`assistant-stats-${assistantId}`, "max");
  }
  for (const studentId of studentIds) {
    revalidateTag(`student-dashboard-${studentId}`, "max");
  }
}

export async function assignPracticumAssistantsAction(payload: {
  practicumId: string;
  assistantIds: string[];
}) {
  const uniqueIds = Array.from(
    new Set(payload.assistantIds.map((id) => id.trim()).filter(Boolean))
  );
  if (uniqueIds.length === 0) {
    throw new Error("Pilih minimal satu asisten untuk ditugaskan ke praktikum ini.");
  }

  const { session, practicum } = await getManagedPracticumForAssistantChange(
    payload.practicumId
  );

  const validAssistants = await prisma.user.findMany({
    where: {
      id: { in: uniqueIds },
      role: { in: ["ASSISTANT", "LAB_ADMIN"] },
      isActive: true,
    },
    select: { id: true, fullName: true },
  });
  if (validAssistants.length === 0) {
    throw new Error("Akun asisten tidak ditemukan atau berstatus nonaktif.");
  }

  const existingSet = new Set(practicum.assistantAssignments.map((a) => a.assistantId));
  const toCreate = validAssistants.filter((a) => !existingSet.has(a.id));

  if (toCreate.length > 0) {
    await prisma.assistantAssignment.createMany({
      data: toCreate.map((a) => ({
        practicumId: practicum.id,
        assistantId: a.id,
      })),
      skipDuplicates: true,
    });

    await prisma.auditLog.create({
      data: {
        userId: session.user.id,
        action: "ASSIGN_PRACTICUM_ASSISTANTS",
        entityType: "Practicum",
        entityId: practicum.id,
        newValues: {
          addedCount: toCreate.length,
          assistants: toCreate.map((a) => a.fullName),
        },
      },
    });
  }

  invalidatePracticumAssistantTags(
    practicum,
    validAssistants.map((a) => a.id)
  );

  return { success: true, addedCount: toCreate.length };
}

export async function removePracticumAssistantAction(payload: {
  practicumId: string;
  assistantId: string;
}) {
  const { session, practicum } = await getManagedPracticumForAssistantChange(
    payload.practicumId
  );

  await prisma.$transaction(async (tx) => {
    const deleted = await tx.assistantAssignment.deleteMany({
      where: {
        practicumId: practicum.id,
        assistantId: payload.assistantId,
      },
    });
    if (deleted.count === 0) {
      throw new Error("Penugasan asisten tidak ditemukan pada praktikum ini.");
    }

    // Clear any per-session assignments held by this assistant in this practicum
    await tx.session.updateMany({
      where: {
        assistantId: payload.assistantId,
        practicumClass: { practicumId: practicum.id },
      },
      data: { assistantId: null },
    });

    await tx.auditLog.create({
      data: {
        userId: session.user.id,
        action: "REMOVE_PRACTICUM_ASSISTANT",
        entityType: "Practicum",
        entityId: practicum.id,
        oldValues: { assistantId: payload.assistantId },
      },
    });
  });

  invalidatePracticumAssistantTags(practicum, [payload.assistantId]);

  return { success: true };
}

export async function replacePracticumAssistantAction(payload: {
  practicumId: string;
  currentAssistantId: string;
  newAssistantId: string;
}) {
  if (!payload.newAssistantId || payload.newAssistantId === payload.currentAssistantId) {
    throw new Error("Pilih asisten pengganti yang berbeda.");
  }

  const { session, practicum } = await getManagedPracticumForAssistantChange(
    payload.practicumId
  );

  const newAssistant = await prisma.user.findFirst({
    where: {
      id: payload.newAssistantId,
      role: { in: ["ASSISTANT", "LAB_ADMIN"] },
      isActive: true,
    },
    select: { id: true, fullName: true },
  });
  if (!newAssistant) {
    throw new Error("Akun asisten pengganti tidak ditemukan atau tidak aktif.");
  }

  await prisma.$transaction(async (tx) => {
    const deleted = await tx.assistantAssignment.deleteMany({
      where: {
        practicumId: practicum.id,
        assistantId: payload.currentAssistantId,
      },
    });
    if (deleted.count === 0) {
      throw new Error("Penugasan asisten saat ini tidak ditemukan pada praktikum ini.");
    }

    await tx.assistantAssignment.upsert({
      where: {
        assistantId_practicumId: {
          assistantId: payload.newAssistantId,
          practicumId: practicum.id,
        },
      },
      update: { assignedAt: new Date() },
      create: {
        assistantId: payload.newAssistantId,
        practicumId: practicum.id,
      },
    });

    // Transfer any per-session assignments in this practicum to the replacement assistant
    await tx.session.updateMany({
      where: {
        assistantId: payload.currentAssistantId,
        practicumClass: { practicumId: practicum.id },
      },
      data: { assistantId: payload.newAssistantId },
    });

    await tx.auditLog.create({
      data: {
        userId: session.user.id,
        action: "REPLACE_PRACTICUM_ASSISTANT",
        entityType: "Practicum",
        entityId: practicum.id,
        oldValues: { assistantId: payload.currentAssistantId },
        newValues: { assistantId: payload.newAssistantId, assistantName: newAssistant.fullName },
      },
    });
  });

  invalidatePracticumAssistantTags(practicum, [
    payload.currentAssistantId,
    payload.newAssistantId,
  ]);

  return { success: true };
}

export async function togglePracticumPerSessionAssistantAction(payload: {
  practicumId: string;
  allowPerSessionAssistant: boolean;
}) {
  const { session, practicum } = await getManagedPracticumForAssistantChange(
    payload.practicumId
  );

  await prisma.practicum.update({
    where: { id: practicum.id },
    data: { allowPerSessionAssistant: payload.allowPerSessionAssistant },
  });

  await prisma.auditLog.create({
    data: {
      userId: session.user.id,
      action: "TOGGLE_PER_SESSION_ASSISTANT",
      entityType: "Practicum",
      entityId: practicum.id,
      oldValues: { allowPerSessionAssistant: practicum.allowPerSessionAssistant },
      newValues: { allowPerSessionAssistant: payload.allowPerSessionAssistant },
    },
  });

  invalidatePracticumAssistantTags(
    practicum,
    practicum.assistantAssignments.map((a) => a.assistantId)
  );

  return { success: true, allowPerSessionAssistant: payload.allowPerSessionAssistant };
}

export async function assignSessionAssistantAction(payload: {
  sessionId: string;
  assistantId: string | null;
}) {
  const session = await auth();
  if (!session?.user || !["SYSTEM_ADMIN", "LAB_ADMIN"].includes(session.user.role)) {
    throw new Error("Akses ditolak.");
  }

  const sess = await prisma.session.findUnique({
    where: { id: payload.sessionId },
    include: {
      practicumClass: {
        include: {
          studentEnrollments: {
            where: { status: "ACTIVE" },
            select: { studentId: true },
          },
          practicum: {
            include: {
              laboratory: { select: { id: true, adminId: true } },
              assistantAssignments: { select: { assistantId: true } },
            },
          },
        },
      },
    },
  });
  if (!sess) {
    throw new Error("Sesi pertemuan tidak ditemukan.");
  }

  const practicum = sess.practicumClass.practicum;
  if (
    session.user.role === "LAB_ADMIN" &&
    practicum.laboratory.adminId !== session.user.id
  ) {
    throw new Error("Anda hanya dapat mengatur asprak sesi pada laboratorium yang Anda kelola.");
  }

  const normalizedAssistantId = payload.assistantId?.trim() || null;
  const validationError = validateSessionAssistantAssignment({
    allowPerSessionAssistant: practicum.allowPerSessionAssistant,
    assistantId: normalizedAssistantId,
    practicumAssistantIds: practicum.assistantAssignments.map((a) => a.assistantId),
  });
  if (validationError) {
    throw new Error(validationError);
  }

  await prisma.session.update({
    where: { id: sess.id },
    data: { assistantId: normalizedAssistantId },
  });

  updateTag(`session-${sess.id}`);
  updateTag(`class-${sess.practicumClassId}`);
  updateTag(`practicum-${practicum.id}`);
  revalidateTag(`session-${sess.id}`, "max");
  revalidateTag(`class-${sess.practicumClassId}`, "max");
  revalidateTag(`practicum-${practicum.id}`, "max");

  const affectedAssistants = new Set<string>();
  if (sess.assistantId) affectedAssistants.add(sess.assistantId);
  if (normalizedAssistantId) affectedAssistants.add(normalizedAssistantId);
  for (const asprakId of affectedAssistants) {
    revalidateTag(`assistant-stats-${asprakId}`, "max");
  }
  for (const enr of sess.practicumClass.studentEnrollments) {
    revalidateTag(`student-dashboard-${enr.studentId}`, "max");
  }

  return { success: true };
}
