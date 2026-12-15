import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isValidUuid } from "@/lib/utils";

export async function GET(
  _request: Request,
  {
    params,
  }: {
    params: Promise<{ submissionId: string; versionId: string }>;
  }
) {
  const { submissionId, versionId } = await params;
  const session = await auth();

  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isValidUuid(submissionId) || !isValidUuid(versionId)) {
    return NextResponse.json(
      { error: "Versi pengumpulan tugas tidak ditemukan." },
      { status: 404 }
    );
  }

  const version = await prisma.submissionVersion.findUnique({
    where: { id: versionId },
    include: {
      submission: {
        include: {
          assignment: {
            include: {
              practicum: {
                include: {
                  laboratory: { select: { adminId: true } },
                  assistantAssignments: { select: { assistantId: true } },
                },
              },
            },
          },
          studentEnrollment: {
            include: {
              student: { select: { id: true, fullName: true, nim: true } },
            },
          },
        },
      },
    },
  });

  if (!version || version.submissionId !== submissionId) {
    return NextResponse.json(
      { error: "Versi pengumpulan tugas tidak ditemukan." },
      { status: 404 }
    );
  }

  const { role, id: userId } = session.user;
  const isOwner = version.submission.studentEnrollment.studentId === userId;
  const isLabAdmin =
    role === "LAB_ADMIN" &&
    version.submission.assignment.practicum.laboratory.adminId === userId;
  const isPracticumAssistant =
    role === "ASSISTANT" &&
    version.submission.assignment.practicum.assistantAssignments.some(
      (a) => a.assistantId === userId
    );

  if (role !== "SYSTEM_ADMIN" && !isOwner && !isLabAdmin && !isPracticumAssistant) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const supabaseBaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (supabaseBaseUrl && version.filePath.startsWith(supabaseBaseUrl)) {
    return NextResponse.redirect(version.filePath);
  }

  const safeFileName = version.fileName.replace(/[\r\n"]/g, "");

  // If path starts with submissions/ (Supabase Storage path rule)
  if (version.filePath.startsWith("submissions/")) {
    const { getSupabaseAdmin, isSupabaseConfigured, SUBMISSION_BUCKET } = await import(
      "@/lib/supabase"
    );
    if (isSupabaseConfigured()) {
      const { data: signedData, error: signError } = await getSupabaseAdmin().storage
        .from(SUBMISSION_BUCKET)
        .createSignedUrl(version.filePath, 60, {
          download: `v${version.versionNumber}_${safeFileName}`,
        });

      if (signError) {
        console.error("Supabase signed URL error:", signError.message);
      } else if (signedData?.signedUrl) {
        return NextResponse.redirect(signedData.signedUrl);
      }
    }
  }

  const content = [
    `=============================================================`,
    `BERKAS PENGUMPULAN TUGAS PRAKTIKUM (MULTI-VERSION)`,
    `=============================================================`,
    `Praktikum     : ${version.submission.assignment.practicum.name} (${version.submission.assignment.practicum.code})`,
    `Tugas         : ${version.submission.assignment.title}`,
    `Praktikan     : ${version.submission.studentEnrollment.student.fullName} (${version.submission.studentEnrollment.student.nim || "-"})`,
    `Versi Berkas  : v${version.versionNumber}`,
    `Nama Berkas   : ${version.fileName}`,
    `Storage Path  : ${version.filePath}`,
    `Catatan Revisi: ${version.revisionNotes || "-"}`,
    `Waktu Unggah  : ${version.uploadedAt.toISOString()}`,
    `=============================================================`,
  ].join("\n");

  return new NextResponse(content, {
    status: 200,
    headers: {
      "Content-Type": version.fileType || "application/octet-stream",
      "Content-Disposition": `attachment; filename="v${version.versionNumber}_${safeFileName}"`,
    },
  });
}
