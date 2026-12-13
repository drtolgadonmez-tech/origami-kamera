// Origami Kamera — arayüz, kamera döngüsü ve AR çizimi
{
const $ = id => document.getElementById(id);
const view = $('view'), ctx = view.getContext('2d');
const work = document.createElement('canvas'), wctx = work.getContext('2d', { willReadFrequently: true });
const ICON = {
  star: '<svg viewBox="0 0 24 24"><path d="M12 2l2.6 6.3 6.8.5-5.2 4.4 1.6 6.6L12 16.3 6.2 19.8l1.6-6.6L2.6 8.8l6.8-.5z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>',
  square: '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5"/></svg>',
  triangle: '<svg viewBox="0 0 24 24"><path d="M12 3l9 17H3z" fill="currentColor"/></svg>',
  circle: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2.5"/></svg>',
};
const ORDER = ['star', 'square', 'triangle', 'circle'];
$('chips').innerHTML = ORDER.map(t => `<div class="chip" id="c-${t}">${ICON[t]}<span>${MARKER_INFO[t].tr}</span></div>`).join('');

let cv = null, stream = null, video = null, running = false, smooth = null, lastSide = null;
let frames = 0, fpsT = performance.now();

async function loadCV() {
  await new Promise((res, rej) => {
    const s = $('cvScript');
    if (window.cv) return res();
    s.addEventListener('load', res); s.addEventListener('error', () => rej(new Error('yüklenemedi')));
  });
  let c = window.cv;
  if (c instanceof Promise) c = await c;
  else if (typeof c === 'function' && !c.Mat) c = await c();
  else if (!c.Mat) await new Promise(r => (c.onRuntimeInitialized = r));
  return c;
}

function setMsg(t, small) {
  const m = $('msg');
  if (!t) { m.hidden = true; return; }
  m.hidden = false; m.innerHTML = '';
  m.append(t); if (small) { const s = document.createElement('small'); s.textContent = small; m.append(s); }
}

function drawOverlay(r, scale) {
  const S = p => ({ x: p.x * scale, y: p.y * scale });
  if (r.paper) {
    ctx.lineWidth = 3; ctx.strokeStyle = r.oriented ? '#3ccf7f' : '#f2c14e';
    ctx.beginPath(); r.paper.quad.map(S).forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.closePath(); ctx.stroke();
  }
  for (const m of r.markers) {
    const p = S(m), rad = m.size * scale * 0.75;
    ctx.lineWidth = 3; ctx.strokeStyle = '#3ccf7f';
    ctx.beginPath(); ctx.arc(p.x, p.y, rad, 0, Math.PI * 2); ctx.stroke();
    label(MARKER_INFO[m.type].tr, p.x, p.y - rad - 8);
  }
  if (r.oriented && $('showFold').checked) {
    const H = makeHomography(cv, r.oriented);
    const P = (u, v) => S(H(u, v));
    // Vadi katı: SolÜst → SağAlt köşegeni (SağÜst işareti SolAlt işaretinin üstüne gelir)
    ctx.save(); ctx.setLineDash([14, 10]); ctx.lineWidth = 4; ctx.strokeStyle = '#4da3ff';
    const a = P(0, 0), b = P(1, 1);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); ctx.restore();
    // ok: SağÜst → SolAlt, kâğıdın üstünden kavisli
    const from = P(0.86, 0.14), to = P(0.16, 0.84), ctl = P(0.78, 0.78);
    ctx.lineWidth = 4; ctx.strokeStyle = '#ff6b5e';
    ctx.beginPath(); ctx.moveTo(from.x, from.y); ctx.quadraticCurveTo(ctl.x, ctl.y, to.x, to.y); ctx.stroke();
    const ang = Math.atan2(to.y - ctl.y, to.x - ctl.x);
    ctx.fillStyle = '#ff6b5e'; ctx.beginPath();
    ctx.moveTo(to.x, to.y);
    ctx.lineTo(to.x - 18 * Math.cos(ang - 0.45), to.y - 18 * Math.sin(ang - 0.45));
    ctx.lineTo(to.x - 18 * Math.cos(ang + 0.45), to.y - 18 * Math.sin(ang + 0.45));
    ctx.fill();
    const mid = P(0.5, 0.5);
    label(r.side === 'front' ? 'Vadi katı: yıldızı kareye getir' : 'Vadi katı: üçgeni daireye getir', mid.x, mid.y + 34);
  }
}

function label(t, x, y) {
  ctx.font = '700 15px "Zen Maru Gothic", sans-serif';
  const w = ctx.measureText(t).width + 14;
  x = Math.max(w / 2 + 4, Math.min(view.width - w / 2 - 4, x));
  y = Math.max(16, Math.min(view.height - 8, y));
  ctx.fillStyle = 'rgba(16,19,24,.78)'; ctx.beginPath(); ctx.roundRect(x - w / 2, y - 14, w, 24, 8); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.fillText(t, x, y + 3);
}

