import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getSupabaseAdmin, isSupabaseConfigured, MATERIAL_BUCKET } from "@/lib/supabase";
import { isValidUuid } from "@/lib/utils";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ materialId: string }> }
) {
  const { materialId } = await params;
  const session = await auth();

  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isValidUuid(materialId)) {
    return NextResponse.json({ error: "Materi tidak ditemukan." }, { status: 404 });
  }

  const material = await prisma.sessionMaterial.findUnique({
    where: { id: materialId },
    include: {
      session: {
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
      },
    },
  });

  if (!material) {
    return NextResponse.json({ error: "Materi tidak ditemukan." }, { status: 404 });
  }

  const { role, id: userId } = session.user;
  const pClass = material.session.practicumClass;
  const hasAccess =
    role === "SYSTEM_ADMIN" ||
    (role === "LAB_ADMIN" && pClass.practicum.laboratory.adminId === userId) ||
    (role === "ASSISTANT" &&
      pClass.practicum.assistantAssignments.some((a) => a.assistantId === userId)) ||
    (role === "STUDENT" && pClass.studentEnrollments.some((e) => e.studentId === userId));

  if (!hasAccess) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const supabaseBaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (supabaseBaseUrl && material.filePath.startsWith(supabaseBaseUrl)) {
    return NextResponse.redirect(material.filePath);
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

  const { searchParams } = new URL(request.url);
  const isPreview = searchParams.get("mode") === "preview";
  const safeFileName = material.fileName.replace(/[\r\n"]/g, "");

  const { data: signedData, error: signError } = await getSupabaseAdmin().storage
    .from(MATERIAL_BUCKET)
    .createSignedUrl(
      material.filePath,
      60,
      isPreview ? undefined : { download: safeFileName }
    );

  if (signError || !signedData?.signedUrl) {
    console.error("Supabase material signed URL error:", signError?.message);
    return NextResponse.json(
      {
        error: `Berkas materi tidak ditemukan di Supabase Storage (bucket "${MATERIAL_BUCKET}"). Unggah ulang berkas atau pastikan bucket sudah tersedia.`,
      },
      { status: 404 }
    );
  }

  return NextResponse.redirect(signedData.signedUrl);
}
