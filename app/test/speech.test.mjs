// Read aloud (spec: ask-mode R8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { pickVoice, spokenParts } from "../src/speech.js";

const voice = (name, lang, localService = true, isDefault = false) => ({ name, lang, localService, default: isDefault });

test("only an English voice on the device is used", () => {
  assert.equal(pickVoice([voice("Remote", "en-US", false, true), voice("Thomas", "fr-FR")]), null);
  assert.equal(pickVoice([]), null);
  assert.equal(pickVoice([voice("Remote", "en-US", false, true), voice("Local", "en_NG")]).name, "Local");
  assert.equal(pickVoice([voice("Albert", "en-US"), voice("Daniel", "en-GB"), voice("Samantha", "en-US")]).name, "Samantha");
  assert.equal(pickVoice([voice("Samantha", "en-US"), voice("Daniel", "en-GB", true, true)]).name, "Daniel");
});

test("an answer is spoken sentence by sentence, with the caution first and each source named", () => {
  const parts = spokenParts({
    kind: "answer", sensitiveNote: "Ask a professional.",
    extracts: [{ text: "Monrovia is the capital. It is a port.", title: "Monrovia" }],
  });
  assert.deepEqual(parts, ["Ask a professional.", "Monrovia is the capital.", "It is a port.", "Source: Monrovia."]);
});

test("a refusal is spoken as a refusal, and related articles are called not an answer", () => {
  assert.deepEqual(spokenParts({ kind: "refusal", related: [] }), ["The pack does not cover this question."]);
  const parts = spokenParts({ kind: "refusal", related: [{ title: "Liberia" }] });
  assert.match(parts[1], /not an answer/);
  assert.equal(parts[2], "Liberia");
});
