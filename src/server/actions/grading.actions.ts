"use server";

import { updateTag, revalidateTag, revalidatePath } from "next/cache";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { calculateStudentGrade } from "@/server/services/grading.service";
import {
  isWeeklySystemComponent,
  validateSessionGradingComponentsPayload,
} from "@/lib/grading";
import { sanitizeData } from "@/lib/serialize";
import { isValidUuid } from "@/lib/utils";

export async function saveGradeScoreAction(formData: {
  studentEnrollmentId: string;
  gradingComponentId: string;
  sessionId?: string;
  score: number;
  feedback?: string;
  practicumId: string;
  classId?: string;
}) {
  const session = await auth();
  if (!session?.user) {
    throw new Error("Akses ditolak.");
  }
  if (session.user.role === "SYSTEM_ADMIN") {
    throw new Error(
      "System Admin hanya memiliki akses lihat (read-only) untuk skor nilai mahasiswa."
    );
  }
  if (!["ASSISTANT", "LAB_ADMIN"].includes(session.user.role)) {
    throw new Error("Akses ditolak.");
  }

  if (!Number.isFinite(formData.score) || formData.score < 0) {
    throw new Error("Skor nilai harus berupa angka >= 0.");
  }

  const [enrollment, component] = await Promise.all([
    prisma.studentEnrollment.findUnique({
      where: { id: formData.studentEnrollmentId },
      include: {
        practicumClass: {
          include: {
            practicum: {
              include: {
                laboratory: { select: { adminId: true } },
                assistantAssignments: { select: { assistantId: true } },
              },
            },
          },
        },
      },
    }),
    prisma.gradingComponent.findUnique({
      where: { id: formData.gradingComponentId },
      select: {
        id: true,
        practicumId: true,
        maxScore: true,
        isSystemLocked: true,
        systemType: true,
      },
    }),
  ]);

  if (!enrollment || !component) {
    throw new Error("Data praktikan atau komponen penilaian tidak ditemukan.");
  }

  if (isWeeklySystemComponent(component)) {
    throw new Error(
      "Kolom 'Penilaian Mingguan' dihitung otomatis dari penilaian per pertemuan dan tidak dapat diedit manual."
    );
  }

  const practicumId = enrollment.practicumClass.practicumId;
  if (component.practicumId !== practicumId || practicumId !== formData.practicumId) {
    throw new Error("Komponen penilaian tidak cocok dengan praktikum mahasiswa.");
  }

  const maxScore = Number(component.maxScore) || 100;
  if (formData.score > maxScore) {
    throw new Error(`Skor tidak boleh melebihi skor maksimal komponen (${maxScore}).`);
  }

  if (
    session.user.role === "LAB_ADMIN" &&
    enrollment.practicumClass.practicum.laboratory.adminId !== session.user.id
  ) {
    throw new Error("Anda hanya dapat menilai praktikum pada laboratorium yang Anda kelola.");
  }

  if (
    session.user.role === "ASSISTANT" &&
    !enrollment.practicumClass.practicum.assistantAssignments.some(
      (a) => a.assistantId === session.user.id
    )
  ) {
    throw new Error("Anda hanya dapat menilai mahasiswa pada praktikum yang Anda ampu.");
  }

  if (formData.sessionId) {
    const sess = await prisma.session.findFirst({
      where: {
        id: formData.sessionId,
        practicumClassId: enrollment.practicumClassId,
      },
      select: { id: true },
    });
    if (!sess) {
      throw new Error("Sesi pertemuan tidak sesuai dengan kelompok mahasiswa.");
    }
  }

  // Find existing grade for this component (and session if per-session)
  const existing = await prisma.grade.findFirst({
    where: {
      studentEnrollmentId: formData.studentEnrollmentId,
      gradingComponentId: formData.gradingComponentId,
      sessionId: formData.sessionId || null,
    },
  });

  let grade;
  if (existing) {
    grade = await prisma.grade.update({
      where: { id: existing.id },
      data: {
        score: formData.score,
        feedback: formData.feedback !== undefined ? formData.feedback : existing.feedback,
        gradedBy: session.user.id,
        gradedAt: new Date(),
      },
    });
  } else {
    grade = await prisma.grade.create({
      data: {
        studentEnrollmentId: formData.studentEnrollmentId,
        gradingComponentId: formData.gradingComponentId,
        sessionId: formData.sessionId || null,
        score: formData.score,
        feedback: formData.feedback || null,
        gradedBy: session.user.id,
      },
    });
  }

  const resolvedClassId = formData.classId || enrollment.practicumClassId;
  updateTag(`grades-class-${resolvedClassId}`);
  updateTag(`grades-practicum-${practicumId}`);
  updateTag(`grading-matrix-${practicumId}`);
  updateTag(`practicum-${practicumId}`);
  revalidateTag(`practicum-${practicumId}`, "max");
  revalidateTag(`grades-practicum-${practicumId}`, "max");
  revalidateTag(`student-grades-${enrollment.studentId}`, "max");
  revalidateTag(`student-dashboard-${enrollment.studentId}`, "max");
  revalidatePath(`/practicums/${practicumId}/grades`);

  return { success: true, data: sanitizeData(grade) };
}

