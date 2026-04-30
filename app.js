'use strict';

// ===== 금속별 부식 감지 설정 =====
// 방식 3가지:
//   hsv_range : 실험 후 이미지 단독. 부식 색상 HSV 범위 직접 감지. (철)
//   hue_delta : 기준 이미지 필요. 픽셀별 H(색조) 변화량만 비교.
//               조명 차이로 인한 V(명도) 변화는 무시. (구리·신주)
//   delta     : 기준 이미지 필요. HSV 전체 변화량 비교. (알루미늄)

const METAL_CONFIG = {
  iron: {
    name: '철',
    method: 'hsv_range',
    info: '실험 후 이미지에서 주황·갈색·검은 산화철 픽셀을 직접 감지합니다. 기준 이미지 불필요.',
    maskColor: [220, 60, 60],
    legendText: '붉은 영역 = 산화철(Fe₂O₃) 감지',
    baseRanges: [
      // [hMin, hMax, sMin, sMax, vMin, vMax]
      [0.0,  0.12, 0.25, 1.0, 0.15, 1.0],
      [0.05, 0.15, 0.15, 1.0, 0.10, 0.55],
      [0.9,  1.0,  0.25, 1.0, 0.15, 1.0],
    ],
    needsBefore: false,
  },

  copper: {
    name: '구리',
    method: 'hue_delta',
    info: '기준 이미지(실험 전)와 비교하여 색조(Hue) 변화가 큰 픽셀을 부식으로 감지합니다. 조명 밝기 차이는 무시합니다.',
    maskColor: [60, 200, 140],
    legendText: '청록 영역 = 색조 변화 감지 (산화구리·녹청)',
    // 구리 원래 H ≈ 0.04~0.07 (붉은 주황)
    // 부식 후  H ≈ 0.25~0.45 (청록), 채도 급감(검정화)
    baseHueDelta: 0.07,
    baseSatDrop: 0.30,
    needsBefore: true,
  },

  brass: {
    name: '신주·황동',
    method: 'hue_delta',
    info: '기준 이미지(실험 전)와 비교하여 색조(Hue) 변화가 큰 픽셀을 부식으로 감지합니다. 조명 밝기 차이는 무시합니다.',
    maskColor: [220, 60, 60],
    legendText: '붉은 영역 = 색조 변화 감지 (올리브 변색·고동·검은 부식)',
    // 신주 원래 H ≈ 0.13~0.15 (황금색)
    // 부식 후  H ≈ 0.05~0.10 (고동·적갈), 0.17~0.25 (올리브)
    // 검정·고동은 채도(S) 급감으로도 감지
    baseHueDelta: 0.04,
    baseSatDrop: 0.25,
    needsBefore: true,
  },

  aluminum: {
    name: '알루미늄',
    method: 'delta',
    info: '알루미늄은 부식 색상 변화가 미미합니다. 기준 이미지(실험 전)와 전체 색상 변화량을 비교합니다.',
    maskColor: [255, 200, 0],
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

window.addEventListener('DOMContentLoaded', () => { updateMetalUI(); });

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
    document.getElementById('preview-before').src = '';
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
      document.getElementById(`preview-${key}`).src = e.target.result;
      document.getElementById(`area-${key}`).classList.add('has-image');
      checkReady();
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

function checkReady() {
  const cfg = METAL_CONFIG[state.metal];
  const ok = cfg.needsBefore
    ? (!!state.images.after && !!state.images.before)
    : !!state.images.after;
  document.getElementById('analyze-btn').disabled = !ok;
}

// ===== Color Math =====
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

function hueDist(h1, h2) {
  const d = Math.abs(h1 - h2);
  return d > 0.5 ? 1 - d : d;
}

function inRange(h, s, v, range, expand) {
  const [hMin, hMax, sMin, sMax, vMin, vMax] = range;
  const e = expand * 0.05;
  return h >= Math.max(0, hMin - e) && h <= Math.min(1, hMax + e)
      && s >= Math.max(0, sMin - e) && s <= Math.min(1, sMax + e)
      && v >= Math.max(0, vMin - e) && v <= Math.min(1, vMax + e);
}

// ===== Draw canvas =====
function drawToCanvas(canvasId, img, W, H) {
  const cv = document.getElementById(canvasId);
  cv.width = W; cv.height = H;
  cv.getContext('2d').drawImage(img, 0, 0, W, H);
  return cv;
}

// ===== Analyze =====
function analyze() {
  const W = 400, H = 400;
  const sensitivity = parseFloat(document.getElementById('sensitivity').value); // 1~50
  const expand = sensitivity / 25; // 0.04~2.0
  const cfg = METAL_CONFIG[state.metal];

  const cvAfter = drawToCanvas('cv-after', state.images.after, W, H);
  const datAfter = cvAfter.getContext('2d').getImageData(0, 0, W, H);

  const cvMask = document.getElementById('cv-mask');
  cvMask.width = W; cvMask.height = H;
  const ctxM = cvMask.getContext('2d');
  const maskData = ctxM.createImageData(W, H);

  let changedPx = 0;
  const total = W * H;
  const [mr, mg, mb] = cfg.maskColor;

  if (cfg.method === 'hsv_range') {
    // 철: 단독 이미지, HSV 범위 직접 감지
    for (let i = 0; i < total; i++) {
      const idx = i * 4;
      const r = datAfter.data[idx], g = datAfter.data[idx+1], b = datAfter.data[idx+2];
      const [h, s, v] = rgbToHsv(r, g, b);
      const corr = cfg.baseRanges.some(range => inRange(h, s, v, range, expand));
      if (corr) changedPx++;
      maskData.data[idx]   = corr ? mr : r;
      maskData.data[idx+1] = corr ? mg : g;
      maskData.data[idx+2] = corr ? mb : b;
      maskData.data[idx+3] = 255;
    }

  } else if (cfg.method === 'hue_delta') {
    // 구리·신주: 기준 이미지와 H(색조) 변화량만 비교
    // V(명도) 차이는 조명 차이로 봐서 무시
    const cvBefore = drawToCanvas('cv-before', state.images.before, W, H);
    const datBefore = cvBefore.getContext('2d').getImageData(0, 0, W, H);

    // 민감도 높을수록 임계값 낮아짐 (더 민감하게 감지)
    const hThresh = Math.max(0.01, cfg.baseHueDelta * (2.2 - expand * 0.7));
    const sThresh = Math.max(0.05, cfg.baseSatDrop  * (2.2 - expand * 0.7));

    for (let i = 0; i < total; i++) {
      const idx = i * 4;
      const r1 = datBefore.data[idx], g1 = datBefore.data[idx+1], b1 = datBefore.data[idx+2];
      const r2 = datAfter.data[idx],  g2 = datAfter.data[idx+1],  b2 = datAfter.data[idx+2];
      const [h1, s1] = rgbToHsv(r1, g1, b1);
      const [h2, s2, v2] = rgbToHsv(r2, g2, b2);

      const dH = hueDist(h1, h2);  // 색조 변화
      const dS = s1 - s2;          // 채도 감소 (양수 = 탁해짐/검정화)

      // 부식 판정:
      // 1) 색조가 크게 바뀜 (메인 감지)
      // 2) 채도가 크게 떨어짐 (검정·고동화)
      // 3) 색조 변화 + 매우 어두워짐 동시
      const corr =
        dH > hThresh ||
        dS > sThresh ||
        (dH > hThresh * 0.4 && v2 < 0.25);

      if (corr) changedPx++;
      maskData.data[idx]   = corr ? mr : r2;
      maskData.data[idx+1] = corr ? mg : g2;
      maskData.data[idx+2] = corr ? mb : b2;
      maskData.data[idx+3] = 255;
    }

  } else {
    // 알루미늄: HSV 전체 델타
    const cvBefore = drawToCanvas('cv-before', state.images.before, W, H);
    const datBefore = cvBefore.getContext('2d').getImageData(0, 0, W, H);
    const threshold = Math.max(0.02, 0.10 - expand * 0.02);

    for (let i = 0; i < total; i++) {
      const idx = i * 4;
      const r1 = datBefore.data[idx], g1 = datBefore.data[idx+1], b1 = datBefore.data[idx+2];
      const r2 = datAfter.data[idx],  g2 = datAfter.data[idx+1],  b2 = datAfter.data[idx+2];
      const [h1, s1, v1] = rgbToHsv(r1, g1, b1);
      const [h2, s2, v2] = rgbToHsv(r2, g2, b2);
      const dh = hueDist(h1, h2);
      const delta = Math.sqrt(dh * dh * 2 + (s1-s2)**2 + (v1-v2)**2);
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

  const pct = (changedPx / total * 100).toFixed(1);
  document.getElementById('result-pct').textContent = `${pct}%`;
  document.getElementById('stat-changed').textContent = changedPx.toLocaleString();
  document.getElementById('stat-total').textContent = total.toLocaleString();
  document.getElementById('stat-metal').textContent = cfg.name;
  document.getElementById('mask-legend').textContent = cfg.legendText;

  const canvasSection = document.getElementById('canvas-section');
  const wrapBefore = document.getElementById('wrap-before');
  if (cfg.needsBefore) {
    wrapBefore.style.display = 'block';
    canvasSection.classList.remove('single-col');
  } else {
    wrapBefore.style.display = 'none';
    canvasSection.classList.add('single-col');
  }

  const notes = {
    iron:     `철판의 부식(산화철, Fe₂O₃) 추정 면적: ${pct}%. 주황·갈색 픽셀을 감지했습니다.`,
    copper:   `구리판의 변색·부식 추정 면적: ${pct}%. 원래 붉은 주황색 대비 색조 변화(청록·회녹·검정화)를 감지했습니다.`,
    brass:    `신주(황동)판의 변색·부식 추정 면적: ${pct}%. 원래 황금색 대비 색조 변화(올리브·고동·검정화)를 감지했습니다.`,
    aluminum: `알루미늄판의 변색 추정 면적: ${pct}%. 색상 변화가 미미하므로 질량 변화 및 USB 현미경 공식(pitting) 관찰을 병행하세요.`,
  };
  document.getElementById('result-note').textContent = notes[state.metal];

  const resultSection = document.getElementById('result-section');
  resultSection.style.display = 'block';
  resultSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ===== Download =====
function downloadMask() {
  if (!state.maskCanvas) return;
  const cfg = METAL_CONFIG[state.metal];
  const link = document.createElement('a');
  link.download = `corrosion_${cfg.name}_sens${document.getElementById('sensitivity').value}.png`;
  link.href = state.maskCanvas.toDataURL('image/png');
  link.click();
}
