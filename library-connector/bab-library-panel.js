/* BAB Library Connector panel — injected into Build-A-Beast by
   apply-patch.py. Lives inside the existing Library panel (bottom-left),
   adds no new overlay, so the viewing area stays clear. Talks to the
   library server on Harley (bab-library-server.mjs, port 8791). */
(function () {
  'use strict';
  if (window.__babLibraryConnector) return;
  window.__babLibraryConnector = true;

  var CANDIDATES = [];
  try {
    var saved = window.localStorage.getItem('bab-library-server');
    if (saved) CANDIDATES.push(saved);
  } catch (e) {}
  if (location.port === '8791') CANDIDATES.push(location.origin);
  CANDIDATES.push('http://100.93.79.39:8791', 'http://localhost:8791', 'http://127.0.0.1:8791');

  var base = null, catalog = [], kind = 'model', pack = '', query = '', shelf = '', mobile = '';

  var style = document.createElement('style');
  style.textContent = [
    '#bab-library{max-height:min(90vh,880px)}',
    '#bab-library-grid{flex:1 1 250px;min-height:216px}',
    '#bab-connector{flex:0 1 auto;border-top:1px solid rgba(255,255,255,.14);padding:8px 12px 10px;display:flex;flex-direction:column;gap:6px;min-height:0}',
    '#bab-connector .bc-head{display:flex;align-items:center;gap:8px}',
    '#bab-connector .bc-title{font-size:11px;font-weight:800;letter-spacing:.05em;text-transform:uppercase;color:#2ee6a8}',
    '#bab-connector .bc-status{font-size:10.5px;color:#b9bdc9;flex:1;min-width:0}',
    '#bab-connector .bc-row{display:flex;gap:6px;align-items:center}',
    '#bab-connector input[type=search]{flex:1;min-width:0;border-radius:999px;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.08);color:#f2f0e9;padding:7px 10px;font-size:12px}',
    '#bab-connector select{max-width:42%;border-radius:999px;border:1px solid rgba(255,255,255,.16);background:rgba(16,17,22,.9);color:#f2f0e9;padding:7px 8px;font-size:11.5px}',
    '#bab-connector .bc-chip{min-height:34px;padding:5px 11px;border-radius:999px;border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.06);color:#f2f0e9;font:700 11.5px system-ui,sans-serif;cursor:pointer}',
    '#bab-connector .bc-chip.on{border-color:#2ee6a8;background:rgba(46,230,168,.16)}',
    '#bab-connector .bc-save{min-height:38px;padding:6px 14px;border-radius:999px;border:1px solid rgba(192,127,20,.55);background:rgba(192,127,20,.14);color:#f2f0e9;font:700 12px system-ui,sans-serif;cursor:pointer}',
    '#bab-connector .bc-list{overflow:auto;max-height:28vh;display:flex;flex-direction:column;gap:4px;min-height:0}',
    '#bab-connector .bc-item{display:flex;flex-direction:row;align-items:center;gap:10px;text-align:left;border:1px solid rgba(255,255,255,.12);background:rgba(16,17,22,.72);color:#f2f0e9;border-radius:12px;padding:8px 10px;cursor:pointer;min-height:44px}',
    '#bab-connector .bc-thumb{flex:0 0 auto;width:52px;height:52px;object-fit:contain;border-radius:8px;background:rgba(16,17,22,.9)}',
    '#bab-connector .bc-item .bc-text{display:flex;flex-direction:column;gap:1px;min-width:0}',
    '#bab-connector .bc-item b{font-size:12px;line-height:1.15;overflow-wrap:break-word}',
    '#bab-connector .bc-item small{font-size:10px;color:#b9bdc9;line-height:1.25}',
    '#bab-connector .bc-item .bc-badge{color:#c07f14}',
    '#bab-connector .bc-count{font-size:10.5px;color:#b9bdc9}',
    '#bab-connector .bc-rig{border-top:1px solid rgba(255,255,255,.14);padding-top:8px;display:flex;flex-direction:column;gap:6px}',
    '#bab-connector .bc-rig-btn{flex:0 0 auto;width:38px;height:38px;border-radius:50%;border:1px solid rgba(46,230,168,.55);background:rgba(46,230,168,.14);color:#2ee6a8;cursor:pointer;display:flex;align-items:center;justify-content:center;padding:0}',
    '#bab-connector .bc-rig-btn svg{width:20px;height:20px}',
    '#bab-connector .bc-chip.pick{border-color:#c07f14;background:rgba(192,127,20,.18)}',
    '@media (max-width:640px){#bab-library{max-height:min(78vh,720px) !important;bottom:calc(158px + env(safe-area-inset-bottom)) !important}#bab-library-grid{flex:1 1 230px;min-height:216px}#bab-connector{flex:1 1 auto;min-height:0}#bab-connector .bc-list{max-height:none;flex:1 1 auto;min-height:36px}}',
  ].join('\n');
  document.head.appendChild(style);

  var host = document.getElementById('bab-library');
  if (!host) return;
  var box = document.createElement('div');
  box.id = 'bab-connector';
  box.innerHTML =
    '<div class="bc-head"><span class="bc-title">Harley Library</span>' +
    '<span class="bc-status" id="bc-status">Looking for the library server…</span></div>' +
    '<div class="bc-row"><input id="bc-search" type="search" placeholder="Search Harley models" aria-label="Search Harley library">' +
    '<select id="bc-pack" aria-label="Pack"><option value="">All packs</option></select></div>' +
    '<div class="bc-row" id="bc-kinds">' +
    '<button type="button" class="bc-chip on" data-kind="model">Models</button>' +
    '<button type="button" class="bc-chip" data-kind="image">Pictures</button>' +
    '<button type="button" class="bc-chip" data-kind="needs-export">Needs export</button></div>' +
    '<div class="bc-row"><select id="bc-shelf" aria-label="Category" style="max-width:100%;flex:1">' +
    '<option value="">All categories</option></select></div>' +
    '<div class="bc-row" id="bc-mobile">' +
    '<button type="button" class="bc-chip on" data-mobile="">All</button>' +
    '<button type="button" class="bc-chip" data-mobile="mobile">Mobile-ready (walking)</button>' +
    '<button type="button" class="bc-chip" data-mobile="non-mobile">Non-mobile</button></div>' +
    '<div class="bc-count" id="bc-count"></div>' +
    '<div class="bc-list" id="bc-list"></div>' +
    '<div class="bc-row"><button type="button" class="bc-save" id="bc-save">Save selected part to Harley Library</button></div>' +
    '<div class="bc-rig">' +
    '<div class="bc-row"><button type="button" class="bc-rig-btn" id="bc-rig-go" aria-label="Transfer rig" title="Transfer rig">' +
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">' +
    '<circle cx="5" cy="19" r="2.4"/><circle cx="12" cy="12" r="2.4"/><circle cx="19" cy="5" r="2.4"/>' +
    '<path d="M7 17l3-3M14 10l3-3"/></svg></button>' +
    '<span class="bc-title">Rig transfer</span>' +
    '<span class="bc-status" id="bc-rig-status">Put a rigged creature\'s skeleton onto one without bones.</span></div>' +
    '<div class="bc-count">Works best when both share a similar build and pose — fox to pig, not fox to dragon. Result saves to My Library and loads here.</div>' +
    '<div class="bc-row"><button type="button" class="bc-chip" id="bc-rig-source">1 · Pick rig source</button>' +
    '<button type="button" class="bc-chip" id="bc-rig-target">2 · Pick target</button>' +
    '<button type="button" class="bc-chip" id="bc-rig-selected">Target = selected part</button></div>' +
    '<div class="bc-count" id="bc-rig-picks">Source: none · Target: none</div>' +
    '</div>';
  host.appendChild(box);

  var statusEl = box.querySelector('#bc-status');
  var listEl = box.querySelector('#bc-list');
  var countEl = box.querySelector('#bc-count');
  var packEl = box.querySelector('#bc-pack');
  var shelfEl = box.querySelector('#bc-shelf');

  function setStatus(t) { statusEl.textContent = t; }
  function fmtSize(n) {
    if (n > 1048576) return (n / 1048576).toFixed(1) + ' MB';
    if (n > 1024) return Math.round(n / 1024) + ' KB';
    return n + ' B';
  }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  function render() {
    var q = query.trim().toLowerCase();
    var hits = catalog.filter(function (it) {
      if (it.kind !== kind) return false;
      if (pack && it.pack !== pack) return false;
      if (shelf && (it.tags || []).indexOf(shelf) < 0 && it.shelf !== shelf) return false;
      if (mobile === 'mobile' && !it.mobile) return false;
      if (mobile === 'non-mobile' && it.mobile) return false;
      if (q && (it.name + ' ' + it.pack + ' ' + it.file + ' ' + (it.shelf || '') + ' ' + (it.tags || []).join(' ')).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
    var shown = Math.min(hits.length, 100);
    countEl.textContent = 'showing ' + shown + ' of ' + hits.length + ' ' +
      (kind === 'model' ? 'models' : kind === 'image' ? 'pictures' : 'files needing a Blender export') +
      (hits.length > 100 ? ' — search or pick a pack to narrow' : '');
    listEl.innerHTML = hits.slice(0, 100).map(function (it, i) {
      var thumb = it.thumb && base
        ? '<img class="bc-thumb" alt="" loading="lazy" src="' + esc(base + '/api/thumb?path=' + encodeURIComponent(it.thumb)) + '">'
        : '';
      return '<button type="button" class="bc-item" data-i="' + catalog.indexOf(it) + '">' + thumb +
        '<span class="bc-text"><b>' + esc(it.name) + '</b>' +
        '<small>' + esc(it.shelf || it.pack) + ' · ' + (it.mobile ? 'Mobile-ready' : 'Non-mobile') +
        ' · ' + esc(it.pack) + ' · .' + esc(it.format) + ' · ' + fmtSize(it.size) +
        ' · <span class="bc-badge">' + esc(it.badge) + '</span></small></span></button>';
    }).join('');
  }

  function fileUrl(it, entryOverride, pathOverride) {
    var u = base + '/api/file?path=' + encodeURIComponent(pathOverride || it.path);
    var entry = entryOverride !== undefined ? entryOverride : it.entry;
    if (entry) u += '&entry=' + encodeURIComponent(entry);
    return u;
  }

  function loadItem(it) {
    if (it.format === 'crumbs-map' || it.pack === 'Crumbs Live') {
      // Crumbs Live map: load through BAB's live-map converter
      // (edit-only), not the model importer.
      if (typeof window.__babImportLiveMapJson !== 'function') {
        setStatus('Live-map hook missing — reload BAB, then tap Crumbs Live again.');
        return;
      }
      setStatus('Loading ' + it.name + '…');
      fetch(fileUrl(it)).then(function (r) {
        if (!r.ok) throw new Error('server said ' + r.status);
        return r.text();
      }).then(function (text) {
        window.__babImportLiveMapJson(text, it.file.replace(/\.json$/i, ''));
        setStatus(it.name + ' is in — edit only, the live game is untouched.');
      }).catch(function (err) { setStatus('Load failed: ' + err.message); });
      return;
    }
    if (it.kind === 'needs-export') {
      setStatus(it.file + ' is .' + it.format + ' — BAB has no loader for that. Export it as .glb from Blender first, then it will load here.');
      return;
    }
    if (typeof window.__babImportFromLibrary !== 'function') {
      setStatus('Import hook missing — this BAB copy predates the connector patch.');
      return;
    }
    setStatus('Loading ' + it.name + '…');
    var mtlReady = Promise.resolve(null);
    if (it.mtlEntry) mtlReady = fetch(fileUrl(it, it.mtlEntry)).then(function (r) { return r.ok ? r.text() : null; }).catch(function () { return null; });
    else if (it.mtlPath) mtlReady = fetch(fileUrl(it, null, it.mtlPath)).then(function (r) { return r.ok ? r.text() : null; }).catch(function () { return null; });
    Promise.all([fetch(fileUrl(it)).then(function (r) {
      if (!r.ok) throw new Error('server said ' + r.status);
      return r.arrayBuffer();
    }), mtlReady]).then(function (parts) {
      return window.__babImportFromLibrary(parts[0], it.file, parts[1]);
    }).then(function (g) {
      setStatus(g ? it.name + ' is in the scene — its own movable part.' : 'Could not load ' + it.name + '.');
    }).catch(function (err) {
      setStatus('Load failed: ' + err.message);
    });
  }

  var rigSource = null, rigTarget = null, rigUseSelected = false, pickMode = '';
  var rigStatusEl = box.querySelector('#bc-rig-status');
  var rigPicksEl = box.querySelector('#bc-rig-picks');
  var rigSourceBtn = box.querySelector('#bc-rig-source');
  var rigTargetBtn = box.querySelector('#bc-rig-target');
  var rigSelectedBtn = box.querySelector('#bc-rig-selected');
  function rigPicks() {
    rigPicksEl.textContent = 'Source: ' + (rigSource ? rigSource.name : 'none') +
      ' · Target: ' + (rigUseSelected ? 'selected part in scene' : rigTarget ? rigTarget.name : 'none');
    rigSourceBtn.classList.toggle('pick', pickMode === 'source');
    rigTargetBtn.classList.toggle('pick', pickMode === 'target');
    rigSelectedBtn.classList.toggle('on', rigUseSelected);
  }
  function setPickMode(mode) {
    pickMode = pickMode === mode ? '' : mode;
    if (pickMode) rigStatusEl.textContent = pickMode === 'source'
      ? 'Now tap a rigged .glb creature in the list — that skeleton is the one that moves.'
      : 'Now tap the .glb creature that needs bones.';
    rigPicks();
  }
  rigSourceBtn.addEventListener('click', function () { setPickMode('source'); });
  rigTargetBtn.addEventListener('click', function () { rigUseSelected = false; setPickMode('target'); });
  rigSelectedBtn.addEventListener('click', function () {
    rigUseSelected = !rigUseSelected; pickMode = '';
    rigStatusEl.textContent = rigUseSelected
      ? 'Target is the part selected in the scene. Pick a rig source, then tap the round rig button.'
      : 'Target back to a library pick.';
    rigPicks();
  });
  box.querySelector('#bc-rig-go').addEventListener('click', function () {
    if (!base) { rigStatusEl.textContent = 'Library server not reachable — start BAB Library on Harley first.'; return; }
    if (!rigSource) { rigStatusEl.textContent = 'Pick a rig source first (step 1).'; return; }
    if (!rigUseSelected && !rigTarget) { rigStatusEl.textContent = 'Pick a target (step 2), or use the selected part.'; return; }
    rigStatusEl.textContent = 'Transferring the rig on Harley…';
    var request;
    if (rigUseSelected) {
      if (typeof window.__babExportSelectedForLibrary !== 'function') {
        rigStatusEl.textContent = 'Save hook missing — this BAB copy predates the connector patch.'; return;
      }
      request = window.__babExportSelectedForLibrary().then(function (out) {
        if (!out) throw new Error('Pick a part in the scene first, then tap the rig button.');
        var u = base + '/api/rig-transfer?sourcePath=' + encodeURIComponent(rigSource.path) +
          (rigSource.entry ? '&sourceEntry=' + encodeURIComponent(rigSource.entry) : '') +
          '&name=' + encodeURIComponent(out.fileName.replace(/\.glb$/i, ''));
        return fetch(u, { method: 'POST', body: out.buf });
      });
    } else {
      request = fetch(base + '/api/rig-transfer', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          source: { path: rigSource.path, entry: rigSource.entry },
          target: { path: rigTarget.path, entry: rigTarget.entry },
          targetName: rigTarget.name,
        }),
      });
    }
    request.then(function (r) { return r.json(); }).then(function (res) {
      if (!res.ok) throw new Error(res.error || 'Rig transfer did not finish.');
      rigStatusEl.textContent = 'Done — "' + res.saved + '" saved to My Library with ' + res.bones + ' bones. Loading it…';
      return refreshCatalog().then(function () {
        var hit = catalog.filter(function (it) { return it.file === res.saved && it.pack === 'My Library'; })[0];
        if (hit) loadItem(hit);
      });
    }).catch(function (err) { rigStatusEl.textContent = err.message; });
  });
  rigPicks();

  listEl.addEventListener('click', function (e) {
    var btn = e.target.closest('.bc-item');
    if (!btn) return;
    var it = catalog[Number(btn.getAttribute('data-i'))];
    if (!it) return;
    if (pickMode) {
      if (it.format !== 'glb') {
        rigStatusEl.textContent = it.name + ' is .' + it.format + ' — rig transfer needs .glb models.';
        return;
      }
      if (pickMode === 'source') rigSource = it; else { rigTarget = it; rigUseSelected = false; }
      rigStatusEl.textContent = (pickMode === 'source' ? 'Rig source: ' : 'Target: ') + it.name +
        '. ' + (rigSource && (rigTarget || rigUseSelected) ? 'Tap the round rig button to transfer.' : 'Pick the other one next.');
      pickMode = '';
      rigPicks();
      return;
    }
    loadItem(it);
  });
  box.querySelector('#bc-search').addEventListener('input', function (e) { query = e.target.value; render(); });
  packEl.addEventListener('change', function () { pack = packEl.value; render(); });
  box.querySelector('#bc-kinds').addEventListener('click', function (e) {
    var chip = e.target.closest('.bc-chip');
    if (!chip) return;
    kind = chip.getAttribute('data-kind');
    box.querySelectorAll('#bc-kinds .bc-chip').forEach(function (c) { c.classList.toggle('on', c === chip); });
    render();
  });
  shelfEl.addEventListener('change', function () { shelf = shelfEl.value; render(); });
  box.querySelector('#bc-mobile').addEventListener('click', function (e) {
    var chip = e.target.closest('.bc-chip');
    if (!chip) return;
    mobile = chip.getAttribute('data-mobile');
    box.querySelectorAll('#bc-mobile .bc-chip').forEach(function (c) { c.classList.toggle('on', c === chip); });
    render();
  });

  box.querySelector('#bc-save').addEventListener('click', function () {
    if (!base) { setStatus('Library server not reachable — start BAB Library on Harley first.'); return; }
    if (typeof window.__babExportSelectedForLibrary !== 'function') {
      setStatus('Save hook missing — this BAB copy predates the connector patch.');
      return;
    }
    setStatus('Saving selected part…');
    window.__babExportSelectedForLibrary().then(function (out) {
      if (!out) { setStatus('Pick a part first, then tap Save.'); return null; }
      return fetch(base + '/api/save?name=' + encodeURIComponent(out.fileName), {
        method: 'POST', body: out.buf,
      }).then(function (r) { return r.json(); }).then(function (res) {
        setStatus('Saved "' + res.saved + '" to My Library on Harley — it will be here next time.');
        return refreshCatalog();
      });
    }).catch(function (err) { setStatus('Save failed: ' + err.message); });
  });

  function refreshCatalog() {
    return fetch(base + '/api/catalog').then(function (r) { return r.json(); }).then(function (data) {
      catalog = data.items || [];
      var counts = { model: 0, image: 0, 'needs-export': 0 };
      catalog.forEach(function (it) { if (counts[it.kind] !== undefined) counts[it.kind]++; });
      box.querySelectorAll('#bc-kinds .bc-chip').forEach(function (c) {
        var k = c.getAttribute('data-kind');
        var label = k === 'model' ? 'Models' : k === 'image' ? 'Pictures' : 'Needs export';
        c.textContent = label + ' (' + (counts[k] || 0) + ')';
      });
      var packs = [];
      catalog.forEach(function (it) { if (packs.indexOf(it.pack) < 0) packs.push(it.pack); });
      packs.sort();
      packEl.innerHTML = '<option value="">All packs</option>' + packs.map(function (p) {
        return '<option value="' + esc(p) + '"' + (p === pack ? ' selected' : '') + '>' + esc(p) + '</option>';
      }).join('');
      var SHELVES = ['Flora', 'Fauna', 'Beasts', 'Creatures', 'Human', 'Non-human',
        'Building', 'Materials', 'Tiles', 'Textures', 'Colors', 'Props & Other'];
      shelfEl.innerHTML = '<option value="">All categories (' + catalog.length + ')</option>' +
        SHELVES.map(function (sh) {
          var n = catalog.filter(function (it) {
            return (it.tags || []).indexOf(sh) >= 0 || it.shelf === sh;
          }).length;
          return '<option value="' + esc(sh) + '"' + (sh === shelf ? ' selected' : '') + '>' +
            esc(sh) + ' (' + n + ')</option>';
        }).join('');
      var mob = catalog.filter(function (it) { return it.mobile; }).length;
      box.querySelectorAll('#bc-mobile .bc-chip').forEach(function (c) {
        var m = c.getAttribute('data-mobile');
        c.textContent = m === 'mobile' ? 'Mobile-ready (' + mob + ')'
          : m === 'non-mobile' ? 'Non-mobile (' + (catalog.length - mob) + ')'
          : 'All (' + catalog.length + ')';
      });
      render();
    });
  }

  function tryBase(i) {
    if (i >= CANDIDATES.length) {
      setStatus('Not reachable. On Harley, double-click "BAB Library", then reopen this panel.');
      return;
    }
    var candidate = CANDIDATES[i];
    var ctrl = ('AbortController' in window) ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 2500) : null;
    fetch(candidate + '/api/health', ctrl ? { signal: ctrl.signal } : {})
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (health) {
        if (timer) clearTimeout(timer);
        base = candidate;
        try { window.localStorage.setItem('bab-library-server', base); } catch (e) {}
        setStatus('Connected — ' + health.items + ' items on Harley. Tap one to load it.');
        return refreshCatalog();
      })
      .catch(function () { if (timer) clearTimeout(timer); tryBase(i + 1); });
  }
  tryBase(0);
})();
