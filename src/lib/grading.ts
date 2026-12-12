import type { AggregationMethod } from "@prisma/client";

export interface ComponentCalculationResult {
  componentId: string;
  componentName: string;
  weight: number;
  rawScore: number;
  maxScore: number;
  weightedScore: number;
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
}

export interface GradeRecordInput {
  gradingComponentId: string;
  score: number | string | { toString(): string };
  gradedAt?: Date | string;
  session?: { sessionNumber: number } | null;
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
  isPublished: boolean;
}): StudentGradeResult {
  const componentsResult: ComponentCalculationResult[] = [];
  let totalWeightedScore = 0;

  for (const comp of input.gradingComponents) {
    const componentGrades = input.grades.filter(
      (g) => g.gradingComponentId === comp.id
    );

    let rawScore = 0;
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
