// Read aloud (spec: ask-mode R8). Uses the browser's speech synthesis with voices that run on the device only:
// some browsers also list voices that send the text to a server, and those are never used.
import { el } from "./dom.js";
import { sentences } from "./sentences.js";

// macOS joke voices, which would otherwise come first alphabetically.
const NOVELTY = /^(albert|bad news|bahh|bells|boing|bubbles|cellos|good news|jester|organ|superstar|trinoids|whisper|wobble|zarvox)\b/i;

// The English on-device voice to use, or null.
export function pickVoice(voices) {
  const lang = (v) => v.lang.replace("_", "-").toLowerCase(); // Android reports en_US
  const score = (v) => (NOVELTY.test(v.name) ? -4 : 0) + (v.default ? 3 : 0) + (lang(v) === "en-us" ? 2 : lang(v) === "en-gb" ? 1 : 0);
  const usable = [...voices].filter((v) => v.localService === true && /^en(-|$)/.test(lang(v)));
  return usable.sort((a, b) => score(b) - score(a))[0] ?? null;
}

// What is spoken for a result of decide(): only the words on the card, one sentence at a time (long utterances are
// cut off by some browsers). Each quote is followed by the title of its source.
export function spokenParts(result) {
  const split = (text) => sentences(text).map((s) => text.slice(s.start, s.end));
  if (result.kind !== "answer") {
    return ["The pack does not cover this question.",
      ...(result.related.length ? ["These articles may be related. They are not an answer:",
        ...result.related.map((a) => a.title)] : [])];
  }
  return [
    ...(result.sensitiveNote ? split(result.sensitiveNote) : []),
    ...result.extracts.flatMap((x) => [...split(x.text), `Source: ${x.title}.`]),
  ];
}

let stopCurrent = null;

export function stopReading() {
  stopCurrent?.();
}

// A "Read aloud" button for a result, or a note when the device cannot do it offline. Null if there is no speech API.
export function readAloudControl(result, win = globalThis) {
  const synth = win.speechSynthesis;
  if (!synth || !win.SpeechSynthesisUtterance) return null;
  const parts = spokenParts(result);
  const button = el("button", { type: "button", hidden: true }, "Read aloud");
  const note = el("span", { className: "muted", role: "status" });
  let voice = null;
  let current = null; // the utterance being spoken; holding it also keeps its events firing in Chrome

  const reset = () => {
    current = null;
    stopCurrent = null;
    button.textContent = "Read aloud";
  };
  const stop = () => {
    reset(); // first, so events from the cancelled utterance are ignored
    synth.cancel();
  };
  const speak = (i) => {
    if (i >= parts.length) return reset();
    const utterance = new win.SpeechSynthesisUtterance(parts[i]);
    Object.assign(utterance, { voice, lang: voice.lang });
    utterance.onend = () => { if (current === utterance) speak(i + 1); };
    utterance.onerror = () => {
      if (current !== utterance) return;
      reset();
      note.textContent = "The device could not read this aloud.";
    };
    current = utterance;
    synth.speak(utterance);
  };

  button.addEventListener("click", () => {
    if (current) return stop();
    stopReading();
    synth.cancel();
    note.textContent = "";
    button.textContent = "Stop reading";
    stopCurrent = stop;
    speak(0);
  });

  const findVoice = () => {
    voice = pickVoice(synth.getVoices());
    button.hidden = !voice;
    note.textContent = voice ? "" : "Read aloud needs an English voice installed on this device.";
  };
  findVoice();
  // Many browsers load the voice list after the page.
  synth.addEventListener?.("voiceschanged", findVoice, { signal: voiceListener() });
  return el("p", {}, button, note);
}

// Only the card on screen listens for voice list changes.
let listening = null;
function voiceListener() {
  listening?.abort();
  listening = new AbortController();
  return listening.signal;
}
