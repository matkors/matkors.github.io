// DevBag UI. Vanilla JS. Data from the DevBag API (Cloudflare Worker).
(() => {
  const API = 'https://fee-receipts-api.dialbridge-booking-api.workers.dev';
  const $ = s => document.querySelector(s);
  const form = $('#form'), input = $('#ca'), go = $('#go'), err = $('#err'), out = $('#result');
  const B58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let chart = null, share = null;
  const LIM = matchMedia('(max-width: 640px)').matches ? 6 : 12;

  // ---------- helpers ----------
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const short = a => a ? `${a.slice(0, 4)}…${a.slice(-4)}` : '';
  const solFmt = (n, d) => {
    n = Number(n || 0);
    if (n > 0 && n < 0.0001 && d === undefined) return '<0.0001';
    const p = d ?? (n >= 100 ? 2 : n >= 1 ? 3 : 4);
    return n.toLocaleString('en-US', { minimumFractionDigits: p, maximumFractionDigits: p });
  };
  const usd = n => {
    n = Number(n || 0);
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(n >= 1e10 ? 1 : 2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(n >= 1e7 ? 1 : 2) + 'M';
    if (n >= 1e4) return '$' + (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'K';
    return '$' + Math.round(n).toLocaleString('en-US');
  };
  const dayY = t => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  const dayS = t => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const ago = t => { const m = Math.max(1, Math.round((Date.now() - t) / 60000)); return m < 60 ? `${m}m` : m < 1440 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`; };
  const safeUrl = u => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.href : null; } catch { return null; } };
  const solscan = a => `https://solscan.io/account/${a}`;
  const imgUrl = mint => `https://images.pump.fun/coin-image/${mint}?variant=86x86`;
  const img = (mint, cls = '') => `<img class="${cls}" src="${imgUrl(esc(mint))}" alt="" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'ph'}))">`;
  const linkFor = ca => `${location.pathname}?ca=${ca}`;
  const toast = msg => { const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; t.setAttribute('role', 'status'); document.body.appendChild(t); setTimeout(() => t.remove(), 1800); };

  async function getJSON(path) {
    for (let i = 0; i < 3; i++) {
      const r = await fetch(API + path);
      const j = await r.json().catch(() => ({ error: 'Bad response from the server.' }));
      if (r.status === 503 && i < 2) { await new Promise(s => setTimeout(s, 1200 * (i + 1) + Math.random() * 600)); continue; }
      return { ok: r.ok, data: j };
    }
  }

  // ---------- share image (PNG card for X) ----------
  async function shareCard(s) {
    await document.fonts.ready;
    const W = 1200, H = 675, c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d');
    g.fillStyle = '#0f111a'; g.fillRect(0, 0, W, H);
    const rg = g.createRadialGradient(W * 0.5, -80, 0, W * 0.5, -80, 700); rg.addColorStop(0, 'rgba(64,230,160,0.30)'); rg.addColorStop(1, 'rgba(64,230,160,0)');
    g.fillStyle = rg; g.fillRect(0, 0, W, H);
    const vg = g.createRadialGradient(150, 120, 0, 150, 120, 420); vg.addColorStop(0, 'rgba(130,80,255,0.25)'); vg.addColorStop(1, 'rgba(130,80,255,0)');
    g.fillStyle = vg; g.fillRect(0, 0, W, H);
    const pic = s.image ? await new Promise(res => { const im = new Image(); im.crossOrigin = 'anonymous'; im.onload = () => res(im); im.onerror = () => res(null); im.src = s.image.replace('86x86', '256x256'); }) : null;
    let x = 80;
    if (pic) { g.save(); g.beginPath(); g.arc(80 + 44, 120, 44, 0, Math.PI * 2); g.clip(); g.drawImage(pic, 80, 76, 88, 88); g.restore(); x = 196; }
    g.fillStyle = '#f4f5fa'; g.font = '700 44px Sora'; g.textBaseline = 'middle'; g.fillText(s.title, x, 108);
    g.fillStyle = '#9aa0b4'; g.font = '500 24px "JetBrains Mono"'; g.fillText(s.sub, x, 150);
    g.fillStyle = '#9aa0b4'; g.font = '500 30px Sora'; g.fillText(s.label, 80, 290);
    g.fillStyle = s.color || '#5ef0b0'; g.font = '600 128px "JetBrains Mono"'; g.fillText(s.value, 74, 390);
    g.fillStyle = '#c9cddb'; g.font = '500 34px "JetBrains Mono"'; g.fillText(s.usd || '', 80, 482);
    g.fillStyle = 'rgba(255,255,255,0.08)'; g.fillRect(80, 560, W - 160, 1);
    g.fillStyle = '#5ef0b0'; g.font = '700 26px Sora'; g.fillText('DevBag', 80, 610);
    g.fillStyle = '#9aa0b4'; g.font = '500 22px "JetBrains Mono"'; g.textAlign = 'right'; g.fillText('matviykorsunskiy.me/devbag', W - 80, 610);
    return new Promise(res => c.toBlob(res, 'image/png'));
  }
  async function saveImage() {
    if (!share) return;
    const blob = await shareCard(share);
    try {
      if (navigator.clipboard && window.ClipboardItem && matchMedia('(pointer: fine)').matches) { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); toast('Image copied. Paste it into your post.'); }
    } catch { /* download below */ }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `devbag-${(share.file || 'coin').replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.png`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  // ---------- events ----------
  document.addEventListener('click', e => {
    const c = e.target.closest('[data-copy]');
    if (c) { navigator.clipboard.writeText(c.dataset.copy).then(() => toast('Copied')); return; }
    const ex = e.target.closest('[data-ca]');
    if (ex && !e.metaKey && !e.ctrlKey) { e.preventDefault(); input.value = ex.dataset.ca; run(ex.dataset.ca); return; }
    if (e.target.closest('[data-share]')) navigator.clipboard.writeText(location.href).then(() => toast('Link copied'));
    if (e.target.closest('[data-save]')) saveImage();
    const more = e.target.closest('[data-more]');
    if (more) { document.querySelectorAll('.tiles [hidden]').forEach(r => r.hidden = false); more.remove(); }
    const sc = e.target.closest('[data-scroll]');
    if (sc) { e.preventDefault(); if (document.body.classList.contains('has-result')) goHome(false, true); glide(document.querySelector(sc.getAttribute('href'))); }
    if (e.target.closest('[data-focus]')) { e.preventDefault(); if (document.body.classList.contains('has-result')) goHome(false, true); glide(0, () => input.focus({ preventScroll: true })); }
    if (e.target.closest('.brand')) { e.preventDefault(); goHome(); }
  });
  // In-page moves always glide (Matt: buttons must scroll, never jump), even when the OS asks for reduced motion.
  function glide(target, done) {
    const to = typeof target === 'number' ? target : target ? target.getBoundingClientRect().top + scrollY - 20 : null;
    if (to == null) return;
    const from = scrollY, dist = to - from, t0 = performance.now(), dur = Math.min(900, 450 + Math.abs(dist) * 0.15);
    if (Math.abs(dist) < 2) { done && done(); return; }
    const step = t => { const k = Math.min(1, (t - t0) / dur); scrollTo(0, from + dist * (1 - Math.pow(1 - k, 4))); if (k < 1) requestAnimationFrame(step); else done && done(); };
    requestAnimationFrame(step);
  }
  form.addEventListener('submit', e => { e.preventDefault(); run(input.value); });
  input.addEventListener('paste', () => setTimeout(() => { if (B58.test(parse(input.value))) run(input.value); }, 0));
  addEventListener('popstate', () => { const ca = new URLSearchParams(location.search).get('ca'); if (ca) { input.value = ca; run(ca, true); } else goHome(true); });
  const setError = msg => { err.textContent = msg || ''; err.hidden = !msg; };
  const parse = raw => (raw || '').trim().replace(/^https?:\/\/\S*?\/(coin\/|token\/|account\/|address\/)?/i, '').split(/[?#\s/]/)[0];

  function goHome(fromHistory, keepScroll) {
    document.body.classList.remove('has-result'); out.hidden = true; out.innerHTML = ''; setError(''); input.value = '';
    if (chart) { chart.remove(); chart = null; }
    if (!fromHistory) history.pushState(null, '', location.pathname);
    document.title = "DevBag: check the dev's bag";
    const v = $('#demo');
    if (!keepScroll) scrollTo(0, 0);
  }

  // ---------- recent checks ----------
  const RK = 'fr_recent';
  const getRecent = () => { try { return JSON.parse(localStorage.getItem(RK)) || []; } catch { return []; } };
  function addRecent(ca, name) { try { localStorage.setItem(RK, JSON.stringify([{ ca, name }, ...getRecent().filter(x => x.ca !== ca)].slice(0, 5))); } catch {} showRecent(); }
  function showRecent() {
    const el = $('#recent'), list = getRecent();
    el.hidden = !list.length;
    el.innerHTML = list.length ? `<span>Recent</span>${list.map(x => `<button type="button" data-ca="${esc(x.ca)}">${esc(x.name || short(x.ca))}</button>`).join('')}` : '';
  }

  // ---------- lookup ----------
  async function run(raw, fromHistory) {
    const ca = parse(raw);
    setError('');
    if (!B58.test(ca)) { setError("That doesn't look like a Solana address. Paste the coin's CA (it usually ends in \"pump\") or a dev wallet."); input.focus(); return; }
    input.value = ca;
    if (!fromHistory) history.pushState(null, '', linkFor(ca));
    document.body.classList.add('has-result');
    const v = $('#demo'); if (v) v.pause();
    go.disabled = true; go.textContent = 'Checking…';
    skeleton(); scrollTo({ top: 0 });
    try {
      const { ok, data } = await getJSON(`/api/lookup?ca=${encodeURIComponent(ca)}`);
      if (!ok || data.error) { out.hidden = true; out.innerHTML = ''; setError(data.error || 'Something went wrong. Try again.'); return; }
      if (data.kind === 'wallet') renderWallet(data); else renderCoin(data);
      addRecent(ca, data.kind === 'wallet' ? 'Wallet ' + short(ca) : data.name);
    } catch {
      out.hidden = true; setError("Couldn't reach the server. Check your connection and try again.");
    } finally { go.disabled = false; go.textContent = 'Check dev'; }
  }

  function skeleton() {
    out.hidden = false;
    out.innerHTML = `<div class="dash">
      <div class="card c-head"><div class="skel" style="width:60px;height:60px;border-radius:50%"></div><div style="flex:1"><div class="skel" style="height:22px;width:30%;margin-bottom:10px"></div><div class="skel" style="height:14px;width:45%"></div></div></div>
      <div class="card c-earn"><div class="skel" style="height:14px;width:30%;margin-bottom:14px"></div><div class="skel" style="height:56px;width:60%;margin-bottom:20px"></div><div class="skel" style="height:120px"></div></div>
      <div class="card c-flags"><div class="skel" style="height:14px;width:40%;margin-bottom:16px"></div><div class="skel" style="height:40px;margin-bottom:8px"></div><div class="skel" style="height:40px;margin-bottom:8px"></div><div class="skel" style="height:40px"></div></div>
      <div class="card c-chart"><div class="skel" style="height:300px"></div></div></div>`;
  }

  // Daily fee bars (last 30 days with fees, padded so a one-day coin still looks like a chart)
  function barsHTML(daily) {
    if (!daily || !daily.length) return '';
    const ds = daily.slice().sort((a, b) => a.day.localeCompare(b.day)).slice(-30);
    const tot = ds.reduce((a, d) => a + d.sol, 0) || 1, max = Math.max(...ds.map(d => d.sol));
    if (ds.length <= 8) {
      // tiny days (under 1% of the total) fold into one row so the real story stays readable
      const big = ds.filter(d => d.sol / tot >= 0.01), small = ds.filter(d => d.sol / tot < 0.01), sSum = small.reduce((a, d) => a + d.sol, 0);
      const row = (label, v) => `<div class="day"><span>${label}</span><i><b style="width:${Math.max(2, v / max * 100)}%"></b></i><em>${solFmt(v)} SOL · ${v / tot < 0.01 ? '<1' : Math.round(v / tot * 100)}%</em></div>`;
      return `<div class="days" role="img" aria-label="Fees per day">${big.map(d => row(dayS(d.day + 'T00:00:00Z'), d.sol)).join('')}${small.length ? row(`${small.length} other day${small.length > 1 ? 's' : ''}`, sSum) : ''}</div>`;
    }
    const bars = ds.map((d, i) => `<div class="b" style="--h:${Math.max(3, (d.sol / max) * 100)}%;--i:${i}" data-tip="${dayS(d.day + 'T00:00:00Z')}: ${solFmt(d.sol)} SOL"></div>`).join('');
    return `<div class="bars" role="img" aria-label="Fees earned per day">${bars}</div><div class="bars-x"><span>${dayS(ds[0].day + 'T00:00:00Z')}</span><span>Fees per day</span><span>${dayS(ds[ds.length - 1].day + 'T00:00:00Z')}</span></div>`;
  }

  const sev = { devbuy: 'red', bundle: 'red', bundlers: 'red', serial: 'amber', devbag: 'amber', top10: 'amber', split: 'sky', mode: 'sky', shared: 'amber' };

  const track = sl => sl ? `<div class="track"><h3>Launch wallet's track record</h3>
      <div class="tr-r"><span>Coins launched</span><b>${sl.countIsMinimum ? '' : ''}${sl.launched.toLocaleString('en-US')}${sl.countIsMinimum ? '+' : ''}</b></div>
      <div class="tr-r"><span>Graduated</span><b>${sl.graduated} of the last ${sl.sampled}</b></div>
      <div class="tr-r"><span>Never passed $10k</span><b>${sl.underTenK} of ${sl.sampled}</b></div>
      <div class="tr-r"><span>Best peak</span><b>${usd(sl.bestAthUsd)}</b></div></div>` : '';
  function renderCoin(d) {
    const e = d.earnings || {};
    const rcp = e.note === 'no-fee' ? 'none' : d.recipient;
    const split = d.feeReceiver && d.launcher && d.feeReceiver !== d.launcher && rcp === 'dev';
    const s = d.socials || {};
    const links = [
      s.x && safeUrl(s.x) && `<a class="btn" href="${esc(safeUrl(s.x))}" target="_blank" rel="noopener">X</a>`,
      s.telegram && safeUrl(s.telegram) && `<a class="btn" href="${esc(safeUrl(s.telegram))}" target="_blank" rel="noopener">Telegram</a>`,
      s.website && safeUrl(s.website) && `<a class="btn" href="${esc(safeUrl(s.website))}" target="_blank" rel="noopener">Website</a>`,
      `<a class="btn" href="https://pump.fun/coin/${esc(d.mint)}" target="_blank" rel="noopener">pump.fun</a>`,
      `<a class="btn" href="https://dexscreener.com/solana/${esc(d.mint)}" target="_blank" rel="noopener">Dexscreener</a>`,
      `<a class="btn" href="https://x.com/search?q=${esc(d.mint)}&f=live" target="_blank" rel="noopener" title="See who is posting this coin on X">Search on X</a>`,
      `<button type="button" class="btn" data-copy="${esc(d.mint)}">Copy CA</button>`,
    ].filter(Boolean).join('');
    const tags = [d.launchedAt ? `<span class="tag">Launched ${dayY(d.launchedAt)}</span>` : '', `<span class="tag ${d.graduated ? 'mint' : ''}">${d.graduated ? 'Graduated' : 'On the bonding curve'}</span>`].join('');

    // KPI
    let label, value, usdLine = '', say = [], cls = '';
    if (rcp === 'none') { label = 'Earned by the dev from this coin'; value = '0 SOL'; cls = 'dim'; say.push('It launched before pump.fun paid creators a fee on trades.'); }
    else if (rcp === 'holders') { label = 'Paid to holders, not the dev'; value = `${solFmt(e.thisCoinSol, 2)} SOL`; usdLine = usd(e.thisCoinUsd); cls = 'sky'; say.push('This coin pays its trading fees to holders. The dev gets none of them.'); }
    else if (rcp === 'traders') { label = 'Given back to traders as cashback'; value = `${solFmt(e.thisCoinSol, 2)} SOL`; usdLine = usd(e.thisCoinUsd); cls = 'sky'; say.push('This coin returns its trading fees to traders. The dev gets none of them.'); }
    else if (rcp === 'shared-unknown') { label = 'Earned by the dev from this coin'; value = 'Split'; cls = 'dim'; say.push(`The fees go to a fee-sharing setup paying ${d.shareholders.length} wallet${d.shareholders.length > 1 ? 's' : ''}. pump.fun doesn't publish that split per coin yet, so we won't guess.`); }
    else {
      label = rcp === 'shared' ? `Earned by the dev's ${d.shares.length} fee wallets from this coin` : 'Earned by the dev from this coin';
      value = `${solFmt(e.thisCoinSol, 2)} SOL`; usdLine = usd(e.thisCoinUsd);
      if (split) say.push('The fees go to a <strong>different wallet</strong> than the one that launched it.');
      if (e.allCoinsSol > e.thisCoinSol * 1.05) say.push(`That fee wallet has made <strong>${solFmt(e.allCoinsSol, 0)} SOL</strong> across all its coins.`);
      if (!say.length) say.push(`From ${(e.daily || []).length} day${(e.daily || []).length === 1 ? '' : 's'} of trading fees.`);
    }
    if (e.otherToken && rcp !== 'none') say.push('These fees were paid out in another token, shown at their value in SOL today.');
    share = { title: d.name, sub: `$${d.symbol} · ${short(d.mint)}`, image: imgUrl(d.mint), label, value, usd: usdLine ? `≈ ${usdLine}` : '', color: cls === 'sky' ? '#8cc8ff' : cls === 'dim' ? '#f4f5fa' : '#5ef0b0', file: d.symbol };
    const xText = rcp === 'dev' || rcp === 'shared' ? `The dev of $${d.symbol} made ${solFmt(e.thisCoinSol, 2)} SOL (${usd(e.thisCoinUsd)}) in creator fees from this coin.` : rcp === 'holders' ? `$${d.symbol} pays its fees to holders, not the dev.` : `What did the dev of $${d.symbol} make?`;
    const xUrl = `https://x.com/intent/post?text=${encodeURIComponent(xText)}&url=${encodeURIComponent(location.origin + linkFor(d.mint))}`;

    // Flags
    const ws = d.warnings || [];
    const flags = ws.length ? `<ul class="flags">${ws.map(w => `<li class="flag ${sev[w.id] || 'amber'}">${esc(w.text)}</li>`).join('')}</ul>` : `<div class="clean">No red flags found in the launch or holders.</div>`;
    const h = d.holders || {};
    const mc = d.market.mcapUsd || 0, ath = Math.max(d.market.athMcapUsd || 0, mc), off = ath > 0 ? Math.round((1 - mc / ath) * 100) : 0;
    const pk = ath > 0 ? `<div class="stat peakbar"><div class="pb-top"><span>Market cap</span><b>${usd(mc)}</b></div><div class="pb-track" role="img" aria-label="Market cap is ${off}% below its peak"><i style="width:${Math.max(1.5, mc / ath * 100).toFixed(1)}%"></i></div><div class="pb-foot"><span>${off <= 2 ? 'At its peak right now' : `${off}% below its peak`}</span><span>Peak ${usd(ath)}</span></div></div>` : `<div class="stat"><b>${usd(mc)}</b><span>Market cap</span></div>`;
    const stats = `<div class="stats">${pk}<div class="stat"><b>${h.total ? h.total.toLocaleString('en-US') : '?'}</b><span>Holders</span></div></div>`;

    // Money flow
    const sl = d.scorecard?.launcher, sr = d.scorecard?.feeReceiver;
    const cashIn = (d.cashOuts || []).filter(c => d.launchedAt && c.t >= Date.parse(d.launchedAt));
    const walletV = a => `<a href="${linkFor(a)}" data-ca="${esc(a)}" title="See everything this wallet launched">${short(a)}</a>`;
    const ICO = { wallet: '<svg viewBox="0 0 24 24"><path d="M4 7h16v12H4zM4 7l2-3h12l2 3M15 13h2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
      fee: '<svg viewBox="0 0 24 24"><path d="M3 7h15a3 3 0 0 1 3 3v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 7l12-3v3M17 13h1" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
      out: '<svg viewBox="0 0 24 24"><path d="M12 4v11M7 10l5 5 5-5M5 20h14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
      people: '<svg viewBox="0 0 24 24"><circle cx="9" cy="9" r="3.2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M3.5 19c.8-3 3-4.5 5.5-4.5s4.7 1.5 5.5 4.5M16 6.5a3 3 0 0 1 0 5.6M18 14.8c1.4.6 2.3 2 2.6 4.2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>' };
    const node = (ico, k, v, em, hot) => `<div class="mf-node${hot ? ' hot' : ''}">${ico}<div><small>${k}</small><b>${v}</b>${em ? `<em>${em}</em>` : ''}</div></div>`;
    const link = (label, hot) => `<div class="mf-link${hot ? ' hot' : ''}"><i></i><span>${label}</span></div>`;
    const ic = k => `<span class="mf-ico">${ICO[k]}</span>`;
    const parts = [];
    if (d.launcher) parts.push(node(ic('wallet'), 'Launch wallet', walletV(d.launcher), sl ? `${sl.countIsMinimum ? 'at least ' : ''}${sl.launched.toLocaleString('en-US')} coin${sl.launched === 1 ? '' : 's'}${d.launch && d.launch.devPct > 0 ? `, bought ${d.launch.devPct.toFixed(1)}% at launch` : ''}` : ''), link('launched'));
    parts.push(node(img(d.mint), 'The coin', esc(d.name), `${usd(d.market.athMcapUsd)} peak`));
    if (rcp === 'holders' || rcp === 'traders') parts.push(link('fees', true), node(ic('people'), rcp === 'holders' ? 'Holder rewards' : 'Cashback to traders', `${solFmt(e.thisCoinSol, 2)} SOL`, 'not the dev', true));
    else if (rcp === 'none') parts.push(link('fees'), node(ic('fee'), 'Creator fee', 'None', 'launched before creator fees'));
    else if (rcp === 'shared-unknown' || rcp === 'shared') { const sh = d.shares || d.shareholders; parts.push(link('fees', true), node(ic('people'), 'Fee sharing', `${sh.length} wallet${sh.length > 1 ? 's' : ''}`, sh.slice(0, 2).map(x => `${short(x.wallet)} ${x.pct}%`).join(' · '), true)); }
    else if (d.feeReceiver) {
      parts.push(link(`${solFmt(e.thisCoinSol, 1)} SOL`, true), node(ic('fee'), split ? 'Separate fee wallet' : 'Fee wallet (the launcher)', walletV(d.feeReceiver), `${solFmt(e.allCoinsSol, 1)} SOL from all its coins`, true));
      if (cashIn.length) parts.push(link('cashed out'), node(ic('out'), 'Cash-outs since launch', `${cashIn.length} time${cashIn.length > 1 ? 's' : ''}`, `${solFmt(cashIn.reduce((a, c) => a + c.sol, 0), 1)} SOL out (all its coins)`));
    }
    const flow = `<div class="card c-flow"><h3>Where the money goes</h3><div class="mflow">${parts.join('')}</div>
      ${d.launch ? `<p class="note">${d.launch.bundledWallets ? `${d.launch.bundledWallets} other wallet${d.launch.bundledWallets > 1 ? 's' : ''} bought ${d.launch.bundledPct.toFixed(1)}% in the launch transaction. ` : ''}<a href="https://solscan.io/tx/${esc(d.launch.tx)}" target="_blank" rel="noopener">See the launch transaction</a></p>` : ''}</div>`;

    // More coins
    const list = (d.devHistory?.launcher?.coins || []).filter(c => c.mint !== d.mint).sort((a, b) => (b.created || 0) - (a.created || 0));
    const coins = list.length ? `<div class="card c-coins"><h3>More from this launch wallet <span class="count">${list.length}</span></h3><div class="tiles">${list.map((c, i) => `<a class="ctile" href="${linkFor(c.mint)}" data-ca="${esc(c.mint)}"${i >= LIM ? ' hidden' : ''}>${img(c.mint)}<span class="g"><span class="nm">${esc(c.name)}</span><span class="meta">peak ${usd(c.athMcapUsd)}<span class="age"> · ${c.created ? ago(c.created) : ''}</span></span></span></a>`).join('')}</div>${list.length > LIM ? `<button type="button" class="btn more" data-more>Show all ${list.length}</button>` : ''}</div>` : '';

    // Layout (rows that always fill the width): header / earnings strip / big chart / flags grid / fees + track record / flow / coins
    const days = rcp === 'dev' ? barsHTML(e.daily) : '';
    const tr = track(sl);
    const pair = (days ? `<div class="card c-days"><h3>Fees per day</h3>${days}</div>` : '') + (tr ? `<div class="card c-track">${tr}</div>` : '');
    const pairCls = days && tr ? 'two' : 'one';
    out.innerHTML = `<div class="dash dash2">
      <div class="card c-head">${img(d.mint, 'ci')}<div><div class="c-title">${esc(d.name)}<span class="sym">$${esc(d.symbol)}</span></div><div class="c-tags">${tags}</div></div><div class="c-links">${links}</div></div>
      <div class="card c-earn2">
        <div class="ce-main"><div class="label">${label}</div><div class="kpi"><b class="${cls}">${value}</b>${usdLine ? `<span>≈ ${usdLine}</span>` : ''}</div><p class="say">${say.join(' ')}</p>
          <div class="actions"><a class="btn primary" target="_blank" rel="noopener" href="${esc(xUrl)}">Post on X</a><button type="button" class="btn" data-save>Share image</button><button type="button" class="btn" data-share>Copy link</button></div></div>
        ${stats}
      </div>
      <div class="card c-chart"><div class="ch-head"><h3>Market cap</h3>${cashIn.length && rcp === 'dev' ? '<div class="legend"><span><i></i>Fee wallet cashed out (can include its other coins)</span></div>' : ''}</div><div id="chart" role="img" aria-label="Market cap chart for ${esc(d.name)}"></div>${d.market.burnedPct ? `<p class="note ch-note">${d.market.burnedPct}% of the supply was burned, so the chart uses today's supply. pump.fun's peak (${usd(d.market.athMcapUsd)}) uses the full 1B supply.</p>` : ''}</div>
      <div class="card c-flags2"><h3>Red flags <span class="count">${ws.length}</span></h3>${ws.length ? `<ul class="flags fgrid">${ws.map(w => `<li class="flag ${sev[w.id] || 'amber'}">${esc(w.text)}</li>`).join('')}</ul>` : '<div class="clean">No red flags found in the launch or holders.</div>'}</div>
      ${pair ? `<div class="pair ${pairCls}">${pair}</div>` : ''}
      ${flow}${coins}</div>`;
    out.hidden = false;
    document.title = `${d.name}: ${rcp === 'dev' ? `dev made ${solFmt(e.thisCoinSol, 2)} SOL` : 'who gets the fees'} · DevBag`;
    drawChart(d, rcp === 'dev' ? cashIn : []);
  }

  function renderWallet(d) {
    const e = d.earnings, sc = d.scorecard, coins = (d.coins && d.coins.coins) || [], top = d.topEarners || [];
    const listed = top.reduce((a, c) => a + c.earnedSol, 0), rest = Math.max(0, e.allCoinsSol - listed);
    const say = [];
    if (sc) say.push(`It launched <strong>${sc.countIsMinimum ? 'at least ' : ''}${sc.launched.toLocaleString('en-US')}</strong> coin${sc.launched === 1 ? '' : 's'}${sc.sampled === sc.launched ? ` in ${sc.spanDays} day${sc.spanDays > 1 ? 's' : ''}` : ''}.`);
    if (rest > e.allCoinsSol * 0.5 && e.allCoinsSol > 1) say.push(`Most of it (<strong>${solFmt(rest, 1)} SOL</strong>) came from coins another wallet launched and pointed the fees here.`);
    if (d.cashOuts.length) say.push(`It cashed out ${d.cashOuts.length}${d.cashOuts.length >= 50 ? '+' : ''} time${d.cashOuts.length > 1 ? 's' : ''}.`);
    share = { title: `Dev wallet ${short(d.wallet)}`, sub: sc ? `${sc.launched} coins launched` : 'pump.fun creator', label: 'Earned in creator fees, all coins', value: `${solFmt(e.allCoinsSol, 2)} SOL`, usd: `≈ ${usd(e.allCoinsUsd)}`, file: d.wallet.slice(0, 6) };
    const xUrl = `https://x.com/intent/post?text=${encodeURIComponent(`This dev wallet made ${solFmt(e.allCoinsSol, 1)} SOL (${usd(e.allCoinsUsd)}) in pump.fun creator fees${sc ? ` across ${sc.launched} coins` : ''}.`)}&url=${encodeURIComponent(location.origin + linkFor(d.wallet))}`;
    const maxE = Math.max(0.0001, ...top.map(c => c.earnedSol), rest);
    const rows = top.slice(0, 6).map(c => [c.name, c.earnedSol, c.mint]).concat(rest >= 0.01 ? [['Coins it didn\'t launch', rest, null]] : []);
    const flags = sc ? [sc.launched >= 10 ? { c: 'amber', t: `Serial launcher: ${sc.launched.toLocaleString('en-US')} coins${sc.sampled === sc.launched ? ` in ${sc.spanDays} days` : ''}.` } : null, sc.underTenK ? { c: 'amber', t: `${sc.underTenK} of the last ${sc.sampled} coins never passed $10k.` } : null, sc.graduated ? { c: 'sky', t: `${sc.graduated} of the last ${sc.sampled} graduated.` } : null].filter(Boolean) : [];
    const list = coins.slice().sort((a, b) => (b.created || 0) - (a.created || 0));
    const earned = Object.fromEntries(top.map(c => [c.mint, c.earnedSol]));
    out.innerHTML = `<div class="dash">
      <div class="card c-head"><span class="ph ci" style="width:60px;height:60px"></span><div><div class="c-title">Dev wallet<span class="sym">${short(d.wallet)}</span></div><div class="c-tags"><span class="tag">pump.fun creator</span>${e.unclaimedUsd > 1 ? `<span class="tag mint">${usd(e.unclaimedUsd)} not cashed out yet</span>` : ''}</div></div>
        <div class="c-links"><button type="button" class="btn" data-copy="${esc(d.wallet)}">Copy address</button><a class="btn" href="${solscan(d.wallet)}" target="_blank" rel="noopener">Solscan</a></div></div>
      <div class="card c-earn"><div class="label">Earned in creator fees, all coins</div><div class="kpi"><b>${solFmt(e.allCoinsSol, 2)} SOL</b><span>≈ ${usd(e.allCoinsUsd)}</span></div><p class="say">${say.join(' ')}</p>
        <div class="flags" style="margin-top:20px">${rows.map(([n, v, m]) => `<div style="display:grid;grid-template-columns:minmax(0,1fr) 120px;gap:12px;align-items:center"><div><div style="font-size:13px;margin-bottom:4px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(n)}</div><div style="height:8px;border-radius:4px;background:oklch(1 0 0 / 0.06)"><div style="height:100%;width:${Math.max(1.5, (v / maxE) * 100)}%;border-radius:4px;background:var(--mint)"></div></div></div><div style="text-align:right;font:500 14px var(--mono)">${solFmt(v)} SOL</div></div>`).join('')}</div>
        <div class="actions"><a class="btn primary" target="_blank" rel="noopener" href="${esc(xUrl)}">Post on X</a><button type="button" class="btn" data-save>Share image</button><button type="button" class="btn" data-share>Copy link</button></div></div>
      <div class="card c-flags"><h3>Track record</h3>${flags.length ? `<ul class="flags">${flags.map(f => `<li class="flag ${f.c}">${esc(f.t)}</li>`).join('')}</ul>` : '<div class="clean">Nothing unusual in its launch history.</div>'}
        ${sc ? `<div class="stats"><div class="stat"><b>${sc.launched.toLocaleString('en-US')}</b><span>Coins</span></div><div class="stat"><b>${sc.graduated}/${sc.sampled}</b><span>Graduated</span></div><div class="stat"><b>${usd(sc.bestAthUsd)}</b><span>Best peak</span></div></div>` : ''}</div>
      ${list.length ? `<div class="card c-coins"><h3>Coins this wallet launched <span class="count">${list.length}</span></h3><div class="tiles">${list.map((c, i) => `<a class="ctile" href="${linkFor(c.mint)}" data-ca="${esc(c.mint)}"${i >= LIM ? ' hidden' : ''}>${img(c.mint)}<span class="g"><span class="nm">${esc(c.name)}</span><span class="meta${earned[c.mint] >= 0.1 ? ' pos' : ''}">${earned[c.mint] ? `${solFmt(earned[c.mint])} SOL earned` : `peak ${usd(c.athMcapUsd)}`}</span></span></a>`).join('')}</div>${list.length > LIM ? `<button type="button" class="btn more" data-more>Show all ${list.length}</button>` : ''}</div>` : ''}
    </div>`;
    out.hidden = false;
    document.title = `Dev wallet ${short(d.wallet)}: made ${solFmt(e.allCoinsSol, 1)} SOL · DevBag`;
  }

  function drawChart(d, cashIn) {
    const el = document.getElementById('chart');
    if (chart) { chart.remove(); chart = null; }
    const bars = (d.chart || []).filter(b => b.c > 0);
    if (!bars.length || !window.LightweightCharts) { el.outerHTML = '<p class="note">No chart data for this coin yet.</p>'; return; }
    chart = LightweightCharts.createChart(el, {
      autoSize: true,
      layout: { background: { color: 'transparent' }, textColor: 'rgb(150,156,176)', fontFamily: 'JetBrains Mono, monospace', attributionLogo: false },
      grid: { vertLines: { visible: false }, horzLines: { color: 'rgba(255,255,255,0.05)' } },
      rightPriceScale: { borderVisible: false, mode: LightweightCharts.PriceScaleMode.Logarithmic },
      timeScale: { borderVisible: false, timeVisible: true },
      crosshair: { vertLine: { labelBackgroundColor: '#262a3a' }, horzLine: { labelBackgroundColor: '#262a3a' } },
      handleScroll: false, handleScale: false,
    });
    const series = chart.addAreaSeries({ lineColor: 'rgb(94, 240, 176)', topColor: 'rgba(94, 240, 176, 0.25)', bottomColor: 'rgba(94, 240, 176, 0)', lineWidth: 2, priceFormat: { type: 'custom', formatter: v => usd(v), minMove: 1 } });
    // Hourly closes, then one last point at "now" with pump.fun's live market cap (the hourly close can be up to an hour old)
    const pts = bars.map(b => ({ time: Math.floor(b.t / 1000), value: b.c * 1e9 }));
    // the real peak is an intraday high: draw that one candle at its high so the line reaches the true top
    let hi = 0; bars.forEach((b, i) => { if ((b.h || 0) > (bars[hi].h || 0)) hi = i; });
    if (bars[hi].h > bars[hi].c) pts[hi].value = bars[hi].h * 1e9;
    const nowS = Math.floor(Date.now() / 1000);
    if (d.market && d.market.mcapUsd > 0 && nowS > pts[pts.length - 1].time + 60) pts.push({ time: nowS, value: d.market.mcapUsd });
    series.setData(pts);
    // Cash-out dots sit ON the line: each snaps to the nearest real point (markers can only sit on existing points)
    const first = bars[0].t, last = Date.now(), seen = new Set();
    const nearest = ms => { const s = ms / 1000; let best = pts[0].time, dist = Infinity; for (const p of pts) { const dd = Math.abs(p.time - s); if (dd < dist) { dist = dd; best = p.time; } } return best; };
    const markers = cashIn.filter(c => c.t >= first && c.t <= last).map(c => ({ time: nearest(c.t), position: 'inBar', color: 'rgb(240, 196, 110)', shape: 'circle', size: 1 }))
      .filter(m => !seen.has(m.time) && seen.add(m.time)).sort((a, b) => a.time - b.time);
    let top = pts[0]; for (const p of pts) if (p.value > top.value) top = p;
    if (pts.length > 8 && top !== pts[pts.length - 1]) markers.push({ time: top.time, position: 'aboveBar', color: 'rgb(200, 205, 222)', shape: 'arrowDown', size: 0.6, text: 'Peak' });
    markers.sort((a, b) => a.time - b.time);
    if (markers.length) series.setMarkers(markers);
    chart.timeScale().fitContent();
  }

  // ---------- trending: top 3 earners as cards, the rest as a slim list ----------
  const toWho = { dev: 'to the dev', holders: 'to holders', shared: 'fee split', traders: 'to traders', other: 'not pump.fun' };
  async function loadTrending() {
    try {
      const { data } = await getJSON('/api/trending');
      const t = (data.coins || []).filter(c => c.recipient !== 'other');
      if (!t.length) { $('#trend-note').textContent = "pump.fun's trending board didn't load. Refresh in a minute."; return; }
      $('#trend-note').textContent = `Live from pump.fun · updated ${new Date(data.asOf).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`;
      const paid = t.filter(c => c.recipient === 'dev' && c.feeSol > 0).sort((a, b) => b.feeSol - a.feeSol)[0];
      if (paid) $('#pill-text').textContent = `Right now: ${paid.name}'s dev has made ${solFmt(paid.feeSol, 0)} SOL`;
      const tk = t.filter(c => c.feeSol > 0 && (c.recipient === 'dev' || c.recipient === 'holders')).map(c => `<a class="tk" href="${linkFor(c.mint)}" data-ca="${esc(c.mint)}">${img(c.mint, 'av')}${esc(c.name)} <span>${c.recipient === 'dev' ? 'dev made' : 'holders got'}</span> <b class="${c.recipient === 'dev' ? '' : 'hold'}">${solFmt(c.feeSol, 0)} SOL</b></a>`).join('');
      if (tk) { $('#tk-track').innerHTML = tk + tk; $('#ticker').hidden = false; }
      livePreview(t);
      const ranked = t.slice().sort((a, b) => b.feeSol - a.feeSol);
      const valOf = c => c.recipient === 'shared' && !c.feeSol ? 'Split' : `${solFmt(c.feeSol, c.feeSol >= 100 ? 0 : 1)} SOL`;
      const cls = c => c.feeSol > 0 ? (c.recipient === 'holders' ? 'hold' : '') : 'dim';
      $('#podium').innerHTML = ranked.slice(0, 3).map((c, i) => `<a class="pcard" href="${linkFor(c.mint)}" data-ca="${esc(c.mint)}" style="--art:url('${imgUrl(esc(c.mint))}')">
          <span class="pc-rank">#${i + 1}</span>
          <div class="pc-top">${img(c.mint)}<div><div class="pc-name">${esc(c.name)}</div><div class="pc-sub">${usd(c.mcapUsd)} mcap<span class="pc-age">${c.created ? ` · ${ago(c.created)} old` : ''}</span></div></div></div>
          <div class="pc-val"><span>${c.recipient === 'dev' ? 'Dev made' : c.recipient === 'holders' ? 'Holders got' : 'Fees'}</span><b class="${cls(c)}">${valOf(c)}</b></div></a>`).join('');
      $('#board').innerHTML = ranked.slice(3).map((c, i) => `<a class="brow" href="${linkFor(c.mint)}" data-ca="${esc(c.mint)}"><span class="rank">${i + 4}</span>
          <span class="cc">${img(c.mint, 'av')}<span class="nm">${esc(c.name)}</span></span>
          <span class="val ${c.feeSol > 0 ? 'c-' + c.recipient : 'c-zero'}">${valOf(c)}<small class="c-${c.recipient}">${toWho[c.recipient] || ''}</small></span></a>`).join('');
      $('#board').hidden = ranked.length <= 3;
    } catch { $('#trend-note').textContent = "Couldn't load the trending board."; }
  }

  // ---------- recount ledger: a real sample of PumpMeme trades (pump.fun trade tape, Dec 1 2026) ----------
  const LEDGER = [["26hZ…tFsf","sell","0.048"],["amWz…sksi","sell","1.598"],["2LqW…zpuH","sell","0.308"],["4zku…GcCk","buy","0.197"],["2eae…HrVA","sell","0.174"],["4FVa…RWA9","sell","0.293"],["5jeT…zv5x","sell","0.888"],["FeQa…4Z3M","buy","0.900"],["QW33…waM9","buy","0.296"],["2DeT…XJLC","buy","1.681"],["3i9b…Z3GL","buy","0.099"],["3H4J…rRtE","buy","0.049"],["3RD4…ELPV","buy","0.151"],["2FBj…VntG","sell","0.126"],["3wEy…FmAK","sell","0.075"],["diLw…7oBs","sell","0.070"],["4DwC…dkNS","buy","0.102"],["45mR…GgLg","buy","0.102"]];
  const lg = $('#lg-track');
  if (lg) { const rows = LEDGER.map(([tx, side, sol]) => `<div class="lg-row"><span>${tx}</span><span class="${side === 'buy' ? 'c-dev' : 'c-shared'}">${side}</span><span>${sol} SOL</span></div>`).join(''); lg.innerHTML = rows + rows; }

  // ---------- live loops: tiles animate only while on screen; numbers count up when they appear ----------
  const countUp = el => { const to = +el.dataset.count, dec = el.dataset.dec ? +el.dataset.dec : (String(el.dataset.count).split('.')[1] || '').length, t0 = performance.now(), dur = 1400;
    const step = t => { const k = Math.min(1, (t - t0) / dur), v = to * (1 - Math.pow(1 - k, 3)); el.textContent = v.toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec }); if (k < 1) requestAnimationFrame(step); }; requestAnimationFrame(step); };
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(es => es.forEach(e => { e.target.classList.toggle('in', e.isIntersecting); if (e.isIntersecting && !e.target.dataset.counted) { e.target.dataset.counted = 1; e.target.querySelectorAll('[data-count]').forEach(countUp); } }), { threshold: 0.25 });
    document.querySelectorAll('.tile, .verify').forEach(el => io.observe(el));
  } else document.querySelectorAll('.tile').forEach(el => el.classList.add('in'));

  fetch(API + '/api/explore?limit=10').then(r => r.json()).then(d => { const n = d && d.stats && d.stats.n; if (n) $('#cap-n').textContent = n.toLocaleString('en-US'); }).catch(() => {});
  addEventListener('scroll', () => $('#nav').classList.toggle('scrolled', scrollY > 8), { passive: true });

  // ---------- hero live preview: a real result card for today's top-earning trending devs, cycling ----------
  let lpTimer = null, lpStarted = false;
  async function livePreview(trend) {
    if (lpStarted) return; lpStarted = true;
    const picks = trend.filter(c => c.recipient === 'dev' && c.feeSol > 1).sort((a, b) => b.feeSol - a.feeSol).slice(0, 3);
    if (!picks.length) { $('#stage').hidden = true; return; }
    const data = [];
    for (const c of picks) { try { const { data: d } = await getJSON(`/api/lookup?ca=${c.mint}`); if (d && d.kind === 'coin' && !d.error) data.push(d); } catch {} if (data.length === 1) showLp(data[0], 0, picks.length); }
    if (data.length > 1) { let i = 0; lpTimer = setInterval(() => { if (document.hidden || document.body.classList.contains('has-result')) return; i = (i + 1) % data.length; showLp(data[i], i, data.length); }, 7000); }
  }
  function sparkSVG(d) {
    const bars = (d.chart || []).filter(b => b.c > 0); if (bars.length < 2) return '';
    const W = 600, H = 200, P = 8, lv = v => Math.log10(Math.max(v, 1)), vs = bars.map(b => lv(b.c * 1e9));
    const mn = Math.min(...vs), mx = Math.max(...vs) + 0.05, n = bars.length - 1;
    const xy = (i, v) => [P + i / n * (W - 2 * P), P + (1 - (v - mn) / ((mx - mn) || 1)) * (H - 2 * P)];
    const pts = vs.map((v, i) => xy(i, v));
    let path = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
    for (let i = 1; i < pts.length; i++) { const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], cx = (x0 + x1) / 2; path += ` C${cx.toFixed(1)} ${y0.toFixed(1)} ${cx.toFixed(1)} ${y1.toFixed(1)} ${x1.toFixed(1)} ${y1.toFixed(1)}`; }
    const L = d.launchedAt ? Date.parse(d.launchedAt) : 0, t0 = bars[0].t, t1 = bars[n].t;
    const dots = (d.cashOuts || []).filter(c => c.t >= Math.max(L, t0) && c.t <= t1 && c.sol >= 0.5).slice(0, 6).map(c => { let k = 0; while (k < n && bars[k + 1].t <= c.t) k++; return pts[k]; });
    return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="lpa" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#5ef0b0" stop-opacity=".28"/><stop offset="1" stop-color="#5ef0b0" stop-opacity="0"/></linearGradient></defs>
      <path d="${path} L${W - P} ${H} L${P} ${H} Z" fill="url(#lpa)"/><path class="lp-line" d="${path}" fill="none" stroke="#5ef0b0" stroke-width="2.5" vector-effect="non-scaling-stroke" pathLength="1"/>
      ${dots.map(p => `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="5" fill="#f2c46b" stroke="#0d0f17" stroke-width="2" vector-effect="non-scaling-stroke"/>`).join('')}</svg>`;
  }
  const sevL = { devbuy: 'red', bundle: 'red', bundlers: 'red', serial: 'amber', devbag: 'amber', top10: 'amber', split: 'sky', mode: 'sky', shared: 'amber' };
  function showLp(d, i, n) {
    const e = d.earnings || {}, ws = (d.warnings || []).slice(0, 2);
    const html = `<div class="lp-in">
      <div class="lp-head">${img(d.mint, 'lp-img')}<div class="lp-t"><b>${esc(d.name)}</b><span>$${esc(d.symbol)} · ${usd(d.market.mcapUsd)} mcap</span></div><span class="lp-live"><i></i>Trending #${i + 1} right now</span></div>
      <div class="lp-body">
        <div class="lp-left">
          <div class="lp-kpi"><span>Earned by the dev from this coin</span><b>${solFmt(e.thisCoinSol, 2)} <small>SOL</small></b><em>≈ ${usd(e.thisCoinUsd)}</em></div>
          <ul class="lp-flags">${ws.length ? ws.map(w => `<li class="flag ${sevL[w.id] || 'amber'}">${esc(w.text)}</li>`).join('') : '<li class="clean">No red flags in the launch or holders.</li>'}</ul>
        </div>
        <div class="lp-chart"><div class="lp-ch-h"><span>Market cap</span><b>${usd(d.market.mcapUsd)}</b></div>${sparkSVG(d)}<div class="lp-legend"><i></i>dev cashed out</div></div>
      </div>
      <div class="lp-foot"><span>${Array.from({ length: n }, (_, k) => `<i class="${k === i ? 'on' : ''}"></i>`).join('')}</span><a href="${linkFor(d.mint)}" data-ca="${esc(d.mint)}">Open the full check →</a></div>
    </div>`;
    const lp = $('#lp'), old = lp.firstElementChild;
    if (old && old.classList.contains('lp-in')) { old.classList.add('out'); setTimeout(() => { lp.innerHTML = html; }, 280); } else lp.innerHTML = html;
  }
  // film: plays muted only while on screen (saves data), "Sound on" restarts it with sound
  const film = $('#demo');
  if (film && 'IntersectionObserver' in window) new IntersectionObserver(es => es.forEach(en => { if (en.isIntersecting) { if (!film.src) film.load(); film.play().catch(() => {}); } else film.pause(); }), { threshold: 0.35 }).observe(film);

  // ---------- boot ----------
  showRecent();
  loadTrending();
  setInterval(() => { if (!document.hidden && !document.body.classList.contains('has-result')) loadTrending(); }, 120000);
  const v = $('#demo');
  // The demo always plays (muted). Matt's PC has reduced motion on, and gating autoplay on it left the hero blank.
  if (v) v.muted = true;
  // sound: the film autoplays muted; one tap restarts it from the top with voice and music
  const snd = $('#snd');
  if (snd && v) snd.addEventListener('click', () => {
    const on = v.muted;
    v.muted = !on; snd.setAttribute('aria-pressed', String(on)); snd.querySelector('span').textContent = on ? 'Sound off' : 'Sound on';
    snd.setAttribute('aria-label', on ? 'Mute' : 'Play with sound');
    if (on) { v.currentTime = 0; v.play().catch(() => {}); }
  });
  const initial = new URLSearchParams(location.search).get('ca');
  if (initial) { input.value = initial; run(initial, true); }
})();
