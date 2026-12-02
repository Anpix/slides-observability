{
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const slides = $$('.slide');
const N = slides.length;
const fmt = (x, d = 2) => x.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
const nInt = x => x.toLocaleString('pt-BR');
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let cur = 0;
const MOD = {};          // módulos interativos: id do slide -> {get, set}
let applying = false;    // aplicando estado do apresentador (não reemitir)
let timerHook = null;    // timer do apresentador (definido mais abaixo)

/* ================= escala do palco ================= */
const stage = $('#stage'), vp = $('#viewport'), bar = $('#bar'), notesEl = $('#notes');
function fit(){
  const b = document.body.style;
  b.setProperty('--barH', (document.body.classList.contains('fs') ? 0 : bar.offsetHeight) + 'px');
  b.setProperty('--notesH', (notesEl.hidden ? 0 : notesEl.offsetHeight) + 'px');
  const w = vp.clientWidth, h = vp.clientHeight, s = Math.min(w / 1920, h / 1080);
  stage.style.transform = `scale(${s}) translate(-50%,-50%)`;
}
const ro = new ResizeObserver(fit); ro.observe(document.body); ro.observe(bar); ro.observe(notesEl);

/* ================= fundo de estrelas ("Start Wars") ================= */
// Três camadas de estrelas desenhadas uma vez em canvas e usadas como imagem de fundo do palco.
// Cada camada desliza para a esquerda numa velocidade (paralaxe). Na capa a deriva é mais rápida;
// na troca de slide as estrelas aceleram por um instante, como um salto pelo espaço.
// O loop só muda transform/opacity; com "reduzir movimento" o céu fica parado.
const stars = (() => {
  const W = 1920, H = 1080;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const SPEED = [7, 13, 24];            // px/s de cada camada na deriva normal
  const CAPA = 4;                        // multiplicador na capa
  const WARP = 90, WARP_MS = 1100;       // pico do salto e duração
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const TINT = ['#ffffff', '#ffffff', '#ffffff', '#cfe6ff', '#cfe6ff', '#e2d6ff', '#ffe2cc'];
  const canvas = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return [c, c.getContext('2d')]; };
  function layer(n, rMin, rMax, aMin, aMax, glow){
    const [c, g] = canvas();
    for (let i = 0; i < n; i++){
      const x = rnd() * W, y = rnd() * H, r = rMin + rnd() * (rMax - rMin), a = aMin + rnd() * (aMax - aMin);
      const col = TINT[Math.floor(rnd() * TINT.length)];
      for (const dx of [0, x < 12 ? W : x > W - 12 ? -W : null]){ // repete na borda para emendar sem corte
        if (dx === null) continue;
        const px = x + dx;
        g.globalAlpha = a;
        if (glow){
          const gr = g.createRadialGradient(px, y, 0, px, y, r * 4);
          gr.addColorStop(0, col); gr.addColorStop(.25, col + '88'); gr.addColorStop(1, col + '00');
          g.fillStyle = gr; g.beginPath(); g.arc(px, y, r * 4, 0, 7); g.fill();
        }
        g.fillStyle = col; g.beginPath(); g.arc(px, y, r, 0, 7); g.fill();
      }
    }
    return c.toDataURL('image/png');
  }
  function streaks(n){
    const [c, g] = canvas();
    for (let i = 0; i < n; i++){
      const x = rnd() * W, y = rnd() * H, len = 120 + rnd() * 380, w = .8 + rnd() * 1.6;
      const col = TINT[Math.floor(rnd() * TINT.length)];
      const gr = g.createLinearGradient(x, 0, x + len, 0);
      gr.addColorStop(0, col); gr.addColorStop(1, col + '00');
      g.globalAlpha = .35 + rnd() * .5; g.fillStyle = gr;
      g.fillRect(x, y - w / 2, len, w);
      if (x + len > W) g.fillRect(x - W, y - w / 2, len, w);
    }
    return c.toDataURL('image/png');
  }

  const box = document.createElement('div');
  box.id = 'stars'; box.setAttribute('aria-hidden', 'true');
  vp.prepend(box);   // camada na tela inteira, atrás do palco: o fundo não corta em cima nem embaixo
  const imgs = [layer(520, .35, .8, .2, .55), layer(150, .7, 1.25, .45, .85), layer(28, 1.2, 1.9, .7, 1, true), streaks(110)];
  const els = imgs.map((src, k) => {
    const i = document.createElement('i');
    i.className = k === 3 ? 'warp' : 's' + (k + 1);
    i.style.backgroundImage = `url(${src})`;
    box.appendChild(i);
    return i;
  });
  const pos = [0, 0, 0, 0];
  let K = 1, TW = W;                       // escala (px da tela por px do palco) e largura de um ladrilho
  function size(){
    // a faixa de estrelas tem a altura do palco (16:9) e vai de ponta a ponta na largura;
    // se a tela for mais alta que 16:9, sobra preto em cima e embaixo, como o corte do cinema
    const h = vp.clientHeight || H, w = vp.clientWidth || W;
    const sc = Math.min(w / W, h / H), bh = H * sc;
    K = sc; TW = W * sc;
    box.style.top = ((h - bh) / 2) + 'px'; box.style.height = bh + 'px';
    els.forEach(i => { i.style.width = (w + TW) + 'px'; i.style.backgroundSize = TW + 'px ' + bh + 'px'; });
  }
  new ResizeObserver(size).observe(vp); size();
  let base = 1, target = 1, warpAt = -1e9, dir = 1, last = 0, raf = 0;

  function frame(t){
    raf = 0;
    const dt = Math.min(.05, (t - (last || t)) / 1000); last = t;
    base += (target - base) * Math.min(1, dt * 1.5);
    const p = (t - warpAt) / WARP_MS;
    // sobe rápido (30%) e desacelera devagar
    const w = p < 0 || p > 1 ? 0 : p < .3 ? Math.sin(p / .3 * Math.PI / 2) : Math.pow((1 - p) / .7, 2);
    const mult = base + WARP * w;
    for (let k = 0; k < 4; k++){
      const v = (k < 3 ? SPEED[k] : SPEED[2] * 1.6) * (k < 3 ? mult : WARP * w) * K;
      pos[k] = (pos[k] + v * dt * dir) % TW;
      if (pos[k] < 0) pos[k] += TW;
      els[k].style.transform = `translate3d(${-pos[k]}px,0,0)`;
    }
    els[3].style.opacity = Math.min(1, w * 1.4).toFixed(3);
    if (p > 1 && dir < 0) dir = 1; // depois de voltar um slide, a deriva segue para a esquerda
    if (!reduce.matches) raf = requestAnimationFrame(frame);
  }
  function start(){ if (!raf && !reduce.matches){ last = 0; raf = requestAnimationFrame(frame); } }
  reduce.addEventListener?.('change', () => { if (reduce.matches) els[3].style.opacity = 0; start(); });
  start();
  return {
    // chamado pelo go(): velocidade do slide atual e, se trocou de slide, o salto
    slide(i, jumpDir){
      target = i === 0 ? CAPA : 1;
      if (i === 0 && !jumpDir) base = CAPA;
      if (jumpDir && !reduce.matches){ warpAt = performance.now(); dir = jumpDir; }
    },
  };
})();

