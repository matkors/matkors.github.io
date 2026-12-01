// DevBag coin list: /api/explore with search, sort, who and period. Filters live in the URL so a view can be shared.
(() => {
  const API = 'https://fee-receipts-api.dialbridge-booking-api.workers.dev';
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const usd = n => { n = Number(n || 0); if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B'; if (n >= 1e6) return '$' + (n / 1e6).toFixed(2) + 'M'; if (n >= 1e4) return '$' + (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'K'; return '$' + Math.round(n).toLocaleString('en-US'); };
  const sol = n => { n = Number(n || 0); return n >= 100 ? Math.round(n).toLocaleString('en-US') : n >= 1 ? n.toFixed(1) : n > 0 ? n.toFixed(3) : '0'; };
  const ago = t => { if (!t) return ''; const m = Math.max(1, Math.round((Date.now() - t) / 60000)); return m < 60 ? `${m}m` : m < 1440 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`; };
  const who = { dev: 'to the dev', holders: 'to holders', traders: 'to traders', shared: 'fee split', none: 'no creator fee' };
  const img = m => `<img src="https://images.pump.fun/coin-image/${esc(m)}?variant=86x86" alt="" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'ph'}))">`;

  const url = new URLSearchParams(location.search);
  const state = { sort: url.get('sort') || 'fees', who: url.get('who') || '', period: url.get('period') || '', q: url.get('q') || '', offset: 0 };
  let busy = false, reqId = 0;

  function syncButtons() {
    document.querySelectorAll('.seg').forEach(g => g.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === state[g.dataset.key]))));
    $('#exq').value = state.q;
  }
  function pushUrl() {
    const p = new URLSearchParams();
    for (const k of ['sort', 'who', 'period', 'q']) if (state[k] && !(k === 'sort' && state[k] === 'fees')) p.set(k, state[k]);
    history.replaceState(null, '', location.pathname + (p.toString() ? '?' + p : ''));
  }
  function row(c, i) {
    const earned = c.recipient === 'none' ? '<b class="z">none</b>' : `<b class="${c.fee_sol > 0 ? 'c-' + c.recipient : 'z'}">${sol(c.fee_sol)} SOL</b>`;
    return `<a class="xrow" href="./?ca=${esc(c.mint)}">
      <span class="rank">${i + 1}</span>
      <span class="cc">${img(c.mint)}<span class="g"><span class="nm">${esc(c.name || '?')}</span><span class="sub">$${esc(c.symbol)}${c.created ? ` · ${ago(c.created)} old` : ''}</span></span></span>
      <span class="num">${usd(c.mcap_usd)}</span>
      <span class="num">${usd(c.ath_usd)}</span>
      <span class="whob c-${c.recipient}">${who[c.recipient] || ''}</span>
      <span class="earn">${earned}<small>${c.fee_usd > 0 ? usd(c.fee_usd) : ''}<span class="m-only c-${c.recipient}"> ${who[c.recipient] || ''}</span></small></span></a>`;
  }
  async function load(append) {
    if (busy && append) return;
    busy = true; const id = ++reqId;
    if (!append) { state.offset = 0; $('#rows').innerHTML = Array.from({ length: 8 }, () => '<div class="xrow skelrow"><span></span><span class="skel" style="height:38px"></span></div>').join(''); }
    const p = new URLSearchParams({ sort: state.sort, limit: '30', offset: String(state.offset) });
    if (state.who) p.set('who', state.who); if (state.period) p.set('period', state.period); if (state.q) p.set('q', state.q);
    try {
      const r = await fetch(`${API}/api/explore?${p}`); const d = await r.json();
      if (id !== reqId) return;
      if (d.error) throw new Error(d.error);
      const html = d.coins.map((c, i) => row(c, state.offset + i)).join('');
      if (append) $('#rows').insertAdjacentHTML('beforeend', html); else $('#rows').innerHTML = html;
      state.offset += d.coins.length;
      $('#empty').hidden = d.total > 0;
      $('#more').hidden = state.offset >= d.total;
      $('#count').textContent = d.total ? `Showing ${state.offset.toLocaleString('en-US')} of ${d.total.toLocaleString('en-US')}` : '';
      const s = d.stats || {};
      $('#st-n').textContent = (s.n || 0).toLocaleString('en-US');
      $('#st-sol').textContent = Math.round(s.devsol || 0).toLocaleString('en-US');
      $('#st-today').textContent = (s.today || 0).toLocaleString('en-US');
    } catch (e) {
      if (id === reqId) $('#rows').innerHTML = `<p class="ex-empty">The list didn't load. Refresh in a moment.</p>`;
    } finally { if (id === reqId) busy = false; }
  }

  document.querySelectorAll('.seg').forEach(g => g.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    state[g.dataset.key] = b.dataset.v; syncButtons(); pushUrl(); load(false);
  }));
  let t = null;
  $('#exq').addEventListener('input', e => { clearTimeout(t); t = setTimeout(() => { state.q = e.target.value.trim(); pushUrl(); load(false); }, 300); });
  $('#exf').addEventListener('submit', e => { e.preventDefault(); clearTimeout(t); state.q = $('#exq').value.trim(); pushUrl(); load(false); });
  $('#more').addEventListener('click', () => load(true));
  syncButtons(); load(false);
})();
