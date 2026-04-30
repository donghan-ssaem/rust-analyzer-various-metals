'use strict';

// ===== 금속별 부식 감지 설정 =====
// 실제 실험 이미지에서 추출한 HSV 범위
// H: 0~1 (0=빨강, 1/6=노랑, 2/6=초록, 3/6=청록, 4/6=파랑, 5/6=보라)
// S: 0~1 (채도), V: 0~1 (명도)

const METAL_CONFIG = {
  iron: {
    name: '철',
    method: 'hsv_range',
    info: '실험 후 이미지에서 주황·갈색·검은 산화철 픽셀을 직접 감지합니다. 기준 이미지 불필요.',
    maskColor: [220, 60, 60],   // 감지 마스크 색 (붉은색)
    legendText: '붉은 영역 = 산화철(Fe₂O₃) 감지',
    // 감지 범위: 주황(0~0.08), 황갈색(0.05~0.12) + 충분한 채도 + 어둡지 않음
    // 민감도에 따라 범위 확장
    baseRanges: [
      // [hMin, hMax, sMin, sMax, vMin, vMax]
      [0.0,  0.12, 0.25, 1.0, 0.15, 1.0],   // 주황~갈색 (산화철 핵심)
      [0.05, 0.15, 0.15, 1.0, 0.10, 0.55],  // 어두운 갈색
      [0.9,  1.0,  0.25, 1.0, 0.15, 1.0],   // 빨간기 (H 래핑)
    ],
    needsBefore: false,
  },

  copper: {
    name: '구리',
    method: 'hsv_range',
    info: '실험 후 이미지에서 회녹·갈색·청록(녹청) 픽셀을 직접 감지합니다. 기준 이미지 불필요.',
    maskColor: [60, 180, 120],  // 청록색 마스크
    legendText: '청록 영역 = 산화구리·녹청 감지',
    baseRanges: [
      [0.25, 0.50, 0.08, 1.0, 0.10, 0.75],  // 청록·녹색 (Cu₂O, CuO, 녹청)
      [0.10, 0.25, 0.08, 0.60, 0.10, 0.65], // 올리브·회녹
      [0.50, 0.70, 0.05, 0.50, 0.10, 0.60], // 회청·어두운 청
      [0.0,  0.08, 0.10, 0.55, 0.15, 0.60], // 어두운 갈색 (산화 초기)
      [0.9,  1.0,  0.10, 0.55, 0.15, 0.60], // 어두운 갈색 (H 래핑)
    ],
    needsBefore: false,
  },

  brass: {
    name: '신주·황동',
    method: 'hsv_range',
    info: '실험 후 이미지에서 어두운 올리브·분홍 반점·검은 부식 픽셀을 직접 감지합니다. 기준 이미지 불필요.',
    maskColor: [220, 60, 60],   // 빨간색 마스크 (황금색과 혼동 방지)
    legendText: '붉은 영역 = 올리브 변색·분홍 반점·검은 부식 감지',
    // 핵심: 신주 원래색(H≈0.133~0.140, V≈0.63~0.71)과 구분 기준은 명도(V)
    // 부식 = 어두운 올리브(V<0.50) + 분홍반점(H≈0.05, 낮은S) + 검은점(V<0.20)
    baseRanges: [
      // [hMin, hMax, sMin, sMax, vMin, vMax]
      [0.09, 0.20, 0.35, 0.70, 0.10, 0.50],  // 어두운 올리브 (신주 원래색보다 V 낮음)
      [0.03, 0.09, 0.20, 0.45, 0.55, 0.85],  // 분홍·살구 반점 (H 낮고 S 낮음)
      [0.0,  1.0,  0.0,  1.0,  0.0,  0.18],  // 검은 부식 반점 (V 매우 낮음)
      [0.08, 0.18, 0.35, 0.60, 0.20, 0.42],  // 갈색 변색 중간톤
    ],
    needsBefore: false,
  },

  aluminum: {
    name: '알루미늄',
    method: 'delta',  // 기준 이미지 비교 방식
    info: '알루미늄은 부식 색상 변화가 미미합니다. 기준 이미지(실험 전)와 비교하여 변화량을 측정합니다.',
    maskColor: [255, 200, 0],   // 노란색 마스크
    legendText: '노란 영역 = 기준 대비 변색 감지',
    needsBefore: true,
  },
};

