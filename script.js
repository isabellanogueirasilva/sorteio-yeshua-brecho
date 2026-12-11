const $ = id => document.getElementById(id);
const els = Object.fromEntries(['main','admin','wheel','drawStage','toggle','display','names','count','unique','draw','clear',
  'historyBox','history','clearHistory','overlay','winnerName','close','remove','confetti'].map(id => [id, $(id)]));
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
let drawing = false;
let winner = '';

/* ===== Salvamento no próprio navegador ===== */
const load = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
const save = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch {} };
let history = load('yeshua-history', []);

/* ===== Lista de participantes ===== */
// Remove numeração e marcadores comuns em listas copiadas do WhatsApp: "1. ", "2) ", "- ", "• "
const clean = line => line.replace(/^\s*(\d+\s*[.)\-–º°:]*|[-•*–])\s*/, '').trim();
const key = name => name.toLocaleLowerCase('pt-BR').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ');

const allNames = () => els.names.value.split(/[\n,;]+/).map(clean).filter(Boolean);

function participants() {
  const list = allNames();
  if (!els.unique.checked) return list;
  const seen = new Set();
  return list.filter(n => !seen.has(key(n)) && seen.add(key(n)));
}

function refresh() {
  const all = allNames();
  const repeated = all.length - new Set(all.map(key)).size;
  const total = participants().length;
  let text = total === 1 ? '1 chance no sorteio' : `${total} chances no sorteio`;
  if (repeated) text += els.unique.checked
    ? ` (${repeated} repetição(ões) ignorada(s))`
    : `. Atenção: há ${repeated} nome(s) repetido(s)`;
  els.count.textContent = text;
  els.draw.disabled = els.drawStage.disabled = drawing || total < 2;
  if (!drawing) drawWheel(participants());
  save('yeshua-names', els.names.value);
  save('yeshua-unique', els.unique.checked);
}

function renderHistory() {
  els.historyBox.hidden = !history.length;
  els.history.replaceChildren(...history.map(h => {
    const li = document.createElement('li');
    li.textContent = h.name;
    return li;
  }));
}

/* ===== Roleta ===== */
const TAU = Math.PI * 2;
const SLICES = [['#f80a6a', '#fff'], ['#fff', '#c90555'], ['#fc96be', '#5a2039'], ['#ffe3ef', '#c90555']];
let rotation = 0; // giro atual da roleta, em radianos

function drawWheel(list) {
  const ctx = els.wheel.getContext('2d');
  const size = els.wheel.width, c = size / 2, radius = c - 14;
  ctx.clearRect(0, 0, size, size);

  const n = list.length || 8; // sem nomes, mostra a roleta decorativa
  const slice = TAU / n;
  ctx.save();
  ctx.translate(c, c);
  ctx.rotate(rotation);
  for (let i = 0; i < n; i++) {
    // evita duas fatias vizinhas da mesma cor no fechamento do círculo
    const [fill, ink] = SLICES[(i === n - 1 && n % SLICES.length === 1) ? 1 : i % SLICES.length];
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, radius, i * slice, (i + 1) * slice);
    ctx.fillStyle = fill;
    ctx.fill();

    // com muitas participantes, os nomes aparecem só no quadro abaixo da roleta
    if (!list.length || n > 60) continue;
    ctx.save();
    ctx.rotate((i + .5) * slice);
    const font = Math.max(14, Math.min(34, radius * slice * .45));
    ctx.font = `600 ${font}px Fredoka, "Trebuchet MS", sans-serif`;
    ctx.fillStyle = ink;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    let label = list[i];
    while (ctx.measureText(label).width > radius - 135 && label.length > 2)
      label = label.slice(0, -2).trimEnd() + '…';
    ctx.fillText(label, radius - 52, 0);
    ctx.restore();
  }
  ctx.restore();

  // borda rosa com bolinhas brancas e miolo
  ctx.beginPath(); ctx.arc(c, c, radius, 0, TAU);
  ctx.lineWidth = 26; ctx.strokeStyle = '#f80a6a'; ctx.stroke();
  ctx.fillStyle = '#fff';
  for (let i = 0; i < 32; i++) {
    ctx.beginPath();
    ctx.arc(c + radius * Math.cos(i * TAU / 32), c + radius * Math.sin(i * TAU / 32), 5, 0, TAU);
    ctx.fill();
  }
  ctx.beginPath(); ctx.arc(c, c, 66, 0, TAU);
  ctx.fillStyle = '#fff'; ctx.fill();
  ctx.lineWidth = 10; ctx.strokeStyle = '#fc96be'; ctx.stroke();
  ctx.fillStyle = '#f80a6a';
  ctx.font = '70px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('♥', c, c + 4);
}

