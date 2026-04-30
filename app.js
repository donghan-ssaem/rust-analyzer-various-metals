'use strict';

// ===== State =====
const state = {
  metal: 'iron',
  images: { before: null, after: null },
  maskCanvas: null,
};

const METAL_INFO = {
  iron:     { name: '철', desc: '붉은 산화철(Fe₂O₃) — 색상 면적 분석 + 질량 변화 병행 권장' },
  copper:   { name: '구리', desc: '청록·녹청·검은 산화막 — 기준 이미지 대비 색상 변화 분석' },
  brass:    { name: '신주·황동', desc: '녹청·검은 반점·갈색 변색 — 기준 이미지 대비 색상 변화 분석' },
  aluminum: { name: '알루미늄', desc: '공식(pitting) 감지 — 색상 변화 미미, USB 현미경 관찰 병행 권장' },
};

// ===== Metal Select =====
function selectMetal(btn) {
  document.querySelectorAll('.metal-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  state.metal = btn.dataset.metal;
  const info = METAL_INFO[state.metal];
  document.getElementById('metal-info-text').textContent =
    `${info.name}: ${info.desc}`;
}

// ===== Sensitivity Label =====
function updateSensLabel(val) {
  document.getElementById('sens-display').textContent = val;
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
  const btn = document.getElementById('analyze-btn');
  btn.disabled = !(state.images.before && state.images.after);
}

// ===== Color Math =====
function rgbToHsv(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === r)      h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else                h = (r - g) / d + 4;
    h /= 6;
    if (h < 0) h += 1;
  }
  const s = max === 0 ? 0 : d / max;
  return [h, s, max];
}

function colorDelta(r1, g1, b1, r2, g2, b2) {
  const [h1, s1, v1] = rgbToHsv(r1, g1, b1);
  const [h2, s2, v2] = rgbToHsv(r2, g2, b2);
  let dh = Math.abs(h1 - h2);
  if (dh > 0.5) dh = 1 - dh;
  const ds = Math.abs(s1 - s2);
  const dv = Math.abs(v1 - v2);
  return Math.sqrt(dh * dh * 2 + ds * ds + dv * dv);
}

// ===== Draw image to canvas =====
function drawToCanvas(canvasId, img, W, H) {
  const cv = document.getElementById(canvasId);
  cv.width = W; cv.height = H;
  cv.getContext('2d').drawImage(img, 0, 0, W, H);
  return cv;
}

// ===== Analyze =====
function analyze() {
  const W = 400, H = 400;
  const sensitivity = parseFloat(document.getElementById('sensitivity').value) / 100;

  // Draw source images
  const cvBefore = drawToCanvas('cv-before', state.images.before, W, H);
  const cvAfter  = drawToCanvas('cv-after',  state.images.after,  W, H);

  const ctxB = cvBefore.getContext('2d');
  const ctxA = cvAfter.getContext('2d');
  const datBefore = ctxB.getImageData(0, 0, W, H);
  const datAfter  = ctxA.getImageData(0, 0, W, H);

  // Build mask
  const cvMask = document.getElementById('cv-mask');
  cvMask.width = W; cvMask.height = H;
  const ctxM = cvMask.getContext('2d');
  const maskData = ctxM.createImageData(W, H);

  let changedPx = 0;
  const total = W * H;

  for (let i = 0; i < total; i++) {
    const idx = i * 4;
    const r1 = datBefore.data[idx], g1 = datBefore.data[idx+1], b1 = datBefore.data[idx+2];
    const r2 = datAfter.data[idx],  g2 = datAfter.data[idx+1],  b2 = datAfter.data[idx+2];
    const delta = colorDelta(r1, g1, b1, r2, g2, b2);
    const changed = delta > sensitivity;
    if (changed) changedPx++;
    maskData.data[idx]   = changed ? 220 : r2;
    maskData.data[idx+1] = changed ? 50  : g2;
    maskData.data[idx+2] = changed ? 50  : b2;
    maskData.data[idx+3] = 255;
  }
  ctxM.putImageData(maskData, 0, 0);
  state.maskCanvas = cvMask;

  // Stats
  const pct = (changedPx / total * 100).toFixed(1);
  document.getElementById('result-pct').textContent = `${pct}%`;
  document.getElementById('stat-changed').textContent = changedPx.toLocaleString();
  document.getElementById('stat-total').textContent = total.toLocaleString();
  document.getElementById('stat-sensitivity').textContent = document.getElementById('sensitivity').value;

  // Note
  const info = METAL_INFO[state.metal];
  const noteLines = [
    `금속: ${info.name}`,
    `변색·부식이 의심되는 면적은 전체의 ${pct}%로 추정됩니다.`,
    state.metal === 'aluminum'
      ? '알루미늄은 부동태화 보호막 특성상 색상 변화가 미미할 수 있습니다. USB 현미경 공식(pitting) 관찰을 병행하세요.'
      : '붉은 영역이 부식 추정 구역입니다. 민감도를 조절해 조명 차이 오차를 최소화하세요.',
  ];
  document.getElementById('result-note').textContent = noteLines.join(' · ');

  // Show result
  const resultSection = document.getElementById('result-section');
  resultSection.style.display = 'block';
  resultSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ===== Download Mask =====
function downloadMask() {
  if (!state.maskCanvas) return;
  const link = document.createElement('a');
  link.download = `corrosion_mask_${state.metal}_sens${document.getElementById('sensitivity').value}.png`;
  link.href = state.maskCanvas.toDataURL('image/png');
  link.click();
}
