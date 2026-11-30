// Fee Receipts UI. Vanilla JS. Data from the Fee Receipts API (Cloudflare Worker).
(() => {
  const API = 'https://fee-receipts-api.dialbridge-booking-api.workers.dev';
  const $ = s => document.querySelector(s);
  const form = $('#form'), input = $('#ca'), go = $('#go'), err = $('#err'), out = $('#result');
  const B58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let chart = null, lastReceipt = null, feedTimer = null;

  // ---------- format helpers ----------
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
    if (n >= 1e4) return '$' + Math.round(n / 1e3) + 'K';
    return '$' + Math.round(n).toLocaleString('en-US');
  };
  const dayY = t => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  const day = t => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const ago = t => { const m = Math.max(1, Math.round((Date.now() - t) / 60000)); return m < 60 ? `${m}m` : m < 1440 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`; };
  const safeUrl = u => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.href : null; } catch { return null; } };
  const solscan = a => `https://solscan.io/account/${a}`;
  const img = (mint, cls = '') => `<img class="${cls}" src="https://images.pump.fun/coin-image/${esc(mint)}?variant=86x86" alt="" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'ph'}))">`;
  const linkFor = ca => `${location.pathname}?ca=${ca}`;
  const printed = () => new Date().toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'UTC', hour12: false }) + ' UTC';

  function toast(msg) {
    const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; t.setAttribute('role', 'status');
    document.body.appendChild(t); setTimeout(() => t.remove(), 1800);
  }
  async function getJSON(path) {
    for (let i = 0; i < 3; i++) {
      const r = await fetch(API + path);
      const j = await r.json().catch(() => ({ error: 'Bad response from the server.' }));
      if (r.status === 503 && i < 2) { await new Promise(s => setTimeout(s, 1200 * (i + 1) + Math.random() * 600)); continue; }
      return { ok: r.ok, status: r.status, data: j };
    }
  }

  // ---------- receipt (HTML + PNG share image) ----------
  // r = { title, sub, sub2, lines: [[l, r]], totalLabel, total, usd, rows: [[l, r]], foot, stamp, stampClass }
  function receiptHTML(r, tag = 'div', attrs = '') {
    const rows = a => (a || []).map(([l, v]) => `<div class="rc-row"><span>${esc(l)}</span><span>${esc(v)}</span></div>`).join('');
    return `<${tag} class="receipt" ${attrs} aria-label="Fee receipt for ${esc(r.sub)}">
      <div class="rc-head">FEE RECEIPT</div>
      <div class="rc-sub">${esc(r.sub)}</div>${r.sub2 ? `<div class="rc-sub">${esc(r.sub2)}</div>` : ''}
      <hr class="rc-rule">${rows(r.lines)}${r.lines && r.lines.length ? '<hr class="rc-rule">' : ''}
      <div class="rc-total"><span>${esc(r.totalLabel)}</span><span class="big">${esc(r.total)}</span></div>
      ${r.usd ? `<div class="rc-usd">≈ ${esc(r.usd)}</div>` : ''}
      ${r.rows && r.rows.length ? `<hr class="rc-rule">${rows(r.rows)}` : ''}
      <div class="rc-foot">${r.stamp ? `<span class="stamp ${r.stampClass || ''}">${esc(r.stamp)}</span><br>` : ''}${r.foot || ''}</div>
      <div class="rc-bar"></div>
    </${tag}>`;
  }

  async function receiptPNG(r) {
    await document.fonts.ready;
    const W = 420, P = 28, LH = 22, s = 2;
    const lines = [];
    const push = (kind, a, b) => lines.push({ kind, a, b });
    push('head', 'FEE RECEIPT'); push('sub', r.sub); if (r.sub2) push('sub', r.sub2); push('rule');
    (r.lines || []).forEach(([a, b]) => push('row', a, b)); if ((r.lines || []).length) push('rule');
    push('total', r.totalLabel, r.total); if (r.usd) push('usd', '≈ ' + r.usd);
    if ((r.rows || []).length) { push('rule'); r.rows.forEach(([a, b]) => push('row', a, b)); }
    if (r.stamp) push('stamp', r.stamp);
    push('foot', 'Printed ' + printed()); push('foot', 'matviykorsunskiy.me/fee-receipts');
    const hOf = l => l.kind === 'rule' ? 26 : l.kind === 'total' ? 36 : l.kind === 'head' ? 30 : l.kind === 'stamp' ? 40 : LH;
    const H = P * 2 + lines.reduce((a, l) => a + hOf(l), 0) + 56;
    const c = document.createElement('canvas'); c.width = (W + 80) * s; c.height = (H + 80) * s;
    const g = c.getContext('2d'); g.scale(s, s);
    g.fillStyle = '#0d2a20'; g.fillRect(0, 0, W + 80, H + 80);
    const x0 = 40, y0 = 40;
    // paper with torn bottom
    g.fillStyle = '#fbfbfb'; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x0 + W, y0); g.lineTo(x0 + W, y0 + H - 8);
    for (let x = W; x > 0; x -= 14) { g.lineTo(x0 + x - 7, y0 + H); g.lineTo(x0 + x - 14, y0 + H - 8); }
    g.closePath(); g.fill();
    const mono = '"Fragment Mono", ui-monospace, monospace';
    let y = y0 + P;
    const fit = (t, max) => { t = String(t); while (g.measureText(t).width > max && t.length > 4) t = t.slice(0, -2); return t === String(t) ? t : t; };
    for (const l of lines) {
      const h = hOf(l);
      g.fillStyle = '#222'; g.textBaseline = 'middle';
      if (l.kind === 'head') { g.font = `17px ${mono}`; g.textAlign = 'center'; g.letterSpacing = '3px'; g.fillText(l.a, x0 + W / 2, y + h / 2); g.letterSpacing = '0px'; }
      else if (l.kind === 'sub' || l.kind === 'foot') { g.font = `${l.kind === 'foot' ? 12 : 13}px ${mono}`; g.fillStyle = '#6b6b6b'; g.textAlign = 'center'; g.fillText(fit(l.a, W - P * 2), x0 + W / 2, y + h / 2); }
      else if (l.kind === 'rule') { g.strokeStyle = '#b8b8b8'; g.setLineDash([5, 4]); g.lineWidth = 1.5; g.beginPath(); g.moveTo(x0 + P, y + h / 2); g.lineTo(x0 + W - P, y + h / 2); g.stroke(); g.setLineDash([]); }
      else if (l.kind === 'row') { g.font = `14px ${mono}`; g.textAlign = 'right'; g.fillText(l.b, x0 + W - P, y + h / 2); const bw = g.measureText(l.b).width; g.textAlign = 'left'; g.fillText(fit(l.a, W - P * 2 - bw - 16), x0 + P, y + h / 2); }
      else if (l.kind === 'total') { g.font = `14px ${mono}`; g.textAlign = 'left'; g.fillText(l.a, x0 + P, y + h / 2 + 4); g.font = `26px ${mono}`; g.textAlign = 'right'; g.fillText(l.b, x0 + W - P, y + h / 2); }
      else if (l.kind === 'usd') { g.font = `14px ${mono}`; g.fillStyle = '#6b6b6b'; g.textAlign = 'right'; g.fillText(l.a, x0 + W - P, y + h / 2); }
      else if (l.kind === 'stamp') { g.save(); g.translate(x0 + W / 2, y + h / 2); g.rotate(-0.07); g.font = `12px ${mono}`; g.textAlign = 'center'; const w = g.measureText(l.a).width + 18; g.strokeStyle = g.fillStyle = r.stampClass === 'blue' ? '#2f5fb3' : '#b3402f'; g.lineWidth = 1.6; g.strokeRect(-w / 2, -11, w, 22); g.fillText(l.a, 0, 1); g.restore(); }
      y += h;
    }
    // barcode
    g.fillStyle = '#222'; let bx = x0 + W * 0.12; const seed = [2, 1, 3, 1, 1, 2, 3, 1, 2, 2, 1, 3];
    for (let i = 0; bx < x0 + W * 0.88; i++) { const w = seed[i % seed.length]; if (i % 2 === 0) g.fillRect(bx, y + 8, w * 1.4, 30); bx += w * 1.6; }
    return new Promise(res => c.toBlob(res, 'image/png'));
  }

  async function saveImage() {
    if (!lastReceipt) return;
    const blob = await receiptPNG(lastReceipt);
    const name = `fee-receipt-${(lastReceipt.file || 'coin').replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.png`;
    try {
      if (navigator.clipboard && window.ClipboardItem && matchMedia('(pointer: fine)').matches) {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        toast('Receipt copied. Paste it into your post.');
      }
    } catch { /* fall through to download */ }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  // ---------- events ----------
  document.addEventListener('click', e => {
    const c = e.target.closest('[data-copy]');
    if (c) navigator.clipboard.writeText(c.dataset.copy).then(() => toast('Copied'));
    const ex = e.target.closest('[data-ca]');
    if (ex && !e.metaKey && !e.ctrlKey) { e.preventDefault(); input.value = ex.dataset.ca; run(ex.dataset.ca); }
    if (e.target.closest('[data-share]')) navigator.clipboard.writeText(location.href).then(() => toast('Link copied'));
    if (e.target.closest('[data-save]')) saveImage();
    const more = e.target.closest('[data-more]');
    if (more) { document.querySelectorAll('.coins [hidden]').forEach(r => r.hidden = false); more.remove(); }
    const sc = e.target.closest('[data-scroll]');
    if (sc) { e.preventDefault(); glide(document.querySelector(sc.getAttribute('href'))); }
    if (e.target.closest('.wordmark')) { e.preventDefault(); goHome(); }
  });
  function glide(el) {
    if (!el) return;
    const to = el.getBoundingClientRect().top + scrollY - 16, from = scrollY, t0 = performance.now(), dur = reduce ? 0 : 700;
    const step = t => { const k = dur ? Math.min(1, (t - t0) / dur) : 1; const e = 1 - Math.pow(1 - k, 4); scrollTo(0, from + (to - from) * e); if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }
  form.addEventListener('submit', e => { e.preventDefault(); run(input.value); });
  input.addEventListener('paste', () => setTimeout(() => { if (B58.test(parse(input.value))) run(input.value); }, 0));
  addEventListener('popstate', () => { const ca = new URLSearchParams(location.search).get('ca'); if (ca) { input.value = ca; run(ca, true); } else goHome(true); });

  function setError(msg) { err.textContent = msg || ''; err.hidden = !msg; }
  const parse = raw => (raw || '').trim().replace(/^https?:\/\/\S*?\/(coin\/|token\/|account\/|address\/)?/i, '').split(/[?#\s/]/)[0];

  function goHome(fromHistory) {
    document.body.classList.remove('has-result'); out.hidden = true; out.innerHTML = ''; setError(''); input.value = '';
    if (chart) { chart.remove(); chart = null; }
    if (!fromHistory) history.pushState(null, '', location.pathname);
    document.title = 'Fee Receipts: what did the dev make?';
    scrollTo(0, 0); startFeed();
  }

  // ---------- recent checks (this browser only) ----------
  const recentKey = 'fr_recent';
  const getRecent = () => { try { return JSON.parse(localStorage.getItem(recentKey)) || []; } catch { return []; } };
  function addRecent(ca, name) {
    const list = [{ ca, name }, ...getRecent().filter(x => x.ca !== ca)].slice(0, 5);
    try { localStorage.setItem(recentKey, JSON.stringify(list)); } catch {}
    showRecent();
  }
  function showRecent() {
    const el = $('#recent'), list = getRecent();
    el.hidden = !list.length;
    el.innerHTML = list.length ? `Your recent checks ${list.map(x => `<button type="button" data-ca="${esc(x.ca)}">${esc(x.name || short(x.ca))}</button>`).join(' ')}` : '';
  }

  // ---------- lookup ----------
  async function run(raw, fromHistory) {
    const ca = parse(raw);
    setError('');
    if (!B58.test(ca)) { setError("That doesn't look like a Solana address. Paste the coin's CA (it usually ends in \"pump\") or a dev wallet."); input.focus(); return; }
    input.value = ca;
    if (!fromHistory) history.pushState(null, '', linkFor(ca));
    document.body.classList.add('has-result'); stopFeed();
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
    out.innerHTML = `<div class="coin"><div class="skel" style="width:56px;height:56px;border-radius:14px"></div><div style="flex:1"><div class="skel" style="height:22px;width:40%;margin-bottom:8px"></div><div class="skel" style="height:14px;width:60%"></div></div></div>
      <div class="top"><div><div class="skel" style="height:52px;width:90%;margin-bottom:14px"></div><div class="skel" style="height:52px;width:65%;margin-bottom:28px"></div><div class="skel" style="height:18px;width:80%"></div></div><div class="skel" style="height:360px;border-radius:4px"></div></div>`;
  }

  function coinHead(d) {
    const s = d.socials || {};
    const links = [
      s.x && safeUrl(s.x) && `<a class="chip" href="${esc(safeUrl(s.x))}" target="_blank" rel="noopener">X</a>`,
      s.telegram && safeUrl(s.telegram) && `<a class="chip" href="${esc(safeUrl(s.telegram))}" target="_blank" rel="noopener">Telegram</a>`,
      s.website && safeUrl(s.website) && `<a class="chip" href="${esc(safeUrl(s.website))}" target="_blank" rel="noopener">Website</a>`,
      `<a class="chip" href="https://pump.fun/coin/${esc(d.mint)}" target="_blank" rel="noopener">pump.fun</a>`,
      `<button type="button" class="chip" data-copy="${esc(d.mint)}">Copy CA</button>`,
    ].filter(Boolean).join('');
    const meta = [d.launchedAt ? `Launched ${dayY(d.launchedAt)}` : '', d.graduated ? 'Graduated' : 'On the bonding curve'].filter(Boolean);
    return `<div class="coin">${img(d.mint)}<div><div class="coin-name">${esc(d.name)}<span class="sym">$${esc(d.symbol)}</span></div>
      <div class="coin-meta">${meta.map(m => `<span>${m}</span>`).join('')}</div></div><div class="coin-links">${links}</div></div>`;
  }

  function renderCoin(d) {
    const e = d.earnings || {};
    const noFee = e.note === 'no-fee';
    const rcp = noFee ? 'none' : d.recipient;
    const split = d.feeReceiver && d.launcher && d.feeReceiver !== d.launcher && rcp === 'dev';
    let h2, sub = [];
    if (rcp === 'none') { h2 = `The dev of ${esc(d.name)} earns nothing from trading fees.`; sub.push(`It launched before pump.fun paid creators a fee on trades.`); }
    else if (rcp === 'holders') { h2 = `The dev doesn't get ${esc(d.name)}'s fees. Holders do.`; sub.push(`<strong>${solFmt(e.thisCoinSol, 2)} SOL</strong> (${usd(e.thisCoinUsd)}) has gone to the holder rewards pool so far.`); }
    else if (rcp === 'traders') { h2 = `The dev doesn't get ${esc(d.name)}'s fees. Traders get them back.`; sub.push(`<strong>${solFmt(e.thisCoinSol, 2)} SOL</strong> has gone back to traders as cashback.`); }
    else if (rcp === 'shared-unknown') { h2 = `${esc(d.name)}'s fees are split by a fee-sharing setup.`; sub.push(`The fees go to ${d.shareholders.length} wallet${d.shareholders.length > 1 ? 's' : ''} the dev picked. pump.fun doesn't publish that split per coin yet, so we won't guess a number.`); }
    else if (rcp === 'shared') { h2 = `The dev's fee wallets made <span class="num">${solFmt(e.thisCoinSol, 2)}</span> SOL from ${esc(d.name)}.`; sub.push(`About <strong>${usd(e.thisCoinUsd)}</strong>, split between ${d.shares.length} wallet${d.shares.length > 1 ? 's' : ''}.`); }
    else {
      h2 = `The dev made <span class="num">${solFmt(e.thisCoinSol, 2)}</span> SOL from ${esc(d.name)}.`;
      sub.push(`About <strong>${usd(e.thisCoinUsd)}</strong> at today's SOL price.`);
      if (split) sub.push(`The fees go to a <strong>different wallet</strong> than the one that launched it.`);
      if (e.allCoinsSol > e.thisCoinSol * 1.05) sub.push(`That fee wallet has made <strong>${solFmt(e.allCoinsSol, 0)} SOL</strong> across all its coins.`);
    }

    // receipt
    const daily = (e.daily || []).slice().sort((a, b) => b.sol - a.sol);
    const topDays = daily.slice(0, 3).sort((a, b) => a.day.localeCompare(b.day));
    const restSol = daily.slice(3).reduce((a, b) => a + b.sol, 0);
    let r;
    const base = { sub: `${d.name} · $${d.symbol}`, sub2: `CA ${short(d.mint)}`, file: d.symbol };
    if (rcp === 'none') r = { ...base, totalLabel: 'TO DEV', total: '0 SOL', rows: [['Launched', dayY(d.launchedAt)]], stamp: 'NO CREATOR FEE' };
    else if (rcp === 'shared-unknown') r = { ...base, totalLabel: 'TO DEV', total: 'SPLIT', rows: d.shareholders.slice(0, 4).map(s => [short(s.wallet), s.pct + '%']), stamp: 'FEE SHARING' };
    else {
      const lines = rcp === 'shared' ? d.shares.map(s => [`${short(s.wallet)} (${s.pct}%)`, solFmt(s.sol)])
        : topDays.map(x => [day(x.day + 'T00:00:00Z'), solFmt(x.sol)]).concat(daily.length > 3 ? [[`${daily.length - 3} other day${daily.length > 4 ? 's' : ''}`, solFmt(restSol)]] : []);
      r = { ...base, lines: lines.length ? lines : [['No fees yet', '0']], totalLabel: rcp === 'holders' ? 'TO HOLDERS' : rcp === 'traders' ? 'TO TRADERS' : 'TO DEV', total: `${solFmt(e.thisCoinSol)} SOL`, usd: usd(e.thisCoinUsd),
        rows: rcp === 'dev' ? [['Paid to', short(d.feeReceiver)], ['Launched', d.launchedAt ? dayY(d.launchedAt) : '?']] : [['Launched', d.launchedAt ? dayY(d.launchedAt) : '?']],
        stamp: rcp === 'holders' ? 'HOLDER REWARDS' : rcp === 'traders' ? 'CASHBACK' : null, stampClass: 'blue' };
    }
    r.foot = `Printed ${printed()}${d.feeReceiver ? `<br><a href="${solscan(d.feeReceiver)}" target="_blank" rel="noopener">Check it on Solscan</a>` : ''}`;
    lastReceipt = r;

    const h = d.holders || {};
    const stats = `<div class="stats"><div><b>${usd(d.market.mcapUsd)}</b><span>Market cap now</span></div><div><b>${usd(d.market.athMcapUsd)}</b><span>Peak</span></div><div><b>${h.total ? h.total.toLocaleString('en-US') : '?'}</b><span>Holders</span></div></div>`;
    const xText = rcp === 'dev' || rcp === 'shared' ? `The dev of $${d.symbol} made ${solFmt(e.thisCoinSol, 2)} SOL (${usd(e.thisCoinUsd)}) in creator fees from this coin.` : rcp === 'holders' ? `$${d.symbol} pays its fees to holders, not the dev. ${solFmt(e.thisCoinSol, 2)} SOL so far.` : `What did the dev of $${d.symbol} make?`;
    const xUrl = `https://x.com/intent/post?text=${encodeURIComponent(xText)}&url=${encodeURIComponent(location.origin + linkFor(d.mint))}`;

    const flags = (d.warnings || []).length ? `<section class="block" aria-labelledby="h-flags"><h3 id="h-flags">Worth knowing</h3><ul class="warns">${d.warnings.map(w => `<li>${esc(w.text)}</li>`).join('')}</ul></section>` : '';
    const cashIn = (d.cashOuts || []).filter(c => d.launchedAt && c.t >= Date.parse(d.launchedAt));
    const sl = d.scorecard?.launcher, sr = d.scorecard?.feeReceiver;
    const walletCard = (role, addr, facts) => `<div class="wallet"><div class="role">${role}</div>
      <div class="addr"><a href="${linkFor(addr)}" data-ca="${esc(addr)}" title="See everything this wallet launched">${short(addr)}</a><button type="button" class="copy" data-copy="${esc(addr)}" aria-label="Copy address">Copy</button><a class="copy" href="${solscan(addr)}" target="_blank" rel="noopener">Solscan</a></div>
      <div class="facts">${facts}</div></div>`;
    const lf = sl ? `Launched <strong>${sl.countIsMinimum ? 'at least ' : ''}${sl.launched.toLocaleString('en-US')}</strong> coin${sl.launched === 1 ? '' : 's'}${sl.sampled > 1 ? `. ${sl.graduated} of the last ${sl.sampled} graduated` : ''}. Best peak ${usd(sl.bestAthUsd)}.` : '';
    const ff = rcp === 'dev' ? `Earned <strong>${solFmt(e.allCoinsSol, 1)} SOL</strong> in fees from all its coins${cashIn.length ? `, cashed out ${cashIn.length} time${cashIn.length > 1 ? 's' : ''} since this coin launched` : ''}.${split && sr ? ` Launched ${sr.launched} coin${sr.launched === 1 ? '' : 's'} itself.` : ''}` : '';
    const devBuy = d.launch && d.launch.devPct > 0 ? `<p class="note">In the launch transaction the dev bought ${d.launch.devPct.toFixed(1)}% of supply for ${solFmt(d.launch.devSol, 2)} SOL${d.launch.bundledWallets ? `, and ${d.launch.bundledWallets} other wallet${d.launch.bundledWallets > 1 ? 's' : ''} bought ${d.launch.bundledPct.toFixed(1)}%` : ''}. <a href="https://solscan.io/tx/${esc(d.launch.tx)}" target="_blank" rel="noopener">See the transaction</a></p>`
      : d.launch ? `<p class="note"><a href="https://solscan.io/tx/${esc(d.launch.tx)}" target="_blank" rel="noopener">See the launch transaction</a></p>` : '';
    const wallets = d.launcher ? `<section class="block" aria-labelledby="h-wallets"><h3 id="h-wallets">Who is behind it</h3><div class="wallets">
        ${walletCard(split ? 'Launch wallet' : rcp === 'dev' ? 'Dev wallet (launched it and gets the fees)' : 'Launch wallet', d.launcher, split || rcp !== 'dev' ? lf : `${lf} ${ff}`)}
        ${split ? walletCard('Fee wallet', d.feeReceiver, ff) : ''}</div>${devBuy}</section>` : '';

    const list = (d.devHistory?.launcher?.coins || []).filter(c => c.mint !== d.mint).sort((a, b) => (b.created || 0) - (a.created || 0));
    const coins = list.length ? `<section class="block" aria-labelledby="h-coins"><h3 id="h-coins">More from this launch wallet</h3>
      <div class="coins">${list.map((c, i) => `<a href="${linkFor(c.mint)}" data-ca="${esc(c.mint)}"${i >= 9 ? ' hidden' : ''}>${img(c.mint)}<span class="grow"><span class="nm">${esc(c.name)}</span><span class="meta">$${esc(c.symbol)} · ${c.created ? ago(c.created) + ' ago' : ''}</span></span><span class="peak">peak ${usd(c.athMcapUsd)}</span></a>`).join('')}</div>
      ${list.length > 9 ? `<button type="button" class="btn more" data-more>Show all ${list.length}</button>` : ''}</section>` : '';

    out.innerHTML = `${coinHead(d)}
      <div class="top"><div class="answer"><h2>${h2}</h2><p class="sub">${sub.join(' ')}</p>${stats}
        <div class="actions"><a class="btn primary" target="_blank" rel="noopener" href="${esc(xUrl)}">Post on X</a><button type="button" class="btn" data-save>Save receipt image</button><button type="button" class="btn" data-share>Copy link</button></div></div>
        <div class="print">${receiptHTML(r)}</div></div>
      ${flags}
      <section class="block" aria-labelledby="h-chart"><h3 id="h-chart">Market cap</h3><div id="chart" role="img" aria-label="Market cap chart for ${esc(d.name)}"></div>
        ${cashIn.length && rcp === 'dev' ? `<p class="note">Amber dots mark when the fee wallet cashed out. Cash-outs can include fees from its other coins.</p>` : ''}</section>
      ${wallets}${coins}`;
    out.hidden = false;
    document.title = `${d.name}: ${rcp === 'dev' ? `dev made ${solFmt(e.thisCoinSol, 2)} SOL` : 'who gets the fees'} · Fee Receipts`;
    drawChart(d, rcp === 'dev' ? cashIn : []);
  }

  function renderWallet(d) {
    const e = d.earnings, sc = d.scorecard, coins = (d.coins && d.coins.coins) || [];
    const top = d.topEarners || [];
    // Fees from coins this wallet didn't launch (another wallet pointed their fees here), or launched coins outside the top 8
    const listed = top.reduce((a, c) => a + c.earnedSol, 0), rest = Math.max(0, e.allCoinsSol - listed);
    const r = { sub: `Dev wallet ${short(d.wallet)}`, sub2: sc ? `${sc.launched} coin${sc.launched === 1 ? '' : 's'} launched` : '', file: d.wallet.slice(0, 6),
      lines: top.slice(0, 5).map(c => [`${c.name}`, solFmt(c.earnedSol)]).concat(top.length > 5 ? [[`${top.length - 5} more`, solFmt(top.slice(5).reduce((a, c) => a + c.earnedSol, 0))]] : [])
        .concat(rest >= 0.01 ? [['Other coins', solFmt(rest)]] : []),
      totalLabel: 'ALL COINS', total: `${solFmt(e.allCoinsSol)} SOL`, usd: usd(e.allCoinsUsd), rows: e.unclaimedUsd > 1 ? [['Not cashed out yet', usd(e.unclaimedUsd)]] : [] };
    r.foot = `Printed ${printed()}<br><a href="${solscan(d.wallet)}" target="_blank" rel="noopener">Check it on Solscan</a>`;
    lastReceipt = r;
    const sub = [`About <strong>${usd(e.allCoinsUsd)}</strong> at today's SOL price.`];
    if (sc) sub.push(`It launched <strong>${sc.countIsMinimum ? 'at least ' : ''}${sc.launched.toLocaleString('en-US')}</strong> coin${sc.launched === 1 ? '' : 's'}${sc.sampled === sc.launched ? ` in ${sc.spanDays} day${sc.spanDays > 1 ? 's' : ''}` : ''}. ${sc.underTenK ? `${sc.underTenK} of the last ${sc.sampled} never passed $10k.` : ''}`);
    if (rest > e.allCoinsSol * 0.5) sub.push(`Most of it (<strong>${solFmt(rest, 1)} SOL</strong>) came from coins it didn't launch: another wallet launched them and sent the fees here.`);
    if (d.cashOuts.length) sub.push(`It has cashed out ${d.cashOuts.length}${d.cashOuts.length >= 50 ? '+' : ''} time${d.cashOuts.length > 1 ? 's' : ''}.`);
    const stats = sc ? `<div class="stats"><div><b>${sc.launched.toLocaleString('en-US')}</b><span>Coins launched</span></div><div><b>${sc.graduated} of ${sc.sampled}</b><span>Graduated</span></div><div><b>${usd(sc.bestAthUsd)}</b><span>Best peak</span></div></div>` : '';
    const earned = Object.fromEntries(top.map(c => [c.mint, c.earnedSol]));
    const list = coins.slice().sort((a, b) => (b.created || 0) - (a.created || 0));
    const xUrl = `https://x.com/intent/post?text=${encodeURIComponent(`This dev wallet made ${solFmt(e.allCoinsSol, 1)} SOL (${usd(e.allCoinsUsd)}) in pump.fun creator fees${sc ? ` across ${sc.launched} coins` : ''}.`)}&url=${encodeURIComponent(location.origin + linkFor(d.wallet))}`;
    out.innerHTML = `<div class="coin"><span class="ph"></span><div><div class="coin-name">Dev wallet<span class="sym">${short(d.wallet)}</span></div>
        <div class="coin-meta"><span>pump.fun creator</span></div></div><div class="coin-links"><button type="button" class="chip" data-copy="${esc(d.wallet)}">Copy address</button><a class="chip" href="${solscan(d.wallet)}" target="_blank" rel="noopener">Solscan</a></div></div>
      <div class="top"><div class="answer"><h2>This wallet made <span class="num">${solFmt(e.allCoinsSol, 2)}</span> SOL in creator fees.</h2><p class="sub">${sub.join(' ')}</p>${stats}
        <div class="actions"><a class="btn primary" target="_blank" rel="noopener" href="${esc(xUrl)}">Post on X</a><button type="button" class="btn" data-save>Save receipt image</button><button type="button" class="btn" data-share>Copy link</button></div></div>
        <div class="print">${receiptHTML(r)}</div></div>
      ${list.length ? `<section class="block" aria-labelledby="h-coins"><h3 id="h-coins">Coins this wallet launched</h3>
        <div class="coins">${list.map((c, i) => `<a href="${linkFor(c.mint)}" data-ca="${esc(c.mint)}"${i >= 12 ? ' hidden' : ''}>${img(c.mint)}<span class="grow"><span class="nm">${esc(c.name)}</span><span class="meta">$${esc(c.symbol)} · peak ${usd(c.athMcapUsd)}</span></span>${earned[c.mint] ? `<span class="peak${earned[c.mint] >= 0.1 ? ' lime' : ''}">${solFmt(earned[c.mint])} SOL</span>` : `<span class="peak">${c.created ? ago(c.created) : ''}</span>`}</a>`).join('')}</div>
        ${list.length > 12 ? `<button type="button" class="btn more" data-more>Show all ${list.length}</button>` : ''}<p class="note">SOL figures are fees earned from that coin, shown for its biggest coins.</p></section>` : ''}`;
    out.hidden = false;
    document.title = `Dev wallet ${short(d.wallet)}: made ${solFmt(e.allCoinsSol, 1)} SOL · Fee Receipts`;
  }

  function drawChart(d, cashIn) {
    const el = document.getElementById('chart');
    if (chart) { chart.remove(); chart = null; }
    const bars = (d.chart || []).filter(b => b.c > 0);
    if (!bars.length || !window.LightweightCharts) { el.outerHTML = '<p class="chart-empty">No chart data for this coin yet.</p>'; return; }
    chart = LightweightCharts.createChart(el, {
      autoSize: true,
      layout: { background: { color: 'transparent' }, textColor: 'rgb(150,170,160)', fontFamily: getComputedStyle(document.documentElement).getPropertyValue('--mono'), attributionLogo: false },
      grid: { vertLines: { visible: false }, horzLines: { color: 'rgba(255,255,255,0.05)' } },
      rightPriceScale: { borderVisible: false, mode: LightweightCharts.PriceScaleMode.Logarithmic },
      timeScale: { borderVisible: false, timeVisible: true },
      crosshair: { vertLine: { labelBackgroundColor: '#1d3a2f' }, horzLine: { labelBackgroundColor: '#1d3a2f' } },
      handleScroll: { vertTouchDrag: false },
    });
    const series = chart.addAreaSeries({ lineColor: 'rgb(196, 240, 92)', topColor: 'rgba(196, 240, 92, 0.2)', bottomColor: 'rgba(196, 240, 92, 0)', lineWidth: 2, priceFormat: { type: 'custom', formatter: v => usd(v), minMove: 1 } });
    series.setData(bars.map(b => ({ time: Math.floor(b.t / 1000), value: b.c * 1e9 })));
    const first = bars[0].t, last = bars[bars.length - 1].t + 3600e3, seen = new Set();
    const markers = cashIn.filter(c => c.t >= first && c.t <= last).map(c => ({ time: Math.floor(c.t / 3600e3) * 3600, position: 'aboveBar', color: 'rgb(240, 196, 110)', shape: 'circle', size: 0.6 }))
      .filter(m => !seen.has(m.time) && seen.add(m.time)).sort((a, b) => a.time - b.time);
    if (markers.length) series.setMarkers(markers);
    chart.timeScale().fitContent();
  }

  // ---------- landing: trending board + live printer ----------
  let trend = [];
  const whoLabel = { dev: 'Dev', holders: 'Holders', shared: 'Fee split', traders: 'Traders', other: 'Not pump.fun' };
  async function loadTrending() {
    try {
      const { data } = await getJSON('/api/trending');
      trend = (data.coins || []);
      const board = $('#board');
      if (!trend.length) { $('#trend-note').textContent = "pump.fun's trending board didn't load. Refresh in a minute."; return; }
      $('#trend-note').textContent = `pump.fun's trending board · updated ${new Date(data.asOf).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`;
      board.innerHTML = `<div class="board-head"><span>#</span><span>Coin</span><span>Market cap</span><span>Fees earned so far</span><span>Who gets them</span></div>` +
        trend.map((c, i) => `<a class="brow" href="${linkFor(c.mint)}" data-ca="${esc(c.mint)}"><span class="rank">${i + 1}</span>
          <span class="coinc">${img(c.mint)}<span><span class="nm">${esc(c.name)}</span><span class="sym">$${esc(c.symbol)} · ${c.created ? ago(c.created) + ' old' : ''}</span></span></span>
          <span class="mc">${usd(c.mcapUsd)}</span>
          <span class="fee${c.recipient === 'dev' && c.feeSol > 0 ? '' : ' dim'}">${c.recipient === 'other' ? 'n/a' : c.recipient === 'shared' && !c.feeSol ? 'Split' : solFmt(c.feeSol, 2) + ' SOL'}<small>${c.feeUsd ? usd(c.feeUsd) : ''}</small></span>
          <span class="who ${c.recipient}">${whoLabel[c.recipient] || 'Dev'}</span></a>`).join('');
      startFeed();
    } catch { $('#trend-note').textContent = "Couldn't load the trending board."; }
  }

  function stopFeed() { clearTimeout(feedTimer); feedTimer = null; }
  function startFeed() {
    stopFeed();
    const paid = trend.filter(c => (c.recipient === 'dev' || c.recipient === 'holders') && c.feeSol > 0.5);
    const picks = paid.filter(c => c.recipient === 'dev').concat(paid.filter(c => c.recipient === 'holders'));
    $('.printer').hidden = !picks.length;
    const feed = $('#feed');
    if (!picks.length || document.body.classList.contains('has-result')) return;
    let i = 0;
    const show = () => {
      const c = picks[i++ % picks.length];
      const r = { sub: `${c.name} · $${c.symbol}`, sub2: `CA ${short(c.mint)}`, lines: [['Market cap', usd(c.mcapUsd)], ['Age', c.created ? ago(c.created) : '?']], totalLabel: c.recipient === 'holders' ? 'TO HOLDERS' : 'TO DEV', total: `${solFmt(c.feeSol, 2)} SOL`, usd: usd(c.feeUsd), foot: 'Tap to see the full receipt', stamp: c.recipient === 'holders' ? 'HOLDER REWARDS' : null, stampClass: 'blue' };
      const old = feed.querySelector('.receipt.in');
      if (old) { old.classList.add('out'); old.classList.remove('in'); setTimeout(() => old.remove(), 700); }
      feed.insertAdjacentHTML('beforeend', receiptHTML(r, 'a', `href="${linkFor(c.mint)}" data-ca="${esc(c.mint)}" tabindex="-1"`));
      const el = feed.lastElementChild;
      requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('in')));
      $('#slot-label').textContent = `Trending #${trend.indexOf(c) + 1} on pump.fun`;
      if (!reduce) feedTimer = setTimeout(show, 5200);
    };
    show();
  }

  // ---------- boot ----------
  showRecent();
  loadTrending();
  setInterval(() => { if (!document.hidden && !document.body.classList.contains('has-result')) loadTrending(); }, 120000);
  const initial = new URLSearchParams(location.search).get('ca');
  if (initial) { input.value = initial; run(initial, true); }
})();
