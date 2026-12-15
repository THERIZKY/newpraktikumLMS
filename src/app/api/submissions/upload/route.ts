import { NextRequest, NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getSupabaseAdmin, SUBMISSION_BUCKET } from "@/lib/supabase";
import { isValidUuid } from "@/lib/utils";

export const maxDuration = 60;

function isAllowedFileType(fileName: string, allowedTypes: string[]): boolean {
  if (allowedTypes.length === 0) return true;
  const lower = fileName.toLowerCase();
  return allowedTypes.some((ext) => {
    const cleanExt = ext.toLowerCase().replace(/^\./, "");
    return cleanExt.length > 0 && lower.endsWith(`.${cleanExt}`);
  });
}

export async function POST(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ error: "Harap login terlebih dahulu." }, { status: 401 });
    }

    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    const assignmentId = formData.get("assignmentId") as string | null;
    const revisionNotes = (formData.get("revisionNotes") as string) || undefined;
    const customEnrollmentId = (formData.get("studentEnrollmentId") as string) || undefined;

    if (!file || file.size === 0) {
      return NextResponse.json({ error: "Berkas kosong atau tidak ditemukan." }, { status: 400 });
    }

    if (!assignmentId || !isValidUuid(assignmentId)) {
      return NextResponse.json({ error: "ID Tugas tidak valid." }, { status: 400 });
    }
    if (customEnrollmentId && !isValidUuid(customEnrollmentId)) {
      return NextResponse.json({ error: "ID Enrollment tidak valid." }, { status: 400 });
    }

    // 1 MB limit (1024 * 1024 bytes)
    const MAX_SIZE_BYTES = 1 * 1024 * 1024;
    if (file.size > MAX_SIZE_BYTES) {
      return NextResponse.json(
        { error: `Ukuran berkas (${(file.size / 1024 / 1024).toFixed(2)} MB) melebihi batas maksimal 1 MB.` },
        { status: 400 }
      );
    }

    // Fetch assignment & practicum
    const assignment = await prisma.assignment.findUnique({
      where: { id: assignmentId },
      include: {
        practicum: {
          include: {
            laboratory: { select: { adminId: true } },
            assistantAssignments: { select: { assistantId: true } },
          },
        },
        session: { select: { practicumClassId: true } },
      },
    });

    if (!assignment) {
      return NextResponse.json({ error: "Tugas tidak ditemukan." }, { status: 404 });
    }

    if (!isAllowedFileType(file.name, assignment.allowedFileTypes)) {
      return NextResponse.json(
        {
          error: `Format berkas tidak diizinkan. Format yang diterima: ${assignment.allowedFileTypes
            .map((t) => `.${t.replace(/^\./, "")}`)
            .join(", ")}.`,
        },
        { status: 400 }
      );
    }

    // Always verify enrollment ownership, practicum match, and session class match if session-scoped
    const enrollment = await prisma.studentEnrollment.findFirst({
      where: {
        ...(customEnrollmentId ? { id: customEnrollmentId } : {}),
        studentId: session.user.id,
        practicumClass: { practicumId: assignment.practicumId },
        ...(assignment.session?.practicumClassId
          ? { practicumClassId: assignment.session.practicumClassId }
          : {}),
        status: "ACTIVE",
      },
    });

    if (!enrollment) {
      return NextResponse.json(
        { error: "Anda tidak terdaftar aktif di kelas praktikum ini." },
        { status: 403 }
      );
    }

    const enrollmentId = enrollment.id;
    const now = new Date();
    const isLate = now > assignment.deadline;
    const initialStatus = isLate ? "LATE" : "SUBMITTED";

    // Determine next version before uploading so storage failure leaves DB clean
    const existingSubmission = await prisma.submission.findUnique({
      where: {
        assignmentId_studentEnrollmentId: {
          assignmentId,
          studentEnrollmentId: enrollmentId,
        },
      },
      include: {
        versions: { orderBy: { versionNumber: "desc" }, take: 1 },
      },
    });

    const nextVersionNumber = existingSubmission
      ? (existingSubmission.versions[0]?.versionNumber || 0) + 1
      : 1;

    // Sanitized file name & format rule from GEMINI.md:
    // submissions/${practicumId}/${assignmentId}/${studentId}/v${versionNumber}_${fileName}
    const cleanFileName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const storagePath = `submissions/${assignment.practicumId}/${assignment.id}/${session.user.id}/v${nextVersionNumber}_${cleanFileName}`;

    // Upload to Supabase Storage first
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const supabaseAdmin = getSupabaseAdmin();
    const { error: uploadError } = await supabaseAdmin.storage
      .from(SUBMISSION_BUCKET)
      .upload(storagePath, buffer, {
        contentType: file.type || "application/octet-stream",
        upsert: true,
      });

    if (uploadError) {
      console.error("Supabase Storage Upload Error:", uploadError);
      return NextResponse.json(
        {
          error: `Gagal mengunggah berkas ke storage: ${uploadError.message}. Pastikan bucket "${SUBMISSION_BUCKET}" sudah dibuat di dashboard Supabase.`,
        },
        { status: 500 }
      );
    }

    // Atomically persist Submission & SubmissionVersion
    const { submissionId, version } = await prisma.$transaction(async (tx) => {
      const sub = existingSubmission
        ? await tx.submission.update({
            where: { id: existingSubmission.id },
            data: { status: initialStatus, submittedAt: now },
          })
        : await tx.submission.create({
            data: {
              assignmentId,
              studentEnrollmentId: enrollmentId,
              status: initialStatus,
              submittedAt: now,
            },
          });

      const ver = await tx.submissionVersion.create({
        data: {
          submissionId: sub.id,
          versionNumber: nextVersionNumber,
          fileName: cleanFileName,
          filePath: storagePath,
          fileSize: file.size,
          fileType: file.type || "application/octet-stream",
          revisionNotes: revisionNotes || null,
          uploadedBy: session.user.id,
          uploadedAt: now,
        },
      });

      return { submissionId: sub.id, version: ver };
    });

    const immediate = { expire: 0 };
    revalidateTag("submissions", immediate);
    revalidateTag(`submissions-student-${session.user.id}`, immediate);
    revalidateTag(`submissions-practicum-${assignment.practicumId}`, immediate);
    revalidateTag(`submission-${submissionId}`, immediate);
    revalidateTag(`submissions-assignment-${assignmentId}`, immediate);
    revalidateTag(`student-dashboard-${session.user.id}`, immediate);
    revalidateTag(`practicum-${assignment.practicumId}`, immediate);
    if (assignment.practicum.laboratory.adminId) {
      revalidateTag(`lab-admin-stats-${assignment.practicum.laboratory.adminId}`, "max");
    }
    for (const aa of assignment.practicum.assistantAssignments) {
      revalidateTag(`assistant-stats-${aa.assistantId}`, "max");
    }

    return NextResponse.json({
      success: true,
      data: version,
      status: initialStatus,
      versionNumber: nextVersionNumber,
    });
  } catch (error: unknown) {
    console.error("Upload handler error:", error);
    return NextResponse.json(
      { error: "Terjadi kesalahan internal saat mengunggah berkas." },
      { status: 500 }
    );
  }
}
