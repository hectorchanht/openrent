/* OpenRent Watch — page renderer. Reads watch/listings.json, renders into #watch.
 * URL = state: every filter is in the query string, so a view can be shared as a link. */
(function () {
  'use strict';
  var W = window.OpenRentWatch;
  var root = document.getElementById('watch');
  if (!W || !root) return;

  var T = {
    en: {
      title: 'Livingston watch', lead: 'Basement suites in Livingston, Calgary · OpenRent has not visited any unit.', about: 'How the trust labels work', criteria: 'Basement suites in Livingston, Calgary — swept from five sources every few hours. Each listing carries one trust label; OpenRent has not visited any unit.',
      swept: 'Last sweep', sources: 'Sources', max: 'Max rent', beds: 'Bedrooms', label: 'Label', any: 'Any', pets: 'Pets allowed', fresh: 'New (48 h)',
      showing: function (n, t) { return n + ' of ' + t + ' listings'; }, none: 'No listing matches these filters.', clear: 'Clear filters',
      scanned: 'scanned', matched: 'matched', open: 'Open on', also: 'Also on', newTag: 'New', band: 'in the founding market band ($950–$1,350)',
      st: { ok: 'Swept', blocked: 'Blocked', error: 'Failed', stale: 'Stale' }, check: 'Check it directly',
      bd: 'bd', ba: 'ba', priceNA: 'Price on source', failed: 'The watch feed could not be loaded. Reload the page; if it persists, the sources are listed below.',
      legend: 'OpenRent checked = the source attests the poster AND OpenRent’s own check passed this sweep: its photos are not reused by another poster or at another price, and its price is not far below this feed. Verified poster = only the source checked who posted it (or it carries an MLS number). Unverified = no such check. Suspect = a scam pattern, a reused photo or an outlier price was found. None of these mean OpenRent saw the unit.',
      checks: function (c) { return 'OpenRent check: photos of ' + c.hashedListings + ' of ' + c.listings + ' listings fingerprinted' + (c.failed ? ' (' + c.failed + ' photo(s) could not be fetched)' : '') + '; ' + c.passed + ' passed.'; },
      checkTip: 'Photos fingerprinted and not reused elsewhere; price normal for this feed; poster attested by '
    },
    zh: {
      title: 'Livingston watch', lead: 'Calgary Livingston 區 basement 套房 · OpenRent 未曾實地查看任何單位。', about: '信任標籤說明', criteria: 'Calgary Livingston 區 basement 套房——每數小時從五個來源 sweep 一次。每個盤源只掛一個信任標籤；OpenRent 未有實地睇過任何單位。',
      swept: '最近 sweep', sources: '來源', max: '租金上限', beds: '睡房', label: '標籤', any: '不限', pets: '可養寵物', fresh: '新盤（48 小時）',
      showing: function (n, t) { return '顯示 ' + n + ' / ' + t + ' 個盤源'; }, none: '無盤源符合篩選條件。', clear: '清除篩選',
      scanned: '已掃', matched: '符合', open: '前往', also: '亦見於', newTag: '新', band: '屬立派市場價位（$950–$1,350）',
      st: { ok: '已 sweep', blocked: '被擋', error: '失敗', stale: '過時' }, check: '請直接查看',
      bd: '房', ba: '浴', priceNA: '價錢見來源', failed: 'Watch 資料載入失敗。請重新載入頁面；若持續，下面列有各來源。',
      legend: 'OpenRent 已查 = 來源已核實刊登者，且 OpenRent 本次 sweep 自行查核通過：相片未被其他刊登者或以其他價錢重用，價錢亦非遠低於本區其他盤。來源已核實 = 僅來源網站核實刊登者身份（或附 MLS 編號）。未核實 = 無此核實。可疑 = 發現騙案字眼、重用相片或異常低價。以上均不代表 OpenRent 已實地查看單位。',
      checks: function (c) { return 'OpenRent 查核：' + c.listings + ' 個盤源中 ' + c.hashedListings + ' 個已做相片指紋' + (c.failed ? '（' + c.failed + ' 張相片未能下載）' : '') + '；' + c.passed + ' 個通過。'; },
      checkTip: '相片已做指紋且未被他處重用；價錢屬正常；刊登者由以下來源核實：'
    }
  };

  var feed = null, failed = false;
  var state = W.parseState(location.search);
  var lang = state.lang || (document.documentElement.lang === 'zh-Hant' ? 'zh' : 'en');

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function money(n) { return '$' + Number(n).toLocaleString('en-CA'); }
  function when(iso) {
    try { return new Date(iso).toLocaleString(lang === 'zh' ? 'zh-HK' : 'en-CA', { dateStyle: 'medium', timeStyle: 'short' }); } catch (e) { return iso; }
  }
  function pushState() {
    var s = {}; for (var k in state) s[k] = state[k];
    if (lang === 'zh') s.lang = 'zh'; else delete s.lang;
    history.replaceState(null, '', location.pathname + W.stateToSearch(s) + location.hash);
  }

  function skeleton() {
    var rows = '';
    for (var i = 0; i < 5; i++) rows += '<li class="w-row w-skel"><span class="sk sk-price"></span><span class="sk sk-line"></span><span class="sk sk-line short"></span></li>';
    return '<div class="w-head"><h2>' + esc(T[lang].title) + '</h2></div><ul class="w-list" aria-busy="true">' + rows + '</ul>';
  }

  function sourceList() {
    var t = T[lang];
    return '<details class="w-sources"><summary>' + esc(t.sources) + ': ' +
      Object.keys(W.SOURCES).map(function (k) { var s = feed.sources[k]; return '<span class="src-pill st-' + s.state + '">' + esc(W.SOURCES[k].name) + '</span>'; }).join(' ') +
      '</summary><ul>' + Object.keys(W.SOURCES).map(function (k) {
        var s = feed.sources[k], src = W.SOURCES[k];
        var detail = s.state === 'ok'
          ? s.scanned + ' ' + t.scanned + ' · ' + s.matched + ' ' + t.matched
          : esc(s.note) + ' <a href="' + esc(src.search) + '" rel="noopener" target="_blank">' + esc(t.check) + ' ↗</a>';
        return '<li><span class="src-pill st-' + s.state + '">' + esc(t.st[s.state]) + '</span> <strong>' + esc(src.name) + '</strong> — ' + detail + '</li>';
      }).join('') + '</ul></details>';
  }

  function controls() {
    var t = T[lang];
    function sel(name, label, opts, cur) {
      return '<label class="w-ctl"><span>' + esc(label) + '</span><select data-k="' + name + '">' + opts.map(function (o) {
        return '<option value="' + o[0] + '"' + (String(cur || '') === String(o[0]) ? ' selected' : '') + '>' + esc(o[1]) + '</option>';
      }).join('') + '</select></label>';
    }
    return '<div class="w-ctls">' +
      sel('max', t.max, [['', t.any], [1000, '≤ $1,000'], [1200, '≤ $1,200'], [1350, '≤ $1,350'], [1500, '≤ $1,500']], state.max) +
      sel('beds', t.beds, [['', t.any], [1, '1+'], [2, '2+'], [3, '3+']], state.beds) +
      sel('label', t.label, [['', t.any]].concat(Object.keys(W.LABELS).map(function (k) { return [k, W.LABELS[k][lang]]; })), state.label) +
      '<label class="w-chk"><input type="checkbox" data-k="pets"' + (state.pets ? ' checked' : '') + '> ' + esc(t.pets) + '</label>' +
      '<label class="w-chk"><input type="checkbox" data-k="fresh"' + (state.fresh ? ' checked' : '') + '> ' + esc(t.fresh) + '</label>' +
      '</div>';
  }

  function row(l, now) {
    var t = T[lang], L = W.LABELS[l.label];
    var inBand = typeof l.price === 'number' && l.price >= W.MARKET_BAND.low && l.price <= W.MARKET_BAND.high;
    var meta = [];
    if (l.beds) meta.push(l.beds + ' ' + t.bd);
    if (l.baths) meta.push(l.baths + ' ' + t.ba);
    if (l.address) meta.push(esc(l.address)); else if (l.community) meta.push(esc(l.community));
    var flags = l.flags.map(function (f) { return '<span class="flag' + (W.RED_FLAGS.indexOf(f) !== -1 ? ' red' : '') + '">' + esc(W.FLAGS[f][lang]) + '</span>'; }).join('');
    var also = (l.crossLinks || []).map(function (c) { return '<a href="' + esc(c.url) + '" rel="noopener" target="_blank">' + esc(W.SOURCES[c.source].name) + (c.price ? ' ' + money(c.price) : '') + '</a>'; }).join(', ');
    return '<li class="w-row" data-label="' + l.label + '">' +
      '<div class="w-price' + (inBand ? ' in-band' : '') + '"' + (inBand ? ' title="' + esc(t.band) + '"' : '') + '>' + (typeof l.price === 'number' ? money(l.price) : '<span class="muted">' + esc(t.priceNA) + '</span>') + '</div>' +
      '<div class="w-body"><a class="w-title" href="' + esc(l.url) + '" rel="noopener" target="_blank">' + esc(l.title) + '</a>' +
      '<div class="w-meta">' + meta.join(' · ') + '</div>' +
      '<div class="w-tags"><span class="lbl ' + L.cls + '" title="' + esc(l.label === 'checked' ? t.checkTip + (l.verifiedBy || '') : (l.verifiedBy || '')) + '">' + esc(L[lang]) + '</span>' +
      (W.isFresh(l, now) ? '<span class="new-tag">' + esc(t.newTag) + '</span>' : '') + flags + '</div>' +
      '<div class="w-src">' + esc(t.open) + ' <a href="' + esc(l.url) + '" rel="noopener" target="_blank">' + esc(W.SOURCES[l.source].name) + ' ↗</a>' + (also ? ' · ' + esc(t.also) + ' ' + also : '') + '</div>' +
      '</div></li>';
  }

  function render() {
    var t = T[lang];
    if (failed) { root.innerHTML = '<div class="w-head"><h2>' + esc(t.title) + '</h2></div><p class="w-error" role="alert">' + esc(t.failed) + '</p>'; return; }
    if (!feed) { root.innerHTML = skeleton(); return; }
    var now = Date.now();
    var shown = W.applyState(feed.listings, state, now);
    root.innerHTML =
      '<div class="w-head"><h2>' + esc(t.title) + '</h2><p class="w-swept">' + esc(t.swept) + ': <time datetime="' + esc(feed.sweptAt) + '">' + esc(when(feed.sweptAt)) + '</time></p></div>' +
      '<p class="w-criteria">' + esc(t.lead) + '</p>' + sourceList() + controls() +
      '<p class="w-count" aria-live="polite">' + esc(t.showing(shown.length, feed.listings.length)) + '</p>' +
      (shown.length ? '<ul class="w-list">' + shown.map(function (l) { return row(l, now); }).join('') + '</ul>'
        : '<div class="w-empty"><p>' + esc(t.none) + '</p><button type="button" class="btn w-clear">' + esc(t.clear) + '</button></div>') +
      // T7 (conv-427): the explanation lives behind a disclosure, not standing beside the filters
      '<details class="w-sources w-about"><summary>' + esc(t.about) + '</summary>' +
      '<p class="w-legend">' + esc(t.criteria) + '</p>' +
      (feed.checks ? '<p class="w-legend">' + esc(t.checks(feed.checks)) + '</p>' : '') +
      '<p class="w-legend">' + esc(t.legend) + '</p></details>';
  }

  root.addEventListener('change', function (e) {
    var k = e.target.getAttribute('data-k'); if (!k) return;
    if (e.target.type === 'checkbox') { if (e.target.checked) state[k] = true; else delete state[k]; }
    else { var v = e.target.value; if (v) state[k] = k === 'label' ? v : parseInt(v, 10); else delete state[k]; }
    pushState(); render();
  });
  root.addEventListener('click', function (e) {
    if (e.target.classList && e.target.classList.contains('w-clear')) { state = {}; pushState(); render(); }
  });
  document.querySelectorAll('[data-lang]').forEach(function (b) {
    b.addEventListener('click', function () { lang = b.getAttribute('data-lang'); pushState(); render(); });
  });
  if (state.lang === 'zh') { var zb = document.querySelector('[data-lang="zh"]'); if (zb) zb.click(); }

  render();
  fetch('watch/listings.json', { cache: 'no-cache' })
    .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
    .then(function (j) {
      var p = W.feedProblems(j);
      if (p.length && window.console) console.warn('OpenRent watch feed problems:', p);
      // An invalid listing is dropped at the seam, never shown with a label it has not earned.
      j.listings = (j.listings || []).filter(function (l) { return W.listingProblems(l).length === 0; });
      feed = j; render();
    })
    .catch(function (e) { if (window.console) console.error('OpenRent watch feed failed', e); failed = true; render(); });
})();