/* ================= navegação ================= */
function go(i, opts = {}){
  i = Math.max(0, Math.min(N - 1, i));
  const changed = i !== cur;
  if (changed && !opts.boot){
    const prev = slides[cur], back = i < cur;
    stage.classList.toggle('back', back);
    prev.classList.add('out');
    clearTimeout(prev._out); prev._out = setTimeout(() => prev.classList.remove('out'), 600);
    stars.slide(i, back ? -1 : 1);
  } else stars.slide(i, 0);
  slides.forEach((s, k) => { s.classList.toggle('on', k === i); s.setAttribute('aria-hidden', k !== i); if (k === i) s.removeAttribute('inert'); else s.setAttribute('inert', ''); });
  cur = i;
  try { intro.sync(slides[i].id === 's-intro3'); } catch (e) {}
  document.body.classList.toggle('crawlbg', slides[i].classList.contains('crawlslide'));
  $('#count').innerHTML = `<b>${slides[i].dataset.n}</b> / 29`;
  $('#home').disabled = $('#prev').disabled = i === 0; $('#next').disabled = i === N - 1;
  try { history.replaceState(null, '', '#slide-' + (i + 1)); } catch (e) {}
  renderNotes();
  anim.sync();
  if ((changed || opts.boot) && timerHook) timerHook.onSlide(opts.boot);
  if (changed && !opts.remote) userAct();
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-go]'); if (!b) return;
  const i = [...slides].findIndex(s => s.id === b.dataset.go);
  if (i >= 0) { go(i); b.blur(); }
});
/* ================= abertura do caso: estrelas escondidas no início e música (só no apresentador) ================= */
const intro = (() => {
  let au = null, starsT = null, playT = null, fadeT = null, muted = false, pub = false;
  try { muted = localStorage.getItem('obs-music-muted') === '1'; pub = localStorage.getItem('obs-music-public') === '1'; } catch (e) {}
  // onde toca: no apresentador sempre; nas telas de quem acompanha só se o apresentador liberar para o público
  function allowed(){ try { return mode === 'apresentador' || (mode === 'acompanhar' && !!S.live && S.live.audience === true); } catch (e) { return false; } }
  function label(){
    const b = document.getElementById('tmMusic'); if (b) { b.textContent = muted ? 'Música: desligada' : 'Música: ligada'; b.setAttribute('aria-pressed', muted ? 'true' : 'false'); }
    const c = document.getElementById('tmAud'); if (c) { c.textContent = pub ? 'Som: apresentador + público' : 'Som: só apresentador'; c.setAttribute('aria-pressed', pub ? 'true' : 'false'); }
  }
  function audio(){ if (!au) { au = document.getElementById('introAudio'); } return au; }
  function start(){
    if (!allowed()) return;
    const a = audio(); if (!a) return;
    clearInterval(fadeT); a.pause(); a.currentTime = 0; a.volume = 1; a.muted = muted;
    // a música entra junto com o logo (8 s depois do início do slide)
    playT = setTimeout(() => { if (!allowed()) return; try { const p = a.play(); if (p && p.catch) p.catch(() => {}); } catch (e) {} }, 8000);
  }
  function stop(){
    clearTimeout(playT);
    const a = au; if (!a || a.paused) return;
    clearInterval(fadeT);
    fadeT = setInterval(() => { a.volume = Math.max(0, a.volume - 0.1); if (a.volume <= 0.001) { clearInterval(fadeT); a.pause(); a.currentTime = 0; a.volume = 1; } }, 140);
  }
  function toggle(){
    muted = !muted;
    try { localStorage.setItem('obs-music-muted', muted ? '1' : '0'); } catch (e) {}
    if (au) au.muted = muted;
    label();
  }
  function togglePub(){
    pub = !pub;
    try { localStorage.setItem('obs-music-public', pub ? '1' : '0'); } catch (e) {}
    label();
    try { pushLive(); } catch (e) {}
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('#tmMusic'); if (b) { toggle(); b.blur(); return; }
    const c = e.target.closest('#tmAud'); if (c) { togglePub(); c.blur(); }
  });
  label();
  return {
    sync(on){
      clearTimeout(starsT);
      document.body.classList.toggle('nostars', on);
      if (on) { starsT = setTimeout(() => document.body.classList.remove('nostars'), 7000); start(); }
      else stop();
    },
    refresh: label,
    audience: () => pub,
  };
})();

