import { NextRequest, NextResponse } from "next/server";
import { revalidatePath, revalidateTag } from "next/cache";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getSupabaseAdmin, isSupabaseConfigured, MATERIAL_BUCKET } from "@/lib/supabase";
import {
  buildMaterialStoragePath,
  inferMaterialMimeType,
  validateMaterialFile,
} from "@/lib/materials";
import { isValidUuid } from "@/lib/utils";

export const maxDuration = 60;

// shortcut: server-proxied multipart upload hits Vercel's 4.5 MB request body limit on Hobby plan; switch to Supabase createSignedUploadUrl if >4.5 MB uploads are needed on Vercel.
export async function POST(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json(
        { error: "Harap login terlebih dahulu." },
        { status: 401 }
      );
    }
    if (!["SYSTEM_ADMIN", "LAB_ADMIN", "ASSISTANT"].includes(session.user.role)) {
      return NextResponse.json(
        { error: "Anda tidak memiliki izin untuk mengunggah materi sesi." },
        { status: 403 }
      );
    }

    const formData = await request.formData();
    const file = formData.get("file");
    const sessionId = String(formData.get("sessionId") || "").trim();
    const title = String(formData.get("title") || "").trim();

    if (!isValidUuid(sessionId)) {
      return NextResponse.json(
        { error: "ID sesi pertemuan tidak valid." },
        { status: 400 }
      );
    }
    if (!title) {
      return NextResponse.json(
        { error: "Judul materi / modul wajib diisi." },
        { status: 400 }
      );
    }
    if (title.length > 255) {
      return NextResponse.json(
        { error: "Judul materi maksimal 255 karakter." },
        { status: 400 }
      );
    }
    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Pilih berkas materi terlebih dahulu." },
        { status: 400 }
      );
    }

    const fileCheck = validateMaterialFile({ name: file.name, size: file.size });
    if ("error" in fileCheck) {
      return NextResponse.json({ error: fileCheck.error }, { status: 400 });
    }

    const sess = await prisma.session.findUnique({
      where: { id: sessionId },
      include: {
        practicumClass: {
          include: {
            practicum: {
              include: {
                laboratory: { select: { adminId: true } },
                assistantAssignments: { select: { assistantId: true } },
              },
            },
            studentEnrollments: {
              where: { status: "ACTIVE" },
              select: { studentId: true },
            },
          },
        },
      },
    });

    if (!sess) {
      return NextResponse.json(
        { error: "Sesi pertemuan tidak ditemukan." },
        { status: 404 }
      );
    }

    if (
      session.user.role === "LAB_ADMIN" &&
      sess.practicumClass.practicum.laboratory.adminId !== session.user.id
    ) {
      return NextResponse.json(
        {
          error:
            "Anda hanya dapat mengunggah materi pada laboratorium yang Anda kelola.",
        },
        { status: 403 }
      );
    }
    if (
      session.user.role === "ASSISTANT" &&
      !sess.practicumClass.practicum.assistantAssignments.some(
        (a) => a.assistantId === session.user.id
      )
    ) {
      return NextResponse.json(
        {
          error:
            "Anda hanya dapat mengunggah materi pada praktikum yang Anda ampu.",
        },
        { status: 403 }
      );
    }

    if (!isSupabaseConfigured()) {
      return NextResponse.json(
        {
          error:
            "Konfigurasi Supabase Storage belum lengkap (NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY).",
        },
        { status: 503 }
      );
    }

    const practicumId = sess.practicumClass.practicumId;
    const storagePath = buildMaterialStoragePath(
      practicumId,
      sess.id,
      fileCheck.cleanFileName
    );
    const contentType = inferMaterialMimeType(file.name, file.type);
    const buffer = Buffer.from(await file.arrayBuffer());

    const supabaseAdmin = getSupabaseAdmin();
    const { error: uploadError } = await supabaseAdmin.storage
      .from(MATERIAL_BUCKET)
      .upload(storagePath, buffer, {
        contentType,
        upsert: false,
      });

    if (uploadError) {
      console.error("Supabase Material Upload Error:", uploadError);
      const bucketHint = uploadError.message.toLowerCase().includes("bucket")
        ? ` Pastikan bucket "${MATERIAL_BUCKET}" (Private) sudah dibuat di dashboard Supabase.`
        : "";
      return NextResponse.json(
        {
          error: `Gagal mengunggah materi ke Supabase Storage: ${uploadError.message}.${bucketHint}`,
        },
        { status: 500 }
      );
    }

    let material;
    try {
      material = await prisma.$transaction(async (tx) => {
        const created = await tx.sessionMaterial.create({
          data: {
            sessionId: sess.id,
            title,
            fileName: fileCheck.cleanFileName,
            filePath: storagePath,
            fileSize: file.size,
            mimeType: contentType,
            uploadedById: session.user.id,
          },
        });

        await tx.auditLog.create({
          data: {
            userId: session.user.id,
            action: "UPLOAD_SESSION_MATERIAL",
            entityType: "SessionMaterial",
            entityId: created.id,
            newValues: {
              sessionId: sess.id,
              title: created.title,
              fileName: created.fileName,
              filePath: created.filePath,
              fileSize: created.fileSize,
              mimeType: created.mimeType,
            },
          },
        });

        return created;
      });
    } catch (dbErr) {
      // Best-effort cleanup so failed DB writes do not leave orphan files in Storage
      await supabaseAdmin.storage
        .from(MATERIAL_BUCKET)
        .remove([storagePath])
        .catch(() => {});
      throw dbErr;
    }

    const immediate = { expire: 0 };
    revalidateTag(`materials-${sess.id}`, immediate);
    revalidateTag(`session-${sess.id}`, immediate);
    revalidateTag(`class-${sess.practicumClassId}`, immediate);
    revalidateTag(`sessions-${sess.practicumClassId}`, immediate);
    revalidateTag("audit-logs", immediate);
    for (const enr of sess.practicumClass.studentEnrollments) {
      revalidateTag(`student-dashboard-${enr.studentId}`, "max");
    }

    revalidatePath(`/practicums/${practicumId}/classes/${sess.practicumClassId}`);
    revalidatePath(
      `/practicums/${practicumId}/classes/${sess.practicumClassId}/sessions/${sess.id}`
    );

    return NextResponse.json({ success: true, data: material }, { status: 201 });
  } catch (error: unknown) {
    console.error("Material upload handler error:", error);
    return NextResponse.json(
      { error: "Terjadi kesalahan internal saat mengunggah materi." },
      { status: 500 }
    );
  }
}
