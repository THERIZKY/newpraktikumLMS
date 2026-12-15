export const MATERIAL_MAX_FILE_SIZE_MB = 10;
export const MATERIAL_MAX_FILE_SIZE_BYTES = MATERIAL_MAX_FILE_SIZE_MB * 1024 * 1024;

export const ALLOWED_MATERIAL_EXTENSIONS = [
  "pdf",
  "doc",
  "docx",
  "ppt",
  "pptx",
  "xls",
  "xlsx",
  "zip",
  "rar",
  "7z",
  "tar.gz",
  "ipynb",
  "txt",
  "md",
  "png",
  "jpg",
  "jpeg",
  "webp",
] as const;

export const MATERIAL_ACCEPT_ATTR = ALLOWED_MATERIAL_EXTENSIONS.map(
  (ext) => `.${ext}`
).join(",");

const EXTENSION_MIME_MAP: Record<string, string> = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  zip: "application/zip",
  rar: "application/vnd.rar",
  "7z": "application/x-7z-compressed",
  "tar.gz": "application/gzip",
  ipynb: "application/x-ipynb+json",
  txt: "text/plain",
  md: "text/markdown",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
};

const PREVIEWABLE_EXTENSIONS = new Set([
  "pdf",
  "png",
  "jpg",
  "jpeg",
  "webp",
  "txt",
  "md",
]);

function getMatchedExtension(fileName: string): string | null {
  const lower = fileName.trim().toLowerCase();
  for (const ext of ALLOWED_MATERIAL_EXTENSIONS) {
    if (lower.endsWith(`.${ext}`)) {
      return ext;
    }
  }
  return null;
}

export function isAllowedMaterialFile(fileName: string): boolean {
  return getMatchedExtension(fileName) !== null;
}

export function sanitizeMaterialFileName(fileName: string): string {
  const cleaned = fileName.trim().replace(/[^a-zA-Z0-9._-]/g, "_");
  return cleaned || "modul_praktikum";
}

export function validateMaterialFile(file: {
  name: string;
  size: number;
}): { error: string } | { cleanFileName: string } {
  const trimmedName = file.name.trim();
  if (!trimmedName) {
    return { error: "Nama berkas tidak valid." };
  }
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return { error: "Berkas kosong atau tidak ditemukan." };
  }
  if (file.size > MATERIAL_MAX_FILE_SIZE_BYTES) {
    return {
      error: `Ukuran berkas (${(file.size / 1024 / 1024).toFixed(2)} MB) melebihi batas maksimal ${MATERIAL_MAX_FILE_SIZE_MB} MB.`,
    };
  }
  if (!isAllowedMaterialFile(trimmedName)) {
    return {
      error: `Format berkas tidak didukung. Format yang diizinkan: ${ALLOWED_MATERIAL_EXTENSIONS.map(
        (ext) => `.${ext}`
      ).join(", ")}.`,
    };
  }
  return { cleanFileName: sanitizeMaterialFileName(trimmedName) };
}

export function inferMaterialMimeType(
  fileName: string,
  providedMimeType?: string | null
): string {
  const cleaned = providedMimeType?.trim();
  if (cleaned && cleaned !== "application/octet-stream") {
    return cleaned.slice(0, 100);
  }
  const ext = getMatchedExtension(fileName);
  if (ext && EXTENSION_MIME_MAP[ext]) {
    return EXTENSION_MIME_MAP[ext];
  }
  return "application/octet-stream";
}

export function buildMaterialStoragePath(
  practicumId: string,
  sessionId: string,
  fileName: string,
  timestamp = Date.now()
): string {
  const cleanFileName = sanitizeMaterialFileName(fileName);
  return `materials/${practicumId}/${sessionId}/${timestamp}_${cleanFileName}`;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

export function isPreviewableMaterial(
  mimeType: string | null | undefined,
  fileName: string
): boolean {
  const mime = (mimeType || "").toLowerCase();
  if (
    mime === "application/pdf" ||
    mime.startsWith("image/") ||
    mime === "text/plain" ||
    mime === "text/markdown"
  ) {
    return true;
  }
  const ext = getMatchedExtension(fileName);
  return ext !== null && PREVIEWABLE_EXTENSIONS.has(ext);
}
