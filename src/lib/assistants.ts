export interface NamedAssistant {
  id?: string;
  fullName: string;
}

/**
 * Resolves the display label for the assistant(s) responsible for a session.
 * When per-session assistant mode is enabled and a specific assistant is assigned
 * to that session, returns their name; otherwise falls back to the practicum's
 * assistant list.
 */
export function resolveSessionAssistantLabel(input: {
  allowPerSessionAssistant: boolean;
  sessionAssistant?: NamedAssistant | null;
  practicumAssistants: NamedAssistant[];
  fallback?: string;
}): string {
  const fallback = input.fallback ?? "Tim Asisten Lab";
  if (input.allowPerSessionAssistant && input.sessionAssistant?.fullName) {
    return input.sessionAssistant.fullName;
  }
  const names = input.practicumAssistants
    .map((a) => a.fullName.trim())
    .filter(Boolean);
  return names.length > 0 ? names.join(", ") : fallback;
}

/**
 * Validates whether an assistant can be assigned to a specific session.
 * Returns null if valid, or a user-facing error message if invalid.
 */
export function validateSessionAssistantAssignment(input: {
  allowPerSessionAssistant: boolean;
  assistantId: string | null;
  practicumAssistantIds: Iterable<string>;
}): string | null {
  if (!input.allowPerSessionAssistant) {
    return "Mode penugasan asprak per pertemuan belum diaktifkan pada praktikum ini.";
  }
  if (!input.assistantId) {
    return null; // Clearing assignment is always valid when mode is enabled
  }
  const allowed = new Set(input.practicumAssistantIds);
  if (!allowed.has(input.assistantId)) {
    return "Asisten harus terdaftar terlebih dahulu pada daftar Asisten Praktikum ini.";
  }
  return null;
}