// ===== State =====
const state = {
  metal: 'iron',
  images: { before: null, after: null },
  maskCanvas: null,
};

// ===== Init =====
window.addEventListener('DOMContentLoaded', () => {
  updateMetalUI();
});

// ===== Metal Select =====
function selectMetal(btn) {
  document.querySelectorAll('.metal-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  state.metal = btn.dataset.metal;
  state.images.before = null;
  updateMetalUI();
  checkReady();
}

function updateMetalUI() {
  const cfg = METAL_CONFIG[state.metal];
  document.getElementById('metal-info').textContent = cfg.info;

  const areaBefore = document.getElementById('area-before');
  const uploadGrid = document.getElementById('upload-grid');

  if (cfg.needsBefore) {
    areaBefore.style.display = 'flex';
    uploadGrid.classList.remove('single');
  } else {
    areaBefore.style.display = 'none';
    uploadGrid.classList.add('single');
    // 기준 이미지 미리보기 초기화
    const prev = document.getElementById('preview-before');
    prev.src = '';
    document.getElementById('area-before').classList.remove('has-image');
  }
}

// ===== Image Load =====
function loadImage(event, key) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (e) => {
    const img = new Image();
    img.onload = () => {
      state.images[key] = img;
      const preview = document.getElementById(`preview-${key}`);
      const area = document.getElementById(`area-${key}`);
      preview.src = e.target.result;
      area.classList.add('has-image');
      checkReady();
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

function checkReady() {
  const cfg = METAL_CONFIG[state.metal];
  const hasAfter = !!state.images.after;
  const hasBefore = !!state.images.before;
  const ready = cfg.needsBefore ? (hasAfter && hasBefore) : hasAfter;
  document.getElementById('analyze-btn').disabled = !ready;
}

// ===== Color Helpers =====
function rgbToHsv(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === r)      h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else                h = (r - g) / d + 4;
    h /= 6;
    if (h < 0) h += 1;
  }
  return [h, max === 0 ? 0 : d / max, max];
}

function inRange(h, s, v, range, expand) {
  const [hMin, hMax, sMin, sMax, vMin, vMax] = range;
  const e = expand;
  return h >= Math.max(0, hMin - e * 0.05) &&
         h <= Math.min(1, hMax + e * 0.05) &&
         s >= Math.max(0, sMin - e * 0.05) &&
         s <= Math.min(1, sMax + e * 0.05) &&
         v >= Math.max(0, vMin - e * 0.05) &&
         v <= Math.min(1, vMax + e * 0.05);
}

function isCorrosion_hsv(r, g, b, ranges, expand) {
  const [h, s, v] = rgbToHsv(r, g, b);
  return ranges.some(range => inRange(h, s, v, range, expand));
}

function colorDelta(r1, g1, b1, r2, g2, b2) {
  const [h1, s1, v1] = rgbToHsv(r1, g1, b1);
  const [h2, s2, v2] = rgbToHsv(r2, g2, b2);
  let dh = Math.abs(h1 - h2);
  if (dh > 0.5) dh = 1 - dh;
  return Math.sqrt(dh * dh * 2 + (s1-s2)**2 + (v1-v2)**2);
}

// ===== Draw to canvas =====
function drawToCanvas(canvasId, img, W, H) {
  const cv = document.getElementById(canvasId);
  cv.width = W; cv.height = H;
  cv.getContext('2d').drawImage(img, 0, 0, W, H);
  return cv;
}

// ===== Analyze =====
function analyze() {
  const W = 400, H = 400;
  const sensitivity = parseFloat(document.getElementById('sensitivity').value);
  const expand = sensitivity / 50;  // 0~1 범위로 정규화
  const cfg = METAL_CONFIG[state.metal];

  // 실험 후 이미지 렌더
  const cvAfter = drawToCanvas('cv-after', state.images.after, W, H);
  const datAfter = cvAfter.getContext('2d').getImageData(0, 0, W, H);

  // 마스크 생성
  const cvMask = document.getElementById('cv-mask');
  cvMask.width = W; cvMask.height = H;
  const ctxM = cvMask.getContext('2d');
  const maskData = ctxM.createImageData(W, H);

  let changedPx = 0;
  const total = W * H;
  const [mr, mg, mb] = cfg.maskColor;

  if (cfg.method === 'hsv_range') {
    // 금속별 HSV 범위 기반 직접 감지
    for (let i = 0; i < total; i++) {
      const idx = i * 4;
      const r = datAfter.data[idx], g = datAfter.data[idx+1], b = datAfter.data[idx+2];
      const corr = isCorrosion_hsv(r, g, b, cfg.baseRanges, expand);
      if (corr) changedPx++;
      maskData.data[idx]   = corr ? mr : r;
      maskData.data[idx+1] = corr ? mg : g;
      maskData.data[idx+2] = corr ? mb : b;
      maskData.data[idx+3] = 255;
    }
  } else {
    // 알루미늄: 기준 이미지 비교
    const cvBefore = drawToCanvas('cv-before', state.images.before, W, H);
    const datBefore = cvBefore.getContext('2d').getImageData(0, 0, W, H);
    const threshold = 0.05 + expand * 0.15;
    for (let i = 0; i < total; i++) {
      const idx = i * 4;
      const r1 = datBefore.data[idx], g1 = datBefore.data[idx+1], b1 = datBefore.data[idx+2];
      const r2 = datAfter.data[idx],  g2 = datAfter.data[idx+1],  b2 = datAfter.data[idx+2];
      const delta = colorDelta(r1, g1, b1, r2, g2, b2);
      const corr = delta > threshold;
      if (corr) changedPx++;
      maskData.data[idx]   = corr ? mr : r2;
      maskData.data[idx+1] = corr ? mg : g2;
      maskData.data[idx+2] = corr ? mb : b2;
      maskData.data[idx+3] = 255;
    }
  }

  ctxM.putImageData(maskData, 0, 0);
  state.maskCanvas = cvMask;

  // 결과 표시
  const pct = (changedPx / total * 100).toFixed(1);
  document.getElementById('result-pct').textContent = `${pct}%`;
  document.getElementById('stat-changed').textContent = changedPx.toLocaleString();
  document.getElementById('stat-total').textContent = total.toLocaleString();
  document.getElementById('stat-metal').textContent = cfg.name;
  document.getElementById('mask-legend').textContent = cfg.legendText;

  // 캔버스 레이아웃 조정
  const canvasSection = document.getElementById('canvas-section');
  const wrapBefore = document.getElementById('wrap-before');
  if (cfg.needsBefore) {
    wrapBefore.style.display = 'block';
    canvasSection.classList.remove('single-col');
  } else {
    wrapBefore.style.display = 'none';
    canvasSection.classList.add('single-col');
  }

  // 해석 메모
  const notes = {
    iron: `철판의 부식(산화철, Fe₂O₃) 추정 면적: ${pct}%. 주황·갈색 픽셀을 부식으로 판정했습니다. 민감도를 높이면 초기 산화 흔적도 포함됩니다.`,
    copper: `구리판의 변색·부식 추정 면적: ${pct}%. 회녹색·청록(녹청, Cu₂(OH)₂CO₃)·어두운 갈색 픽셀을 부식으로 판정했습니다.`,
    brass: `신주(황동)판의 변색·부식 추정 면적: ${pct}%. 어두운 올리브 변색, 분홍 반점, 검은 부식 픽셀을 부식으로 판정했습니다.`,
    aluminum: `알루미늄판의 변색 추정 면적: ${pct}%. 알루미늄은 부식 색상 변화가 미미하므로 질량 변화 측정 및 USB 현미경 공식(pitting) 관찰을 병행하세요.`,
  };
  document.getElementById('result-note').textContent = notes[state.metal];

  const resultSection = document.getElementById('result-section');
  resultSection.style.display = 'block';
  resultSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ===== Download =====
function downloadMask() {
  if (!state.maskCanvas) return;
  const link = document.createElement('a');
  const cfg = METAL_CONFIG[state.metal];
  link.download = `corrosion_${cfg.name}_sens${document.getElementById('sensitivity').value}.png`;
  link.href = state.maskCanvas.toDataURL('image/png');
  link.click();
}
