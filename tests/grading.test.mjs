import assert from "node:assert/strict";
import { test } from "node:test";
import {
  aggregateSessionScores,
  computeSessionTotalScore,
  computeStudentGrade,
  computeWeeklyAccumulationScore,
  resolveGradeLetter,
  validateSessionGradingComponentsPayload,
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

test("computeSessionTotalScore calculates weighted session total and treats missing scores as 0", () => {
  const comps = [
    { id: "sc-1", weight: 30 },
    { id: "sc-2", weight: 50 },
    { id: "sc-3", weight: 20 },
  ];

  // 80*0.3 + 90*0.5 + 0*0.2 = 24 + 45 = 69
  assert.equal(
    computeSessionTotalScore(comps, { "sc-1": 80, "sc-2": 90 }),
    69
  );
  // Clamps out-of-range values to [0, 100]
  assert.equal(
    computeSessionTotalScore(comps, { "sc-1": 120, "sc-2": -10, "sc-3": 50 }),
    40
  );
  assert.equal(computeSessionTotalScore([], { "sc-1": 100 }), 0);
});

test("computeWeeklyAccumulationScore averages across ALL class sessions including unscored ones", () => {
  const sessionComponents = [
    { id: "pre", weight: 40 },
    { id: "lab", weight: 60 },
  ];

  // Zero sessions -> 0.00
  assert.equal(
    computeWeeklyAccumulationScore({
      classSessionIds: [],
      sessionGradingComponents: sessionComponents,
      sessionGrades: [],
    }),
    0
  );

  // 3 total sessions in class:
  // s1: 80*0.4 + 90*0.6 = 32 + 54 = 86
  // s2: 100*0.4 + 0*0.6 = 40
  // s3: unscored (student absent) = 0
  // stray session s-other: ignored
  // AVG = (86 + 40 + 0) / 3 = 42.00
  assert.equal(
    computeWeeklyAccumulationScore({
      classSessionIds: ["s1", "s2", "s3"],
      sessionGradingComponents: sessionComponents,
      sessionGrades: [
        { sessionId: "s1", componentId: "pre", score: 80 },
        { sessionId: "s1", componentId: "lab", score: 90 },
        { sessionId: "s2", componentId: "pre", score: 100 },
        { sessionId: "s-other", componentId: "pre", score: 100 },
        { sessionId: "s-other", componentId: "lab", score: 100 },
      ],
    }),
    42
  );
});

test("computeStudentGrade uses weeklyAccumulationScore for locked weekly component and ignores manual grades", () => {
  const result = computeStudentGrade({
    studentEnrollmentId: "enr-2",
    student: { id: "stu-2", fullName: "Devi", nim: "21120120140002" },
    className: "kl1",
    gradingComponents: [
      {
        id: "weekly",
        name: "Penilaian Mingguan",
        weight: 0.6,
        isPerSession: false,
        aggregationMethod: null,
        maxScore: 100,
        isSystemLocked: true,
        systemType: "WEEKLY_ACCUMULATION",
      },
      {
        id: "uas",
        name: "Responsi Akhir",
        weight: 0.4,
        isPerSession: false,
        aggregationMethod: null,
        maxScore: 100,
      },
    ],
    gradeLetters: STANDARD_LETTERS,
    // Even if a stray manual grade exists for "weekly", it must be ignored
    grades: [
      { gradingComponentId: "weekly", score: 10 },
      { gradingComponentId: "uas", score: 80 },
    ],
    weeklyAccumulationScore: 90,
    isPublished: false,
  });

  // 90 * 0.6 + 80 * 0.4 = 54 + 32 = 86 -> A
  assert.equal(result.components[0].rawScore, 90);
  assert.equal(result.components[0].isSystemLocked, true);
  assert.equal(result.components[1].rawScore, 80);
  assert.equal(result.finalScore, 86);
  assert.equal(result.letterGrade, "A");
});

test("validateSessionGradingComponentsPayload enforces exact 100% total and valid bounds", () => {
  const valid = validateSessionGradingComponentsPayload([
    { name: "Pre-Test", weight: 25 },
    { name: "Praktik Lab", weight: 50 },
    { name: "Laporan Sementara", weight: 25 },
  ]);
  assert.ok(!("error" in valid));
  assert.equal(valid.normalized.length, 3);

  const empty = validateSessionGradingComponentsPayload([]);
  assert.ok(!("error" in empty));
  assert.equal(empty.normalized.length, 0);

  const not100 = validateSessionGradingComponentsPayload([
    { name: "Pre-Test", weight: 30 },
    { name: "Praktik", weight: 50 },
  ]);
  assert.ok("error" in not100);

  const zeroWeight = validateSessionGradingComponentsPayload([
    { name: "Pre-Test", weight: 0 },
    { name: "Praktik", weight: 100 },
  ]);
  assert.ok("error" in zeroWeight);

  const blankName = validateSessionGradingComponentsPayload([
    { name: "   ", weight: 100 },
  ]);
  assert.ok("error" in blankName);
});
