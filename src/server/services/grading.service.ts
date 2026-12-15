import { cacheLife, cacheTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { sanitizeData } from "@/lib/serialize";
import {
  aggregateSessionScores,
  computeStudentGrade,
  computeWeeklyAccumulationScore,
  resolveGradeLetter,
  type ComponentCalculationResult,
  type GradeLetterRule,
  type GradeRecordInput,
  type GradingComponentRule,
  type StudentGradeResult,
} from "@/lib/grading";

export {
  aggregateSessionScores,
  computeStudentGrade,
  computeWeeklyAccumulationScore,
  resolveGradeLetter,
  type ComponentCalculationResult,
  type GradeLetterRule,
  type GradeRecordInput,
  type GradingComponentRule,
  type StudentGradeResult,
};

/**
 * Calculates final score and determines letter grade according to projectPraktikum specification
 */
export async function calculateStudentGrade(
  studentEnrollmentId: string
): Promise<StudentGradeResult> {
  const enrollment = await prisma.studentEnrollment.findUnique({
    where: { id: studentEnrollmentId },
    include: {
      student: { select: { id: true, fullName: true, nim: true } },
      practicumClass: {
        include: {
          sessions: { select: { id: true } },
          practicum: {
            include: {
              gradingComponents: { orderBy: [{ order: "asc" }, { createdAt: "asc" }] },
              sessionGradingComponents: {
                select: { id: true, weight: true },
                orderBy: [{ order: "asc" }, { createdAt: "asc" }],
              },
              gradeLetters: { orderBy: { order: "asc" } },
            },
          },
        },
      },
      grades: {
        include: { session: true },
        orderBy: { session: { sessionNumber: "asc" } },
      },
      sessionGrades: {
        select: { sessionId: true, componentId: true, score: true },
      },
      publishedGrade: true,
    },
  });

  if (!enrollment) {
    throw new Error("Enrollment mahasiswa tidak ditemukan.");
  }

  const weeklyAccumulationScore = computeWeeklyAccumulationScore({
    classSessionIds: enrollment.practicumClass.sessions.map((s) => s.id),
    sessionGradingComponents:
      enrollment.practicumClass.practicum.sessionGradingComponents,
    sessionGrades: enrollment.sessionGrades,
  });

  return computeStudentGrade({
    studentEnrollmentId: enrollment.id,
    student: enrollment.student,
    className: enrollment.practicumClass.name,
    gradingComponents: enrollment.practicumClass.practicum.gradingComponents,
    gradeLetters: enrollment.practicumClass.practicum.gradeLetters,
    grades: enrollment.grades,
    weeklyAccumulationScore,
    isPublished: !!enrollment.publishedGrade,
  });
}

/**
 * Calculates entire grading matrix for a practicum or class
 */
export async function getPracticumGradingMatrix(
  practicumId: string,
  classId?: string
) {
  "use cache";
  cacheLife("dashboard_stats");
  cacheTag(
    "practicums",
    `practicum-${practicumId}`,
    `grading-matrix-${practicumId}`,
    classId ? `grades-class-${classId}` : `grades-practicum-${practicumId}`
  );

  const practicum = await prisma.practicum.findUnique({
    where: { id: practicumId },
    include: {
      laboratory: true,
      assistantAssignments: {
        select: { assistantId: true },
      },
      gradingComponents: { orderBy: [{ order: "asc" }, { createdAt: "asc" }] },
      sessionGradingComponents: {
        select: { id: true, name: true, weight: true, order: true },
        orderBy: [{ order: "asc" }, { createdAt: "asc" }],
      },
      gradeLetters: { orderBy: { order: "asc" } },
      classes: {
        where: classId ? { id: classId } : undefined,
        include: {
          sessions: { select: { id: true } },
          studentEnrollments: {
            where: { status: "ACTIVE" },
            include: {
              student: { select: { id: true, fullName: true, nim: true } },
              grades: {
                include: { session: { select: { sessionNumber: true } } },
              },
              sessionGrades: {
                select: { sessionId: true, componentId: true, score: true },
              },
              publishedGrade: true,
            },
            orderBy: { student: { nim: "asc" } },
          },
        },
      },
    },
  });

  if (!practicum) return null;

  const studentResults: StudentGradeResult[] = practicum.classes.flatMap((c) => {
    const classSessionIds = c.sessions.map((s) => s.id);
    return c.studentEnrollments.map((enr) => {
      const weeklyAccumulationScore = computeWeeklyAccumulationScore({
        classSessionIds,
        sessionGradingComponents: practicum.sessionGradingComponents,
        sessionGrades: enr.sessionGrades,
      });

      return computeStudentGrade({
        studentEnrollmentId: enr.id,
        student: enr.student,
        className: c.name,
        gradingComponents: practicum.gradingComponents,
        gradeLetters: practicum.gradeLetters,
        grades: enr.grades,
        weeklyAccumulationScore,
        isPublished: !!enr.publishedGrade,
      });
    });
  });

  return sanitizeData({
    practicum,
    components: practicum.gradingComponents,
    gradeLetters: practicum.gradeLetters,
    students: studentResults,
  });
}
