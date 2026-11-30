// 공통: 메인 스케치. setup()과 draw()는 이 파일에만 둔다.

// 모두가 함께 쓰는 상태
let app = {
  screen: "start", // start, frame, shoot, decorate, save
  layout: "1x4", // 1x4, 2x3, 2x4
  eight: true, // 2x4에서 8장 따로 찍기 (끄면 4장을 찍어 두 줄에 똑같이 넣는다)
  frame: {
    color: "#111111",
    pattern: "none", // none, dot, stripe, check
    bgImage: null,
    text: "",
    showDate: true,
  },
  gestureOn: true,
  faceFilter: "none", // none, dog, glasses, blush
  colorFilter: "none", // none, gray, sepia, warm, cool
  shots: [], // 컷마다 p5.Image 한 장
  clips: [], // 컷마다 직전 1.5초 프레임 배열
  stickers: [],
  exporting: null, // null, "gif", "video"
};

let cnv;
const CANVAS_W = 960;
const CANVAS_H = 640;

// ml5.js와 인식 모델은 크고 느려서 preload에서 기다리지 않는다.
// 화면을 먼저 띄우고 뒤에서 불러오며, 다 받기 전까지 제스처와 얼굴 필터만 잠시 쉰다.
let detectorsFailed = false;

// 인식 모델은 tfhub → Kaggle 리다이렉트가 느려서(파일마다 2초쯤) models/ 폴더에 같이 둔다.
// 한 파일 사본(chalkak-4cut.html)을 file://로 열면 폴더를 못 읽으니 그때만 tfhub 기본 주소를 쓴다.
function modelUrls(detector, landmark) {
  if (!location.protocol.startsWith("http")) return {};
  return { detectorModelUrl: `models/${detector}/model.json`, landmarkModelUrl: `models/${landmark}/model.json` };
}

function detectorsLoading() {
  return !detectorsFailed && !(handPose && faceMesh);
}

function loadDetectors() {
  const s = document.createElement("script");
  s.src = "https://unpkg.com/ml5@1.3.1/dist/ml5.min.js";
  s.onload = () => {
    loadGesture();
    loadFace();
  };
  s.onerror = onDetectorsFailed; // 오프라인 등: 나머지 기능은 그대로 돌아간다
  document.head.appendChild(s);
}

function setup() {
  pixelDensity(1);
  cnv = createCanvas(CANVAS_W, CANVAS_H);
  cnv.parent("canvasWrap");
  textFont("Apple SD Gothic Neo, Malgun Gothic, sans-serif");
  setupCamera();
  makeDefaultStickers();
  setupUI();
  goTo("start");
  loadDetectors();
}

function draw() {
  if (app.exporting) {
    drawExportFrame();
    return;
  }
  manageDetectors();

  if (app.screen === "start") drawStartScreen();
  else if (app.screen === "frame") drawFramePickScreen();
  else if (app.screen === "shoot") drawShootScreen();
  else if (app.screen === "decorate") drawDecorateScreen();
  else if (app.screen === "save") drawSaveScreen();
}

// 캔버스 안을 눌렀을 때만 처리한다
function inCanvas() {
  return mouseX >= 0 && mouseX <= width && mouseY >= 0 && mouseY <= height;
}

function mousePressed() {
  if (app.exporting || !inCanvas()) return;
  if (app.screen === "frame") pickLayoutAt(mouseX, mouseY);
  else if (app.screen === "shoot") pickThumbAt(mouseX, mouseY);
  else if (app.screen === "decorate") {
    const p = toOutput(mouseX, mouseY);
    if (penActive()) penPressed(p.x, p.y);
    else stickerPressed(p.x, p.y, decoView.k);
  }
}

function mouseDragged() {
  if (app.screen !== "decorate" || app.exporting) return;
  const p = toOutput(mouseX, mouseY);
  if (penActive()) penDragged(p.x, p.y);
  else stickerDragged(p.x, p.y);
}

function mouseReleased() {
  penReleased();
  stickerReleased();
}

function typingInInput() {
  const el = document.activeElement;
  return el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA") && el.type !== "checkbox" && el.type !== "range";
}

function keyPressed() {
  if (typingInInput() || app.exporting) return;
  if (app.screen === "shoot" && key === " ") {
    onShootButton();
    return false; // 스페이스바로 페이지가 내려가지 않게
  }
  if (app.screen === "decorate" && (keyCode === DELETE || keyCode === BACKSPACE)) {
    deleteSelectedSticker();
    return false;
  }
}
