export interface ParsedImportUser {
  identifier: string;
  fullName: string;
  email?: string;
  phone?: string;
  nim?: string;
}

const HEADER_KEYWORDS = new Set([
  "nim",
  "username",
  "nim / username",
  "nim/username",
  "id",
  "no",
]);

/**
 * Parses CSV, semicolon-separated, or Excel tab-separated lines into user rows.
 * Format: Identifier (NIM/Username), Full Name, Email (opt), Phone (opt), NIM (opt override)
 */
export function parseBatchUsersText(input: string): ParsedImportUser[] {
  const lines = input
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const results: ParsedImportUser[] = [];

  lines.forEach((line, index) => {
    const delimiter = line.includes("\t")
      ? "\t"
      : line.includes(";") && !line.includes(",")
      ? ";"
      : ",";

    const parts = line
      .split(delimiter)
      .map((p) => p.trim().replace(/^"(.*)"$/, "$1").trim());

    if (index === 0 && HEADER_KEYWORDS.has((parts[0] || "").toLowerCase())) {
      return;
    }

    const identifier = parts[0] || "";
    const fullName = parts[1] || "";
    if (!identifier || !fullName) return;

    results.push({
      identifier,
      fullName,
      email: parts[2] || undefined,
      phone: parts[3] || undefined,
      nim: parts[4] || undefined,
    });
  });

  return results;
}

export function parseIdentifierLines(input: string): string[] {
  const tokens = input
    .split(/[\r\n,;|\t]+/)
    .map((t) => t.trim().replace(/^"(.*)"$/, "$1").trim())
    .filter(Boolean);

  const filtered = tokens.filter(
    (t, idx) => !(idx === 0 && HEADER_KEYWORDS.has(t.toLowerCase()))
  );

  return Array.from(new Set(filtered));
}

export function getBatchCsvTemplate(
  role: "STUDENT" | "ASSISTANT" | "LAB_ADMIN"
): { fileName: string; content: string } {
  const bom = "\uFEFF";
  if (role === "ASSISTANT") {
    return {
      fileName: "template_batch_asisten_praktikum.csv",
      content:
        bom +
        [
          "NIM,Nama Lengkap,Email,No HP",
          "21120121130081,Nadya Putri,nadya@student.ac.id,08129876541",
          "21120121130082,Rizky Pratama,rizky@student.ac.id,08129876542",
        ].join("\n"),
    };
  }
  if (role === "LAB_ADMIN") {
    return {
      fileName: "template_batch_admin_lab.csv",
      content:
        bom +
        [
          "Username,Nama Lengkap,Email,No HP",
          "kalab.jarkom,Dr. Andi Wijaya M.Kom.,andi@lab.ac.id,08112233445",
          "kalab.ai,Prof. Sari Utami Ph.D.,sari@lab.ac.id,08112233446",
        ].join("\n"),
    };
  }
  return {
    fileName: "template_batch_praktikan.csv",
    content:
      bom +
      [
        "NIM,Nama Lengkap,Email,No HP",
        "21120120140010,Ahmad Fauzan,ahmad@kampus.ac.id,08123456789",
        "21120120140011,Budi Santoso,budi@kampus.ac.id,08123456780",
        "21120120140012,Citra Dewi,citra@kampus.ac.id,08123456781",
      ].join("\n"),
  };
}

