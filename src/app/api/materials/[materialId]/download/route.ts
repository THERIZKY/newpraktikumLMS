import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ materialId: string }> }
) {
  const { materialId } = await params;
  const session = await auth();

  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const material = await prisma.sessionMaterial.findUnique({
    where: { id: materialId },
    include: {
      session: {
        include: {
          practicumClass: {
            include: {
              practicum: {
                include: { laboratory: { select: { adminId: true } } },
              },
              assistantAssignments: { select: { assistantId: true } },
              studentEnrollments: {
                where: { status: "ACTIVE" },
                select: { studentId: true },
              },
            },
          },
        },
      },
      uploader: { select: { fullName: true } },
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
    (role === "ASSISTANT" && pClass.assistantAssignments.some((a) => a.assistantId === userId)) ||
    (role === "STUDENT" && pClass.studentEnrollments.some((e) => e.studentId === userId));

  if (!hasAccess) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  if (material.filePath.startsWith("http://") || material.filePath.startsWith("https://")) {
    return NextResponse.redirect(material.filePath);
  }

  const safeFileName = material.fileName.replace(/[\r\n"]/g, "");

  const content = [
    `=============================================================`,
    `MODUL & MATERI SESI PRAKTIKUM — LMS PRAKTIKUM`,
    `=============================================================`,
    `Praktikum : ${material.session.practicumClass.practicum.name} (${material.session.practicumClass.practicum.code})`,
    `Kelas     : ${material.session.practicumClass.name}`,
    `Sesi      : Pertemuan ${material.session.sessionNumber} - ${material.session.title}`,
    `Judul     : ${material.title}`,
    `Nama File : ${material.fileName}`,
    `Path      : ${material.filePath}`,
    `Diunggah  : ${material.uploader.fullName} (${material.createdAt.toISOString()})`,
    `=============================================================`,
  ].join("\n");

  return new NextResponse(content, {
    status: 200,
    headers: {
      "Content-Type": material.mimeType || "application/octet-stream",
      "Content-Disposition": `attachment; filename="${safeFileName}"`,
    },
  });
}