// Gira até a fatia sorteada parar embaixo da seta (no topo)
function spin(list, index) {
  const slice = TAU / list.length;
  const spot = .15 + Math.random() * .7; // ponto de parada dentro da fatia
  const target = -Math.PI / 2 - (index + spot) * slice;
  const from = rotation;
  const distance = 6 * TAU + (((target - from) % TAU) + TAU) % TAU;
  const duration = 6000;
  return new Promise(resolve => {
    const start = performance.now();
    (function step(now) {
      const t = Math.min(Math.max((now - start) / duration, 0), 1);
      rotation = from + distance * (1 - (1 - t) ** 4); // começa rápido e desacelera
      drawWheel(list);
      const under = Math.floor(((((-Math.PI / 2 - rotation) % TAU) + TAU) % TAU) / slice) % list.length;
      els.display.textContent = list[under];
      if (t < 1) requestAnimationFrame(step);
      else resolve();
    })(start);
  });
}

/* ===== Sorteio ===== */
// Número aleatório sem viés, usando o gerador seguro do navegador
function randomIndex(n) {
  const limit = Math.floor(2 ** 32 / n) * n;
  const buf = new Uint32Array(1);
  do crypto.getRandomValues(buf); while (buf[0] >= limit);
  return buf[0] % n;
}

const sleep = ms => new Promise(r => setTimeout(r, ms));
const lock = on => [els.names, els.unique, els.clear, els.clearHistory, els.toggle].forEach(e => e.disabled = on);

async function draw() {
  const list = participants();
  if (drawing || list.length < 2) return;
  drawing = true; lock(true); els.draw.disabled = els.drawStage.disabled = true;
  const index = randomIndex(list.length); // o resultado é sorteado aqui
  winner = list[index];

  els.display.className = 'display rolling';
  els.display.scrollIntoView({ block: 'center', behavior: reduced ? 'auto' : 'smooth' });
  await spin(list, index);
  els.display.textContent = winner;
  await sleep(600);

  history.unshift({ name: winner });
  save('yeshua-history', history);
  renderHistory();

  els.winnerName.textContent = winner;
  els.overlay.hidden = false;
  els.close.focus();
  confetti();

  drawing = false; lock(false); refresh();
}

/* ===== Confetes ===== */
let frame;
function confetti() {
  if (reduced) return;
  const canvas = els.confetti, ctx = canvas.getContext('2d');
  canvas.width = innerWidth; canvas.height = innerHeight;
  const colors = ['#f80a6a', '#fc96be', '#fed1e5', '#c90555', '#ffc94d'];
  const pieces = Array.from({ length: 180 }, () => ({
    x: Math.random() * canvas.width,
    y: -Math.random() * canvas.height,
    size: 7 + Math.random() * 10,
    speed: 2 + Math.random() * 3.5,
    drift: -1.5 + Math.random() * 3,
    angle: Math.random() * 6,
    spin: -.1 + Math.random() * .2,
    color: colors[Math.floor(Math.random() * colors.length)],
    heart: Math.random() < .5
  }));
  cancelAnimationFrame(frame);
  const start = performance.now();
  (function tick(now) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (now - start > 7000 || els.overlay.hidden) return;
    for (const p of pieces) {
      p.y += p.speed; p.x += p.drift; p.angle += p.spin;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle);
      ctx.fillStyle = p.color;
      const s = p.size;
      if (p.heart) {
        ctx.beginPath();
        ctx.moveTo(0, s / 2);
        ctx.bezierCurveTo(-s, -s / 5, -s / 2, -s, 0, -s / 3);
        ctx.bezierCurveTo(s / 2, -s, s, -s / 5, 0, s / 2);
        ctx.fill();
      } else ctx.fillRect(-s / 2, -s / 4, s, s / 2);
      ctx.restore();
    }
    frame = requestAnimationFrame(tick);
  })(start);
}

/* ===== Eventos ===== */
function closeWinner() {
  els.overlay.hidden = true;
  els.confetti.getContext('2d').clearRect(0, 0, els.confetti.width, els.confetti.height);
}

els.names.addEventListener('input', refresh);
els.unique.addEventListener('change', refresh);
els.draw.addEventListener('click', draw);
els.drawStage.addEventListener('click', draw);
els.close.addEventListener('click', closeWinner);
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeWinner(); });

// Tira todas as entradas da vencedora, para um próximo sorteio
els.remove.addEventListener('click', () => {
  els.names.value = allNames().filter(n => key(n) !== key(winner)).join('\n');
  els.display.className = 'display idle';
  els.display.textContent = 'Quem será que vai levar? 💕';
  closeWinner(); refresh();
});

els.clear.addEventListener('click', () => {
  if (!els.names.value || !confirm('Apagar toda a lista de participantes?')) return;
  els.names.value = '';
  els.display.className = 'display idle';
  els.display.textContent = 'Quem será que vai levar? 💕';
  refresh();
});

els.clearHistory.addEventListener('click', () => {
  if (!confirm('Apagar os resultados anteriores?')) return;
  history = []; save('yeshua-history', history); renderHistory();
});

els.toggle.addEventListener('click', () => {
  const hide = !els.admin.hidden;
  els.admin.hidden = hide;
  els.drawStage.hidden = !hide;
  els.main.classList.toggle('solo', hide);
  els.toggle.textContent = hide ? 'Abrir painel administrativo' : 'Ocultar painel';
});

els.names.value = load('yeshua-names', '');
els.unique.checked = load('yeshua-unique', false);
refresh();
renderHistory();
document.fonts?.ready.then(() => { if (!drawing) drawWheel(participants()); });
