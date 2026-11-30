const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const recordingType = html.slice(html.indexOf("function recordingType()"), html.indexOf("\n/* Keep browser-native compressed audio"));
const recordingControls = html.slice(html.indexOf("  let remaining=120000,activeSince=Date.now();"), html.indexOf("\n  const levelFeedback=level=>"));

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

test("the voice controls pause and resume recording, then use Send to attach it", async () => {
  const calls = [];
  const recorder = {
    state: "recording",
    pause() { this.state = "paused"; calls.push("pause"); },
    resume() { this.state = "recording"; calls.push("resume"); },
    stop() { this.state = "inactive"; calls.push("stop"); },
  };
  const context = vm.createContext({
    recorder,
    ctx: null,
    recT: 1,
    clearTimeout() {},
    setTimeout() { return 2; },
    renderCommentDraft() {},
    finish() {},
    chunks: [],
    count: 0,
    rate: 16000,
    makeWav() {},
  });
  const controls = vm.runInContext(recordingControls + "\nrecording", context);
  await controls.pause();
  assert.equal(controls.state, "paused");
  await controls.resume();
  assert.equal(controls.state, "recording");
  await controls.pause();
  controls.stop();
  assert.equal(controls.state, "stopping");
  assert.deepEqual(calls, ["pause", "resume", "pause", "stop"]);
  assert.doesNotMatch(html, /id="commentVoiceAttach"/);
  assert.ok(html.includes('$("commentSend").textContent=stopping?"Finishing…":attachVoice?"Attach voice":"Send"'));
  assert.ok(html.includes('if(rec){if(recFor===commentItem&&(rec.state==="recording"||rec.state==="paused"))rec.stop();return}'));
});

test("the PCM fallback pauses and resumes its audio context", async () => {
  const calls = [];
  const context = vm.createContext({
    recorder: null,
    ctx: { async suspend() { calls.push("suspend"); }, async resume() { calls.push("resume"); } },
    recT: 1,
    clearTimeout() {},
    setTimeout() { return 2; },
    renderCommentDraft() {},
    finish() {},
    chunks: [],
    count: 0,
    rate: 16000,
    makeWav() {},
  });
  const controls = vm.runInContext(recordingControls + "\nrecording", context);
  await controls.pause();
  await controls.resume();
  assert.deepEqual(calls, ["suspend", "resume"]);
});
