const DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;

/**
 * Normalizes a stored time string (e.g. "8:00", "08:00:00", "08:00") to HH:MM
 * for HTML <input type="time">.
 */
export function toTimeInputValue(value: string): string {
  const match = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(value.trim());
  if (!match) return "";
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return "";
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

/**
 * Formats a Prisma @db.Date value (Date or ISO string) as YYYY-MM-DD using UTC
 * components so it never shifts by a day in non-UTC local timezones.
 */
export function toDateInputValue(date: Date | string): string {
  if (typeof date === "string" && DATE_REGEX.test(date.trim())) {
    return date.trim();
  }
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return "";
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function parseTimeToMinutes(value: string): number | null {
  const trimmed = value.trim();
  const match = TIME_REGEX.exec(trimmed);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

export function validateSessionScheduleInput(input: {
  date: string;
  startTime: string;
  endTime: string;
  title: string;
}):
  | { error: string }
  | { parsedDate: Date; startTime: string; endTime: string; title: string } {
  const title = input.title.trim();
  if (!title) {
    return { error: "Judul / topik pertemuan wajib diisi." };
  }
  if (title.length > 255) {
    return { error: "Judul pertemuan maksimal 255 karakter." };
  }

  const dateMatch = DATE_REGEX.exec(input.date.trim());
  if (!dateMatch) {
    return { error: "Format tanggal pertemuan tidak valid (gunakan YYYY-MM-DD)." };
  }
  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  const parsedDate = new Date(Date.UTC(year, month - 1, day));
  if (
    parsedDate.getUTCFullYear() !== year ||
    parsedDate.getUTCMonth() !== month - 1 ||
    parsedDate.getUTCDate() !== day
  ) {
    return { error: "Tanggal pertemuan tidak valid pada kalender." };
  }

  const startTime = input.startTime.trim();
  const endTime = input.endTime.trim();
  const startMin = parseTimeToMinutes(startTime);
  const endMin = parseTimeToMinutes(endTime);
  if (startMin === null || endMin === null) {
    return { error: "Format jam mulai dan jam selesai harus HH:MM (24 jam)." };
  }
  if (endMin <= startMin) {
    return { error: "Jam selesai harus lebih akhir daripada jam mulai." };
  }

  return { parsedDate, startTime, endTime, title };
}