function step(d){ go(cur + d); }
// abertura do caso: quando o texto termina de subir, avança sozinho (só indo para frente e fora do modo Acompanhar)
document.addEventListener('animationend', e => {
  if (e.animationName !== 'crawl3' || !slides[cur] || slides[cur].id !== 's-intro3') return;
  if (mode === 'acompanhar' || stage.classList.contains('back')) return;
  setTimeout(() => { if (slides[cur] && slides[cur].id === 's-intro3') step(1); }, 400);
});
$('#home').onclick = () => go(0);
$('#prev').onclick = () => step(-1);
$('#next').onclick = () => step(1);
document.addEventListener('keydown', e => {
  if (e.target.closest('input,textarea')) return;
  const k = e.key;
  if (k === ' ' && e.target.closest('button,[role=button]')) return;
  if (['ArrowRight', 'PageDown', ' '].includes(k)) { e.preventDefault(); step(1); }
  else if (['ArrowLeft', 'PageUp'].includes(k)) { e.preventDefault(); step(-1); }
  else if (k === 'Home') go(0);
  else if (k === 'End') go(N - 1);
  else if (k === 'f' || k === 'F') toggleFs();
  else if ((k === 'n' || k === 'N') && S.owner) setMode(mode === 'apresentador' ? 'livre' : 'apresentador');
});
let tx = null;
stage.addEventListener('touchstart', e => { tx = e.touches[0].clientX; }, { passive: true });
stage.addEventListener('touchend', e => { if (tx == null) return; const d = e.changedTouches[0].clientX - tx; if (Math.abs(d) > 60) step(d < 0 ? 1 : -1); tx = null; });
window.addEventListener('hashchange', () => { const m = location.hash.match(/^#slide-(\d+)$/); if (m && +m[1] - 1 !== cur) go(+m[1] - 1); });

/* ================= tela cheia ================= */
function toggleFs(){
  try { const p = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen(); if (p && p.catch) p.catch(() => toast('O navegador não liberou a tela cheia aqui.')); }
  catch (e) { toast('O navegador não liberou a tela cheia aqui.'); }
}
$('#fsBtn').onclick = toggleFs;
document.addEventListener('fullscreenchange', () => {
  const on = !!document.fullscreenElement;
  document.body.classList.toggle('fs', on);
  $('#fsBtn span').textContent = on ? 'Sair da tela cheia' : 'Tela cheia';
  fit(); poke();
});
let idleT;
function poke(){ document.body.classList.remove('idle'); clearTimeout(idleT); idleT = setTimeout(() => document.body.classList.add('idle'), 2200); }
document.addEventListener('mousemove', poke);
let toastT;
function toast(msg){ const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 3400); }

/* ================= abertura animada ================= */
const anim = (() => {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const idx = slides.indexOf($('#s-abertura'));
  let ok = false, t = 2.6, last = null, running = false;
  try { window.__opening.start($('#scene')); window.__opening.render(t); ok = true; } catch (e) { console.warn(e); }
  // sem o fundo da animação: o slide usa o mesmo fundo estrelado dos outros
  $$('#scene [data-layer="BG"], #scene [data-layer="BG glow"]').forEach(g => { g.style.display = 'none'; });
  function loop(now){
    if (!running) return;
    if (last !== null) t = (t + (now - last) / 1000) % 6;
    last = now; window.__opening.render(t); requestAnimationFrame(loop);
  }
  return { sync(){
    const want = ok && !reduce && cur === idx && !document.hidden;
    if (want && !running) { running = true; last = null; requestAnimationFrame(loop); }
    if (!want) running = false;
  } };
})();
document.addEventListener('visibilitychange', () => anim.sync());

/* ================= gráficos estáticos ================= */
// slide 9: 100 requisições ordenadas (ilustrativo: média 180 ms, p99 4,2 s)
{
  let s = 11; const r = () => (s = s * 16807 % 2147483647) / 2147483647;
  const v = []; for (let i = 0; i < 95; i++) v.push(55 + r() * 50);
  const k = 7600 / v.reduce((a, b) => a + b, 0); for (let i = 0; i < 95; i++) v[i] *= k;
  v.push(250, 350, 500, 4200, 5100); v.sort((a, b) => a - b);
  const W = 640, H = 420, L = 70, B = 360, T = 30, max = 5200, y = ms => B - ms / max * (B - T), bw = (W - L - 10) / 100;
  const bars = v.map((ms, i) => `<rect x="${(L + i * bw).toFixed(1)}" y="${y(ms).toFixed(1)}" width="${(bw - 1).toFixed(1)}" height="${(B - y(ms)).toFixed(1)}" fill="${i === 98 ? '#f8a66e' : '#7cc5f7'}" opacity="${i === 98 ? 1 : .85}"/>`).join('');
  const mean = y(180);
  $('#dist').innerHTML = `${[0, 1, 2, 3, 4, 5].map(sx => `<line x1="${L}" x2="${W}" y1="${y(sx * 1000)}" y2="${y(sx * 1000)}" stroke="#2a3654"/><text x="${L - 12}" y="${y(sx * 1000) + 7}" text-anchor="end" class="ax">${sx} s</text>`).join('')}${bars}
  <line x1="${L}" x2="${W}" y1="${mean}" y2="${mean}" stroke="#dbe5f4" stroke-width="3" stroke-dasharray="8 6"/>
  <text x="${L + 16}" y="${mean - 14}" style="font-size:22px;font-weight:700;fill:#dbe5f4;paint-order:stroke;stroke:#12192c;stroke-width:6px">média 180 ms</text>
  <text x="${L + 98 * bw - 14}" y="${y(4200) + 6}" text-anchor="end" style="font-size:22px;font-weight:700;fill:#f8a66e;paint-order:stroke;stroke:#12192c;stroke-width:6px">p99 4,2 s</text>
  <text x="${L}" y="${B + 40}" class="ax">mais rápida</text><text x="${W}" y="${B + 40}" text-anchor="end" class="ax">mais lenta</text>`;
}
// séries p95 (ilustrativas) 13:50 → 14:20, a cada 30 s
const P95 = (() => {
  let s = 5; const r = () => (s = s * 16807 % 2147483647) / 2147483647;
  const pts = []; for (let i = 0; i <= 60; i++) { const min = 50 + i / 2; const after = min >= 62.5; pts.push({ min, v: after ? 27400 + r() * 2300 + (i === 26 ? 400 : 0) : 72 + r() * 18 }); }
  return pts;
})();
function lbl(min){ const h = 13 + Math.floor(min / 60), m = Math.floor(min % 60); return `${h}h${String(m).padStart(2, '0')}`; }
function drawP95(svg, W, H, opts = {}){
  const L = 90, R = 20, T = 30, B = H - 50, x = m => L + (m - 50) / 30 * (W - L - R), y = v => B - v / 33000 * (B - T);
  const line = P95.map((p, i) => `${i ? 'L' : 'M'}${x(p.min).toFixed(1)} ${y(p.v).toFixed(1)}`).join('');
  const area = line + `L${x(80)} ${B}L${x(50)} ${B}Z`;
  const peak = P95[27];
  const ticks = W > 1000 ? [50, 55, 60, 65, 70, 75, 80] : [50, 60, 70, 80];
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('width', W); svg.setAttribute('height', H);
  svg.innerHTML = `<defs><linearGradient id="ga${svg.id}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#7cc5f7" stop-opacity=".35"/><stop offset="1" stop-color="#7cc5f7" stop-opacity="0"/></linearGradient></defs>
  ${[0, 10000, 20000, 30000].map(v => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="#2a3654"/><text x="${L - 14}" y="${y(v) + 7}" text-anchor="end" class="ax">${v ? v / 1000 + ' s' : '0'}</text>`).join('')}
  ${ticks.map((m, i) => `<text x="${x(m)}" y="${B + 36}" text-anchor="${i === 0 ? 'start' : i === ticks.length - 1 ? 'end' : 'middle'}" class="ax">${lbl(m)}</text>`).join('')}
  <line x1="${x(62)}" x2="${x(62)}" y1="${T - 10}" y2="${B}" stroke="#f8a66e" stroke-width="3" stroke-dasharray="8 7"/>
  <text x="${x(62) - 12}" y="${T + 14}" text-anchor="end" style="font-size:21px;font-weight:600;fill:#f8a66e">deploy 2.3.0 · 14h02</text>
  <path d="${area}" fill="url(#ga${svg.id})"/>
  <path d="${line}" fill="none" stroke="#7cc5f7" stroke-width="4" stroke-linejoin="round"/>
  <text x="${x(52)}" y="${y(80) - 20}" style="font-size:22px;font-weight:600;fill:#7cc5f7">~80 ms</text>
  <text x="${x(72)}" y="${y(30200) - 14}" style="font-size:22px;font-weight:600;fill:#7cc5f7">~30 s · timeout</text>
  ${opts.peak ? `<g id="cPeak" role="button" tabindex="0" aria-label="Abrir os traces do pico"><rect x="${x(peak.min) - 60}" y="${T}" width="120" height="${B - T}" fill="transparent"/><circle cx="${x(peak.min)}" cy="${y(peak.v)}" r="22" fill="none" stroke="#f8a66e" stroke-width="4" class="pulse" style="transform-box:fill-box;transform-origin:center"/><circle cx="${x(peak.min)}" cy="${y(peak.v)}" r="10" fill="#f8a66e"/></g>` : ''}`;
  return { x, y, peak };
}
drawP95($('#p95a'), 1600, 520);

// 13b: Visa Net
{
  const V = [['SELECT TreasuryPeriod por entidade', 396, 1.51], ['UPDATE DepartmentBalance', 380, 0.41], ['SELECT Period por ano e mês', 293, 0.19], ['SELECT Department por id', 188, 0.13], ['INSERT MovementDepartment', 186, 1.72]];
  $('#vbars').innerHTML = `<div class="vb" style="font-size:20px;color:var(--mute)"><span>Query repetida (NHibernate)</span><span></span><span class="n" style="font-weight:500;color:var(--mute)">Vezes</span><span class="s">Tempo</span></div>` +
    V.map(([q, n, s]) => `<div class="vb"><span class="q">${q}</span><span><i style="width:${n / 396 * 100}%"></i></span><span class="n">${nInt(n)}×</span><span class="s">${fmt(s)} s</span></div>`).join('');
}
// 14: linha do tempo assíncrona (ilustrativa)
{
  // uma linha, larguras escolhidas para ler (fora de escala): span, espera, span, espera, span
  const segs = [['sp', 460, 'api-entityadministration', 'PUT /entidades/{id}', '60 ms · UPDATE Entidade'], ['sp', 380, 'MassTransit', 'Publish UpdatedEntity', '25 ms · SendMessage'], ['gap', 380, '≈ 700 ms na fila updated-entity'], ['sp', 444, 'api-7vote', 'UpdatedEntityConsumer', '80 ms · UPDATE no PostgreSQL']];
  let x = 0;
  $('#atl').innerHTML = segs.map(s => { const l = x, w = s[1]; x += w;
    return s[0] === 'sp' ? `<p class="who" style="left:${l}px;top:40px">${s[2]}</p><div class="sp" style="left:${l}px;top:80px;width:${w - 8}px;height:110px"><b>${s[3]}</b><span>${s[4]}</span></div>` : `<div class="gap" style="left:${l}px;top:80px;width:${w - 8}px;height:110px">${s[2]}</div>`; }).join('') +
    `<p class="small" style="position:absolute;left:0;top:220px;font-size:21px">Da atualização no EntityAdministration até o 7vote: cerca de 0,9 s, e só 165 ms disso é trabalho. O resto é espera na fila.</p>`;
}

/* ================= slide 13: trace real da Auditoria ================= */
{
  const TOTAL = 7.1;
  const Q = [
    { k: 'bpi', q: 'BalanceProofItem por BalanceProofId', sql: 'SELECT …\nFROM auditing.BalanceProofItem\nWHERE BalanceProofId = @p0', n: 1450, s: 0.88 },
    { k: 'acc', q: 'Account por AccountId', sql: 'SELECT …\nFROM Account\nWHERE AccountId = @p0', n: 1395, s: 0.88 },
    { k: 'bp', q: 'BasePerson por BasePersonId', sql: 'SELECT …\nFROM BasePerson\nWHERE BasePersonId = @p0', n: 373, s: 0.20 },
    { k: 'bpr', q: 'BalanceProof por ProcessId', sql: 'SELECT …\nFROM auditing.BalanceProof\nWHERE ProcessId = @p0', n: 291, s: 0.31 },
    { k: 'st', q: 'Status por ProcessId', sql: 'SELECT …\nFROM auditing.Status\nWHERE ProcessId = @p0', n: 291, s: 0.18 },
    { k: 'oth', q: 'outras queries', sql: '', n: 565, s: 1.25, other: true }
  ];
  let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const seq = [], left = Object.fromEntries(Q.map(q => [q.k, q.n]));
  for (let p = 0; p < 291; p++) {
    const share = k => { const r = left[k] / (291 - p); const c = Math.floor(r) + (rnd() < r % 1 ? 1 : 0); left[k] -= c; return c; };
    seq.push('bpr', 'st');
    const add = (k, c) => { for (let i = 0; i < c; i++) seq.push(k); };
    add('bpi', share('bpi')); add('acc', share('acc')); add('bp', share('bp')); add('oth', share('oth'));
  }
  ['bpi', 'acc', 'bp', 'oth'].forEach(k => { while (left[k]-- > 0) seq.push(k); });
  const avg = Object.fromEntries(Q.map(q => [q.k, q.s / q.n]));
  const gapTotal = TOTAL - 3.7, gaps = seq.map(() => rnd() ** 2), gs = gaps.reduce((a, b) => a + b, 0);
  const spans = []; let tt = 0.04;
  seq.forEach((k, i) => { tt += gaps[i] / gs * (gapTotal - 0.08); const d = avg[k] * (0.6 + rnd() * 0.8); spans.push({ k, t: tt, d }); tt += d; });
  const scaleT = TOTAL / tt; spans.forEach(s => { s.t *= scaleT; s.d *= scaleT; });

  const root = $('#root'), stripe = $('#stripe'), panel = $('#panel'), bGroup = $('#bGroup'), bFix = $('#bFix');
  let state = 'closed', hl = null;
  $('#axis').innerHTML = [0, 1, 2, 3, 4, 5, 6, 7.1].map(v => `<span style="left:${v / TOTAL * 100}%">${v === 7.1 ? '7,1 s' : v + ' s'}</span>`).join('');
  const SW = 1000;
  stripe.setAttribute('viewBox', `0 0 ${SW} 64`);
  stripe.innerHTML = Q.map(q => {
    const d = spans.filter(s => s.k === q.k).map(s => { const x = s.t / TOTAL * SW, w = Math.max(0.32, s.d / TOTAL * SW); return `M${x.toFixed(2)} 6h${w.toFixed(2)}v52h-${w.toFixed(2)}z`; }).join('');
    return `<path data-k="${q.k}" d="${d}" fill="${q.other ? '#5b5f8c' : '#a98cf5'}"/>`;
  }).join('');
  const paths = $$('#stripe path');
  const max = Math.max(...Q.map(q => q.n));
  $('#groups').innerHTML = `<div class="g hd"><span>Query repetida (NHibernate)</span><span></span><span class="n">Vezes</span><span class="s">Tempo</span></div>` +
    Q.map(q => `<div class="g${q.other ? ' other' : ''}" data-k="${q.k}"><span class="q">${q.q}</span><span class="track"><span class="fill" data-w="${q.n / max * 100}"></span></span><span class="n">${nInt(q.n)}×</span><span class="s">${fmt(q.s)} s</span></div>`).join('');
  $('#fixBlocks').innerHTML = [0.02, 0.1, 0.22, 0.34, 0.45, 0.55].map((x, i) => `<i style="left:${x / TOTAL * 100}%;width:${(0.05 + i * 0.01) / TOTAL * 100}%"></i>`).join('');
  const P = {
    closed: () => `<h4>Painel do span</h4><p class="big">Um trace de produção</p><dl class="kv"><dt>trace_id</dt><dd>6b0eb7d7…ad3a8cc979600e7f</dd><dt>serviço</dt><dd>sda.acms.web.main</dd><dt>tela</dt><dd>Auditoria do ACMS</dd></dl><p class="hint">Clique na <b>barra</b> para abrir os filhos do span.</p>`,
    root: () => `<h4>Span selecionado</h4><p class="big">GET /api/auditing/auditingprocess</p><dl class="kv"><dt>service</dt><dd>sda.acms.web.main</dd><dt>resource</dt><dd>GET /api/auditing/auditingprocess</dd><dt>duração</dt><dd>7,1 s</dd><dt>filhos</dt><dd>4.365 spans de SQL</dd><dt>no banco</dt><dd>3,7 s (52%)</dd></dl><p class="hint">Passe o mouse na <b>faixa</b>: cada risco é uma query.</p>`,
    span: q => `<h4>Span de SQL</h4><p class="big">${q.q}</p><dl class="kv"><dt>service</dt><dd>sda.acms.web.main</dd><dt>duração</dt><dd>~${fmt(q.s / q.n * 1000, 1)} ms</dd><dt>neste trace</dt><dd>${nInt(q.n)}× · ${fmt(q.s)} s</dd></dl>${q.sql ? `<pre class="sql">${q.sql}</pre>` : ''}<p class="hint">Mesma query, outro <b>Id</b>, centenas de vezes: é o N+1.</p>`,
    group: () => `<h4>Agrupado por query</h4><p class="big">5 queries fazem 87% das chamadas</p><dl class="kv"><dt>lista</dt><dd>291 processos</dd><dt>para cada um</dt><dd>BalanceProof, Status, ~5 itens, ~5 contas e ~1 pessoa, um por um</dd><dt>no banco</dt><dd>3,7 s de 7,1 s</dd></dl><p class="hint">O <b>N+1</b>: 1 query para a lista e N para os filhos.</p>`,
    fix: () => `<h4>Com carga em lote <span class="tag">Ilustrativo</span></h4><p class="big">Uma query por tipo de filho</p><dl class="kv"><dt>queries</dt><dd>4.365 → 6</dd><dt>como</dt><dd>Fetch ou batch-size no mapeamento do NHibernate</dd><dt>duração</dt><dd>~1 s (estimativa)</dd></dl><p class="hint">Só este cenário é ilustrativo. O resto do slide é dado real.</p>`
  };
  function hiPaths(k){ paths.forEach(p => { const on = !k || p.dataset.k === k; p.style.opacity = on ? 1 : 0.12; p.style.fill = k && on ? '#f8a66e' : ''; }); }
  function render(){
    const open = state !== 'closed', q = hl && Q.find(x => x.k === hl);
    root.classList.toggle('pulse', !open);
    $('#stripeWrap').classList.toggle('open', state === 'root');
    $('#groups').classList.toggle('open', state === 'group');
    $('#fixed').classList.toggle('open', state === 'fix');
    $$('#groups .fill').forEach(f => f.style.width = state === 'group' ? f.dataset.w + '%' : '0');
    root.style.width = state === 'fix' ? `max(${1 / TOTAL * 100}%, 520px)` : '100%';
    $('#rootD').textContent = state === 'fix' ? '~1 s' : '7,1 s';
    bGroup.disabled = bFix.disabled = !open;
    bGroup.setAttribute('aria-pressed', state === 'group'); bFix.setAttribute('aria-pressed', state === 'fix');
    hiPaths(state === 'root' ? hl : null);
    panel.innerHTML = q && (state === 'root' || (state === 'group' && !q.other)) ? P.span(q) : P[state]();
  }
  function set(s, h, local = true){ state = s; hl = h || null; render(); if (local) userAct(); }
  root.onclick = () => set(state === 'closed' ? 'root' : state === 'root' ? 'closed' : 'root');
  root.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); root.onclick(); } };
  bGroup.onclick = () => set(state === 'group' ? 'root' : 'group');
  bFix.onclick = () => set(state === 'fix' ? 'root' : 'fix');
  function pick(e){
    const r = stripe.getBoundingClientRect(), t = (e.clientX - r.left) / r.width * TOTAL;
    let best = null, bd = 1e9; for (const s of spans) { const d = Math.abs(s.t + s.d / 2 - t); if (d < bd) { bd = d; best = s; } }
    return best ? best.k : null;
  }
  let lastHl = 0;
  stripe.addEventListener('pointermove', e => { const k = pick(e); if (k && k !== hl) set('root', k); });
  stripe.addEventListener('click', e => { const k = pick(e); if (k) set('root', k); });
  stripe.addEventListener('pointerleave', () => { if (hl && state === 'root') set('root', null); });
  $$('#groups .g[data-k]').forEach(g => g.addEventListener('pointerenter', () => { if (state === 'group') set('group', g.dataset.k); }));
  $('#groups').addEventListener('pointerleave', () => { if (state === 'group' && hl) set('group', null); });
  render();
  MOD['s-auditoria'] = { get: () => ({ state, hl }), set: v => { if (v && (v.state !== state || (v.hl || null) !== hl)) set(v.state || 'closed', v.hl, false); } };
}

/* ================= slide 20: correlação ================= */
{
  const boxes = { chart: $('#cChart'), traces: $('#cTraces'), flame: $('#cFlame'), logs: $('#cLogs') };
  let step20 = 0;
  const TR = [['14:02:11', 31.6], ['14:02:38', 31.5], ['14:02:24', 31.5], ['14:02:51', 31.4], ['14:02:17', 31.3], ['14:02:45', 31.3], ['14:02:33', 31.2]];
  $('#tlist').innerHTML = TR.map(([t, d], i) => `<button type="button" class="trow${i === 0 ? ' first' : ''}" data-i="${i}"><span class="tm">${t}</span><span><span style="display:block;font-size:19px;margin-bottom:6px">consume UpdatedEntity</span><span class="bb" style="width:${d / 31.6 * 100}%"></span></span><span class="du">${fmt(d, 1)} s</span></button>`).join('');
  // trace de 31,6 s em cascata (ilustrativo): o EF carrega a entidade, o UPDATE sem índice falha aos 30 s
  const SP = [[0, 31600, 0, 'api-7vote · consume UpdatedEntity · 31,6 s · erro', 'err'], [180, 31540, 1, 'UpdatedEntityConsumer.Consume', ''], [320, 1460, 2, 'npgsql · SELECT entidades · 1,1 s', ''], [1480, 31490, 3, 'npgsql · UPDATE votacoes · 30 s · error', 'hot'], [31495, 31530, 4, 'ROLLBACK', 'err']];
  const FT = 31600;
  const FW = 890;
  $('#fl20').innerHTML = `<div style="position:absolute;left:0;right:0;top:0;height:24px;font:18px var(--mono);color:var(--mute)">${[0, 10, 20, 30].map(v => `<span style="position:absolute;left:${v * 1000 / FT * FW}px;transform:translateX(${v ? '-50%' : '0'})">${v ? v + ' s' : '0'}</span>`).join('')}</div>` +
    SP.map(([a, b, row, t, c]) => { const L = a / FT * FW, W = Math.max(6, (b - a) / FT * FW), top = 36 + row * 52, fits = W > 120, right = L + W + 12 + 300 < FW;
      return `<div class="s ${c}" style="left:${L}px;width:${W}px;top:${top}px;height:42px;${W < 40 ? 'padding:0;' : ''}" title="${t}">${fits ? t : ''}</div>` +
        (fits ? '' : `<span style="position:absolute;top:${top + 9}px;${right ? `left:${L + W + 12}px` : `right:${FW - L + 12}px`};font-size:19px;font-weight:600;color:${c === 'err' ? 'var(--bad)' : 'var(--ink)'};white-space:nowrap">${t}</span>`); }).join('');
  const LG = [['14:02:41.284', 'ERROR', 'var(--bad)', 'Failed executing DbCommand (30.012 ms)<br><em style="color:var(--ink)">UPDATE votacoes SET entidade_nome = @p0 WHERE entidade_id = @p1</em>', ''], ['14:02:41.288', 'ERROR', 'var(--bad)', 'Entidade 4812 não sincronizada: transação revertida', 'NpgsqlException → TimeoutException'], ['14:02:41.297', 'WARN', 'var(--l)', 'R-RETRY updated-entity UpdatedEntityConsumer: nova tentativa em 5 s', '']];
  $('#logs').innerHTML = LG.map(([t, lv, c, m, ex]) => `<div class="lg" style="--c:${c}"><span class="t">${t}</span><span class="lv">${lv}</span><span class="msg">${m}${ex ? `<br><em>${ex}</em>` : ''}</span></div>`).join('');
  let chartInfo = null;
  function layout(){
    const W = 1664, G = 32, A = (W - G) * 0.46, Bw = W - G - A;
    const place = (el, left, width, show) => { el.style.left = left + 'px'; el.style.width = width + 'px'; el.style.opacity = show ? 1 : 0; el.style.pointerEvents = show ? 'auto' : 'none'; el.setAttribute('aria-hidden', !show); if (show) el.removeAttribute('inert'); else el.setAttribute('inert', ''); };
    if (step20 === 0) { place(boxes.chart, 0, W, 1); place(boxes.traces, W + 40, Bw, 0); place(boxes.flame, 0, A, 0); place(boxes.logs, W + 40, Bw, 0); }
    if (step20 === 1) { place(boxes.chart, 0, A, 1); place(boxes.traces, A + G, Bw, 1); place(boxes.flame, 0, A, 0); place(boxes.logs, W + 40, Bw, 0); }
    if (step20 >= 2) { place(boxes.chart, 0, Bw - 80, 0); place(boxes.flame, 0, Bw + 80 > 1000 ? 1000 : Bw + 80, 1); place(boxes.traces, 1032, W - 1032, step20 === 2); place(boxes.logs, 1032, W - 1032, step20 === 3); }
    const cw = step20 === 0 ? 1600 : A - 62;
    chartInfo = drawP95($('#p95b'), cw, 500, { peak: step20 === 0 });
    const pk = $('#cPeak');
    if (pk) { pk.onclick = () => set20(1); pk.onkeydown = e => { if (e.key === 'Enter') set20(1); }; }
    $('#cHint').textContent = step20 === 0 ? 'clique no pico' : '';
    const lit = [true, step20 >= 2, step20 >= 3];
    $$('#steps span').forEach((s, i) => s.classList.toggle('on', lit[i]));
    $('#quote').classList.toggle('on', step20 === 3);
    $('#bLogs').disabled = step20 !== 2;
  }
  function set20(s, local = true){ step20 = s; layout(); if (local) userAct(); }
  $('#tlist').addEventListener('click', e => { if (e.target.closest('.trow')) set20(2); });
  $('#bLogs').onclick = () => set20(3);
  $('#bRestart').onclick = () => set20(0);
  layout();
  MOD['s-correlacao'] = { get: () => ({ step: step20 }), set: v => { if (v && v.step !== step20) set20(v.step || 0, false); } };
}

/* ================= capacidades: db, user, room ================= */
const S = { db: null, user: null, room: null, owner: false, uid: null, live: null, online: false, followDefaulted: false, notes: null };
const use = n => (window.claude && typeof window.claude.use === 'function') ? Promise.resolve(window.claude.use(n)).catch(() => null) : Promise.resolve(null);
let mode = 'livre';

function setMode(m, quiet){
  if (m === 'apresentador' && !S.owner) return;
  if (m === 'acompanhar' && !(S.live && S.live.presenting)) { if (!quiet) toast('O apresentador ainda não está ao vivo. Você navega sozinho por enquanto.'); m = 'livre'; }
  const was = mode; mode = m;
  $$('[data-mode]').forEach(b => b.setAttribute('aria-pressed', b.dataset.mode === m));
  notesEl.hidden = m !== 'apresentador';
  renderNotes(); if (timerHook) timerHook.render(); fit(); updateLive();
  if (m === 'acompanhar') applyLive();
  if (S.owner && (m === 'apresentador') !== (was === 'apresentador')) pushLive(true);
  if (S.room) S.room.presence({ mode: m }).catch(() => {});
}
$$('[data-mode]').forEach(b => b.onclick = () => { if (b.dataset.mode === 'apresentador') S.bootPassive = false; setMode(b.dataset.mode); });
$('#backBtn').onclick = () => setMode('acompanhar');

// qualquer ação local do usuário
function userAct(){
  if (applying) return;
  if (mode === 'acompanhar') { setMode('livre', true); toast('Você saiu do apresentador. Use “Voltar para o apresentador” para seguir de novo.'); }
  if (mode === 'apresentador') { S.bootPassive = false; pushLive(); }
}

// apresentador: grava o estado (uma escrita por vez, sempre o mais novo)
let inFlight = false, pending = null;
function snapshot(presenting){ const mods = {}; for (const k in MOD) mods[k] = MOD[k].get(); const T = timerHook ? timerHook.T : {}; return { slide: cur, mods, presenting, at: Date.now(), startedAt: T.startedAt ?? null, slideAt: T.slideAt ?? null, audience: intro.audience(), by: DEV }; }
let lastPush = 0;
// cada aba tem um id; o estado ao vivo diz quem está apresentando, para um segundo aparelho do dono não derrubar a apresentação
const DEV = Math.random().toString(36).slice(2, 10);
function pushLive(){
  if (!S.owner || !S.db) return;
  if (!S.liveLoaded) { S.pushWaiting = true; return; }
  const other = !!(S.live && S.live.presenting && S.live.by && S.live.by !== DEV);
  if (other && (mode !== 'apresentador' || S.bootPassive)) return;   // outro aparelho está apresentando: não sobrescreve nem encerra
  lastPush = Date.now();
  pending = snapshot(mode === 'apresentador');
  if (inFlight) return;
  (async () => {
    while (pending) {
      const body = pending; pending = null; inFlight = true;
      try { await S.db.doc('live/state').set(body); S.online = true; }
      catch (e) { S.online = false; }
      inFlight = false; updateLive();
    }
  })();
}

function applyLive(){
  const L = S.live; if (mode !== 'acompanhar' || !L || !L.presenting) return;
  applying = true;
  try {
    if (typeof L.slide === 'number' && L.slide !== cur) go(L.slide, { remote: true });
    const mods = L.mods || {}; for (const k in mods) if (MOD[k]) MOD[k].set(mods[k]);
  } finally { applying = false; }
}

function updateLive(){
  const el = $('#live'), t = $('#liveTxt'), L = S.live;
  el.classList.remove('on', 'off');
  let txt = 'Sem sincronização';
  if (!S.db) txt = 'Sem sincronização';
  else if (mode === 'apresentador') { el.classList.add(S.online ? 'on' : 'off'); txt = S.online ? `Ao vivo · ${followers} acompanhando` : 'Sem conexão · seguindo local'; }
  else if (L && L.presenting) { el.classList.add('on'); txt = mode === 'acompanhar' ? 'Acompanhando o apresentador' : `Apresentador no slide ${slides[L.slide] ? slides[L.slide].dataset.n : '?'}`; }
  else txt = 'Apresentador offline';
  t.textContent = txt;
  $('#backBtn').hidden = !(mode === 'livre' && L && L.presenting && !S.owner);
}
let followers = 0;

/* ================= timer do apresentador =================
   Só o horário de início fica salvo (live/state.startedAt, e localStorage para offline).
   O tempo é sempre "relógio desta máquina − startedAt"; nada conta no servidor.
   Tempos previstos por slide vêm do roteiro (29,5 min; o slide 18 é reserva e fica fora da conta). */
const timer = (() => {
  const PLAN = { '1': 30, '2': 30, '3': 40, '4': 90, '5': 45, '6': 60, '7': 60, '8': 90, '9': 60, '10': 15, '11': 90, '12': 90, '13': 90, '14': 30, '15': 15, '16': 90, '17': 150, '18': 0, '19': 90, '20': 90, '21': 60, '22': 15, '23': 90, '24': 60, '25': 90, '26': 180, '27': 60, '28': 60, '29': 30 };
  const RESERVE = { '18': 60 };
  const ns = slides.map(s => s.dataset.n);
  const PIL = {}; [10, 11, 12, 13, 14].forEach(n => PIL[n] = 'pm'); [15, 16, 17, 18, 19, 20, 21].forEach(n => PIL[n] = 'pt'); [22, 23, 24].forEach(n => PIL[n] = 'pl');
  const budget = ns.map(n => PLAN[n] || 0);
  const start = []; let acc = 0; budget.forEach((b, i) => { start[i] = acc; acc += b; });
  const TOTAL = acc;
  const LAST = ns.length - 1, LASTW = 20; // card do último slide (créditos): aparece na timeline, mas não entra no tempo previsto
  const T = { startedAt: null, slideAt: null };
  const mmss = s => { s = Math.max(0, Math.floor(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  const el = $('#tm'), track = $('#tmTrack');
  track.innerHTML = ns.map((n, i) => (budget[i] || i === LAST) ? `<button type="button" class="sg${PIL[n] ? ' ' + PIL[n] : ''}" data-i="${i}" style="--w:${budget[i] || LASTW}" title="${i === LAST ? `Ir para o slide ${n} · créditos e perguntas` : `Ir para o slide ${n} · ${mmss(budget[i])} · milestone em ${mmss(start[i] + budget[i])}`}" aria-label="Ir para o slide ${n}"><i class="f"></i><span>${n}</span></button>` : '').join('') + '<b id="tmNowM"></b>';
  const segs = $$('#tmTrack .sg'), nowM = $('#tmNowM');
  track.addEventListener('click', e => { const sg = e.target.closest('.sg'); if (sg) { go(+sg.dataset.i); sg.blur(); } });
  $('#tmTotal').textContent = mmss(TOTAL);
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem('obs-timer') || 'null'); if (saved && typeof saved.startedAt === 'number') T.startedAt = saved.startedAt; } catch (e) {}
  function keep(){ try { localStorage.setItem('obs-timer', JSON.stringify({ startedAt: T.startedAt, slideAt: T.slideAt, slide: cur })); } catch (e) {} }
  let armed = false, armT;
  function render(){
    if (notesEl.hidden) return;
    const on = typeof T.startedAt === 'number';
    $('#tmStart').hidden = on; $('#tmReset').hidden = !on;
    el.classList.toggle('idle', !on);
    const t = Date.now();
    const el_ = on ? (t - T.startedAt) / 1000 : 0;
    const n = ns[cur], b = budget[cur] || RESERVE[n] || 0;
    const inSlide = on && T.slideAt ? (t - T.slideAt) / 1000 : 0;
    const r = b ? inSlide / b : 0;
    $('#tmClock').textContent = mmss(el_);
    $('#tmSlide').textContent = on ? `slide ${n}${budget[cur] ? '' : cur === LAST ? ' (créditos)' : ' (reserva)'}: ${mmss(inSlide)} / ${mmss(b)}` : 'Clique em Iniciar quando começar a falar';
    const d = $('#tmDelta');
    d.className = '';
    if (!on) d.textContent = '';
    else {
      const ps = start[cur], pe = start[cur] + budget[cur];
      if (el_ < ps - 5) { d.textContent = `adiantado ${mmss(ps - el_)}`; d.className = 'ok'; }
      else if (el_ > pe + 5) { d.textContent = `atrasado ${mmss(el_ - pe)}`; d.className = 'bad'; }
      else d.textContent = 'no ritmo';
    }
    segs.forEach(s => {
      const i = +s.dataset.i, f = s.firstChild;
      s.classList.toggle('done', on && i < cur);
      s.classList.toggle('cur', i === cur);
      s.classList.remove('c1', 'c2', 'c3', 'over');
      if (on && i === cur) {
        f.style.width = Math.min(100, r * 100) + '%';
        s.classList.add(r >= 1 ? 'over' : r >= .75 ? 'c3' : r >= .5 ? 'c2' : 'c1');
      } else f.style.width = '0';
    });
    nowM.hidden = !on;
    nowM.style.left = Math.min(100, Math.min(el_, TOTAL) / (TOTAL + LASTW) * 100) + '%';
  }
  function changed(){ keep(); render(); if (mode === 'apresentador') { S.bootPassive = false; pushLive(); } }
  $('#tmStart').onclick = () => { const t = Date.now(); T.startedAt = t; T.slideAt = t; changed(); };
  $('#tmReset').onclick = () => {
    const btn = $('#tmReset');
    if (!armed) { armed = true; btn.textContent = 'Confirmar reinício'; btn.classList.add('warn'); clearTimeout(armT); armT = setTimeout(() => { armed = false; btn.textContent = 'Reiniciar'; btn.classList.remove('warn'); }, 3000); return; }
    armed = false; clearTimeout(armT); btn.textContent = 'Reiniciar'; btn.classList.remove('warn');
    T.startedAt = null; T.slideAt = null; changed();
  };
  setInterval(render, 500);
  return {
    T, render,
    onSlide(boot){ T.slideAt = boot && saved && saved.slide === cur && typeof saved.slideAt === 'number' ? saved.slideAt : Date.now(); keep(); render(); },
    adopt(L){
      if (!L) return;
      const s = typeof L.startedAt === 'number' ? L.startedAt : null;
      if (s !== T.startedAt) T.startedAt = s;
      if (typeof L.slideAt === 'number' && L.slide === cur) T.slideAt = L.slideAt;
      keep(); render();
    }
  };
})();
timerHook = timer;

// notas do apresentador (só para quem pode ler notes/: o dono)
function renderNotes(){
  if (notesEl.hidden) return;
  const cv = slides[cur].dataset.cover ? slides[cur].dataset.note : null;
  const ni = slides.slice(0, cur + 1).filter(s => !s.dataset.cover).length - 1;
  const n = cv || (S.notes && S.notes[ni]);
  $('#notesText').textContent = n || (S.notes ? 'Sem notas para este slide.' : 'Carregando as notas…');
  $('#notesSrc').textContent = `slide ${slides[cur].dataset.n}`;
}
try { const c = JSON.parse(localStorage.getItem('obs-notes') || 'null'); if (Array.isArray(c)) S.notes = c; } catch (e) {}

(async () => {
  const [user, db, room] = await Promise.all([use('user'), use('db'), use('room')]);
  S.user = user; S.db = db; S.room = room;
  try { S.owner = user ? !!(await user.isOwner()) : false; } catch (e) {}
  try { S.uid = user ? await user.id() : null; } catch (e) {}
  if (S.owner) { $('[data-mode=apresentador]').hidden = false; $('#pReset').hidden = false; $('#pReset2').hidden = false; }
  if (db) {
    S.online = true;
    db.doc('live/state').onSnapshot(snap => {
      S.live = snap.exists ? snap.data() : null;
      if (S.owner && (!S.live || !(S.live.at < lastPush))) {
        if (S.liveLoaded || (S.live && 'startedAt' in S.live)) timer.adopt(S.live || { startedAt: null });
      }
      if (!S.liveLoaded) { S.liveLoaded = true; if (S.pushWaiting) { S.pushWaiting = false; pushLive(); } }
      // sempre que o apresentador começa a apresentar (ou o convidado entra com ele ao vivo), a tela do convidado passa a acompanhar sozinha
      const presNow = !!(S.live && S.live.presenting);
      if (!S.owner && presNow && !S.wasPresenting && mode === 'livre') setMode('acompanhar', true);
      S.wasPresenting = presNow;
      if (S.live && !S.live.presenting && mode === 'acompanhar') setMode('livre', true);
      applyLive(); updateLive();
    }, () => { S.online = false; if (!S.liveLoaded) { S.liveLoaded = true; if (S.pushWaiting) { S.pushWaiting = false; pushLive(); } } updateLive(); });
    if (S.owner) db.doc('notes/all').onSnapshot(snap => {
      const d = snap.exists ? snap.data() : null;
      if (d && Array.isArray(d.list)) { S.notes = d.list.map(x => typeof x === 'string' ? x : ''); try { localStorage.setItem('obs-notes', JSON.stringify(S.notes)); } catch (e) {} renderNotes(); }
    }, () => {});
    poll.connect(db);
  }
  if (room) {
    room.presence({ mode }).catch(() => {});
    const count = ps => { followers = (ps || []).filter(p => !p.isMe && p.presence && p.presence.mode === 'acompanhar').length; updateLive(); };
    try { room.onPeers(ps => count(Array.isArray(ps) ? ps : room.peers())); } catch (e) {}
  }
  if (S.owner) { S.bootPassive = true; setMode('apresentador', true); }
  updateLive();
})();
window.addEventListener('online', () => { if (mode === 'apresentador') pushLive(); });

/* ================= enquetes ================= */
/* Duas enquetes no mesmo banco. A 1 (pilares) fica nos campos de sempre de votes/{uid} e de live/poll;
   a 2 (o caso) usa o campo p2 de votes/{uid} e round2 de live/poll. Só vale quem de fato votou naquela enquete. */
const poll = (() => {
  const DEFS = [
    { k: 'a', pre: '', excl: 'n', opts: [['m', 'Métricas', 'dashboards, alertas', 'var(--m)'], ['t', 'Traces', 'APM', 'var(--t)'], ['l', 'Logs', '', 'var(--l)'], ['n', 'Ainda nenhum', '', '#9aa6bf']] },
    { k: 'b', pre: '2', excl: 'n', opts: [['i', 'A culpa é da infra', '', 'var(--m)'], ['a', 'Foi a IA quem fez', '', 'var(--t)'], ['c', 'Já tava assim quando cheguei', '', 'var(--l)'], ['n', 'Nenhuma das respostas anteriores', '', '#9aa6bf']] }
  ];
  let db = null, canVote = true, writing = 0, docs = [];
  const rounds = { a: 0, b: 0 }, my = { a: null, b: null }; // my[k] = opções marcadas (null = ainda não votei)
  const field = (d, k) => k === 'a' ? (Array.isArray(d.opts) ? { round: d.round || 0, opts: d.opts } : null) : (d.p2 && Array.isArray(d.p2.opts) ? { round: d.p2.round || 0, opts: d.p2.opts } : null);
  const ps = DEFS.map(def => {
    const q = id => $('#' + id + def.pre);
    q('opts').innerHTML = def.opts.map(([k, n, d, c]) => `<button type="button" class="opt" data-k="${k}" aria-pressed="false" style="--c:${c}"><i></i>${n}${d ? ` <span>${d}</span>` : ''}</button>`).join('');
    q('res').innerHTML = def.opts.map(([k, n, d, c]) => `<div class="rr" data-k="${k}" style="--c:${c}"><p>${n}</p><div class="tr"><div class="fl"></div></div><b>0</b></div>`).join('');
    return { def, q, render(){
      const mine = my[def.k] || [];
      $$('#opts' + def.pre + ' .opt').forEach(b => b.setAttribute('aria-pressed', mine.includes(b.dataset.k)));
      const vs = docs.map(d => field(d, def.k)).filter(v => v && v.round === rounds[def.k]);
      const total = vs.length, cnt = k => vs.filter(v => v.opts.includes(k)).length;
      q('ptotal').textContent = total; q('ptotalW').textContent = total === 1 ? 'resposta' : 'respostas';
      $$('#res' + def.pre + ' .rr').forEach(r => { const c = cnt(r.dataset.k); r.querySelector('b').textContent = c; r.querySelector('.fl').style.width = total ? (c / total * 100) + '%' : '0'; });
    } };
  });
  const renderAll = () => ps.forEach(p => p.render());
  const mkDoc = () => {
    const d = { at: Date.now() };
    if (my.a) { d.round = rounds.a; d.opts = my.a.slice(); }
    if (my.b) d.p2 = { round: rounds.b, opts: my.b.slice() };
    return d;
  };
  async function save(p){
    const k = p.def.k;
    if (!db || !S.uid) { docs = docs.filter(d => !d.__local); docs.push(Object.assign(mkDoc(), { __local: 1 })); renderAll(); return; }
    writing++;
    try { await db.doc('votes/' + S.uid).set(mkDoc()); p.q('pmsg').textContent = my[k].length ? 'Voto registrado. Pode mudar até o fim da enquete.' : 'Pode marcar mais de uma.'; }
    catch (e) { canVote = false; p.q('pmsg').textContent = 'Seu acesso a esta página é só de leitura, então o voto não foi contado.'; my[k] = null; renderAll(); }
    writing--;
  }
  ps.forEach(p => {
    const k = p.def.k, ex = p.def.excl;
    p.q('opts').addEventListener('click', e => {
      const b = e.target.closest('.opt'); if (!b) return;
      if (!canVote) { toast('Seu acesso é só de leitura: peça acesso de colaborador para votar.'); return; }
      const o = b.dataset.k; let mine = my[k] || [];
      if (o === ex) mine = mine.includes(ex) ? [] : [ex];
      else { mine = mine.filter(x => x !== ex); mine = mine.includes(o) ? mine.filter(x => x !== o) : mine.concat(o); }
      my[k] = mine; renderAll(); save(p);
    });
    p.q('pReset').onclick = async () => {
      if (!db) { docs = []; my[k] = null; renderAll(); return; }
      const r = { a: rounds.a, b: rounds.b }; r[k]++;
      try { await db.doc('live/poll').set({ round: r.a, round2: r.b, at: Date.now() }); toast('Votos zerados.'); } catch (e) { toast('Não deu para zerar agora (sem conexão?).'); }
    };
  });
  renderAll();
  return { connect(d){
    db = d;
    db.doc('live/poll').onSnapshot(s => {
      const v = s.exists ? s.data() : null;
      const r = { a: v && typeof v.round === 'number' ? v.round : 0, b: v && typeof v.round2 === 'number' ? v.round2 : 0 };
      ['a', 'b'].forEach(k => { if (r[k] !== rounds[k]) { rounds[k] = r[k]; my[k] = null; } });
      renderAll();
    }, () => {});
    db.collection('votes').onSnapshot(s => {
      docs = s.docs.map(d => d.data() || {});
      const me = S.uid && s.docs.find(d => d.id === S.uid);
      if (me && !writing) { const v = me.data() || {}; ['a', 'b'].forEach(k => { const f = field(v, k); if (f && f.round === rounds[k]) my[k] = f.opts.filter(x => typeof x === 'string'); }); }
      renderAll();
    }, () => ps.forEach(p => { p.q('pmsg').textContent = 'Sem conexão: os resultados voltam quando a internet voltar.'; }));
  } };
})();

/* ================= início ================= */
const m0 = location.hash.match(/^#slide-(\d+)$/);
go(m0 ? +m0[1] - 1 : 0, { remote: true, boot: true });
fit();
}
