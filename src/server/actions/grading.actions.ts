"use server";

import { updateTag, revalidateTag } from "next/cache";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { calculateStudentGrade } from "@/server/services/grading.service";
import { sanitizeData } from "@/lib/serialize";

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
  if (
    !session?.user ||
    !["ASSISTANT", "LAB_ADMIN", "SYSTEM_ADMIN"].includes(session.user.role)
  ) {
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
              include: { laboratory: { select: { adminId: true } } },
            },
            assistantAssignments: { select: { assistantId: true } },
          },
        },
      },
    }),
    prisma.gradingComponent.findUnique({
      where: { id: formData.gradingComponentId },
      select: { id: true, practicumId: true, maxScore: true },
    }),
  ]);

  if (!enrollment || !component) {
    throw new Error("Data praktikan atau komponen penilaian tidak ditemukan.");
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
    !enrollment.practicumClass.assistantAssignments.some(
      (a) => a.assistantId === session.user.id
    )
  ) {
    throw new Error("Anda hanya dapat menilai mahasiswa pada kelas yang Anda ampu.");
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

  return { success: true, data: sanitizeData(grade) };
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
    updateTag(`grades-class-${classId}`);
  }
  for (const studentId of affectedStudentIds) {
    revalidateTag(`student-dashboard-${studentId}`, "max");
    revalidateTag(`student-grades-${studentId}`, "max");
    revalidateTag(`notifications-${studentId}`, "max");
  }

  return { success: true, count: results.length };
}
