// ===== Origami Kamera — algılama çekirdeği =====
// Girdi: RGBA cv.Mat. Çıktı: kâğıt köşeleri, işaretler, görünen yüz, yönlendirilmiş köşeler.
// Kanonik kâğıt koordinatları (görünen yüze göre): SolÜst(0,0) SağÜst(1,0) SağAlt(1,1) SolAlt(0,1)
// Ön yüz: yıldız = SağÜst, içi boş kare = SolAlt
// Arka yüz: dolu üçgen = SağÜst, içi boş daire = SolAlt

const MARKER_INFO = {
  star:     { side: 'front', slot: 'TR', tr: 'Yıldız' },
  square:   { side: 'front', slot: 'BL', tr: 'İçi boş kare' },
  triangle: { side: 'back',  slot: 'TR', tr: 'Dolu üçgen' },
  circle:   { side: 'back',  slot: 'BL', tr: 'İçi boş daire' },
};

function _pts(mat) {
  const a = [];
  for (let i = 0; i < mat.rows; i++) a.push({ x: mat.data32S[i * 2], y: mat.data32S[i * 2 + 1] });
  return a;
}

function _orderClockwise(p) {
  const cx = p.reduce((s, q) => s + q.x, 0) / p.length;
  const cy = p.reduce((s, q) => s + q.y, 0) / p.length;
  // y aşağı doğru: atan2 artışı ekranda saat yönü
  return p.slice().sort((a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx));
}

function findPaper(cv, gray) {
  const W = gray.cols, H = gray.rows;
  const blur = new cv.Mat(), bin = new cv.Mat();
  cv.GaussianBlur(gray, blur, new cv.Size(5, 5), 0);
  cv.threshold(blur, bin, 0, 255, cv.THRESH_BINARY + cv.THRESH_OTSU);
  // işaretlerin açtığı delikleri kapat
  const k = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(9, 9));
  cv.morphologyEx(bin, bin, cv.MORPH_CLOSE, k);
  const contours = new cv.MatVector(), hier = new cv.Mat();
  cv.findContours(bin, contours, hier, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE);
  let best = null, bestArea = W * H * 0.06;
  for (let i = 0; i < contours.size(); i++) {
    const c = contours.get(i);
    const area = cv.contourArea(c);
    if (area > bestArea && area < W * H * 0.97) {
      const hull = new cv.Mat();
      cv.convexHull(c, hull, false, true);
      const peri = cv.arcLength(hull, true);
      let quad = null;
      for (const eps of [0.02, 0.03, 0.04, 0.05]) {
        const ap = new cv.Mat();
        cv.approxPolyDP(hull, ap, eps * peri, true);
        if (ap.rows === 4) { quad = _pts(ap); ap.delete(); break; }
        ap.delete();
      }
      if (quad) { best = { quad: _orderClockwise(quad), area }; bestArea = area; }
      hull.delete();
    }
    c.delete();
  }
  blur.delete(); bin.delete(); k.delete(); contours.delete(); hier.delete();
  return best;
}

function classifyShape(cv, c, area, holeRatio) {
  const peri = cv.arcLength(c, true);
  const circ = 4 * Math.PI * area / (peri * peri);
  const hull = new cv.Mat();
  cv.convexHull(c, hull, false, true);
  const solidity = area / Math.max(1, cv.contourArea(hull));
  const ap = new cv.Mat();
  cv.approxPolyDP(hull, ap, 0.045 * cv.arcLength(hull, true), true);
  const v = ap.rows;
  hull.delete(); ap.delete();
  const hollow = holeRatio > 0.18;
  let shape = null;
  if (solidity < 0.75) shape = 'star';                       // içbükey: yıldız
  else if (v === 3) shape = 'triangle';
  else if (circ > 0.80 && v >= 5) shape = 'circle';
  else if (v === 4) shape = 'square';
  else if (circ > 0.74) shape = 'circle';
  return { shape, hollow, solidity, circ, v };
}

