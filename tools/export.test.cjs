// 실행: node --test tools/export.test.cjs
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const source = fs.readFileSync(path.join(__dirname, "..", "export.js"), "utf8");

function setup(failure) {
  const state = { busy: true, timers: new Map(), tracksStopped: 0, downloads: 0, errors: [] };
  let timerId = 0;
  const fail = (stage) => {
    if (failure === stage) throw new Error(stage);
  };
  class Recorder {
    static isTypeSupported() { return failure !== "codec"; }
    constructor(stream, options) {
      fail("constructor");
      this.state = "inactive";
      this.mimeType = options.mimeType;
      state.recorder = this;
    }
    start() { fail("start"); this.state = "recording"; }
    stop() {
      fail("stop");
      this.state = "inactive";
      if (this.ondataavailable && failure !== "empty") this.ondataavailable({ data: new Blob(["frame"]) });
      if (this.onstop) this.onstop();
    }
  }
  const context = {
    app: { exporting: null, shots: [], clips: [new Array(16)] },
    window: { MediaRecorder: failure === "unsupported" ? undefined : Recorder },
    MediaRecorder: Recorder,
    cnv: { elt: { captureStream: failure === "noCapture" ? undefined : () => {
      fail("capture");
      return { getTracks: () => [{ stop: () => state.tracksStopped++ }] };
    } } },
    CANVAS_W: 960, CANVAS_H: 640, CLIP_STEP: 100,
    max: Math.max, round: Math.round, millis: () => 0,
    outSize: () => ({ w: 600, h: 1800 }),
    stopAllDetectors: () => fail("prepare"),
    resizeCanvas: (w, h) => { state.size = [w, h]; },
    frameRate: (fps) => { state.fps = fps; }, fitDisplay() {},
    setSaveBusy: (busy) => { state.busy = busy; },
    setSaveStatus: (status) => { state.status = status; },
    saveGif: async () => fail("gif"),
    console: { error: (e) => state.errors.push(e) },
    Blob,
    URL: {
      createObjectURL: () => "blob:test",
      revokeObjectURL: () => { state.revoked = true; },
    },
    document: {
      createElement: () => ({
        click: () => { fail("download"); state.downloads++; },
        remove: () => { state.anchorRemoved = true; },
      }),
      body: { appendChild() {} },
    },
    setTimeout: (fn, ms) => { const id = ++timerId; state.timers.set(id, { fn, ms }); return id; },
    clearTimeout: (id) => state.timers.delete(id),
  };
  vm.createContext(context);
  vm.runInContext(source, context);
  return { state, context };
}

function assertRestored(state, context) {
  assert.equal(state.busy, false);
  assert.equal(context.app.exporting, null);
  assert.deepEqual(state.size, [960, 640]);
  assert.equal(state.fps, 60);
  assert.equal([...state.timers.values()].some((timer) => timer.ms !== 5000), false);
}

for (const failure of ["unsupported", "noCapture"]) {
  test(`동영상 미지원 시 버튼 잠금 해제: ${failure}`, () => {
    const { state, context } = setup(failure);
    context.saveVideo();
    assert.equal(state.busy, false);
    assert.equal(context.app.exporting, null);
    assert.match(state.status, /지원하지 않습니다/);
    assert.equal(state.downloads, 0);
  });
}

for (const failure of ["codec", "prepare", "capture", "constructor", "start", "stop", "empty", "download"]) {
  test(`동영상 실패 후 캔버스·버튼·자원 복구: ${failure}`, () => {
    const { state, context } = setup(failure);
    context.saveVideo();
    const timer = [...state.timers.values()].find((entry) => entry.ms !== 5000);
    if (timer) timer.fn();
    assertRestored(state, context);
    assert.match(state.status, /저장하지 못했습니다/);
    assert.equal(state.downloads, 0);
    if (["constructor", "start", "stop", "empty", "download"].includes(failure)) {
      assert.equal(state.tracksStopped, 1);
    }
  });
}

test("녹화 중 오류 뒤 늦게 도착하는 종료 이벤트는 성공으로 처리하지 않음", () => {
  const { state, context } = setup();
  context.saveVideo();
  const lateStop = state.recorder.onstop;
  state.recorder.onerror({ error: new Error("recording failed") });
  lateStop();
  assertRestored(state, context);
  assert.equal(state.tracksStopped, 1);
  assert.equal(state.downloads, 0);
  assert.match(state.status, /저장하지 못했습니다/);

  // 실패 후 새 저장 시도를 정상 완료할 수 있다.
  state.busy = true;
  context.saveVideo();
  [...state.timers.values()].find((entry) => entry.ms !== 5000).fn();
  assertRestored(state, context);
  assert.equal(state.downloads, 1);
});

test("동영상 정상 저장 후 녹화 자원과 다운로드 URL 정리", () => {
  const { state, context } = setup();
  context.saveVideo();
  assert.equal(context.app.exporting, "video");
  [...state.timers.values()][0].fn();
  assertRestored(state, context);
  assert.equal(state.downloads, 1);
  assert.equal(state.tracksStopped, 1);
  assert.equal(state.anchorRemoved, true);
  assert.match(state.status, /저장했습니다/);
  [...state.timers.values()].find((entry) => entry.ms === 5000).fn();
  assert.equal(state.revoked, true);
});

for (const failure of ["prepare", "gif", undefined]) {
  test(`GIF 준비·인코딩 실패 및 정상 저장 후 복구: ${failure || "success"}`, async () => {
    const { state, context } = setup(failure);
    await context.saveGIF();
    assertRestored(state, context);
    assert.match(state.status, failure ? /만들지 못했습니다/ : /저장했습니다/);
  });
}
