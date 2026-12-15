import assert from "node:assert/strict";
import { test } from "node:test";
import {
  resolveSessionAssistantLabel,
  validateSessionAssistantAssignment,
} from "../src/lib/assistants.ts";
import { isValidUuid } from "../src/lib/utils.ts";

test("resolveSessionAssistantLabel uses practicum assistants by default and session assistant when rotation is active", () => {
  const practicumAssistants = [
    { id: "a1", fullName: "Jasmine Azzahra" },
    { id: "a2", fullName: "Adi Nugraha" },
  ];

  assert.equal(
    resolveSessionAssistantLabel({
      allowPerSessionAssistant: false,
      sessionAssistant: { id: "a1", fullName: "Jasmine Azzahra" },
      practicumAssistants,
    }),
    "Jasmine Azzahra, Adi Nugraha"
  );

  assert.equal(
    resolveSessionAssistantLabel({
      allowPerSessionAssistant: true,
      sessionAssistant: { id: "a2", fullName: "Adi Nugraha" },
      practicumAssistants,
    }),
    "Adi Nugraha"
  );

  assert.equal(
    resolveSessionAssistantLabel({
      allowPerSessionAssistant: true,
      sessionAssistant: null,
      practicumAssistants,
    }),
    "Jasmine Azzahra, Adi Nugraha"
  );

  assert.equal(
    resolveSessionAssistantLabel({
      allowPerSessionAssistant: false,
      sessionAssistant: null,
      practicumAssistants: [],
    }),
    "Tim Asisten Lab"
  );
});

test("validateSessionAssistantAssignment enforces rotation mode and practicum assistant pool membership", () => {
  assert.ok(
    validateSessionAssistantAssignment({
      allowPerSessionAssistant: false,
      assistantId: "a1",
      practicumAssistantIds: ["a1"],
    })
  );

  assert.equal(
    validateSessionAssistantAssignment({
      allowPerSessionAssistant: true,
      assistantId: null,
      practicumAssistantIds: ["a1"],
    }),
    null
  );

  assert.equal(
    validateSessionAssistantAssignment({
      allowPerSessionAssistant: true,
      assistantId: "a1",
      practicumAssistantIds: ["a1", "a2"],
    }),
    null
  );

  assert.ok(
    validateSessionAssistantAssignment({
      allowPerSessionAssistant: true,
      assistantId: "outsider",
      practicumAssistantIds: ["a1", "a2"],
    })
  );
});

test("isValidUuid validates standard UUIDs and rejects malformed ids", () => {
  assert.equal(isValidUuid("ba07a63b-b051-4d26-a3d7-ca67c89e0ebf"), true);
  assert.equal(isValidUuid("not-a-uuid"), false);
  assert.equal(isValidUuid(""), false);
  assert.equal(isValidUuid(null), false);
});
