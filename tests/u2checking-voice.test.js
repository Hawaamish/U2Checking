const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const recordingType = html.slice(html.indexOf("function recordingType()"), html.indexOf("\n/* Keep browser-native compressed audio"));

function chooseRecordingType(supported) {
  const mediaRecorder = { isTypeSupported: type => supported.includes(type) };
  const context = vm.createContext({ window: { MediaRecorder: mediaRecorder }, MediaRecorder: mediaRecorder });
  vm.runInContext(recordingType, context);
  return vm.runInContext("recordingType()", context);
}

test("uses Opus when the browser supports it, without requiring canPlayType", () => {
  assert.equal(chooseRecordingType(["audio/webm;codecs=opus", "audio/mp4"]), "audio/webm;codecs=opus");
});

test("falls back to mobile-friendly MP4 audio when Opus is unavailable", () => {
  assert.equal(chooseRecordingType(["audio/mp4;codecs=mp4a.40.2"]), "audio/mp4;codecs=mp4a.40.2");
});

test("reports no native format so the existing WAV fallback can be used", () => {
  assert.equal(chooseRecordingType([]), "");
});

test("keeps native recordings compressed and requests a voice-note bitrate", () => {
  assert.match(html, /new MediaRecorder\(st,\{mimeType:type,audioBitsPerSecond:24000\}\)/);
  assert.match(html, /recorder\.onstop=\(\)=>\{[\s\S]*?finish\(blob,recordingError\)/);
  assert.doesNotMatch(html, /WAV conversion failed|audioBufferToWav/);
});