function findMarkers(cv, gray, paper) {
  const W = gray.cols, H = gray.rows;
  const ink = new cv.Mat();
  cv.adaptiveThreshold(gray, ink, 255, cv.ADAPTIVE_THRESH_MEAN_C, cv.THRESH_BINARY_INV, 31, 18);
  const k = cv.getStructuringElement(cv.MORPH_ELLIPSE, new cv.Size(3, 3));
  cv.morphologyEx(ink, ink, cv.MORPH_CLOSE, k);
  // sadece kâğıdın içi (kenardan biraz içeride)
  const mask = cv.Mat.zeros(H, W, cv.CV_8UC1);
  const poly = cv.matFromArray(4, 1, cv.CV_32SC2, paper.quad.flatMap(p => [p.x, p.y]));
  const pv = new cv.MatVector(); pv.push_back(poly);
  cv.fillPoly(mask, pv, new cv.Scalar(255));
  const er = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(11, 11));
  cv.erode(mask, mask, er);
  cv.bitwise_and(ink, mask, ink);

  const contours = new cv.MatVector(), hier = new cv.Mat();
  cv.findContours(ink, contours, hier, cv.RETR_CCOMP, cv.CHAIN_APPROX_SIMPLE);
  const n = contours.size();
  const areas = [];
  for (let i = 0; i < n; i++) { const c = contours.get(i); areas.push(cv.contourArea(c)); c.delete(); }
  const side = Math.sqrt(paper.area);
  const minA = (side * 0.035) ** 2, maxA = (side * 0.30) ** 2;
  const found = [];
  for (let i = 0; i < n; i++) {
    if (hier.data32S[i * 4 + 3] !== -1) continue; // yalnızca dış konturlar
    const a = areas[i];
    if (a < minA || a > maxA) continue;
    let holeA = 0, ch = hier.data32S[i * 4 + 2];
    while (ch !== -1) { holeA = Math.max(holeA, areas[ch]); ch = hier.data32S[ch * 4]; }
    const c = contours.get(i);
    const outer = a; // dış konturun alanı (delik dahil)
    const r = classifyShape(cv, c, outer, holeA / outer);
    const m = cv.moments(c);
    c.delete();
    if (!r.shape) continue;
    // dolu/boş kuralı: kare ve daire içi boş, üçgen dolu; yıldız serbest
    if ((r.shape === 'square' || r.shape === 'circle') && !r.hollow) continue;
    if (r.shape === 'triangle' && r.hollow) continue;
    found.push({ type: r.shape, x: m.m10 / m.m00, y: m.m01 / m.m00, area: a, size: Math.sqrt(a) });
  }
  // her türden en büyüğünü tut
  const byType = {};
  for (const f of found) if (!byType[f.type] || f.area > byType[f.type].area) byType[f.type] = f;
  ink.delete(); k.delete(); mask.delete(); poly.delete(); pv.delete(); er.delete();
  contours.delete(); hier.delete();
  return Object.values(byType);
}

function detect(cv, rgba) {
  const gray = new cv.Mat();
  cv.cvtColor(rgba, gray, cv.COLOR_RGBA2GRAY);
  const out = { paper: null, markers: [], side: null, oriented: null, rotationDeg: null };
  const paper = findPaper(cv, gray);
  if (!paper) { gray.delete(); return out; }
  out.paper = paper;
  out.markers = findMarkers(cv, gray, paper);
  gray.delete();

  const front = out.markers.filter(m => MARKER_INFO[m.type].side === 'front');
  const back = out.markers.filter(m => MARKER_INFO[m.type].side === 'back');
  const vis = front.length >= back.length ? front : back;
  if (!vis.length) return out;
  out.side = vis === front ? 'front' : 'back';
  out.markers = vis; // diğer yüzün sahte eşleşmelerini at

  const q = paper.quad;
  const nearest = m => {
    let bi = 0, bd = 1e18;
    q.forEach((p, i) => { const d = (p.x - m.x) ** 2 + (p.y - m.y) ** 2; if (d < bd) { bd = d; bi = i; } });
    return bi;
  };
  // kanonik sıra: [TL, TR, BR, BL] → TR indeksi 1, BL indeksi 3
  let shift = null;
  for (const m of vis) {
    const idx = nearest(m);
    const want = MARKER_INFO[m.type].slot === 'TR' ? 1 : 3;
    const s = (idx - want + 4) % 4;
    if (shift === null) shift = s;
    else if (shift !== s) { out.conflict = true; }
  }
  out.oriented = [0, 1, 2, 3].map(i => q[(i + shift) % 4]);
  const [tl, tr] = out.oriented;
  out.rotationDeg = Math.round(Math.atan2(tr.y - tl.y, tr.x - tl.x) * 180 / Math.PI);
  return out;
}

// Kanonik (u,v) ∈ [0,1]² → görüntü noktası (homografi)
function makeHomography(cv, oriented) {
  const src = cv.matFromArray(4, 1, cv.CV_32FC2, [0, 0, 1, 0, 1, 1, 0, 1]);
  const dst = cv.matFromArray(4, 1, cv.CV_32FC2, oriented.flatMap(p => [p.x, p.y]));
  const Hm = cv.getPerspectiveTransform(src, dst);
  const h = Array.from(Hm.data64F);
  src.delete(); dst.delete(); Hm.delete();
  return (u, v) => {
    const w = h[6] * u + h[7] * v + h[8];
    return { x: (h[0] * u + h[1] * v + h[2]) / w, y: (h[3] * u + h[4] * v + h[5]) / w };
  };
}

if (typeof module !== 'undefined') module.exports = { detect, makeHomography, MARKER_INFO };
