import assert from "node:assert/strict";
import { test } from "node:test";
import {
  aggregateSessionScores,
  computeStudentGrade,
  resolveGradeLetter,
} from "../src/lib/grading.ts";
import { formatWeightPercent } from "../src/lib/utils.ts";

const STANDARD_LETTERS = [
  { letter: "A", minScore: 85, maxScore: 100, gradePoint: 4.0 },
  { letter: "AB", minScore: 80, maxScore: 84.99, gradePoint: 3.5 },
  { letter: "B", minScore: 70, maxScore: 79.99, gradePoint: 3.0 },
  { letter: "BC", minScore: 65, maxScore: 69.99, gradePoint: 2.5 },
  { letter: "C", minScore: 60, maxScore: 64.99, gradePoint: 2.0 },
  { letter: "D", minScore: 50, maxScore: 59.99, gradePoint: 1.0 },
  { letter: "E", minScore: 0, maxScore: 49.99, gradePoint: 0.0 },
];

test("aggregateSessionScores supports all aggregation methods", () => {
  assert.equal(aggregateSessionScores([], "AVERAGE"), 0);
  assert.equal(aggregateSessionScores([70, 80, 90], "AVERAGE"), 80);
  assert.equal(aggregateSessionScores([70, 80, 90], "SUM"), 240);
  assert.equal(aggregateSessionScores([70, 95, 80], "HIGHEST"), 95);
  assert.equal(aggregateSessionScores([70, 95, 80], "LATEST"), 80);
});

test("resolveGradeLetter handles normal, boundary, and >100 scores", () => {
  assert.deepEqual(resolveGradeLetter(92, STANDARD_LETTERS), {
    letterGrade: "A",
    gradePoint: 4.0,
  });
  assert.deepEqual(resolveGradeLetter(84.99, STANDARD_LETTERS), {
    letterGrade: "AB",
    gradePoint: 3.5,
  });
  // Above 100 should never fall back to E
  assert.deepEqual(resolveGradeLetter(105, STANDARD_LETTERS), {
    letterGrade: "A",
    gradePoint: 4.0,
  });
  assert.deepEqual(resolveGradeLetter(40, STANDARD_LETTERS), {
    letterGrade: "E",
    gradePoint: 0.0,
  });
});

test("computeStudentGrade orders per-session scores and picks latest non-session grade", () => {
  const result = computeStudentGrade({
    studentEnrollmentId: "enr-1",
    student: { id: "stu-1", fullName: "Bintang", nim: "21120120140001" },
    className: "Shift A",
    gradingComponents: [
      {
        id: "c1",
        name: "Laporan Mingguan",
        weight: 0.35,
        isPerSession: true,
        aggregationMethod: "LATEST",
        maxScore: 100,
      },
      {
        id: "c2",
        name: "Responsi",
        weight: 0.65,
        isPerSession: false,
        aggregationMethod: null,
        maxScore: 100,
      },
    ],
    gradeLetters: STANDARD_LETTERS,
    grades: [
      { gradingComponentId: "c1", score: 90, session: { sessionNumber: 2 } },
      { gradingComponentId: "c1", score: 60, session: { sessionNumber: 1 } },
      { gradingComponentId: "c2", score: 70, gradedAt: "2026-01-01T00:00:00Z" },
      { gradingComponentId: "c2", score: 88, gradedAt: "2026-02-01T00:00:00Z" },
    ],
    isPublished: false,
  });

  // 0.35 * 90 + 0.65 * 88 = 31.5 + 57.2 = 88.7
  assert.equal(result.components[0].rawScore, 90);
  assert.equal(result.components[1].rawScore, 88);
  assert.equal(result.finalScore, 88.7);
  assert.equal(result.letterGrade, "A");
  assert.equal(result.gradePoint, 4.0);
});

test("formatWeightPercent avoids IEEE-754 float noise", () => {
  assert.equal(formatWeightPercent(0.14), 14);
  assert.equal(formatWeightPercent(0.35), 35);
  assert.equal(formatWeightPercent(0.125), 12.5);
});
