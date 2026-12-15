import type {
  AggregationMethod,
  GradingComponentSystemType,
} from "@prisma/client";

export const WEEKLY_COMPONENT_NAME = "Penilaian Mingguan";

export interface ComponentCalculationResult {
  componentId: string;
  componentName: string;
  weight: number;
  rawScore: number;
  maxScore: number;
  weightedScore: number;
  isSystemLocked?: boolean;
  systemType?: GradingComponentSystemType | null;
}

export interface StudentGradeResult {
  studentEnrollmentId: string;
  studentId: string;
  nim?: string | null;
  fullName: string;
  className: string;
  components: ComponentCalculationResult[];
  finalScore: number;
  letterGrade: string;
  gradePoint: number;
  isPublished: boolean;
}

export interface GradeLetterRule {
  letter: string;
  minScore: number | string | { toString(): string };
  maxScore: number | string | { toString(): string };
  gradePoint: number | string | { toString(): string };
}

export interface GradingComponentRule {
  id: string;
  name: string;
  weight: number | string | { toString(): string };
  isPerSession: boolean;
  aggregationMethod: AggregationMethod | null;
  maxScore: number | string | { toString(): string };
  isSystemLocked?: boolean;
  systemType?: GradingComponentSystemType | null;
}

export interface GradeRecordInput {
  gradingComponentId: string;
  score: number | string | { toString(): string };
  gradedAt?: Date | string;
  session?: { sessionNumber: number } | null;
}

export interface SessionGradingComponentRule {
  id: string;
  name: string;
  weight: number | string | { toString(): string };
}

export interface SessionGradeRecordInput {
  sessionId: string;
  componentId: string;
  score: number | string | { toString(): string };
}

export function isWeeklySystemComponent(comp: {
  isSystemLocked?: boolean | null;
  systemType?: GradingComponentSystemType | string | null;
}): boolean {
  return Boolean(
    comp.isSystemLocked || comp.systemType === "WEEKLY_ACCUMULATION"
  );
}

/**
 * Computes weighted total score for a single meeting session:
 * Total Sesi = SUM(score_i * (weight_i / 100))
 * Missing/unset component scores are treated as 0.
 */
export function computeSessionTotalScore(
  components: Pick<SessionGradingComponentRule, "id" | "weight">[],
  scoresByComponentId: Record<string, number | string | null | undefined>
): number {
  if (components.length === 0) return 0;

  let total = 0;
  for (const comp of components) {
    const raw = scoresByComponentId[comp.id];
    const numeric = raw === null || raw === undefined || raw === "" ? 0 : Number(raw);
    const score = Number.isFinite(numeric) ? Math.max(0, Math.min(100, numeric)) : 0;
    const weightPct = Number(comp.weight);
    if (Number.isFinite(weightPct) && weightPct > 0) {
      total += score * (weightPct / 100);
    }
  }

  return Math.round(total * 100) / 100;
}

/**
 * Computes weekly accumulation score (AVG across all sessions in the student's class):
 * Weekly Score = SUM(Total Sesi Mahasiswa across class sessions) / Total Class Sessions
 * Returns 0 when the class has 0 sessions or no session grading components exist.
 */
export function computeWeeklyAccumulationScore(input: {
  classSessionIds: string[];
  sessionGradingComponents: Pick<SessionGradingComponentRule, "id" | "weight">[];
  sessionGrades: SessionGradeRecordInput[];
}): number {
  const totalSessions = input.classSessionIds.length;
  if (totalSessions <= 0 || input.sessionGradingComponents.length === 0) {
    return 0;
  }

  const classSessionSet = new Set(input.classSessionIds);
  const gradesBySession = new Map<string, Record<string, number>>();

  for (const sg of input.sessionGrades) {
    if (!classSessionSet.has(sg.sessionId)) continue;
    let map = gradesBySession.get(sg.sessionId);
    if (!map) {
      map = {};
      gradesBySession.set(sg.sessionId, map);
    }
    map[sg.componentId] = Number(sg.score);
  }

  let totalAcrossSessions = 0;
  for (const sessionId of input.classSessionIds) {
    const scoreMap = gradesBySession.get(sessionId);
    if (!scoreMap) continue; // unscored session contributes 0 to numerator, stays in denominator
    totalAcrossSessions += computeSessionTotalScore(
      input.sessionGradingComponents,
      scoreMap
    );
  }

  return Math.round((totalAcrossSessions / totalSessions) * 100) / 100;
}

export function validateSessionGradingComponentsPayload(
  items: { id?: string; name: string; weight: number }[]
):
  | { error: string }
  | { normalized: { id?: string; name: string; weight: number; order: number }[] } {
  if (items.length === 0) {
    return { normalized: [] };
  }

  const normalized: { id?: string; name: string; weight: number; order: number }[] = [];
  let sumWeight = 0;

  for (let i = 0; i < items.length; i++) {
    const name = items[i].name.trim();
    if (!name) {
      return { error: `Nama komponen sesi baris ke-${i + 1} wajib diisi.` };
    }
    if (name.length > 100) {
      return { error: `Nama komponen "${name.slice(0, 30)}..." maksimal 100 karakter.` };
    }

    const weight = Math.round(Number(items[i].weight) * 100) / 100;
    if (!Number.isFinite(weight) || weight <= 0 || weight > 100) {
      return {
        error: `Bobot komponen "${name}" harus lebih dari 0% hingga 100%.`,
      };
    }

    sumWeight += weight;
    normalized.push({
      id: items[i].id?.trim() || undefined,
      name,
      weight,
      order: i + 1,
    });
  }

  const roundedSum = Math.round(sumWeight * 100) / 100;
  if (Math.abs(roundedSum - 100) > 0.01) {
    return {
      error: `Total bobot komponen penilaian per pertemuan harus tepat 100% (saat ini ${roundedSum}%).`,
    };
  }

  return { normalized };
}

