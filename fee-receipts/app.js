// Fee Receipts v3 UI. Vanilla JS. Data from the Fee Receipts API (Cloudflare Worker).
(() => {
  const API = 'https://fee-receipts-api.dialbridge-booking-api.workers.dev';
  const $ = s => document.querySelector(s);
  const form = $('#form'), input = $('#ca'), go = $('#go'), err = $('#err'), out = $('#result');
  const B58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let chart = null, share = null;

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
    g.fillStyle = '#5ef0b0'; g.font = '700 26px Sora'; g.fillText('Fee Receipts', 80, 610);
    g.fillStyle = '#9aa0b4'; g.font = '500 22px "JetBrains Mono"'; g.textAlign = 'right'; g.fillText('matviykorsunskiy.me/fee-receipts', W - 80, 610);
    return new Promise(res => c.toBlob(res, 'image/png'));
  }
  async function saveImage() {
    if (!share) return;
    const blob = await shareCard(share);
    try {
      if (navigator.clipboard && window.ClipboardItem && matchMedia('(pointer: fine)').matches) { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); toast('Image copied. Paste it into your post.'); }
    } catch { /* download below */ }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `fee-receipts-${(share.file || 'coin').replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.png`; a.click();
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
    if (sc) { e.preventDefault(); if (document.body.classList.contains('has-result')) goHome(); glide(document.querySelector(sc.getAttribute('href'))); }
    if (e.target.closest('[data-focus]')) { e.preventDefault(); if (document.body.classList.contains('has-result')) goHome(); scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' }); input.focus({ preventScroll: true }); }
    if (e.target.closest('.brand')) { e.preventDefault(); goHome(); }
  });
  function glide(el) {
    if (!el) return;
    const to = el.getBoundingClientRect().top + scrollY - 20, from = scrollY, t0 = performance.now(), dur = reduce ? 0 : 750;
    const step = t => { const k = dur ? Math.min(1, (t - t0) / dur) : 1; scrollTo(0, from + (to - from) * (1 - Math.pow(1 - k, 4))); if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }
  form.addEventListener('submit', e => { e.preventDefault(); run(input.value); });
  input.addEventListener('paste', () => setTimeout(() => { if (B58.test(parse(input.value))) run(input.value); }, 0));
  addEventListener('popstate', () => { const ca = new URLSearchParams(location.search).get('ca'); if (ca) { input.value = ca; run(ca, true); } else goHome(true); });
  const setError = msg => { err.textContent = msg || ''; err.hidden = !msg; };
  const parse = raw => (raw || '').trim().replace(/^https?:\/\/\S*?\/(coin\/|token\/|account\/|address\/)?/i, '').split(/[?#\s/]/)[0];

  function goHome(fromHistory) {
    document.body.classList.remove('has-result'); out.hidden = true; out.innerHTML = ''; setError(''); input.value = '';
    if (chart) { chart.remove(); chart = null; }
    if (!fromHistory) history.pushState(null, '', location.pathname);
    document.title = 'Fee Receipts: see what the dev made';
    const v = $('#demo'); if (v && !reduce) v.play().catch(() => {});
    scrollTo(0, 0);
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
    const max = Math.max(...ds.map(d => d.sol));
    const bars = ds.map((d, i) => `<div class="b" style="--h:${Math.max(3, (d.sol / max) * 100)}%;--i:${i}" data-tip="${dayS(d.day + 'T00:00:00Z')}: ${solFmt(d.sol)} SOL"></div>`).join('');
    return `<div class="bars" role="img" aria-label="Fees earned per day">${bars}</div><div class="bars-x"><span>${dayS(ds[0].day + 'T00:00:00Z')}</span><span>Fees per day</span><span>${dayS(ds[ds.length - 1].day + 'T00:00:00Z')}</span></div>`;
  }

  const sev = { devbuy: 'red', bundle: 'red', bundlers: 'red', serial: 'amber', devbag: 'amber', top10: 'amber', split: 'sky', mode: 'sky', shared: 'amber' };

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
    share = { title: d.name, sub: `$${d.symbol} · ${short(d.mint)}`, image: imgUrl(d.mint), label, value, usd: usdLine ? `≈ ${usdLine}` : '', color: cls === 'sky' ? '#8cc8ff' : cls === 'dim' ? '#f4f5fa' : '#5ef0b0', file: d.symbol };
    const xText = rcp === 'dev' || rcp === 'shared' ? `The dev of $${d.symbol} made ${solFmt(e.thisCoinSol, 2)} SOL (${usd(e.thisCoinUsd)}) in creator fees from this coin.` : rcp === 'holders' ? `$${d.symbol} pays its fees to holders, not the dev.` : `What did the dev of $${d.symbol} make?`;
    const xUrl = `https://x.com/intent/post?text=${encodeURIComponent(xText)}&url=${encodeURIComponent(location.origin + linkFor(d.mint))}`;

    // Flags
    const ws = d.warnings || [];
    const flags = ws.length ? `<ul class="flags">${ws.map(w => `<li class="flag ${sev[w.id] || 'amber'}">${esc(w.text)}</li>`).join('')}</ul>` : `<div class="clean">No red flags found in the launch or holders.</div>`;
    const h = d.holders || {};
    const stats = `<div class="stats"><div class="stat"><b>${usd(d.market.mcapUsd)}</b><span>Market cap</span></div><div class="stat"><b>${usd(d.market.athMcapUsd)}</b><span>Peak</span></div><div class="stat"><b>${h.total ? h.total.toLocaleString('en-US') : '?'}</b><span>Holders</span></div></div>`;

    // Money flow
    const sl = d.scorecard?.launcher, sr = d.scorecard?.feeReceiver;
    const cashIn = (d.cashOuts || []).filter(c => d.launchedAt && c.t >= Date.parse(d.launchedAt));
    const walletV = a => `<a href="${linkFor(a)}" data-ca="${esc(a)}" title="See everything this wallet launched">${short(a)}</a><button type="button" class="copy" data-copy="${esc(a)}">Copy</button>`;
    const launcherNode = d.launcher ? `<div class="fnode"><div class="k">Launch wallet</div><div class="v">${walletV(d.launcher)}</div><div class="d">${sl ? `Launched <strong>${sl.countIsMinimum ? 'at least ' : ''}${sl.launched.toLocaleString('en-US')}</strong> coin${sl.launched === 1 ? '' : 's'}` : ''}${d.launch && d.launch.devPct > 0 ? `. Bought <strong>${d.launch.devPct.toFixed(1)}%</strong> at launch` : ''}</div></div>` : '';
    const coinNode = `<div class="fnode"><div class="k">This coin</div><div class="v">${img(d.mint)}${esc(d.name)}</div><div class="d">${usd(d.market.athMcapUsd)} peak</div></div>`;
    let tail = '';
    if (rcp === 'holders' || rcp === 'traders') tail = `<div class="farrow"><span>fees</span></div><div class="fnode mint"><div class="k">${rcp === 'holders' ? 'Holder rewards pool' : 'Cashback to traders'}</div><div class="v">${solFmt(e.thisCoinSol, 2)} SOL</div><div class="d">Not the dev</div></div>`;
    else if (rcp === 'none') tail = `<div class="farrow"><span>fees</span></div><div class="fnode"><div class="k">Creator fee</div><div class="v">None</div><div class="d">Launched before creator fees</div></div>`;
    else if (rcp === 'shared-unknown' || rcp === 'shared') tail = `<div class="farrow"><span>fees</span></div><div class="fnode mint"><div class="k">Fee sharing</div><div class="v">${(d.shares || d.shareholders).length} wallet${(d.shares || d.shareholders).length > 1 ? 's' : ''}</div><div class="d">${(d.shares || d.shareholders).slice(0, 3).map(x => `${short(x.wallet)} ${x.pct}%`).join(' · ')}</div></div>`;
    else if (d.feeReceiver) tail = `<div class="farrow"><span>${solFmt(e.thisCoinSol, 1)} SOL</span></div><div class="fnode mint"><div class="k">${split ? 'Fee wallet (different from launcher)' : 'Fee wallet (same as launcher)'}</div><div class="v">${walletV(d.feeReceiver)}</div><div class="d"><strong>${solFmt(e.allCoinsSol, 1)} SOL</strong> from all its coins${split && sr ? `, launched ${sr.launched} itself` : ''}</div></div>`
      + (cashIn.length ? `<div class="farrow"><span>cashed out</span></div><div class="fnode"><div class="k">Cash-outs since launch</div><div class="v">${cashIn.length}×</div><div class="d">${solFmt(cashIn.reduce((a, c) => a + c.sol, 0), 1)} SOL withdrawn (all its coins)</div></div>` : '');
    const flow = `<div class="card c-flow"><h3>Where the money goes</h3><div class="flow">${launcherNode}${launcherNode ? '<div class="farrow"><span>launched</span></div>' : ''}${coinNode}${tail}</div>
      ${d.launch ? `<p class="note">${d.launch.bundledWallets ? `${d.launch.bundledWallets} other wallet${d.launch.bundledWallets > 1 ? 's' : ''} bought ${d.launch.bundledPct.toFixed(1)}% in the launch transaction. ` : ''}<a href="https://solscan.io/tx/${esc(d.launch.tx)}" target="_blank" rel="noopener">See the launch transaction</a></p>` : ''}</div>`;

    // More coins
    const list = (d.devHistory?.launcher?.coins || []).filter(c => c.mint !== d.mint).sort((a, b) => (b.created || 0) - (a.created || 0));
    const coins = list.length ? `<div class="card c-coins"><h3>More from this launch wallet <span class="count">${list.length}</span></h3><div class="tiles">${list.map((c, i) => `<a class="ctile" href="${linkFor(c.mint)}" data-ca="${esc(c.mint)}"${i >= 12 ? ' hidden' : ''}>${img(c.mint)}<span class="g"><span class="nm">${esc(c.name)}</span><span class="meta">peak ${usd(c.athMcapUsd)} · ${c.created ? ago(c.created) : ''}</span></span></a>`).join('')}</div>${list.length > 12 ? `<button type="button" class="btn more" data-more>Show all ${list.length}</button>` : ''}</div>` : '';

    out.innerHTML = `<div class="dash">
      <div class="card c-head">${img(d.mint, 'ci')}<div><div class="c-title">${esc(d.name)}<span class="sym">$${esc(d.symbol)}</span></div><div class="c-tags">${tags}</div></div><div class="c-links">${links}</div></div>
      <div class="card c-earn"><div class="label">${label}</div><div class="kpi"><b class="${cls}">${value}</b>${usdLine ? `<span>≈ ${usdLine}</span>` : ''}</div><p class="say">${say.join(' ')}</p>
        ${rcp === 'dev' ? barsHTML(e.daily) : ''}
        <div class="actions"><a class="btn primary" target="_blank" rel="noopener" href="${esc(xUrl)}">Post on X</a><button type="button" class="btn" data-save>Share image</button><button type="button" class="btn" data-share>Copy link</button></div></div>
      <div class="card c-flags"><h3>Red flags <span class="count">${ws.length}</span></h3>${flags}${stats}</div>
      <div class="card c-chart"><h3>Market cap</h3><div id="chart" role="img" aria-label="Market cap chart for ${esc(d.name)}"></div>${cashIn.length && rcp === 'dev' ? '<div class="legend"><span><i></i>Fee wallet cashed out (can include fees from its other coins)</span></div>' : ''}</div>
      ${flow}${coins}</div>`;
    out.hidden = false;
    document.title = `${d.name}: ${rcp === 'dev' ? `dev made ${solFmt(e.thisCoinSol, 2)} SOL` : 'who gets the fees'} · Fee Receipts`;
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
      ${list.length ? `<div class="card c-coins"><h3>Coins this wallet launched <span class="count">${list.length}</span></h3><div class="tiles">${list.map((c, i) => `<a class="ctile" href="${linkFor(c.mint)}" data-ca="${esc(c.mint)}"${i >= 12 ? ' hidden' : ''}>${img(c.mint)}<span class="g"><span class="nm">${esc(c.name)}</span><span class="meta${earned[c.mint] >= 0.1 ? ' pos' : ''}">${earned[c.mint] ? `${solFmt(earned[c.mint])} SOL earned` : `peak ${usd(c.athMcapUsd)}`}</span></span></a>`).join('')}</div>${list.length > 12 ? `<button type="button" class="btn more" data-more>Show all ${list.length}</button>` : ''}</div>` : ''}
    </div>`;
    out.hidden = false;
    document.title = `Dev wallet ${short(d.wallet)}: made ${solFmt(e.allCoinsSol, 1)} SOL · Fee Receipts`;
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
      handleScroll: { vertTouchDrag: false },
    });
    const series = chart.addAreaSeries({ lineColor: 'rgb(94, 240, 176)', topColor: 'rgba(94, 240, 176, 0.25)', bottomColor: 'rgba(94, 240, 176, 0)', lineWidth: 2, priceFormat: { type: 'custom', formatter: v => usd(v), minMove: 1 } });
    series.setData(bars.map(b => ({ time: Math.floor(b.t / 1000), value: b.c * 1e9 })));
    const first = bars[0].t, last = bars[bars.length - 1].t + 3600e3, seen = new Set();
    const markers = cashIn.filter(c => c.t >= first && c.t <= last).map(c => ({ time: Math.floor(c.t / 3600e3) * 3600, position: 'aboveBar', color: 'rgb(240, 196, 110)', shape: 'circle', size: 0.7 }))
      .filter(m => !seen.has(m.time) && seen.add(m.time)).sort((a, b) => a.time - b.time);
    if (markers.length) series.setMarkers(markers);
    chart.timeScale().fitContent();
  }

  // ---------- trending ----------
  const who = { dev: 'Dev', holders: 'Holders', shared: 'Fee split', traders: 'Traders', other: 'Not pump.fun' };
  async function loadTrending() {
    try {
      const { data } = await getJSON('/api/trending');
      const t = data.coins || [];
      if (!t.length) { $('#trend-note').textContent = "pump.fun's trending board didn't load. Refresh in a minute."; return; }
      $('#trend-note').textContent = `Live from pump.fun · updated ${new Date(data.asOf).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`;
      const paid = t.filter(c => c.recipient === 'dev' && c.feeSol > 0).sort((a, b) => b.feeSol - a.feeSol)[0];
      if (paid) $('#pill-text').textContent = `Right now: ${paid.name}'s dev has made ${solFmt(paid.feeSol, 0)} SOL`;
      // live ticker under the video: every trending pump.fun coin and who got paid (list doubled for a seamless loop)
      const tk = t.filter(c => c.feeSol > 0 && (c.recipient === 'dev' || c.recipient === 'holders')).map(c => `<a class="tk" href="${linkFor(c.mint)}" data-ca="${esc(c.mint)}">${img(c.mint)}${esc(c.name)} <span>${c.recipient === 'dev' ? 'dev made' : 'holders got'}</span> <b class="${c.recipient === 'dev' ? '' : 'sky'}">${solFmt(c.feeSol, 0)} SOL</b></a>`).join('');
      if (tk) { $('#tk-track').innerHTML = tk + tk; $('#ticker').hidden = false; }
      $('#board').innerHTML = `<div class="thead"><span>#</span><span>Coin</span><span>Market cap</span><span>Fees earned</span><span>Who gets them</span></div>` +
        t.map((c, i) => `<a class="trow" href="${linkFor(c.mint)}" data-ca="${esc(c.mint)}"><span class="rank">${i + 1}</span>
          <span class="cc">${img(c.mint)}<span><span class="nm">${esc(c.name)}</span><span class="sub">$${esc(c.symbol)} · ${c.created ? ago(c.created) + ' old' : ''}</span></span></span>
          <span class="mono-r">${usd(c.mcapUsd)}</span>
          <span class="fee${c.recipient === 'dev' && c.feeSol > 0 ? ' pos' : ''}">${c.recipient === 'other' ? 'n/a' : c.recipient === 'shared' && !c.feeSol ? 'Split' : solFmt(c.feeSol, 2) + ' SOL'}<small>${c.feeUsd ? usd(c.feeUsd) : ''}</small><small class="who-m b-txt-${c.recipient}">${{ dev: 'to the dev', holders: 'to holders', shared: 'fee split', traders: 'to traders', other: 'not pump.fun' }[c.recipient] || ''}</small></span>
          <span class="badge b-${c.recipient}">${who[c.recipient] || 'Dev'}</span></a>`).join('');
    } catch { $('#trend-note').textContent = "Couldn't load the trending board."; }
  }

  // ---------- boot ----------
  showRecent();
  loadTrending();
  setInterval(() => { if (!document.hidden && !document.body.classList.contains('has-result')) loadTrending(); }, 120000);
  const v = $('#demo');
  if (v) { v.muted = true; if (reduce) v.removeAttribute('autoplay'); else if (!new URLSearchParams(location.search).get('ca')) { const p = () => v.play().catch(() => {}); p(); v.addEventListener('canplay', p, { once: true }); } }
  const initial = new URLSearchParams(location.search).get('ca');
  if (initial) { input.value = initial; run(initial, true); }
})();
