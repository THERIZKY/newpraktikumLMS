import { cacheLife, cacheTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { sanitizeData } from "@/lib/serialize";

export async function getClassWithDetails(classId: string) {
  "use cache";
  cacheLife("session_schedule");
  cacheTag(`class-${classId}`, `sessions-${classId}`, "users-list");

  const pClass = await prisma.practicumClass.findUnique({
    where: { id: classId },
    include: {
      practicum: {
        include: {
          laboratory: true,
          gradingComponents: { orderBy: { order: "asc" } },
          gradeLetters: { orderBy: { order: "asc" } },
          assistantAssignments: {
            include: {
              assistant: {
                select: { id: true, fullName: true, nim: true, email: true, phone: true },
              },
            },
            orderBy: { assistant: { fullName: "asc" } },
          },
        },
      },
      sessions: {
        orderBy: { sessionNumber: "asc" },
        include: {
          assistant: {
            select: { id: true, fullName: true, nim: true },
          },
          materials: true,
          assignments: true,
          _count: { select: { attendances: true, grades: true } },
        },
      },
      studentEnrollments: {
        where: { status: "ACTIVE" },
        include: {
          student: {
            select: { id: true, fullName: true, nim: true, email: true, phone: true },
          },
          publishedGrade: true,
        },
        orderBy: { student: { nim: "asc" } },
      },
    },
  });

  if (pClass) {
    cacheTag(
      `practicum-${pClass.practicumId}`,
      `practicum-assistants-${pClass.practicumId}`
    );
  }

  return sanitizeData(pClass);
}

export async function getSessionWorkspace(sessionId: string) {
  "use cache";
  cacheLife("session_schedule");
  cacheTag(
    `session-${sessionId}`,
    `session-grading-${sessionId}`,
    `materials-${sessionId}`,
    `attendance-session-${sessionId}`,
    "users-list"
  );

  const session = await prisma.session.findUnique({
    where: { id: sessionId },
    include: {
      assistant: {
        select: { id: true, fullName: true, nim: true },
      },
      practicumClass: {
        include: {
          practicum: {
            include: {
              laboratory: { select: { adminId: true } },
              gradingComponents: { orderBy: { order: "asc" } },
              sessionGradingComponents: {
                orderBy: [{ order: "asc" }, { createdAt: "asc" }],
              },
              assistantAssignments: {
                include: {
                  assistant: {
                    select: { id: true, fullName: true, nim: true },
                  },
                },
                orderBy: { assistant: { fullName: "asc" } },
              },
            },
          },
          studentEnrollments: {
            where: { status: "ACTIVE" },
            include: {
              student: {
                select: { id: true, fullName: true, nim: true, avatarUrl: true },
              },
            },
            orderBy: { student: { nim: "asc" } },
          },
        },
      },
      materials: {
        include: {
          uploader: { select: { fullName: true } },
        },
        orderBy: { createdAt: "desc" },
      },
      attendances: {
        include: {
          studentEnrollment: {
            include: {
              student: { select: { fullName: true, nim: true } },
            },
          },
        },
      },
      sessionGrades: {
        select: {
          id: true,
          studentEnrollmentId: true,
          componentId: true,
          score: true,
          updatedAt: true,
        },
      },
      assignments: {
        include: {
          _count: { select: { submissions: true } },
        },
      },
    },
  });

  if (session) {
    cacheTag(
      `practicum-${session.practicumClass.practicumId}`,
      `practicum-assistants-${session.practicumClass.practicumId}`
    );
  }

  return sanitizeData(session);
}