export async function saveSessionGradingComponentsAction(formData: {
  practicumId: string;
  components: { id?: string; name: string; weight: number }[];
}) {
  const session = await auth();
  if (
    !session?.user ||
    !["SYSTEM_ADMIN", "LAB_ADMIN"].includes(session.user.role)
  ) {
    throw new Error(
      "Hanya System Admin atau Admin Laboratorium yang berhak mengelola komponen penilaian sesi."
    );
  }
  if (!isValidUuid(formData.practicumId)) {
    throw new Error("ID praktikum tidak valid.");
  }

  const validated = validateSessionGradingComponentsPayload(formData.components);
  if ("error" in validated) {
    throw new Error(validated.error);
  }

  const practicum = await prisma.practicum.findUnique({
    where: { id: formData.practicumId },
    include: {
      laboratory: { select: { adminId: true } },
      sessionGradingComponents: { select: { id: true, name: true, weight: true } },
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
      "Anda hanya dapat mengelola komponen penilaian sesi pada laboratorium yang Anda kelola."
    );
  }

  const existingIds = new Set(practicum.sessionGradingComponents.map((c) => c.id));
  const incomingExistingIds = new Set<string>();

  for (const item of validated.normalized) {
    if (item.id) {
      if (!existingIds.has(item.id)) {
        throw new Error("Komponen sesi tidak valid untuk praktikum ini.");
      }
      incomingExistingIds.add(item.id);
    }
  }

  const idsToDelete = practicum.sessionGradingComponents
    .map((c) => c.id)
    .filter((id) => !incomingExistingIds.has(id));

  const saved = await prisma.$transaction(async (tx) => {
    if (idsToDelete.length > 0) {
      await tx.sessionGradingComponent.deleteMany({
        where: { id: { in: idsToDelete }, practicumId: practicum.id },
      });
    }

    const result = [];
    for (const item of validated.normalized) {
      if (item.id) {
        const updated = await tx.sessionGradingComponent.update({
          where: { id: item.id },
          data: {
            name: item.name,
            weight: item.weight,
            order: item.order,
          },
        });
        result.push(updated);
      } else {
        const created = await tx.sessionGradingComponent.create({
          data: {
            practicumId: practicum.id,
            name: item.name,
            weight: item.weight,
            order: item.order,
          },
        });
        result.push(created);
      }
    }

    await tx.auditLog.create({
      data: {
        userId: session.user.id,
        action: "UPDATE_SESSION_GRADING_COMPONENTS",
        entityType: "Practicum",
        entityId: practicum.id,
        oldValues: practicum.sessionGradingComponents.map((c) => ({
          name: c.name,
          weight: Number(c.weight),
        })),
        newValues: validated.normalized.map((c) => ({
          name: c.name,
          weight: c.weight,
        })),
      },
    });

    return result;
  });

  updateTag(`practicum-${practicum.id}`);
  updateTag(`grading-schema-${practicum.id}`);
  updateTag(`grading-matrix-${practicum.id}`);
  updateTag(`grades-practicum-${practicum.id}`);
  updateTag("grades-overview");
  updateTag("audit-logs");
  revalidateTag(`practicum-${practicum.id}`, "max");
  revalidateTag(`grading-matrix-${practicum.id}`, "max");
  revalidateTag(`grades-practicum-${practicum.id}`, "max");
  revalidateTag("audit-logs", "max");

  const studentIds = new Set<string>();
  for (const cls of practicum.classes) {
    updateTag(`class-${cls.id}`);
    updateTag(`sessions-${cls.id}`);
    updateTag(`grades-class-${cls.id}`);
    for (const s of cls.sessions) {
      updateTag(`session-${s.id}`);
      updateTag(`session-grading-${s.id}`);
      revalidatePath(
        `/practicums/${practicum.id}/classes/${cls.id}/sessions/${s.id}`
      );
    }
    for (const enr of cls.studentEnrollments) {
      studentIds.add(enr.studentId);
    }
  }
  for (const studentId of studentIds) {
    revalidateTag(`student-grades-${studentId}`, "max");
    revalidateTag(`student-dashboard-${studentId}`, "max");
  }
  revalidatePath(`/practicums/${practicum.id}/grades`);

  return { success: true, data: sanitizeData(saved) };
}

export async function saveBulkSessionGradesAction(formData: {
  sessionId: string;
  records: {
    studentEnrollmentId: string;
    componentId: string;
    score: number;
  }[];
}) {
  const session = await auth();
  if (!session?.user) {
    throw new Error("Akses ditolak.");
  }
  if (session.user.role === "SYSTEM_ADMIN") {
    throw new Error(
      "System Admin hanya memiliki akses lihat (read-only) untuk skor nilai mahasiswa."
    );
  }
  if (!["LAB_ADMIN", "ASSISTANT"].includes(session.user.role)) {
    throw new Error("Akses ditolak.");
  }
  if (!isValidUuid(formData.sessionId)) {
    throw new Error("ID sesi pertemuan tidak valid.");
  }

  const sess = await prisma.session.findUnique({
    where: { id: formData.sessionId },
    include: {
      practicumClass: {
        include: {
          practicum: {
            include: {
              laboratory: { select: { adminId: true } },
              assistantAssignments: { select: { assistantId: true } },
              sessionGradingComponents: { select: { id: true } },
            },
          },
          studentEnrollments: {
            where: { status: "ACTIVE" },
            select: { id: true, studentId: true },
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
    throw new Error(
      "Anda hanya dapat menilai sesi pada laboratorium yang Anda kelola."
    );
  }
  if (
    session.user.role === "ASSISTANT" &&
    !practicum.assistantAssignments.some((a) => a.assistantId === session.user.id)
  ) {
    throw new Error(
      "Anda hanya dapat menilai sesi pada praktikum yang Anda ampu."
    );
  }

  if (practicum.sessionGradingComponents.length === 0) {
    throw new Error(
      "Komponen penilaian per pertemuan belum diatur untuk praktikum ini."
    );
  }

  const validEnrollmentMap = new Map(
    sess.practicumClass.studentEnrollments.map((e) => [e.id, e.studentId])
  );
  const validComponentIds = new Set(
    practicum.sessionGradingComponents.map((c) => c.id)
  );

  const sanitizedRecords: {
    studentEnrollmentId: string;
    componentId: string;
    score: number;
  }[] = [];

  for (const rec of formData.records) {
    if (!validEnrollmentMap.has(rec.studentEnrollmentId)) continue;
    if (!validComponentIds.has(rec.componentId)) {
      throw new Error("Terdapat komponen penilaian sesi yang tidak valid.");
    }
    const score = Math.round(Number(rec.score) * 100) / 100;
    if (!Number.isFinite(score) || score < 0 || score > 100) {
      throw new Error("Skor penilaian per pertemuan harus berada di rentang 0 hingga 100.");
    }
    sanitizedRecords.push({
      studentEnrollmentId: rec.studentEnrollmentId,
      componentId: rec.componentId,
      score,
    });
  }

  if (sanitizedRecords.length === 0) {
    throw new Error("Tidak ada data penilaian mahasiswa yang valid untuk disimpan.");
  }

  await prisma.$transaction(async (tx) => {
    for (const rec of sanitizedRecords) {
      await tx.sessionGrade.upsert({
        where: {
          sessionId_studentEnrollmentId_componentId: {
            sessionId: sess.id,
            studentEnrollmentId: rec.studentEnrollmentId,
            componentId: rec.componentId,
          },
        },
        update: {
          score: rec.score,
          gradedById: session.user.id,
        },
        create: {
          sessionId: sess.id,
          studentEnrollmentId: rec.studentEnrollmentId,
          componentId: rec.componentId,
          score: rec.score,
          gradedById: session.user.id,
        },
      });
    }

    await tx.auditLog.create({
      data: {
        userId: session.user.id,
        action: "SAVE_SESSION_GRADES",
        entityType: "Session",
        entityId: sess.id,
        newValues: {
          sessionNumber: sess.sessionNumber,
          recordCount: sanitizedRecords.length,
        },
      },
    });
  });

  const practicumId = sess.practicumClass.practicumId;
  const classId = sess.practicumClassId;
  updateTag(`session-${sess.id}`);
  updateTag(`session-grading-${sess.id}`);
  updateTag(`class-${classId}`);
  updateTag(`grades-class-${classId}`);
  updateTag(`grades-practicum-${practicumId}`);
  updateTag(`grading-matrix-${practicumId}`);
  updateTag(`practicum-${practicumId}`);
  updateTag("audit-logs");
  revalidateTag(`session-${sess.id}`, "max");
  revalidateTag(`grading-matrix-${practicumId}`, "max");
  revalidateTag(`grades-practicum-${practicumId}`, "max");
  revalidateTag("audit-logs", "max");

  for (const [, studentId] of validEnrollmentMap.entries()) {
    revalidateTag(`student-grades-${studentId}`, "max");
    revalidateTag(`student-dashboard-${studentId}`, "max");
  }

  revalidatePath(`/practicums/${practicumId}/grades`);
  revalidatePath(`/practicums/${practicumId}/classes/${classId}`);
  revalidatePath(`/practicums/${practicumId}/classes/${classId}/sessions/${sess.id}`);

  return { success: true, count: sanitizedRecords.length };
}

export async function publishFinalGradesAction(formData: {
  practicumId: string;
  enrollmentIds: string[];
}) {
  const session = await auth();
  if (
    !session?.user ||
    !["LAB_ADMIN", "SYSTEM_ADMIN"].includes(session.user.role)
  ) {
    throw new Error("Hanya Kepala Laboratorium atau System Admin yang berhak mempublikasikan nilai akhir.");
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
    throw new Error("Anda hanya dapat mempublikasikan nilai pada laboratorium yang Anda kelola.");
  }

  const validEnrollments = await prisma.studentEnrollment.findMany({
    where: {
      id: { in: formData.enrollmentIds },
      practicumClass: { practicumId: formData.practicumId },
    },
    select: { id: true, studentId: true, practicumClassId: true },
  });

  if (validEnrollments.length === 0) {
    throw new Error("Tidak ada praktikan valid yang dipilih untuk dipublikasikan.");
  }

  const results = [];
  const affectedStudentIds = new Set<string>();
  const affectedClassIds = new Set<string>();

  for (const enr of validEnrollments) {
    const calc = await calculateStudentGrade(enr.id);

    const published = await prisma.publishedGrade.upsert({
      where: { studentEnrollmentId: enr.id },
      update: {
        finalScore: calc.finalScore,
        letterGrade: calc.letterGrade,
        gradePoint: calc.gradePoint,
        publishedBy: session.user.id,
        publishedAt: new Date(),
      },
      create: {
        studentEnrollmentId: enr.id,
        finalScore: calc.finalScore,
        letterGrade: calc.letterGrade,
        gradePoint: calc.gradePoint,
        publishedBy: session.user.id,
        publishedAt: new Date(),
      },
    });

    await prisma.notification.create({
      data: {
        userId: calc.studentId,
        title: `Nilai Akhir Dipublikasikan: ${practicum.code}`,
        message: `Nilai akhir ${practicum.name} telah resmi dipublikasikan dengan Skor: ${calc.finalScore.toFixed(2)}, Huruf: ${calc.letterGrade} (${calc.gradePoint.toFixed(2)}).`,
        type: "GRADE",
        referenceType: "published_grade",
        referenceId: published.id,
      },
    });

    affectedStudentIds.add(calc.studentId);
    affectedClassIds.add(enr.practicumClassId);
    results.push(published);
  }

  await prisma.auditLog.create({
    data: {
      userId: session.user.id,
      action: "PUBLISH_GRADES",
      entityType: "Practicum",
      entityId: formData.practicumId,
      newValues: { totalPublished: results.length },
    },
  });

  updateTag(`practicum-${formData.practicumId}`);
  updateTag(`grading-matrix-${formData.practicumId}`);
  updateTag(`grades-practicum-${formData.practicumId}`);
  updateTag("audit-logs");
  revalidateTag(`practicum-${formData.practicumId}`, "max");
  revalidateTag("audit-logs", "max");

  for (const classId of affectedClassIds) {
    updateTag(`class-${classId}`);
    updateTag(`grades-class-${classId}`);
    revalidateTag(`class-${classId}`, "max");
  }
  for (const studentId of affectedStudentIds) {
    revalidateTag(`student-dashboard-${studentId}`, "max");
    revalidateTag(`student-grades-${studentId}`, "max");
    revalidateTag(`notifications-${studentId}`, "max");
  }

  return { success: true, count: results.length };
}
