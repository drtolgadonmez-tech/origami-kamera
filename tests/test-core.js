const cvP = require('@techstark/opencv-js');
const { detect } = require('../js/core.js');

function star(cx, cy, R, r) {
  const p = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r : R;
    p.push(cx + rr * Math.cos(a), cy + rr * Math.sin(a));
  }
  return p;
}

function paperImage(cv, side) {
  const S = 600, img = new cv.Mat(S, S, cv.CV_8UC4, new cv.Scalar(245, 243, 238, 255));
  const ink = new cv.Scalar(25, 25, 30, 255), T = 7;
  const pl = (arr, closed, fill) => {
    const m = cv.matFromArray(arr.length / 2, 1, cv.CV_32SC2, arr.map(Math.round));
    const v = new cv.MatVector(); v.push_back(m);
    if (fill) cv.fillPoly(img, v, ink); else cv.polylines(img, v, closed, ink, T, cv.LINE_AA);
    m.delete(); v.delete();
  };
  if (side === 'front') {
    pl(star(510, 90, 45, 19), true, false);                        // yıldız (çizgi)
    pl([50, 460, 140, 460, 140, 550, 50, 550], true, false);       // içi boş kare
  } else {
    pl([510, 45, 555, 130, 465, 130], true, true);                 // dolu üçgen
    cv.circle(img, new cv.Point(95, 505), 44, ink, T, cv.LINE_AA); // içi boş daire
  }
  // dikkat dağıtıcı küçük karalama
  cv.line(img, new cv.Point(280, 300), new cv.Point(300, 310), ink, 2);
  return img;
}

function scene(cv, side, dstQuad) {
  const W = 800, H = 600;
  const bg = new cv.Mat(H, W, cv.CV_8UC4, new cv.Scalar(110, 85, 60, 255));
  const noise = new cv.Mat(1, 1, cv.CV_8UC1);
  for (let i = 0; i < bg.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 30;
    for (let c = 0; c < 3; c++) bg.data[i + c] = Math.max(0, Math.min(255, bg.data[i + c] + n));
  }
  const p = paperImage(cv, side);
  const src = cv.matFromArray(4, 1, cv.CV_32FC2, [0, 0, 600, 0, 600, 600, 0, 600]);
  const dst = cv.matFromArray(4, 1, cv.CV_32FC2, dstQuad);
  const M = cv.getPerspectiveTransform(src, dst);
  const warped = new cv.Mat(), mask = new cv.Mat();
  cv.warpPerspective(p, warped, M, new cv.Size(W, H));
  const white = new cv.Mat(600, 600, cv.CV_8UC1, new cv.Scalar(255));
  cv.warpPerspective(white, mask, M, new cv.Size(W, H));
  warped.copyTo(bg, mask);
  // hafif gölge/ışık gradyanı
  [noise, p, src, dst, M, warped, mask, white].forEach(m => m.delete());
  return bg;
}

const cases = [
  { name: 'ön, düz', side: 'front', q: [200, 100, 600, 100, 600, 500, 200, 500], expTR: [600, 100] },
  { name: 'ön, 90° dönük', side: 'front', q: [600, 100, 600, 500, 200, 500, 200, 100], expTR: [600, 500] },
  { name: 'ön, perspektif', side: 'front', q: [250, 120, 560, 140, 640, 520, 160, 480], expTR: [560, 140] },
  { name: 'arka, 30° dönük', side: 'back', q: [300, 60, 650, 260, 450, 600, 100, 400], expTR: [650, 260] },
  { name: 'arka, ters (180°)', side: 'back', q: [600, 520, 200, 520, 200, 120, 600, 120], expTR: [200, 520] },
];

(async () => {
  let cv = cvP; if (cv instanceof Promise) cv = await cv;
  else if (!cv.Mat) await new Promise(r => (cv.onRuntimeInitialized = r));
  let pass = 0;
  for (const c of cases) {
    const img = scene(cv, c.side, c.q);
    const r = detect(cv, img);
    const types = r.markers.map(m => m.type).sort().join(',');
    const tr = r.oriented && r.oriented[1];
    const err = tr ? Math.hypot(tr.x - c.expTR[0], tr.y - c.expTR[1]) : Infinity;
    const ok = r.side === c.side && err < 15 && !r.conflict && r.markers.length === 2;
    if (ok) pass++;
    console.log(`${ok ? 'OK ' : 'HATA'} ${c.name}: yüz=${r.side} işaretler=[${types}] SağÜst hatası=${err.toFixed(1)}px dönüş=${r.rotationDeg}°`);
    img.delete();
  }
  console.log(`${pass}/${cases.length} geçti`);
  process.exit(0);
})();
