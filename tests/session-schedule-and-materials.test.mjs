import assert from "node:assert/strict";
import { test } from "node:test";
import {
  parseTimeToMinutes,
  toDateInputValue,
  toTimeInputValue,
  validateSessionScheduleInput,
} from "../src/lib/session-schedule.ts";
import {
  buildMaterialStoragePath,
  formatFileSize,
  inferMaterialMimeType,
  isAllowedMaterialFile,
  isPreviewableMaterial,
  MATERIAL_MAX_FILE_SIZE_BYTES,
  validateMaterialFile,
} from "../src/lib/materials.ts";

test("session schedule helpers format dates/times safely and validate edge cases", () => {
  assert.equal(toDateInputValue(new Date("2026-12-12T00:00:00.000Z")), "2026-12-12");
  assert.equal(toDateInputValue("2026-12-12"), "2026-12-12");
  assert.equal(toTimeInputValue("8:00"), "08:00");
  assert.equal(toTimeInputValue("08:30:00"), "08:30");
  assert.equal(toTimeInputValue("25:00"), "");
  assert.equal(parseTimeToMinutes("08:30"), 510);

  const ok = validateSessionScheduleInput({
    date: "2026-12-19",
    startTime: "08:00",
    endTime: "10:30",
    title: "  Pertemuan 2: Rangkaian Kombinasional  ",
  });
  assert.ok(!("error" in ok));
  assert.equal(ok.parsedDate.toISOString().slice(0, 10), "2026-12-19");
  assert.equal(ok.title, "Pertemuan 2: Rangkaian Kombinasional");

  const badCalendar = validateSessionScheduleInput({
    date: "2026-02-30",
    startTime: "08:00",
    endTime: "10:30",
    title: "Pertemuan 2",
  });
  assert.ok("error" in badCalendar);

  const badOrder = validateSessionScheduleInput({
    date: "2026-12-19",
    startTime: "10:30",
    endTime: "10:30",
    title: "Pertemuan 2",
  });
  assert.ok("error" in badOrder);

  const emptyTitle = validateSessionScheduleInput({
    date: "2026-12-19",
    startTime: "08:00",
    endTime: "10:30",
    title: "   ",
  });
  assert.ok("error" in emptyTitle);
});

test("material validation accepts supported formats, rejects unsafe/oversized files, and builds clean paths", () => {
  assert.equal(isAllowedMaterialFile("Modul_01.PDF"), true);
  assert.equal(isAllowedMaterialFile("starter.tar.gz"), true);
  assert.equal(isAllowedMaterialFile("slide_pertemuan.pptx"), true);
  assert.equal(isAllowedMaterialFile("script.exe"), false);
  assert.equal(isAllowedMaterialFile("payload.sh"), false);

  const valid = validateMaterialFile({ name: "Modul 01 (Revisi).pdf", size: 2048 });
  assert.ok(!("error" in valid));
  assert.equal(valid.cleanFileName, "Modul_01__Revisi_.pdf");

  const empty = validateMaterialFile({ name: "empty.pdf", size: 0 });
  assert.ok("error" in empty);

  const tooBig = validateMaterialFile({
    name: "big.pdf",
    size: MATERIAL_MAX_FILE_SIZE_BYTES + 1,
  });
  assert.ok("error" in tooBig);

  const badExt = validateMaterialFile({ name: "hack.js", size: 512 });
  assert.ok("error" in badExt);

  assert.equal(
    buildMaterialStoragePath("prac-1", "sess-2", "Modul 01.pdf", 1700000000000),
    "materials/prac-1/sess-2/1700000000000_Modul_01.pdf"
  );
  assert.equal(inferMaterialMimeType("Modul.pdf", ""), "application/pdf");
  assert.equal(inferMaterialMimeType("Modul.pdf", "application/octet-stream"), "application/pdf");
  assert.equal(formatFileSize(512), "512 B");
  assert.equal(formatFileSize(1536), "1.5 KB");
  assert.equal(formatFileSize(2 * 1024 * 1024), "2.00 MB");
  assert.equal(isPreviewableMaterial("application/pdf", "a.pdf"), true);
  assert.equal(isPreviewableMaterial("application/octet-stream", "diagram.png"), true);
  assert.equal(isPreviewableMaterial("application/zip", "starter.zip"), false);
});