function smoothResult(r) {
  if (!r.oriented || r.side !== lastSide) { smooth = r.oriented ? r.oriented.map(p => ({ ...p })) : null; lastSide = r.side; return r; }
  if (!smooth) smooth = r.oriented.map(p => ({ ...p }));
  const jump = Math.hypot(smooth[0].x - r.oriented[0].x, smooth[0].y - r.oriented[0].y);
  const k = jump > 40 ? 1 : 0.45;
  smooth = smooth.map((p, i) => ({ x: p.x + (r.oriented[i].x - p.x) * k, y: p.y + (r.oriented[i].y - p.y) * k }));
  return { ...r, oriented: smooth };
}

function updatePanel(r) {
  $('sPaper').textContent = r.paper ? 'Bulundu' : 'Aranıyor';
  $('sSide').textContent = r.side === 'front' ? 'Ön yüz' : r.side === 'back' ? 'Arka yüz' : '—';
  $('sRot').textContent = r.rotationDeg == null ? '—' : `${r.rotationDeg}°`;
  const seen = new Set(r.markers.map(m => m.type));
  ORDER.forEach(t => $('c-' + t).classList.toggle('on', seen.has(t)));
  $('hint').textContent = !r.paper ? 'Kâğıdın tamamı görünsün; koyu, düz bir zemin en iyisi.'
    : !r.side ? 'Kâğıt bulundu. Köşe işaretleri görünmüyor; daha kalın çizin ya da biraz yaklaşın.'
    : r.conflict ? 'İşaretler beklenen köşelerde değil; çizim yerlerini kontrol edin.'
    : r.markers.length === 1 ? 'Tek işaret görünüyor; yön yine de bulundu.'
    : 'Harika, kâğıt tamamen tanındı.';
}

function process(source, sw, sh) {
  const scale = Math.min(1, 640 / Math.max(sw, sh));
  work.width = Math.round(sw * scale); work.height = Math.round(sh * scale);
  wctx.drawImage(source, 0, 0, work.width, work.height);
  view.width = work.width; view.height = work.height;
  const src = cv.imread(work);
  let r;
  try { r = detect(cv, src); } catch (e) { console.log(e); r = { paper: null, markers: [] }; }
  if ($('showDebug').checked) {
    const g = new cv.Mat(); cv.cvtColor(src, g, cv.COLOR_RGBA2GRAY);
    cv.adaptiveThreshold(g, g, 255, cv.ADAPTIVE_THRESH_MEAN_C, cv.THRESH_BINARY_INV, 31, 18);
    cv.imshow(view, g); g.delete();
  } else ctx.drawImage(work, 0, 0);
  src.delete();
  return r;
}

function loop() {
  if (!running) return;
  if (video.readyState >= 2) {
    let r = process(video, video.videoWidth, video.videoHeight);
    r = smoothResult(r);
    drawOverlay(r, 1); updatePanel(r);
    frames++;
    const now = performance.now();
    if (now - fpsT > 1000) { $('sFps').textContent = `${Math.round(frames * 1000 / (now - fpsT))} kare/sn`; frames = 0; fpsT = now; }
  }
  requestAnimationFrame(loop);
}

async function startCam() {
  if (running) { stopCam(); return; }
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 960 } }, audio: false });
  } catch (e) {
    $('camNote').textContent = 'Canlı kamera bu görünümde açılamadı. "Fotoğraf çek / yükle" ile deneyin; canlı mod için dosyayı GitHub Pages gibi bir HTTPS adresinde açın.';
    return;
  }
  video = document.createElement('video'); video.playsInline = true; video.muted = true; video.srcObject = stream;
  await video.play();
  running = true; setMsg(null); $('camBtn').textContent = 'Kamerayı durdur'; $('camNote').textContent = '';
  loop();
}
function stopCam() {
  running = false; stream && stream.getTracks().forEach(t => t.stop());
  $('camBtn').textContent = 'Kamerayı başlat';
}

$('camBtn').addEventListener('click', startCam);
$('photo').addEventListener('change', e => {
  const f = e.target.files[0]; if (!f || !cv) return;
  stopCam();
  const img = new Image();
  img.onload = () => {
    smooth = null; lastSide = null;
    const r = process(img, img.naturalWidth, img.naturalHeight);
    drawOverlay(r, 1); updatePanel(r); setMsg(null); $('sFps').textContent = 'Fotoğraf';
    URL.revokeObjectURL(img.src);
  };
  img.src = URL.createObjectURL(f);
  e.target.value = '';
});

loadCV().then(c => {
  cv = c; $('camBtn').disabled = false;
  setMsg('Hazır', 'Kamerayı başlatın ya da bir fotoğraf çekin.');
  if (!navigator.mediaDevices?.getUserMedia) $('camNote').textContent = 'Bu tarayıcı canlı kamerayı desteklemiyor; fotoğraf modunu kullanın.';
}).catch(() => setMsg('OpenCV yüklenemedi', 'İnternet bağlantısını kontrol edip sayfayı yenileyin.'));
}