/**
 * Calculates raw score for a component based on session aggregation rules
 */
export function aggregateSessionScores(
  scores: number[],
  method: AggregationMethod | null
): number {
  if (scores.length === 0) return 0;

  switch (method) {
    case "SUM":
      return scores.reduce((a, b) => a + b, 0);
    case "HIGHEST":
      return Math.max(...scores);
    case "LATEST":
      return scores[scores.length - 1] ?? 0;
    case "AVERAGE":
    default:
      return scores.reduce((a, b) => a + b, 0) / scores.length;
  }
}

export function resolveGradeLetter(
  finalScore: number,
  gradeLetters: GradeLetterRule[]
): { letterGrade: string; gradePoint: number } {
  if (gradeLetters.length === 0) {
    return { letterGrade: "E", gradePoint: 0.0 };
  }

  for (const gl of gradeLetters) {
    const min = Number(gl.minScore);
    const max = Number(gl.maxScore);
    if (finalScore >= min && finalScore <= max) {
      return { letterGrade: gl.letter, gradePoint: Number(gl.gradePoint) };
    }
  }

  // Fallback for scores above the top bracket or tiny decimal gaps
  const sortedDesc = [...gradeLetters].sort(
    (a, b) => Number(b.minScore) - Number(a.minScore)
  );
  for (const gl of sortedDesc) {
    if (finalScore >= Number(gl.minScore)) {
      return { letterGrade: gl.letter, gradePoint: Number(gl.gradePoint) };
    }
  }

  const lowest = sortedDesc[sortedDesc.length - 1];
  return { letterGrade: lowest.letter, gradePoint: Number(lowest.gradePoint) };
}

export function computeStudentGrade(input: {
  studentEnrollmentId: string;
  student: { id: string; fullName: string; nim?: string | null };
  className: string;
  gradingComponents: GradingComponentRule[];
  gradeLetters: GradeLetterRule[];
  grades: GradeRecordInput[];
  weeklyAccumulationScore?: number;
  isPublished: boolean;
}): StudentGradeResult {
  const componentsResult: ComponentCalculationResult[] = [];
  let totalWeightedScore = 0;

  for (const comp of input.gradingComponents) {
    const isWeeklySystem = isWeeklySystemComponent(comp);
    let rawScore = 0;

    if (isWeeklySystem) {
      rawScore = Number.isFinite(input.weeklyAccumulationScore)
        ? Number(input.weeklyAccumulationScore)
        : 0;
    } else {
      const componentGrades = input.grades.filter(
        (g) => g.gradingComponentId === comp.id
      );

      if (comp.isPerSession) {
        const ordered = [...componentGrades].sort((a, b) => {
          const sA = a.session?.sessionNumber ?? Number.MAX_SAFE_INTEGER;
          const sB = b.session?.sessionNumber ?? Number.MAX_SAFE_INTEGER;
          if (sA !== sB) return sA - sB;
          const tA = a.gradedAt ? new Date(a.gradedAt).getTime() : 0;
          const tB = b.gradedAt ? new Date(b.gradedAt).getTime() : 0;
          return tA - tB;
        });
        rawScore = aggregateSessionScores(
          ordered.map((g) => Number(g.score)),
          comp.aggregationMethod
        );
      } else if (componentGrades.length > 0) {
        const latest = componentGrades.reduce((best, curr) => {
          const bestTime = best.gradedAt ? new Date(best.gradedAt).getTime() : 0;
          const currTime = curr.gradedAt ? new Date(curr.gradedAt).getTime() : 0;
          return currTime >= bestTime ? curr : best;
        });
        rawScore = Number(latest.score);
      }
    }

    const maxScore = Number(comp.maxScore) || 100;
    const weight = Number(comp.weight);

    const weightedScore = (rawScore / maxScore) * weight * 100;
    totalWeightedScore += weightedScore;

    componentsResult.push({
      componentId: comp.id,
      componentName: comp.name,
      weight,
      rawScore: Math.round(rawScore * 100) / 100,
      maxScore,
      weightedScore: Math.round(weightedScore * 100) / 100,
      isSystemLocked: isWeeklySystem,
      systemType: comp.systemType ?? null,
    });
  }

  const finalScore = Math.round(totalWeightedScore * 100) / 100;
  const { letterGrade, gradePoint } = resolveGradeLetter(
    finalScore,
    input.gradeLetters
  );

  return {
    studentEnrollmentId: input.studentEnrollmentId,
    studentId: input.student.id,
    nim: input.student.nim,
    fullName: input.student.fullName,
    className: input.className,
    components: componentsResult,
    finalScore,
    letterGrade,
    gradePoint,
    isPublished: input.isPublished,
  };
}
