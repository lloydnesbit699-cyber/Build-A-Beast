
(function(){
  "use strict";
  var errBox = document.getElementById('err');
  window.addEventListener('error', function(e){
    errBox.style.display='block';
    errBox.textContent = 'Something hiccuped: ' + (e.message || 'unknown error');
  });

  // ---------- Workspace bounds ----------
  // The old caps (height 6, scale 0.2–4×, ±13 across) are lifted to a
  // wide-open workspace. The bounds that remain are only there to keep
  // a part from being flung or scaled so far the camera, fog, and grid
  // can no longer show it — far beyond anything you'd build by hand.
  var MAX_HEIGHT = 100;
  var MAX_XZ = 200;
  var MIN_SCALE = 0.05;
  var MAX_SCALE = 50;

  // ---------- Scene ----------
  var wrap = document.getElementById('canvas-wrap');
  var scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0a0c12);
  scene.fog = new THREE.Fog(0x0a0c12, 180, 1200);

  var camera = new THREE.PerspectiveCamera(50, 1, 0.1, 3000);
  var renderer = new THREE.WebGLRenderer({ antialias:true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  wrap.appendChild(renderer.domElement);

  var pmrem = new THREE.PMREMGenerator(renderer);
  if (THREE.RoomEnvironment) {
    // Deferred a beat: generating the environment map renders a whole
    // scene through PMREM, and on slow software WebGL that can stall
    // the page before its first paint. The lights carry the first
    // frames fine; the reflections land as soon as the map is ready.
    setTimeout(function(){
      try { scene.environment = pmrem.fromScene(new THREE.RoomEnvironment(), 0.04).texture; }
      catch(e){ /* the environment map is a nicety, never a blocker */ }
    }, 60);
  }

  // Fallback orbit controls, used only if the bundled addons are unavailable.
  if (typeof THREE.OrbitControls !== 'function'){
    THREE.OrbitControls = function(cam, dom){
      this.object = cam; this.domElement = dom;
      this.target = new THREE.Vector3();
      this.enabled = true; this.enableDamping = false;
      this.minDistance = 0.5; this.maxDistance = 600; this.maxPolarAngle = Math.PI * 0.52;
      var sph = new THREE.Spherical(), pan = new THREE.Vector3(), mode = null, lx = 0, ly = 0;
      var self = this;
      function sync(){ sph.setFromVector3(cam.position.clone().sub(self.target)); }
      sync();
      dom.addEventListener('pointerdown', function(e){
        if (!self.enabled) return;
        mode = (e.button === 2 || e.shiftKey) ? 'pan' : 'rot'; lx = e.clientX; ly = e.clientY; sync();
      });
      dom.addEventListener('pointermove', function(e){
        if (!self.enabled || !mode) return;
        var dx = e.clientX - lx, dy = e.clientY - ly; lx = e.clientX; ly = e.clientY;
        if (mode === 'rot'){
          sph.theta -= dx * 0.008;
          sph.phi = Math.max(0.08, Math.min(self.maxPolarAngle, sph.phi - dy * 0.008));
        } else {
          var s = sph.radius * 0.0016;
          var right = new THREE.Vector3().setFromMatrixColumn(cam.matrix, 0);
          var up = new THREE.Vector3().setFromMatrixColumn(cam.matrix, 1);
          pan.copy(right).multiplyScalar(-dx * s).add(up.clone().multiplyScalar(dy * s));
          self.target.add(pan); cam.position.add(pan);
        }
        cam.position.copy(self.target).add(new THREE.Vector3().setFromSpherical(sph));
        cam.lookAt(self.target);
      });
      function end(){ mode = null; }
      dom.addEventListener('pointerup', end); dom.addEventListener('pointercancel', end);
      dom.addEventListener('wheel', function(e){
        if (!self.enabled) return;
        e.preventDefault(); sync();
        sph.radius = Math.max(self.minDistance, Math.min(self.maxDistance, sph.radius * (e.deltaY > 0 ? 1.1 : 0.9)));
        cam.position.copy(self.target).add(new THREE.Vector3().setFromSpherical(sph));
        cam.lookAt(self.target);
      }, { passive:false });
      dom.addEventListener('contextmenu', function(e){ e.preventDefault(); });
      this.update = function(){ cam.lookAt(self.target); };
    };
  }
  var controls = new THREE.OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.zoomSpeed = 0.7; // gentler per-notch zoom, so a touchpad two-finger scroll doesn't lurch
  controls.maxPolarAngle = Math.PI * 0.52;
  controls.minDistance = 0.5;
  controls.maxDistance = 600;
  // Walking around is a full circle, never a partial arc: no azimuth
  // limits, so a drag (or the Around bar) can always carry you all the
  // way round to the other side of the build.
  controls.minAzimuthAngle = -Infinity;
  controls.maxAzimuthAngle = Infinity;
  // The camera is never clamped to the grid centre: panning is on
  // (right-drag / two-finger drag, along the ground), and selecting
  // a part moves the orbit pivot onto that part (see setSelection).
  controls.enablePan = true;
  controls.screenSpacePanning = false;
  controls.panSpeed = 1.0;
  function resetView(){
    clearViewShift();
    camera.position.set(9.5, 4.4, 12.5);
    controls.target.set(0, 0.9, 0);
    controls.update();
    applyViewShift();
  }
  resetView();

  var hemi = new THREE.HemisphereLight(0xdfe8ff, 0x2a2118, 0.75);
  scene.add(hemi);
  var sun = new THREE.DirectionalLight(0xfff1d6, 2.0);
  sun.position.set(7, 12, 5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -90; sun.shadow.camera.right = 90;
  sun.shadow.camera.top = 90; sun.shadow.camera.bottom = -90;
  scene.add(sun);
  var rim = new THREE.DirectionalLight(0x9db8ff, 0.7);
  rim.position.set(-8, 5, -7);
  scene.add(rim);

  var grid = new THREE.GridHelper(400, 400, 0x6f6132, 0x252a3a);
  grid.material.transparent = true; grid.material.opacity = 0.8;
  scene.add(grid);
  // The two thin gold axis lines from the blank-space look, crossing at origin.
  var axesGroup = new THREE.Group();
  var axisMat = new THREE.MeshBasicMaterial({ color:0xa8894a, transparent:true, opacity:0.55, depthWrite:false });
  var axisX = new THREE.Mesh(new THREE.PlaneGeometry(400, 0.035), axisMat);
  axisX.rotation.x = -Math.PI/2; axisX.position.y = 0.002;
  var axisZ = new THREE.Mesh(new THREE.PlaneGeometry(0.035, 400), axisMat);
  axisZ.rotation.x = -Math.PI/2; axisZ.position.y = 0.002;
  axesGroup.add(axisX); axesGroup.add(axisZ);
  scene.add(axesGroup);
  var ground = new THREE.Mesh(
    new THREE.CircleGeometry(200, 64),
    new THREE.ShadowMaterial({ opacity: 0.32 })
  );
  ground.rotation.x = -Math.PI/2; ground.position.y = -0.01;
  ground.receiveShadow = true;
  scene.add(ground);
  var originDot = new THREE.Mesh(
    new THREE.SphereGeometry(0.11, 16, 12),
    new THREE.MeshStandardMaterial({ color:0xf5d67a, emissive:0x8a6d1f, emissiveIntensity:0.55, roughness:.4 })
  );
  originDot.position.set(0, 0.05, 0);
  scene.add(originDot);

  // ---------- State ----------
  // Preset color sets, one row each in the Color tray (Bright also holds
  // the rainbow color-wheel picker at its end).
  var COLOR_SETS = [
    ['swatches',        ['#e5484d','#f2792f','#f2b33d','#46a758','#12a594','#3e8ef7','#8e6fd8','#e86aa8']],
    ['swatches-pastel', ['#f7a8b8','#fbc687','#f9e08a','#a9dba8','#a3d2e8','#bdb2ea','#e6c9f0','#f5f2ea']],
    ['swatches-earth',  ['#d8d5cc','#9aa0a8','#565d66','#23242a','#5a4632','#8a5a2b','#6f7d4f','#4f6157']],
    ['swatches-jewel',  ['#0b3d91','#7b1e3b','#0f766e','#b45309','#6d28d9','#be185d','#164e63','#3f6212']]
  ];
  var currentColor = '#3e8ef7';
  var tool = 'orbit';
  var items = [];
  var selected = null;
  var selection = [];
  var multiMode = false;
  var idSeq = 1;
  var spawnSeq = 0;

  var selHelpers = new THREE.Group();
  scene.add(selHelpers);
  function refreshHelpers(){
    while (selHelpers.children.length){
      var h = selHelpers.children.pop();
      selHelpers.remove(h);
      if (h.geometry) h.geometry.dispose();
    }
    selection.forEach(function(o){
      // Locked parts get a green box, free parts the usual gold one, so
      // a locked part reads as locked the moment you select it.
      var bh = new THREE.BoxHelper(o, isLocked(o) ? 0x57d977 : 0xf2b33d);
      selHelpers.add(bh);
    });
  }
  function updateHelpers(){
    selHelpers.children.forEach(function(h){ if (h.update) h.update(); });
  }
  // Back-compat shim: older code paths poke selHelper; route them to refresh.
  var selHelper = {
    setFromObject:function(){ refreshHelpers(); },
    update:function(){ updateHelpers(); },
    visible:true
  };

  // ---------- Trays ----------
  var openTrayId = null;
  function closeTrays(){
    openTrayId = null;
    document.querySelectorAll('.tray').forEach(function(t){ t.classList.remove('open'); });
    document.querySelectorAll('.sphere[data-tray]').forEach(function(s){ s.classList.remove('open'); });
    clearViewShift();
    syncPeekBtn();
  }
  function showTray(id, sphereEl){
    closeTrays();
    openTrayId = id;
    var tray = document.getElementById(id);
    if (!tray){ openTrayId = null; return; }
    // Bloom out from the side the sphere lives on: left-rail trays open
    // beside the left rail, right-rail trays beside the right rail.
    var fromRight = !!(sphereEl && sphereEl.closest && sphereEl.closest('.rail-right'));
    tray.classList.toggle('from-right', fromRight);
    tray.classList.toggle('from-left', !fromRight);
    // Stagger the bloom: the petal spheres unfurl first, then the
    // subcategories, then every icon sphere inside pops open in turn.
    tray.querySelectorAll('.bloom-dots span').forEach(function(elm, i){
      elm.style.setProperty('--d', (i * 0.05).toFixed(3) + 's');
    });
    tray.querySelectorAll('.subcat, .orb, .swatch, .chip').forEach(function(elm, i){
      elm.style.setProperty('--d', (0.08 + i * 0.04).toFixed(3) + 's');
    });
    tray.classList.add('open');
    if (sphereEl) sphereEl.classList.add('open');
    applyViewShift();
    syncPeekBtn();
  }
  function toggleTray(id, sphereEl){
    if (openTrayId === id){ closeTrays(); return; }
    showTray(id, sphereEl);
  }
  // Double-tap guard for the rail spheres: a sphere toggles its tray, so
  // a quick double-tap used to open a tray and instantly vanish it again
  // (or close one and pop it straight back). The second tap of a
  // double-tap on the same sphere is now ignored — a double-tap lands
  // exactly where a single tap does. A deliberate close or reopen just
  // needs a beat between taps.
  var lastSphereTapId = null, lastSphereTapAt = 0;
  document.querySelectorAll('.sphere[data-tray]').forEach(function(s){
    s.addEventListener('click', function(){
      var nowS = performance.now();
      if (lastSphereTapId === s.dataset.tray && nowS - lastSphereTapAt < 400) return;
      lastSphereTapId = s.dataset.tray; lastSphereTapAt = nowS;
      toggleTray(s.dataset.tray, s);
    });
  });
  // Belt and braces against double-tap zoom inside the editor (some
  // webviews still zoom on dblclick / the iOS gesture event even with
  // touch-action set): swallow both, so a double-tap can never zoom the
  // HUD off the screen.
  var appEl = document.getElementById('app');
  appEl.addEventListener('dblclick', function(e){ e.preventDefault(); });
  appEl.addEventListener('gesturestart', function(e){ e.preventDefault(); });
  // Blooming-sphere touch: every tray carries a row of five little
  // spheres under its title that unfurl like petals when it opens.
  document.querySelectorAll('.tray').forEach(function(tray){
    if (tray.querySelector('.bloom-dots')) return;
    var dots = document.createElement('div');
    dots.className = 'bloom-dots'; dots.setAttribute('aria-hidden', 'true');
    dots.innerHTML = '<span></span><span></span><span></span><span></span><span></span>';
    var title = tray.querySelector('.tray-title');
    if (title && title.nextSibling) tray.insertBefore(dots, title.nextSibling);
    else if (title) tray.appendChild(dots);
    else tray.insertBefore(dots, tray.firstChild);
  });

  // ---------- Help: hints + guided tour ----------
  var hintsOn = false;
  try { hintsOn = localStorage.getItem('bab-hints') === '1'; } catch(e){}
  var hintBubble = document.getElementById('hint-bubble');
  var hintsBtn = document.getElementById('btn-hints');
  var TOOL_HINTS = {
    orbit:'Orbit — drag to look around. Tap a part to select it.',
    walk:'Walk — drag to look, W A S D to move through the scene.',
    move:'Move — drag parts. Shift-drag is slow and fine.',
    pen:'3D Pen — draw lines. Lines connect where they touch.',
    cut:'Cut 3D — draw your exact curve across a part; it splits when your finger lifts.',
    erase:'Erase — tap a part to remove it.'
  };
  function showHint(text){
    if (!hintBubble) return;
    if (!hintsOn || !text){ hintBubble.classList.remove('show'); return; }
    hintBubble.textContent = text;
    hintBubble.classList.add('show');
  }
  function defaultHint(){
    showHint(TOOL_HINTS[tool] || 'Tap a sphere to open its tools. Help explains every icon.');
  }
  function syncHintsBtn(){
    if (hintsBtn) hintsBtn.setAttribute('aria-pressed', hintsOn ? 'true' : 'false');
    if (hintsOn) defaultHint(); else showHint('');
  }
  if (hintsBtn) hintsBtn.addEventListener('click', function(){
    hintsOn = !hintsOn;
    try { localStorage.setItem('bab-hints', hintsOn ? '1' : '0'); } catch(e){}
    syncHintsBtn();
  });
  function hintFromEvent(e){
    if (!hintsOn) return;
    var el = e.target && e.target.closest ? e.target.closest('button, .swatch, input, select, label') : null;
    if (!el){ defaultHint(); return; }
    var tip = el.querySelector ? el.querySelector('.tip') : null;
    var text = (tip && tip.textContent.trim()) || el.getAttribute('aria-label') || el.getAttribute('title') || el.textContent.trim();
    showHint(text);
  }
  document.addEventListener('mouseover', hintFromEvent);
  document.addEventListener('focusin', hintFromEvent);
  document.addEventListener('click', function(){ if (hintsOn) setTimeout(defaultHint, 60); });
  syncHintsBtn();

  var tourBox = document.getElementById('tour-box');
  var tourText = document.getElementById('tour-text');
  var tourIdx = -1;
  var TOUR_STEPS = [
    { sel:'[data-tray="tray-tools"]', text:'Tools — Orbit, Walk, Move, Multi, 3D Pen, Cut 3D, and Erase live here.' },
    { sel:'[data-tray="tray-pen"]', text:'Pen — line thickness, draw height, and the Air plane for drawing facing you.' },
    { sel:'[data-tray="tray-shapes"]', text:'Shapes — add a basic part at the placement height.' },
    { sel:'[data-tray="tray-color"]', text:'Color — recolor the selected part and set the pen and new shapes.' },
    { sel:'[data-tray="tray-files"]', text:'Files — save, load, import models, and export. Help lists every file type.' },
    { sel:'#sphere-selected', fallback:'[data-tray="tray-files"]', text:'Selected — appears when a part is picked. Move, part editing, Motion, tattoos, and lock live there.' },
    { sel:'[data-tray="tray-view"]', text:'View — reset the camera, flip to the other side, grid, and clear scene.' },
    { sel:'[data-tray="tray-help"]', text:'Help — every icon, file type, the .bab format, and what is new, all in one place.' }
  ];
  function tourTarget(step){
    var el = document.querySelector(step.sel);
    if (el && !el.classList.contains('hidden') && el.offsetParent !== null) return el;
    return step.fallback ? document.querySelector(step.fallback) : el;
  }
  function showTourStep(){
    document.querySelectorAll('.tour-hot').forEach(function(el){ el.classList.remove('tour-hot'); });
    if (tourIdx < 0 || tourIdx >= TOUR_STEPS.length){ stopTour(); return; }
    var step = TOUR_STEPS[tourIdx];
    var el = tourTarget(step);
    if (el) el.classList.add('tour-hot');
    if (tourText) tourText.textContent = 'Tour ' + (tourIdx + 1) + ' of ' + TOUR_STEPS.length + ' — ' + step.text;
    if (tourBox) tourBox.classList.add('show');
    var back = document.getElementById('tour-back');
    if (back) back.disabled = tourIdx === 0;
    var next = document.getElementById('tour-next');
    if (next) next.textContent = tourIdx === TOUR_STEPS.length - 1 ? 'Finish' : 'Next';
  }
  function startTour(){ closeTrays(); tourIdx = 0; showTourStep(); }
  function stopTour(){
    tourIdx = -1;
    document.querySelectorAll('.tour-hot').forEach(function(el){ el.classList.remove('tour-hot'); });
    if (tourBox) tourBox.classList.remove('show');
  }
  var tourBtn = document.getElementById('btn-tour');
  if (tourBtn) tourBtn.addEventListener('click', startTour);
  var tourBack = document.getElementById('tour-back');
  if (tourBack) tourBack.addEventListener('click', function(){ if (tourIdx > 0){ tourIdx--; showTourStep(); } });
  var tourNext = document.getElementById('tour-next');
  if (tourNext) tourNext.addEventListener('click', function(){ tourIdx++; showTourStep(); });
  var tourDone = document.getElementById('tour-done');
  if (tourDone) tourDone.addEventListener('click', stopTour);

  // ---------- HUD clear-view (hide / auto-fade) ----------
  // Deliberate only: the Hide HUD pill slides the rails away and the
  // H key does the same, while the double-tap guards above still stop
  // an accidental double-tap from vanishing the HUD. Idle fade: after
  // a few seconds with no tray open the rails sink to a ghost so the
  // model shows through, and any touch wakes them again.
  var hudToggleBtn = document.getElementById('hud-toggle');
  var hudToggleLabel = document.getElementById('hud-toggle-label');
  var hudHidden = false;
  var hudIdleTimer = null;
  function scheduleHudDim(){
    if (hudIdleTimer) clearTimeout(hudIdleTimer);
    hudIdleTimer = setTimeout(function(){
      hudIdleTimer = null;
      if (hudHidden) return;
      if (!openTrayId) document.body.classList.add('hud-dim');
      else scheduleHudDim();
    }, 4000);
  }
  function wakeHud(){
    document.body.classList.remove('hud-dim');
    scheduleHudDim();
  }
  function setHudHidden(h){
    hudHidden = !!h;
    document.body.classList.toggle('hud-hidden', hudHidden);
    hudToggleBtn.setAttribute('aria-pressed', hudHidden ? 'true' : 'false');
    hudToggleBtn.setAttribute('aria-label', hudHidden ? 'Show HUD' : 'Hide HUD');
    hudToggleBtn.title = hudHidden ? 'Show HUD (H)' : 'Hide HUD — clear the rails out of the way (H)';
    if (hudToggleLabel) hudToggleLabel.textContent = hudHidden ? 'Show HUD' : 'Hide HUD';
    if (hudHidden){
      closeTrays();
      document.body.classList.remove('hud-dim');
      if (hudIdleTimer){ clearTimeout(hudIdleTimer); hudIdleTimer = null; }
    } else {
      wakeHud();
    }
    syncPeekBtn();
  }
  hudToggleBtn.addEventListener('click', function(){ setHudHidden(!hudHidden); });
  document.addEventListener('pointerdown', function(){ if (!hudHidden) wakeHud(); });
  scheduleHudDim();

  // ---------- Tray view-shift + peek ----------
  // An open tray used to sit on top of the build: on a phone the tray
  // covered most of the screen, so the face being built (and every
  // other part and shape) hid behind the panel while you were picking
  // shapes, colors, or nudging the selection. Now, when a tray opens,
  // the camera and its target slide together just enough to centre
  // the build in the strip of screen the tray leaves uncovered —
  // beside the tray on wide screens, above the bottom sheet on
  // phones (the sheet layout itself lives in the CSS). Closing the
  // tray slides back by exactly the stored amount, so the view always
  // lands where it started. The Peek pill goes further: it ghosts the
  // open tray almost fully away so the build can be checked without
  // closing the tray and losing your place in it.
  var viewShiftVec = null;
  function clearViewShift(){
    if (!viewShiftVec) return;
    camera.position.sub(viewShiftVec);
    controls.target.sub(viewShiftVec);
    viewShiftVec = null;
    controls.update();
  }
  function applyViewShift(){
    // The bubble HUD floats over the scene without covering it, so
    // the camera never slides for a tray any more — opening or
    // closing one leaves the view (and any drag) exactly where it was.
    clearViewShift();
    return;
    if (!openTrayId || hudHidden) return;
    var tray = document.getElementById(openTrayId);
    if (!tray) return;
    var vw = window.innerWidth, vh = window.innerHeight;
    var dist = camera.position.distanceTo(controls.target);
    // World units per screen pixel at the target's depth (vertical).
    var wpp = 2 * dist * Math.tan(camera.fov * Math.PI / 360) / Math.max(1, vh);
    var right = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 0);
    var up = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 1);
    // "Appear" is where the build should move on screen; the camera
    // and target move by the opposite, which shifts the picture by
    // exactly that amount without touching the orbit or zoom.
    var appear = new THREE.Vector3();
    if (window.matchMedia('(max-width: 640px)').matches){
      var coverB = vh - tray.offsetTop;
      if (coverB < 40) return;
      appear.copy(up).multiplyScalar(Math.min(coverB / 2, vh * 0.30) * wpp);
    } else if (tray.classList.contains('from-right')){
      var coverR = vw - tray.offsetLeft;
      if (coverR < 40) return;
      appear.copy(right).multiplyScalar(-Math.min(coverR / 2, vw * 0.30) * wpp);
    } else {
      var coverL = tray.offsetLeft + tray.offsetWidth;
      if (coverL < 40) return;
      appear.copy(right).multiplyScalar(Math.min(coverL / 2, vw * 0.30) * wpp);
    }
    if (appear.lengthSq() === 0) return;
    viewShiftVec = appear.negate();
    camera.position.add(viewShiftVec);
    controls.target.add(viewShiftVec);
    controls.update();
  }
  function refreshViewShift(){ applyViewShift(); }
  var peekBtn = document.getElementById('peek-toggle');
  var peekLabel = document.getElementById('peek-toggle-label');
  var trayPeek = false;
  function setTrayPeek(p){
    trayPeek = !!p && !!openTrayId;
    document.body.classList.toggle('tray-peek', trayPeek);
    if (peekBtn){
      peekBtn.setAttribute('aria-pressed', trayPeek ? 'true' : 'false');
      peekBtn.setAttribute('aria-label', trayPeek ? 'Show tray' : 'Peek at build');
      peekBtn.title = trayPeek ? 'Show tray (P)' : 'Peek — ghost the open tray so you can see the parts and shapes behind it (P)';
    }
    if (peekLabel) peekLabel.textContent = trayPeek ? 'Show tray' : 'Peek at build';
  }
  function syncPeekBtn(){
    if (!peekBtn) return;
    peekBtn.classList.toggle('show', !!openTrayId && !hudHidden);
    if (!openTrayId) setTrayPeek(false);
  }
  if (peekBtn) peekBtn.addEventListener('click', function(){ setTrayPeek(!trayPeek); });

  // ---------- History (undo / redo) ----------
  var undoStack = [], redoStack = [];
  var btnUndo = document.getElementById('btn-undo');
  var btnRedo = document.getElementById('btn-redo');
  var countsEl = document.getElementById('counts');
  var selSphere = document.getElementById('sphere-selected');

  function refreshChrome(){
    btnUndo.disabled = undoStack.length === 0;
    btnRedo.disabled = redoStack.length === 0;
    btnUndo.classList.toggle('has-dot', undoStack.length > 0);
    var shapes = items.filter(function(i){return i.userData.kind==='shape';}).length;
    var manns = items.filter(function(i){return i.userData.kind==='mannequin'||i.userData.kind==='imported';}).length;
    var flags = items.filter(function(i){return i.userData.kind==='flagcanvas';}).length;
    var strokes = items.length - shapes - manns - flags;
    var txt = items.length + (items.length===1 ? ' object' : ' objects');
    if (items.length) txt += ' · ' + shapes + ' shapes · ' + manns + ' mannequins · ' + flags + ' flags · ' + strokes + ' strokes';
    var lockedTotal = items.filter(function(i){ return isLocked(i); }).length;
    if (lockedTotal) txt += ' · ' + lockedTotal + (lockedTotal === 1 ? ' locked' : ' locked');
    countsEl.textContent = txt;
    if (selected){
      selSphere.classList.remove('hidden');
      selSphere.classList.add('has-dot');
      document.getElementById('sel-name').textContent = selected.userData.name +
        (isLocked(selected) ? ' — locked' : '') +
        (selection.length > 1 ? '  (+' + (selection.length - 1) + ' more)' : '');
      var sc = document.getElementById('sel-count');
      if (sc) sc.textContent = selection.length > 1
        ? selection.length + ' parts selected — move, rotate, resize, color, and export apply to all of them'
        : '1 part selected';
      document.querySelectorAll('.btn-export-sel').forEach(function(b){ b.disabled = false; });
      updateSelHeightUI();
      syncRotUI();
    }
    updateLockUI();
    refreshLocoUI();
    if (!selected) {
      selSphere.classList.add('hidden');
      selSphere.classList.remove('has-dot');
      document.querySelectorAll('.btn-export-sel').forEach(function(b){ b.disabled = true; });
      if (openTrayId === 'tray-selected') closeTrays();
    }
    updateSelThumb();
  }
  function pushHistory(cmd){
    undoStack.push(cmd);
    if (undoStack.length > 80) undoStack.shift();
    redoStack.length = 0;
    refreshChrome();
    scheduleAutosave();
  }
  function doUndo(){
    var cmd = undoStack.pop(); if(!cmd) return;
    cmd.undo(); redoStack.push(cmd); refreshChrome(); scheduleAutosave();
  }
  function doRedo(){
    var cmd = redoStack.pop(); if(!cmd) return;
    cmd.redo(); undoStack.push(cmd); refreshChrome(); scheduleAutosave();
  }
  btnUndo.addEventListener('click', doUndo);
  btnRedo.addEventListener('click', doRedo);

  // ---------- Object registry ----------
  function register(obj){
    items.push(obj); scene.add(obj);
    // A part that arrives mid-lock-out (added, undone back, loaded)
    // joins the locked-out side unless it is part of the focus.
    ghostIfLockedOut(obj);
  }
  function unregister(obj){
    var i = items.indexOf(obj); if(i>=0) items.splice(i,1);
    scene.remove(obj);
    var si = selection.indexOf(obj);
    if (si >= 0){
      selection.splice(si,1);
      if (selected === obj) selected = selection.length ? selection[selection.length-1] : null;
      refreshHelpers();
      // The selection changed without going through setSelection
      // (a focused part was deleted or undone away): re-run the gate
      // so the lock-out follows what is actually selected.
      if (tattooFocus) updateTattooFocus('canvas');
    }
  }
  function addCommand(obj){
    return {
      undo:function(){ unregister(obj); },
      redo:function(){ register(obj); }
    };
  }
  function focusPivot(obj){
    // Double-tap a part to orbit around it instead of the grid
    // centre: the pivot lands on the part and the camera keeps its
    // direction and distance, so the part takes centre stage.
    if (!obj) return;
    var center = new THREE.Vector3();
    try {
      var box = new THREE.Box3().setFromObject(obj);
      if (!box.isEmpty()) box.getCenter(center);
      else obj.getWorldPosition(center);
    } catch(e){ obj.getWorldPosition(center); }
    var delta = center.sub(controls.target);
    if (delta.lengthSq() < 1e-8) return;
    camera.position.add(delta);
    controls.target.add(delta);
    controls.update();
  }
  function panPivotTo(e){
    // Double-tap empty ground pans the orbit pivot to the tapped
    // spot instead of snapping back to centre: the subject clamp
    // releases and the camera keeps its direction and distance.
    setNDC(e);
    raycaster.setFromCamera(pointerNDC, camera);
    var plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -controls.target.y);
    var hit = new THREE.Vector3();
    if (!raycaster.ray.intersectPlane(plane, hit)) return;
    var delta = hit.sub(controls.target);
    if (delta.lengthSq() < 1e-8) return;
    camera.position.add(delta);
    controls.target.add(delta);
    controls.update();
  }
  function setSelection(list, primary){
    selection = list ? list.slice() : [];
    selected = primary || (selection.length ? selection[selection.length-1] : null);
    refreshHelpers();
    refreshChrome();
    // Tattoo focus re-evaluates on every selection change; the origin
    // says whether the change came from the canvas or from a HUD menu
    // reselection (see the Tattoo focus block below).
    var origin = selectionOrigin; selectionOrigin = 'canvas';
    updateTattooFocus(origin);
  }
  function select(obj){
    setSelection(obj ? [obj] : [], obj || null);
  }
  function toggleSelect(obj){
    if (!obj) return;
    var list = selection.slice();
    var i = list.indexOf(obj);
    if (i >= 0) list.splice(i,1); else list.push(obj);
    setSelection(list, i >= 0 ? null : obj);
  }
  function selectAll(){
    setSelection(items.slice(), items.length ? items[items.length-1] : null);
  }

  // ---------- Tattoo focus (selection lock-out) ----------
  // When the selection involves a tattoo — a part wearing tattoos or
  // a full-body wrap — or a potential tattoo — a mannequin or imported
  // body (the parts tattoos are made for) or a flag canvas carrying
  // art — the rest of the scene locks out: every other part ghosts
  // back and can't be picked, dragged, erased, or added to the
  // selection. The lock-out holds until the selection is remade from
  // the HUD: Release in the focus bar up top, the Release chip in the
  // Selected tray's tattoo section, or Clear selection / Select all
  // parts in that tray. Canvas taps alone never break it — tapping a
  // locked-out part or empty ground just explains why nothing moved.
  // While it lasts, the HUD refocuses on the tattoo workflow: the
  // focus bar names the part, the Selected tray leads with its tattoo
  // section, and the Tattesh sphere carries the accent ring.
  var tattooFocus = false;
  var focusSet = [];
  var focusSuppressed = false;
  var selectionOrigin = 'canvas';
  var ghostedMats = [];
  var focusHintAt = 0;

  function partInvolvesTattoo(o){
    if (!o || !o.userData) return false;
    if (o.userData.tattoos && o.userData.tattoos.length) return true;
    if (o.userData.fullBodyTattoo) return true;
    // Only a part actually wearing a tattoo or wrap counts. Imports and
    // mannequins are ordinary parts until a tattoo lands on them —
    // treating every import as a tattoo locked the whole scene out.
    return false;
  }
  function ghostItem(it){
    it.traverse(function(n){
      if (!n.isMesh || !n.material) return;
      var mats = Array.isArray(n.material) ? n.material : [n.material];
      mats.forEach(function(m){
        for (var i = 0; i < ghostedMats.length; i++) if (ghostedMats[i].m === m) return;
        ghostedMats.push({ m:m, opacity:m.opacity, transparent:m.transparent });
        m.transparent = true;
        m.opacity = Math.min(m.opacity, 0.25);
      });
    });
  }
  function ghostIfLockedOut(obj){
    if (tattooFocus && focusSet.indexOf(obj) < 0) ghostItem(obj);
  }
  function unghostAll(){
    ghostedMats.forEach(function(r){ r.m.opacity = r.opacity; r.m.transparent = r.transparent; });
    ghostedMats = [];
  }
  function syncTattooFocusUI(){
    document.body.classList.toggle('tattoo-focus', tattooFocus);
    var bar = document.getElementById('tattoo-focus-bar');
    var txt = document.getElementById('tattoo-focus-text');
    if (bar){
      bar.classList.toggle('show', tattooFocus);
      if (tattooFocus && txt){
        txt.textContent = focusSet.length === 1
          ? 'Tattoo focus — ' + (focusSet[0].userData.name || 'part')
          : 'Tattoo focus — ' + focusSet.length + ' parts';
      }
    }
    var tray = document.getElementById('tray-selected');
    var sub = document.getElementById('subcat-tattoo');
    if (tray && sub){
      tray.classList.toggle('focus-mode', tattooFocus);
      if (tattooFocus){
        // The tattoo workflow leads the tray while the focus lasts.
        var firstSub = tray.querySelector('.subcat');
        if (firstSub && firstSub !== sub) tray.insertBefore(sub, firstSub);
      } else {
        tray.appendChild(sub);
      }
      var title = document.getElementById('subcat-tattoo-title');
      if (title) title.textContent = tattooFocus ? 'Tattoo focus — workflow' : 'Tattoo — Tattesh, by file';
      var note = document.getElementById('tattoo-focus-note');
      if (note) note.hidden = !tattooFocus;
    }
    var tatSphere = document.querySelector('.sphere[data-tray="tray-tattesh"]');
    if (tatSphere) tatSphere.classList.toggle('tattoo-hot', tattooFocus);
  }
  function setTattooFocus(on, quiet){
    var was = tattooFocus;
    tattooFocus = !!on;
    unghostAll();
    if (tattooFocus){
      focusSet = selection.slice();
      items.forEach(function(it){ if (focusSet.indexOf(it) < 0) ghostItem(it); });
    } else {
      focusSet = [];
    }
    syncTattooFocusUI();
    if (tattooFocus && !was && !quiet){
      // A fresh lock-out opens the Selected tray on its tattoo
      // workflow — unless the Tattesh Studio is up (it is a
      // full-screen bench; the tray waits underneath) or the tray is
      // already the one open.
      var studio = document.getElementById('tattesh-studio');
      if (openTrayId !== 'tray-selected' && !(studio && !studio.hidden)){
        showTray('tray-selected', selSphere);
      }
    }
  }
  function updateTattooFocus(origin, quiet){
    // Manual only: grabbing, moving, or selecting a part never locks
    // the scene out by itself. The lock-out engages solely from the
    // "Lock to this part" tap in the tattoo section, and ends when
    // the selection clears or is remade from the HUD.
    if (!selection.length || origin === 'hud'){
      focusSuppressed = false;
      if (tattooFocus) setTattooFocus(false);
      return;
    }
    if (tattooFocus){
      // Keep the lock on the parts it was engaged for; if the
      // selection moved outside them, the lock-out is over.
      var stillIn = selection.every(function(o){ return focusSet.indexOf(o) >= 0; });
      if (!stillIn) setTattooFocus(false);
    }
  }
  function reevaluateTattooFocus(quiet){
    // Tattoo data changed without a selection change (a tattoo was
    // placed, removed, wrapped, or unwrapped): re-run the same gate.
    updateTattooFocus('canvas', quiet);
  }
  function focusHint(){
    // Throttled, like the locked-part hint, so leaning on a ghosted
    // part doesn't spam the message.
    var now = Date.now();
    if (now - focusHintAt < 2500) return;
    focusHintAt = now;
    showErr('Tattoo focus is on — the other parts are locked out. Reselect from the HUD to work on everything again: Release in the gold bar up top, or Clear selection / Select all parts in the Selected tray.');
  }
  // The focus bar's own controls: Tattoo tools jumps to the Selected
  // tray (which leads with the tattoo workflow while focus is on);
  // Release is a HUD reselection — it clears the selection, which is
  // what ends the lock-out.
  var tfToolsBtn = document.getElementById('tattoo-focus-tools');
  if (tfToolsBtn) tfToolsBtn.addEventListener('click', function(){ showTray('tray-selected', selSphere); });
  var tfReleaseBtn = document.getElementById('tattoo-focus-release');
  if (tfReleaseBtn) tfReleaseBtn.addEventListener('click', function(){
    selectionOrigin = 'hud';
    select(null);
  });
  var tfLockBtn = document.getElementById('sel-tattoo-lock');
  if (tfLockBtn) tfLockBtn.addEventListener('click', function(){
    if (!selection.length){ showErr('Select the part first, then tap Lock to this part.'); return; }
    setTattooFocus(true);
  });
  var tfTrayReleaseBtn = document.getElementById('sel-tattoo-release');
  if (tfTrayReleaseBtn) tfTrayReleaseBtn.addEventListener('click', function(){
    selectionOrigin = 'hud';
    select(null);
  });

  // ---------- Object locking ----------
  // A locked part stays exactly where it is: every path that would
  // move, turn, resize, recolor, erase, or delete a part checks
  // isLocked() first and leaves locked parts alone. Selecting,
  // duplicating, and exporting a locked part still work, so a locked
  // part is never a dead end — select it and unlock it to edit again.
  function isLocked(o){ return !!(o && o.userData && o.userData.locked); }
  function unlockedOnly(list){ return (list || []).filter(function(o){ return !isLocked(o); }); }
  function lockedIn(list){ return (list || []).filter(function(o){ return isLocked(o); }); }
  var lockHintAt = 0;
  function lockHint(){
    // Throttled, so dragging against a locked part doesn't spam.
    var now = Date.now();
    if (now - lockHintAt < 2500) return;
    lockHintAt = now;
    showErr('That part is locked — select it and tap Unlock in the Selected sphere to change it.');
  }
  function setLockStatus(msg){
    var elx = document.getElementById('lock-status');
    if (elx && msg) elx.textContent = msg;
  }
  // Lock / unlock with one undo step. Only parts whose state actually
  // changes are recorded, so undo restores exactly what changed.
  function applyLockStates(list, locked){
    var targets = (list || []).filter(function(o){ return isLocked(o) !== locked; });
    if (!targets.length){ refreshHelpers(); updateLockUI(); return 0; }
    var before = targets.map(function(o){ return isLocked(o); });
    targets.forEach(function(o){ o.userData.locked = locked; });
    pushHistory({
      undo:function(){ targets.forEach(function(o, i){ o.userData.locked = before[i]; }); refreshHelpers(); refreshChrome(); },
      redo:function(){ targets.forEach(function(o){ o.userData.locked = locked; }); refreshHelpers(); refreshChrome(); }
    });
    refreshHelpers();
    refreshChrome();
    return targets.length;
  }
  function updateLockUI(){
    var pill = document.getElementById('lock-pill');
    var pillText = document.getElementById('lock-pill-text');
    var toggle = document.getElementById('lock-toggle');
    var tray = document.getElementById('tray-selected');
    if (!pill || !toggle) return;
    var lockedSel = lockedIn(selection).length;
    var allLocked = selection.length > 0 && lockedSel === selection.length;
    if (tray) tray.classList.toggle('is-locked', !!selected && isLocked(selected));
    if (!selection.length){
      pill.className = 'lock-pill'; pillText.textContent = 'Nothing selected';
      setChipLabel(toggle, 'Lock selected'); toggle.setAttribute('aria-pressed', 'false');
      return;
    }
    if (allLocked){
      pill.className = 'lock-pill on';
      pillText.textContent = selection.length === 1 ? 'Locked — it stays put' : 'All ' + selection.length + ' selected parts locked';
      setChipLabel(toggle, 'Unlock selected'); toggle.setAttribute('aria-pressed', 'true');
    } else if (lockedSel > 0){
      pill.className = 'lock-pill mixed';
      pillText.textContent = lockedSel + ' of ' + selection.length + ' selected locked';
      setChipLabel(toggle, 'Lock selected'); toggle.setAttribute('aria-pressed', 'false');
    } else {
      pill.className = 'lock-pill';
      pillText.textContent = selection.length === 1 ? 'Not locked' : 'None of the ' + selection.length + ' selected locked';
      setChipLabel(toggle, 'Lock selected'); toggle.setAttribute('aria-pressed', 'false');
    }
  }

  function setObjColor(obj, hex){
    obj.userData.colorHex = hex;
    var base = new THREE.Color(hex);
    obj.traverse(function(n){
      if (!n.isMesh || n.userData.isTattoo) return;
      if (n.material && n.material.color){
        // A textured part (imported model, flag image, full-body wrap)
        // takes the picked color as a tint — it used to be skipped
        // outright, so the color looked like it never set.
        if (n.userData.shadeFactor) n.material.color.copy(base).multiplyScalar(n.userData.shadeFactor);
        else n.material.color.set(hex);
      }
    });
  }
  function applyColor(hex, skipHistory){
    currentColor = hex;
    document.getElementById('color-face').style.background = hex;
    document.querySelectorAll('.swatch').forEach(function(s){
      s.setAttribute('aria-pressed', s.dataset.color === hex ? 'true' : 'false');
    });
    // Keep everything that uses the working color in step: the pen's
    // preview dot, the wheel's starting color, and a plain-language
    // confirmation line in the Color tray.
    if (penDot) penDot.material.color.set(hex);
    if (typeof customInput !== 'undefined' && customInput && customInput.value !== hex) customInput.value = hex;
    var pvEl = document.getElementById('color-preview');
    if (pvEl) pvEl.style.background = hex;
    var hxEl = document.getElementById('hex-input');
    if (hxEl && document.activeElement !== hxEl) hxEl.value = hex.toUpperCase();
    var csEl = document.getElementById('color-status');
    if (csEl) csEl.textContent = 'Color set: ' + hex + (selection.length
      ? ' — on ' + selection.length + (selection.length === 1 ? ' part' : ' parts') + ' now; the pen and new shapes use it too.'
      : ' — the pen and new shapes will use it. Pick a part first to recolor that part.');
    if (selection.length){
      // Locked parts keep their color; the rest recolor as usual. The
      // working color still changes either way, for the pen and new parts.
      var targets = unlockedOnly(selection);
      var skippedLocked = selection.length - targets.length;
      if (skippedLocked && csEl) csEl.textContent += ' ' + skippedLocked + (skippedLocked === 1 ? ' locked part kept' : ' locked parts kept') + ' its color.';
      var olds = targets.map(function(t){ return t.userData.colorHex; });
      targets.forEach(function(t){ setObjColor(t, hex); });
      if (!skipHistory && targets.length){
        pushHistory({
          undo:function(){ targets.forEach(function(t,i){ setObjColor(t, olds[i]); }); refreshChrome(); },
          redo:function(){ targets.forEach(function(t){ setObjColor(t, hex); }); refreshChrome(); }
        });
      }
    }
    refreshChrome();
    refreshThumbs();
  }

  // ---------- Colors UI ----------
  // Every swatch and the wheel are written directly in the tray's HTML
  // above, so all four sets are on the page even before this script runs —
  // here we only wire them up. One delegated listener covers every swatch
  // in every set; if a set row is ever found empty, it is refilled from
  // COLOR_SETS so a set can never silently go missing again.
  COLOR_SETS.forEach(function(set){
    var wrapEl = document.getElementById(set[0]);
    if (!wrapEl || wrapEl.querySelector('.swatch')) return;
    set[1].forEach(function(hex){
      var b = document.createElement('button');
      b.className = 'swatch'; b.style.background = hex; b.dataset.color = hex;
      b.title = hex; b.setAttribute('aria-label', 'Color ' + hex);
      b.setAttribute('aria-pressed', hex === currentColor ? 'true' : 'false');
      wrapEl.appendChild(b);
    });
  });
  document.getElementById('tray-color').addEventListener('click', function(e){
    var b = e.target && e.target.closest ? e.target.closest('.swatch') : null;
    if (b && b.dataset.color) applyColor(b.dataset.color);
  });
  var customInput = document.getElementById('wheel-input');
  var customStart = null;
  customInput.addEventListener('pointerdown', function(){
    customStart = selection.map(function(t){ return { t:t, hex:t.userData.colorHex }; });
  });
  customInput.addEventListener('focus', function(){
    if (!customStart) customStart = selection.map(function(t){ return { t:t, hex:t.userData.colorHex }; });
  });
  customInput.addEventListener('input', function(){ applyColor(customInput.value, true); });
  customInput.addEventListener('change', function(){
    var start = customStart, to = customInput.value;
    applyColor(to, true);
    if (start && start.length && start.some(function(s){ return s.hex !== to; })){
      pushHistory({
        undo:function(){ start.forEach(function(s){ setObjColor(s.t, s.hex); }); refreshChrome(); },
        redo:function(){ start.forEach(function(s){ setObjColor(s.t, to); }); refreshChrome(); }
      });
    }
    customStart = null;
  });
  // Typed hex entry — always sets the color, even in a webview where the
  // native wheel picker never fires its events.
  var hexInput = document.getElementById('hex-input');
  function applyHexField(){
    var v = (hexInput.value || '').trim();
    if (v.charAt(0) !== '#') v = '#' + v;
    if (/^#[0-9a-fA-F]{6}$/.test(v)) applyColor(v.toLowerCase());
    else if (/^#[0-9a-fA-F]{3}$/.test(v))
      applyColor(('#' + v[1] + v[1] + v[2] + v[2] + v[3] + v[3]).toLowerCase());
    else hexInput.value = currentColor.toUpperCase();
  }
  document.getElementById('btn-set-hex').addEventListener('click', applyHexField);
  hexInput.addEventListener('keydown', function(e){
    if (e.key === 'Enter'){ e.preventDefault(); applyHexField(); }
  });
  document.getElementById('color-face').style.background = currentColor;

  // ---------- Shapes ----------
  function makeMaterial(hex){
    return new THREE.MeshStandardMaterial({ color:hex, roughness:0.38, metalness:0.08 });
  }
  var SHAPES = [
    { id:'box',      name:'Box',      svg:'<rect x="4" y="4" width="16" height="16" rx="2"/>',
      geo:function(){ return new THREE.BoxGeometry(1.3,1.3,1.3); } },
    { id:'sphere',   name:'Ball',     svg:'<circle cx="12" cy="12" r="8"/>',
      geo:function(){ return new THREE.SphereGeometry(0.78, 36, 24); } },
    { id:'cylinder', name:'Cylinder', svg:'<ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6"/>',
      geo:function(){ return new THREE.CylinderGeometry(0.68,0.68,1.5,32); } },
    { id:'cone',     name:'Cone',     svg:'<path d="M12 3 21 21H3Z"/>',
      geo:function(){ return new THREE.ConeGeometry(0.85,1.7,32); } },
    { id:'torus',    name:'Ring',     svg:'<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.5"/>',
      geo:function(){ return new THREE.TorusGeometry(0.72,0.3,18,40); } },
    { id:'pyramid',  name:'Pyramid',  svg:'<path d="M12 3 22 21H2Z"/><path d="M12 3v18"/>',
      geo:function(){ return new THREE.ConeGeometry(1.0,1.5,4); } },
    { id:'flag',     name:'Canvas',   svg:'<path d="M3 17 8 6h13l-5 11Z"/><path d="M8 6l-2 11"/><path d="M21 6l-5 11"/>',
      blank:true, spawnY:1.25,
      geo:function(){ return new THREE.PlaneGeometry(2.3, 1.5, 24, 16); } }
  ];
  var shapesWrap = document.getElementById('shapes');
  SHAPES.forEach(function(def){
    var b = document.createElement('button');
    b.className = 'orb shape-orb';
    b.setAttribute('aria-label', 'Add ' + def.name);
    b.innerHTML = '<span class="orb-ball"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round">' + def.svg + '</svg><img class="thumb" alt="" /></span><span class="orb-label">' + def.name + '</span><span class="tip">Add ' + def.name + '</span>';
    b.addEventListener('click', function(){ addShape(def); });
    shapesWrap.appendChild(b);
  });

  var spawnInput = document.getElementById('spawn-height');
  var spawnVal = document.getElementById('spawn-height-val');
  function spawnHeight(){ return spawnInput.value / 10; }
  spawnInput.addEventListener('input', function(){ spawnVal.textContent = spawnHeight().toFixed(1); });

  function addShape(def){
    var hex = def.blank ? '#f5f2ea' : currentColor;
    var mat = makeMaterial(hex);
    if (def.id === 'flag') mat.side = THREE.DoubleSide;
    var mesh = new THREE.Mesh(def.geo(), mat);
    mesh.castShadow = true; mesh.receiveShadow = true;
    var a = spawnSeq * 2.4;
    mesh.position.set(Math.sin(a)*1.6, spawnHeight(), Math.cos(a)*1.6);
    if (def.id === 'torus') mesh.rotation.x = Math.PI/2;
    if (def.id === 'pyramid') mesh.rotation.y = Math.PI/4;
    spawnSeq++;
    mesh.userData = { id:idSeq++, kind:'shape', shapeId:def.id, name:def.name, colorHex:hex,
      baseRot:[mesh.rotation.x, mesh.rotation.y, mesh.rotation.z] };
    if (def.id === 'flag'){
      mesh.userData.flag = {
        base: mesh.geometry.attributes.position.array.slice(),
        phase: Math.random() * Math.PI * 2,
        width: 2.3
      };
    }
    register(mesh);
    pushHistory(addCommand(mesh));
    select(mesh);
    refreshChrome();
    return mesh;
  }
  // The scene starts blank — shapes come from the Shapes sphere.

  // ---------- Tools ----------
  function setTool(t){
    tool = t;
    document.querySelectorAll('[data-tool]').forEach(function(b){
      b.setAttribute('aria-pressed', b.dataset.tool === t ? 'true' : 'false');
    });
    document.querySelector('.sphere[data-tray="tray-tools"]').classList.toggle('has-dot', t !== 'orbit');
    document.body.classList.toggle('tool-cut', t === 'cut');
    controls.enabled = true;
    renderer.domElement.style.cursor = (t === 'pen' || t === 'cut' || t === 'detail') ? 'crosshair' : ((t === 'move' || t === 'walk') ? 'grab' : 'default');
  }
  document.querySelectorAll('[data-tool]').forEach(function(b){
    b.addEventListener('click', function(){
      setTool(b.dataset.tool);
      if (b.dataset.tool === 'walk') showModeToast('walk');
    });
  });

  // ---------- Double-tap toggle: Move ⇄ Drawing ----------
  // Lloyd asked for it directly: double-tap the canvas (two quick taps
  // in the same spot, touch or mouse) to flip between the Move tool and
  // the drawing tool (3D Pen), without opening the Tools tray. From
  // Orbit or Erase the first double-tap lands on Move — the safe home
  // tool — and the next one flips to Drawing, then back and forth.
  // The toast at the top names the mode you landed in, so the switch
  // is never a guess. The canvas pointer handler below calls this on
  // the second tap of a double-tap and swallows that tap, so it never
  // also starts a stroke, a drag, or an erase.
  var modeToastEl = document.getElementById('mode-toast');
  var modeToastText = document.getElementById('mode-toast-text');
  var modeToastTimer = null;
  function showModeToast(next){
    if (!modeToastEl) return;
    modeToastEl.classList.toggle('draw', next === 'pen');
    if (modeToastText) modeToastText.textContent = next === 'pen'
      ? 'Drawing — 3D Pen'
      : (next === 'walk'
        ? 'Walk — drag to look · W A S D to walk'
        : 'Move — drag parts');
    modeToastEl.classList.add('show');
    if (modeToastTimer) clearTimeout(modeToastTimer);
    modeToastTimer = setTimeout(function(){
      modeToastTimer = null;
      modeToastEl.classList.remove('show');
    }, 1600);
  }
  function toggleMoveDraw(){
    var next = tool === 'pen' ? 'move' : 'pen';
    if (tool !== 'pen' && tool !== 'move') next = 'move';
    setTool(next);
    showModeToast(next);
    return next;
  }

  // ---------- Pen settings ----------
  var brushInput = document.getElementById('brush');
  var brushVal = document.getElementById('brush-val');
  var heightInput = document.getElementById('pen-height');
  var heightVal = document.getElementById('pen-height-val');
  var airBtn = document.getElementById('btn-air');
  var airMode = false;
  function brushRadius(){ return brushInput.value / 100; }
  function penHeight(){ return heightInput.value / 10; }
  function syncPenLabels(){
    brushVal.textContent = brushRadius().toFixed(2);
    heightVal.textContent = penHeight().toFixed(1);
  }
  brushInput.addEventListener('input', syncPenLabels);
  heightInput.addEventListener('input', syncPenLabels);
  airBtn.addEventListener('click', function(){
    airMode = !airMode;
    airBtn.setAttribute('aria-pressed', airMode ? 'true' : 'false');
  });
  syncPenLabels();

  var penDot = new THREE.Mesh(
    new THREE.SphereGeometry(0.07, 14, 10),
    new THREE.MeshBasicMaterial({ color:0xf2b33d })
  );
  penDot.visible = false;
  scene.add(penDot);

  // ---------- Pointer interaction ----------
  var raycaster = new THREE.Raycaster();
  var pointerNDC = new THREE.Vector2();
  var dragPlane = new THREE.Plane();
  var hitPoint = new THREE.Vector3();

  function setNDC(e){
    var r = renderer.domElement.getBoundingClientRect();
    pointerNDC.x = ((e.clientX - r.left) / r.width) * 2 - 1;
    pointerNDC.y = -((e.clientY - r.top) / r.height) * 2 + 1;
  }
  function pickFrom(e, pool){
    setNDC(e);
    raycaster.setFromCamera(pointerNDC, camera);
    var hits = raycaster.intersectObjects(pool, true);
    if (!hits.length) return null;
    var o = hits[0].object;
    while (o && pool.indexOf(o) < 0) o = o.parent;
    return o;
  }
  function pickObject(e){
    // Tattoo focus: picking only reaches the focused parts — every
    // other part is locked out of selection, dragging, and erasing
    // alike, because they all start from this one pick.
    return pickFrom(e, (tattooFocus && focusSet.length) ? focusSet : items);
  }
  function pickAnyObject(e){
    // The unfiltered pick, used to tell a tap on a locked-out part
    // apart from a tap on empty ground while tattoo focus is on.
    return pickFrom(e, items);
  }
  // ---------- Detail paint (freehand color detail, no tattoo) ----------
  // The solid color stays the part's base; Detail paints vertex
  // color over it where the brush touches, so a creature or object
  // can be detailed by hand at any zoom without a tattoo wrap.
  // Detail rides the edited-geometry save path (color attribute
  // included), so it survives save/load like Repair and Smooth.
  var detailPainting = false, detailStroke = null;
  function detailRootOf(o){ while (o && items.indexOf(o) < 0) o = o.parent; return o; }
  function subdivideOnce(geo){
    var g = geo.index ? geo.toNonIndexed() : geo;
    var pos = g.attributes.position;
    if (!pos || pos.count % 3 !== 0 || pos.count > 9000) return geo;
    var names = Object.keys(g.attributes).filter(function(n){ return g.attributes[n].itemSize >= 2; });
    var out = {};
    names.forEach(function(n){ out[n] = []; });
    function pushMid(n, a, b){
      var at = g.attributes[n], s = at.itemSize;
      for (var k = 0; k < s; k++) out[n].push((at.array[a*s+k] + at.array[b*s+k]) / 2);
    }
    function pushV(n, a){
      var at = g.attributes[n], s = at.itemSize;
      for (var k = 0; k < s; k++) out[n].push(at.array[a*s+k]);
    }
    for (var i = 0; i < pos.count; i += 3){
      var a = i, b = i+1, c = i+2;
      // a, ab, ca / ab, b, bc / ca, bc, c / ab, bc, ca
      var tris = [[a,'ab','ca'],['ab',b,'bc'],['ca','bc',c],['ab','bc','ca']];
      tris.forEach(function(t){
        t.forEach(function(v){
          names.forEach(function(n){
            if (v === 'ab') pushMid(n, a, b);
            else if (v === 'bc') pushMid(n, b, c);
            else if (v === 'ca') pushMid(n, c, a);
            else pushV(n, v);
          });
        });
      });
    }
    var ng = new THREE.BufferGeometry();
    names.forEach(function(n){ ng.setAttribute(n, new THREE.BufferAttribute(new Float32Array(out[n]), g.attributes[n].itemSize)); });
    if (ng.attributes.normal) ng.computeVertexNormals();
    return ng;
  }
  function ensureDetailColors(mesh){
    var geo = mesh.geometry;
    if (!geo.attributes.color){
      if (!mesh.userData.detailSubdivided){ mesh.geometry = subdivideOnce(geo); mesh.userData.detailSubdivided = true; geo = mesh.geometry; }
      var base = (mesh.material && mesh.material.color) ? mesh.material.color : new THREE.Color('#cfd3da');
      var n = geo.attributes.position.count, arr = new Float32Array(n * 3);
      for (var i = 0; i < n; i++){ arr[i*3] = base.r; arr[i*3+1] = base.g; arr[i*3+2] = base.b; }
      geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    }
    if (mesh.material && !Array.isArray(mesh.material)){
      mesh.material = mesh.material.clone();
      mesh.material.vertexColors = true;
      mesh.material.color.set('#ffffff');
      mesh.material.needsUpdate = true;
    }
  }
  function detailRadiusWorld(){
    var dist = camera.position.distanceTo(controls.target);
    return Math.max(0.04, Math.min(1.6, brushRadius() * 3 * Math.max(0.35, dist / 10)));
  }
  function paintDetailAt(e){
    setNDC(e);
    raycaster.setFromCamera(pointerNDC, camera);
    var hits = raycaster.intersectObjects(items, true);
    if (!hits.length) return false;
    var hit = null;
    for (var h = 0; h < hits.length; h++){ if (hits[h].object.isMesh && !hits[h].object.userData.isTattoo){ hit = hits[h]; break; } }
    if (!hit) return false;
    var root = detailRootOf(hit.object);
    if (!root || root.userData.kind === 'stroke' || root.userData.kind === 'flagcanvas') return false;
    if (tattooFocus && focusSet.length && focusSet.indexOf(root) < 0) return false;
    if (isLocked(root)){ lockHint(); return false; }
    var mesh = hit.object;
    if (Array.isArray(mesh.material)){ showErr('Detail paint needs a single-material part.'); return false; }
    if (detailStroke && !detailStroke.seen.has(mesh)){
      detailStroke.seen.add(mesh);
      detailStroke.entries.push({ mesh:mesh, root:root,
        before: mesh.geometry.attributes.color ? mesh.geometry.attributes.color.array.slice() : null,
        matHex: mesh.material && mesh.material.color ? '#' + mesh.material.color.getHexString() : null });
    }
    ensureDetailColors(mesh);
    var geo = mesh.geometry, pos = geo.attributes.position, col = geo.attributes.color;
    var local = mesh.worldToLocal(hit.point.clone());
    var scale = new THREE.Vector3(); mesh.getWorldScale(scale);
    var avgScale = Math.max(0.001, (Math.abs(scale.x) + Math.abs(scale.y) + Math.abs(scale.z)) / 3);
    var r = detailRadiusWorld() / avgScale, r2 = r * r;
    var paint = new THREE.Color(currentColor);
    var v = new THREE.Vector3();
    for (var i = 0; i < pos.count; i++){
      v.fromBufferAttribute(pos, i);
      var d2 = v.distanceToSquared(local);
      if (d2 > r2) continue;
      var fall = 1 - Math.sqrt(d2) / r;
      var k = Math.min(1, 0.25 + fall * 0.95);
      col.array[i*3]   += (paint.r - col.array[i*3]) * k;
      col.array[i*3+1] += (paint.g - col.array[i*3+1]) * k;
      col.array[i*3+2] += (paint.b - col.array[i*3+2]) * k;
    }
    if (hit.face){
      [hit.face.a, hit.face.b, hit.face.c].forEach(function(i){
        col.array[i*3]   += (paint.r - col.array[i*3]) * 0.65;
        col.array[i*3+1] += (paint.g - col.array[i*3+1]) * 0.65;
        col.array[i*3+2] += (paint.b - col.array[i*3+2]) * 0.65;
      });
    }
    col.needsUpdate = true;
    root.userData.editedGeo = true;
    return true;
  }
  function endDetailStroke(){
    if (!detailPainting) return;
    detailPainting = false;
    controls.enabled = true;
    var stroke = detailStroke; detailStroke = null;
    if (!stroke || !stroke.entries.length) return;
    stroke.entries.forEach(function(en){
      en.after = en.mesh.geometry.attributes.color ? en.mesh.geometry.attributes.color.array.slice() : null;
    });
    pushHistory({
      undo:function(){ stroke.entries.forEach(function(en){
        if (en.before){ en.mesh.geometry.setAttribute('color', new THREE.BufferAttribute(en.before.slice(), 3)); }
        else { en.mesh.geometry.deleteAttribute('color'); if (en.mesh.material){ en.mesh.material.vertexColors = false; if (en.matHex) en.mesh.material.color.set(en.matHex); en.mesh.material.needsUpdate = true; } }
      }); },
      redo:function(){ stroke.entries.forEach(function(en){
        if (en.after){ en.mesh.geometry.setAttribute('color', new THREE.BufferAttribute(en.after.slice(), 3)); if (en.mesh.material){ en.mesh.material.vertexColors = true; en.mesh.material.color.set('#ffffff'); en.mesh.material.needsUpdate = true; } }
      }); }
    });
    scheduleAutosave();
  }
  function pointOnDrawPlane(e, out){
    setNDC(e);
    raycaster.setFromCamera(pointerNDC, camera);
    if (airMode){
      var n = new THREE.Vector3();
      camera.getWorldDirection(n);
      dragPlane.setFromNormalAndCoplanarPoint(n, controls.target);
    } else {
      dragPlane.set(new THREE.Vector3(0,1,0), -penHeight());
    }
    return raycaster.ray.intersectPlane(dragPlane, out);
  }

  // --- Stroke building ---
  var drawing = false, strokePts = [], strokeMesh = null, lastRebuild = 0;
  function rebuildStroke(){
    if (!strokeMesh) return;
    if (strokePts.length < 2){
      strokeMesh.geometry.dispose();
      strokeMesh.geometry = new THREE.SphereGeometry(brushRadius()*1.4, 12, 10);
      strokeMesh.position.copy(strokePts[0]);
      return;
    }
    strokeMesh.position.set(0,0,0);
    var curve = new THREE.CatmullRomCurve3(strokePts.slice());
    var segs = Math.min(220, Math.max(16, strokePts.length * 3));
    var g = new THREE.TubeGeometry(curve, segs, brushRadius(), 8, false);
    strokeMesh.geometry.dispose();
    strokeMesh.geometry = g;
  }
  var chainTarget = null, chainEnd = null;
  // A pen part holds one or more paths (lines). Lines connect when
  // they touch — at an end, across a crossing, or into the middle of
  // another line — and the part keeps every path, so lines can be
  // separated again and spread apart.
  function strokePaths(o){
    if (o.userData.paths && o.userData.paths.length) return o.userData.paths;
    return o.userData.points ? [o.userData.points] : [];
  }
  function buildStrokeGeometry(paths, rad){
    var geos = [];
    paths.forEach(function(path){
      var v = path.map(function(q){ return new THREE.Vector3(q[0], q[1], q[2]); });
      if (!v.length) return;
      if (v.length < 2){
        var sg = new THREE.SphereGeometry(rad * 1.4, 12, 10);
        sg.translate(v[0].x, v[0].y, v[0].z);
        geos.push(sg);
        return;
      }
      var curve = new THREE.CatmullRomCurve3(v);
      geos.push(new THREE.TubeGeometry(curve, Math.min(220, Math.max(16, v.length * 3)), rad, 8, false));
    });
    if (!geos.length) return new THREE.SphereGeometry(rad * 1.4, 12, 10);
    if (geos.length === 1) return geos[0];
    var posA = [], norA = [], uvA = [], idxA = [], off = 0;
    geos.forEach(function(g){
      var p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv;
      for (var i = 0; i < p.count; i++){
        posA.push(p.getX(i), p.getY(i), p.getZ(i));
        norA.push(n ? n.getX(i) : 0, n ? n.getY(i) : 1, n ? n.getZ(i) : 0);
        uvA.push(u ? u.getX(i) : 0, u ? u.getY(i) : 0);
      }
      var idx = g.index ? g.index.array : null;
      if (idx){ for (var j = 0; j < idx.length; j++) idxA.push(idx[j] + off); }
      else { for (var k = 0; k < p.count; k++) idxA.push(k + off); }
      off += p.count;
      g.dispose();
    });
    var out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(posA, 3));
    out.setAttribute('normal', new THREE.Float32BufferAttribute(norA, 3));
    out.setAttribute('uv', new THREE.Float32BufferAttribute(uvA, 2));
    out.setIndex(idxA);
    return out;
  }
  function rebuildStrokeMesh(mesh, pts, rad){
    var paths = (pts && pts.length && Array.isArray(pts[0]) && Array.isArray(pts[0][0])) ? pts : [pts];
    mesh.geometry.dispose();
    mesh.geometry = buildStrokeGeometry(paths, rad);
    // The part transform stays put: paths are local geometry, and a
    // moved line must not jump back when its geometry rebuilds.
  }
  function setStrokePaths(o, paths){
    o.userData.paths = paths;
    o.userData.points = paths[0] || [];
    rebuildStrokeMesh(o, paths, o.userData.radius || brushRadius());
  }
  function strokeWorldPaths(o){
    o.updateMatrixWorld(true);
    return strokePaths(o).map(function(path){
      return path.map(function(q){
        var v = new THREE.Vector3(q[0], q[1], q[2]).applyMatrix4(o.matrixWorld);
        return [v.x, v.y, v.z];
      });
    });
  }
  function nearestOnStrokes(p, maxDist, exclude){
    var best = null, bestD2 = maxDist * maxDist;
    var ab = new THREE.Vector3(), ap = new THREE.Vector3(), proj = new THREE.Vector3();
    items.forEach(function(o){
      if (o === exclude || !o.userData || o.userData.kind !== 'stroke' || isLocked(o)) return;
      strokeWorldPaths(o).forEach(function(path, pi){
        for (var i = 0; i < path.length - 1; i++){
          var a = path[i], b = path[i + 1];
          ab.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
          ap.set(p.x - a[0], p.y - a[1], p.z - a[2]);
          var len2 = ab.lengthSq();
          var t = len2 > 0 ? Math.max(0, Math.min(1, ap.dot(ab) / len2)) : 0;
          proj.set(a[0] + ab.x * t, a[1] + ab.y * t, a[2] + ab.z * t);
          var d2 = proj.distanceToSquared(p);
          if (d2 < bestD2){ bestD2 = d2; best = { target:o, point:proj.clone(), pathIdx:pi, segIdx:i, t:t }; }
        }
        if (path.length === 1){
          proj.set(path[0][0], path[0][1], path[0][2]);
          var d21 = proj.distanceToSquared(p);
          if (d21 < bestD2){ bestD2 = d21; best = { target:o, point:proj.clone(), pathIdx:pi, segIdx:0, t:0 }; }
        }
      });
    });
    return best;
  }
  function segSegDist2(p1, q1, p2, q2){
    var d1 = [q1[0]-p1[0], q1[1]-p1[1], q1[2]-p1[2]], d2 = [q2[0]-p2[0], q2[1]-p2[1], q2[2]-p2[2]], r = [p1[0]-p2[0], p1[1]-p2[1], p1[2]-p2[2]];
    function dot(a,b){ return a[0]*b[0]+a[1]*b[1]+a[2]*b[2]; }
    var a = dot(d1,d1), e = dot(d2,d2), f = dot(d2,r), s, t;
    if (a <= 1e-12 && e <= 1e-12){ s = 0; t = 0; }
    else if (a <= 1e-12){ s = 0; t = Math.max(0, Math.min(1, f / e)); }
    else {
      var c = dot(d1,r);
      if (e <= 1e-12){ t = 0; s = Math.max(0, Math.min(1, -c / a)); }
      else {
        var b2 = dot(d1,d2), denom = a * e - b2 * b2;
        s = denom > 1e-12 ? Math.max(0, Math.min(1, (b2 * f - c * e) / denom)) : 0;
        t = (b2 * s + f) / e;
        if (t < 0){ t = 0; s = Math.max(0, Math.min(1, -c / a)); }
        else if (t > 1){ t = 1; s = Math.max(0, Math.min(1, (b2 - c) / a)); }
      }
    }
    var dx = r[0] + d1[0]*s - d2[0]*t, dy = r[1] + d1[1]*s - d2[1]*t, dz = r[2] + d1[2]*s - d2[2]*t;
    return dx*dx + dy*dy + dz*dz;
  }
  function strokesTouch(a, b, maxDist){
    var d2max = maxDist * maxDist, found = false;
    var pa = strokeWorldPaths(a), pb = strokeWorldPaths(b);
    pa.forEach(function(pathA){
      if (found) return;
      pb.forEach(function(pathB){
        if (found) return;
        var segsA = Math.max(1, pathA.length - 1), segsB = Math.max(1, pathB.length - 1);
        for (var i = 0; i < segsA && !found; i++){
          var a1 = pathA[i], a2 = pathA[Math.min(i + 1, pathA.length - 1)];
          for (var j = 0; j < segsB; j++){
            var b1 = pathB[j], b2 = pathB[Math.min(j + 1, pathB.length - 1)];
            if (segSegDist2(a1, a2, b1, b2) <= d2max){ found = true; break; }
          }
        }
      });
    });
    return found;
  }
  function touchedStrokeTargets(pts, maxDist){
    var out = [], d2max = maxDist * maxDist;
    var line = pts.map(function(q){ return [q.x, q.y, q.z]; });
    items.forEach(function(o){
      if (!o.userData || o.userData.kind !== 'stroke' || isLocked(o)) return;
      var hit = false;
      strokeWorldPaths(o).forEach(function(path){
        if (hit) return;
        var segsB = Math.max(1, path.length - 1), segsA = Math.max(1, line.length - 1);
        for (var i = 0; i < segsA && !hit; i++){
          var a1 = line[i], a2 = line[Math.min(i + 1, line.length - 1)];
          for (var j = 0; j < segsB; j++){
            var b1 = path[j], b2 = path[Math.min(j + 1, path.length - 1)];
            if (segSegDist2(a1, a2, b1, b2) <= d2max){ hit = true; break; }
          }
        }
      });
      if (hit) out.push(o);
    });
    return out;
  }
  function startStroke(e){
    var p = pointOnDrawPlane(e, new THREE.Vector3());
    if (!p) return false;
    drawing = true;
    controls.enabled = false;
    // Lines connect where they touch: a new stroke that starts near
    // any point of an existing line snaps onto that point — an end,
    // a crossing, or the middle of the line — and builds off it.
    chainTarget = null; chainEnd = null;
    var snapHit = nearestOnStrokes(p, Math.max(0.6, brushRadius() * 5), null);
    if (snapHit){ chainTarget = snapHit.target; chainEnd = snapHit; }
    strokePts = snapHit ? [snapHit.point.clone(), p.clone()] : [p.clone()];
    strokeMesh = new THREE.Mesh(
      new THREE.SphereGeometry(brushRadius()*1.4, 12, 10),
      new THREE.MeshStandardMaterial({ color:currentColor, roughness:0.45, metalness:0.05 })
    );
    strokeMesh.position.copy(p);
    strokeMesh.castShadow = true;
    scene.add(strokeMesh);
    return true;
  }
  function extendStroke(e){
    var p = pointOnDrawPlane(e, hitPoint);
    if (!p) return;
    var touchHit = nearestOnStrokes(p, Math.max(0.35, brushRadius() * 3), null);
    if (touchHit){
      p = touchHit.point.clone();
      if (!chainTarget){ chainTarget = touchHit.target; chainEnd = touchHit; }
    }
    penDot.position.copy(p);
    var last = strokePts[strokePts.length-1];
    if (last.distanceToSquared(p) < 0.006) return;
    strokePts.push(p.clone());
    var now = performance.now();
    if (now - lastRebuild > 40){ rebuildStroke(); lastRebuild = now; }
  }
  // A lone tap in Pen mode leaves a tiny dot stroke. If that tap turns
  // out to be the first half of a double-tap toggle, the dot was never
  // meant as drawing — the double-tap handler discards it (below) so
  // toggling out of Drawing doesn't litter the scene with dots.
  var lastTapStrokeMesh = null, lastTapStrokeAt = 0;
  function discardTapStroke(){
    if (!lastTapStrokeMesh) return;
    var m = lastTapStrokeMesh;
    lastTapStrokeMesh = null;
    if (performance.now() - lastTapStrokeAt > 600) return;
    if (items.indexOf(m) < 0) return;
    unregister(m);
    // The dot's add-command is the newest history entry (nothing else
    // can land between a tap and its double-tap partner); drop it too,
    // so Undo doesn't resurrect a dot the toggle already cleaned up.
    if (undoStack.length) undoStack.pop();
    redoStack.length = 0;
    refreshHelpers();
    refreshChrome();
    scheduleAutosave();
  }
  function endStroke(){
    if (!drawing) return;
    drawing = false;
    controls.enabled = true;
    rebuildStroke();
    var touchedTargets = strokePts.length > 1 ? touchedStrokeTargets(strokePts, Math.max(0.35, brushRadius() * 3)) : [];
    if (chainTarget && touchedTargets.indexOf(chainTarget) < 0) touchedTargets.unshift(chainTarget);
    if (touchedTargets.length && strokePts.length > 1){
      // The new line touched old lines: connect everything it touched
      // into one part. Touching a path's end continues that path;
      // touching anywhere else adds the line as a connected path.
      var target = touchedTargets[0], hitInfo = (chainTarget === target) ? chainEnd : null;
      var others = touchedTargets.slice(1);
      chainTarget = null; chainEnd = null;
      var oldPaths = strokePaths(target).map(function(path){ return path.map(function(q){ return q.slice(); }); });
      target.updateMatrixWorld(true);
      var inv = new THREE.Matrix4().copy(target.matrixWorld).invert();
      var add = strokePts.map(function(q){
        var v = q.clone().applyMatrix4(inv);
        return [v.x, v.y, v.z];
      });
      var newPaths = oldPaths.map(function(path){ return path.map(function(q){ return q.slice(); }); });
      var joined = false;
      if (hitInfo && newPaths[hitInfo.pathIdx]){
        var hp = newPaths[hitInfo.pathIdx];
        var first = add[0];
        var dEnd = Math.hypot(hp[hp.length - 1][0] - first[0], hp[hp.length - 1][1] - first[1], hp[hp.length - 1][2] - first[2]);
        var dStart = Math.hypot(hp[0][0] - first[0], hp[0][1] - first[1], hp[0][2] - first[2]);
        if (dEnd < 0.05){ newPaths[hitInfo.pathIdx] = hp.concat(add.slice(1)); joined = true; }
        else if (dStart < 0.05){ newPaths[hitInfo.pathIdx] = add.slice().reverse().concat(hp.slice(1)); joined = true; }
      }
      if (!joined) newPaths.push(add);
      others.forEach(function(o){
        strokeWorldPaths(o).forEach(function(path){
          newPaths.push(path.map(function(q){
            var v = new THREE.Vector3(q[0], q[1], q[2]).applyMatrix4(inv);
            return [v.x, v.y, v.z];
          }));
        });
      });
      scene.remove(strokeMesh);
      strokeMesh.geometry.dispose();
      strokeMesh = null; strokePts = [];
      setStrokePaths(target, newPaths);
      others.forEach(function(o){ unregister(o); });
      pushHistory({
        undo:function(){ setStrokePaths(target, oldPaths); others.forEach(function(o){ register(o); }); refreshHelpers(); },
        redo:function(){ setStrokePaths(target, newPaths); others.forEach(function(o){ unregister(o); }); refreshHelpers(); }
      });
      lastTapStrokeMesh = null;
      select(target);
      refreshHelpers();
      refreshChrome();
      scheduleAutosave();
      return;
    }
    chainTarget = null; chainEnd = null;
    var mesh = strokeMesh;
    var pts = strokePts.map(function(p){ return [p.x, p.y, p.z]; });
    var rad = brushRadius();
    strokeMesh = null; strokePts = [];
    mesh.userData = { id:idSeq++, kind:'stroke', name:'Pen stroke', colorHex:currentColor,
      points:pts, paths:[pts], radius:rad, baseRot:[0,0,0] };
    mesh.position.set(0, 0, 0);
    rebuildStrokeMesh(mesh, [pts], rad);
    register(mesh);
    pushHistory(addCommand(mesh));
    // Tap-like? A single point, or a path too short to be a real stroke.
    var tapLike = pts.length <= 1;
    if (!tapLike && pts.length > 1){
      var p0 = pts[0], maxD2 = 0;
      for (var pi = 1; pi < pts.length; pi++){
        var dx = pts[pi][0] - p0[0], dy = pts[pi][1] - p0[1], dz = pts[pi][2] - p0[2];
        var d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > maxD2) maxD2 = d2;
      }
      tapLike = maxD2 < 0.04; // stayed within 0.2 units of the first point
    }
    if (tapLike){ lastTapStrokeMesh = mesh; lastTapStrokeAt = performance.now(); }
    else lastTapStrokeMesh = null;
    refreshChrome();
  }

  // --- Move dragging (drags the whole selection together) ---
  var dragging = null, dragOffset = new THREE.Vector3(), dragMoved = false;
  var dragTargets = [], dragStarts = [];
  function startDrag(e, obj){
    // Locked parts never join a drag: a locked anchor starts no drag
    // at all, and locked members of a group stay behind while the
    // free parts move.
    if (isLocked(obj)){ lockHint(); return; }
    dragging = obj; dragMoved = false;
    var wanted = selection.indexOf(obj) >= 0 ? selection.slice() : [obj];
    dragTargets = unlockedOnly(wanted);
    if (dragTargets.length < wanted.length) lockHint();
    dragStarts = dragTargets.map(function(t){ return t.position.clone(); });
    dragPlane.set(new THREE.Vector3(0,1,0), -obj.position.y);
    setNDC(e); raycaster.setFromCamera(pointerNDC, camera);
    if (raycaster.ray.intersectPlane(dragPlane, hitPoint)){
      dragOffset.copy(obj.position).sub(hitPoint);
    } else dragOffset.set(0,0,0);
    controls.enabled = false;
    renderer.domElement.style.cursor = 'grabbing';
  }
  function doDrag(e){
    setNDC(e); raycaster.setFromCamera(pointerNDC, camera);
    if (raycaster.ray.intersectPlane(dragPlane, hitPoint)){
      var np = hitPoint.clone().add(dragOffset);
      np.x = Math.max(-MAX_XZ, Math.min(MAX_XZ, np.x));
      np.z = Math.max(-MAX_XZ, Math.min(MAX_XZ, np.z));
      // Total delta from the drag's start anchor, so the part tracks the
      // pointer exactly (the old per-event delta trailed one step behind,
      // which feels laggy and imprecise on a touchpad).
      var di = dragTargets.indexOf(dragging);
      var anchor = di >= 0 ? dragStarts[di] : dragging.position;
      var delta = np.clone().sub(anchor);
      delta.y = 0;
      // Fine drag: holding Shift moves the part at 1/5 pointer speed.
      if (e.shiftKey) delta.multiplyScalar(0.2);
      if (delta.lengthSq() > 0.000001) dragMoved = true;
      dragTargets.forEach(function(t, i){
        t.position.copy(dragStarts[i]).add(delta);
        t.position.y = dragStarts[i].y;
      });
      refreshHelpers();
      if (selected) updateSelHeightUI();
    }
  }
  function endDrag(){
    if (!dragging) return;
    var targets = dragTargets.slice();
    var froms = dragStarts.map(function(p){ return p.clone(); });
    var tos = targets.map(function(t){ return t.position.clone(); });
    dragging = null; dragTargets = []; dragStarts = [];
    controls.enabled = true;
    renderer.domElement.style.cursor = tool === 'move' ? 'grab' : 'default';
    if (dragMoved){
      // Lines manipulated into touch connect: a dragged pen part that
      // now touches another pen part folds into it (Separate lines
      // pulls them apart again).
      var mergedDrag = false;
      targets.forEach(function(t){
        if (mergedDrag || !t.userData || t.userData.kind !== 'stroke') return;
        items.forEach(function(o){
          if (mergedDrag || o === t || !o.userData || o.userData.kind !== 'stroke') return;
          if (!strokesTouch(t, o, Math.max(0.35, brushRadius() * 3))) return;
          var oldPaths2 = strokePaths(o).map(function(path){ return path.map(function(q){ return q.slice(); }); });
          var inv2 = new THREE.Matrix4().copy(o.matrixWorld).invert();
          var movedPaths = strokeWorldPaths(t).map(function(path){
            return path.map(function(q){
              var v = new THREE.Vector3(q[0], q[1], q[2]).applyMatrix4(inv2);
              return [v.x, v.y, v.z];
            });
          });
          var mergedPaths = oldPaths2.concat(movedPaths);
          var fromPos = froms[targets.indexOf(t)].clone();
          var toPos = tos[targets.indexOf(t)].clone();
          setStrokePaths(o, mergedPaths);
          unregister(t);
          pushHistory({
            undo:function(){ setStrokePaths(o, oldPaths2); register(t); t.position.copy(fromPos); refreshHelpers(); },
            redo:function(){ setStrokePaths(o, mergedPaths); unregister(t); t.position.copy(toPos); refreshHelpers(); }
          });
          select(o);
          mergedDrag = true;
        });
      });
      if (!mergedDrag){
        pushHistory({
          undo:function(){ targets.forEach(function(t,i){ t.position.copy(froms[i]); }); refreshHelpers(); },
          redo:function(){ targets.forEach(function(t,i){ t.position.copy(tos[i]); }); refreshHelpers(); }
        });
      }
    }
    refreshChrome();
  }

  var el = renderer.domElement;
  // Double-tap on the canvas = toggle Move ⇄ Drawing (see
  // toggleMoveDraw above). Detection: a second pointer-down in the
  // same spot within 350ms of the first. That second tap is the toggle
  // gesture itself — it is swallowed whole, so it never also starts a
  // stroke, starts a drag, erases a part, or clears the selection.
  // The older HUD guard rides along inside the same gesture: any tap
  // on the canvas dismisses the open tray, and a tap on empty ground
  // also clears the selection (which hides the Selected sphere), so a
  // double-tap on empty ground used to make the HUD vanish twice over.
  // The first tap's HUD state is snapshotted; when the double-tap
  // lands on empty ground, the tray and selection the first tap
  // dismissed are put back — now with the new tool showing in the
  // restored tray. A double-tap on a part keeps the first tap's
  // selection, as a single tap would. And if the first tap was a Pen
  // tap, the tiny dot stroke it left is discarded: it was the toggle
  // knocking, not a drawing.
  var lastDownAt = 0, lastDownX = 0, lastDownY = 0, lastDownEmpty = false, hudSnap = null;
  el.addEventListener('pointerdown', function(e){
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    var nowD = performance.now();
    if (!e.ctrlKey && !e.metaKey && nowD - lastDownAt < 350 &&
        Math.abs(e.clientX - lastDownX) < 48 && Math.abs(e.clientY - lastDownY) < 48){
      lastDownAt = 0; // consumed — a third tap starts a fresh gesture
      discardTapStroke();
      if (lastDownEmpty){
        panPivotTo(e);
      } else {
        var dtHit = pickObject(e);
        if (dtHit) focusPivot(dtHit);
      }
      if (lastDownEmpty && hudSnap){
        if (hudSnap.selection.length) setSelection(hudSnap.selection, hudSnap.primary);
        if (hudSnap.trayId && (hudSnap.trayId !== 'tray-selected' || hudSnap.selection.length)){
          showTray(hudSnap.trayId,
            document.querySelector('.sphere[data-tray="' + hudSnap.trayId + '"]'));
        }
      }
      toggleMoveDraw();
      if (e.cancelable) e.preventDefault();
      return;
    }
    hudSnap = { trayId: openTrayId, selection: selection.slice(), primary: selected };
    lastDownAt = nowD; lastDownX = e.clientX; lastDownY = e.clientY;
    lastDownEmpty = !pickObject(e);
    endNudge();
    closeTrays();
    // Cut 3D: the drag IS the cut path — captured whole (with the
    // browser's coalesced samples, so a fast swipe keeps its curve),
    // drawn on the overlay, and applied on finger lift.
    if (tool === 'cut'){
      cutPath = [{ x:e.clientX, y:e.clientY }];
      controls.enabled = false;
      try { el.setPointerCapture(e.pointerId); } catch(err){}
      drawCutOverlay();
      return;
    }
    if (tool === 'detail'){
      detailPainting = true;
      detailStroke = { seen:new Set(), entries:[] };
      controls.enabled = false;
      try { el.setPointerCapture(e.pointerId); } catch(err){}
      paintDetailAt(e);
      return;
    }
    // Tattoo focus lock-out: a canvas tap on a locked-out part — or
    // on empty ground — never changes the selection, so the lock-out
    // can only end with a reselection from the HUD. Nothing here
    // returns early: the camera controls hear the same press on
    // their own listener, so Orbit and Walk drags still turn and
    // move the view freely over ghosted ground — only the picking,
    // dragging, erasing, and selection changes aimed at non-focus
    // parts are held (the filtered pickObject already returns
    // nothing for them; focusBlocked additionally stops the tap from
    // clearing the selection on its way through). The Pen is exempt:
    // it draws in space and selects nothing.
    var focusBlocked = false;
    if (tattooFocus && tool !== 'pen'){
      var rawHit = pickAnyObject(e);
      if (!rawHit || focusSet.indexOf(rawHit) < 0){
        focusBlocked = true;
        // Leaning on a ghosted part in Move or Erase earns the
        // explanation; an Orbit / Walk drag is just looking around.
        if (tool === 'move' || tool === 'erase') focusHint();
      }
    }
    if (tool === 'pen'){
      if (startStroke(e)){ try { el.setPointerCapture(e.pointerId); } catch(err){} penDot.visible = true; }
      return;
    }
    var hit = pickObject(e);
    if (tool === 'erase'){
      if (hit){
        if (isLocked(hit)){ select(hit); lockHint(); }
        else deleteObject(hit);
      }
      return;
    }
    // In the Move tool Shift is the fine-drag modifier, not additive-select:
    // Shift+press on a part starts the (slow) drag instead of toggling it.
    // Ctrl/⌘+click still adds parts in every tool, and Shift+click still
    // adds parts in the other tools.
    var additive = e.ctrlKey || e.metaKey || multiMode || (e.shiftKey && tool !== 'move');
    if (hit){
      if (additive){ toggleSelect(hit); return; }
      if (tool === 'move'){
        if (selection.indexOf(hit) >= 0 && selection.length > 1){
          selected = hit; refreshHelpers(); refreshChrome();
        } else select(hit);
        startDrag(e, hit); el.setPointerCapture(e.pointerId);
      } else {
        select(hit);
      }
    } else if (!additive && !focusBlocked) {
      select(null);
    }
  });
  el.addEventListener('pointermove', function(e){
    if (cutPath){
      var samples = [e];
      if (e.getCoalescedEvents){
        var co = e.getCoalescedEvents();
        if (co && co.length) samples = co;
      }
      var addedC = false;
      samples.forEach(function(ev){
        var last = cutPath[cutPath.length - 1];
        if (Math.hypot(ev.clientX - last.x, ev.clientY - last.y) > 2){
          cutPath.push({ x:ev.clientX, y:ev.clientY }); addedC = true;
        }
      });
      if (addedC) drawCutOverlay();
      return;
    }
    if (detailPainting){ paintDetailAt(e); return; }
    if (drawing){ extendStroke(e); return; }
    if (dragging){ doDrag(e); return; }
    if (tool === 'pen'){
      var p = pointOnDrawPlane(e, hitPoint);
      penDot.visible = !!p;
      if (p) penDot.position.copy(p);
    }
  });
  function pointerUp(){
    if (cutPath){ applyCut3D(); controls.enabled = true; penDot.visible = false; return; }
    if (detailPainting){ endDetailStroke(); penDot.visible = false; return; }
    if (drawing) endStroke();
    if (dragging) endDrag();
    penDot.visible = false;
  }
  el.addEventListener('pointerup', pointerUp);
  el.addEventListener('pointercancel', function(){
    // A cancelled gesture (call came in, browser took the touch) is
    // not a finger lift: the half-drawn cut is dropped, not applied.
    if (cutPath){ cutPath = null; clearCutOverlay(); controls.enabled = true; penDot.visible = false; return; }
    pointerUp();
  });
  el.addEventListener('pointerleave', function(){ if(!drawing) penDot.visible = false; });
  el.addEventListener('dblclick', function(e){
    var hit = pickObject(e);
    if (hit){ select(hit); focusPivot(hit); }
    else panPivotTo(e);
  });

  // ---------- Selected-object actions (resize + stretch live here) ----------
  function deleteObject(obj){
    deleteObjects([obj]);
  }
  function deleteObjects(list){
    if (!list.length) return;
    // Locked parts are never deleted — unlock them first.
    var targets = unlockedOnly(list);
    var kept = list.length - targets.length;
    if (!targets.length){ lockHint(); setLockStatus('Nothing was deleted — the selected part is locked. Unlock it first if you really want it gone.'); return; }
    if (kept) setLockStatus('Deleted the free parts — ' + kept + (kept === 1 ? ' locked part was' : ' locked parts were') + ' kept. Unlock to delete.');
    targets.forEach(function(o){ unregister(o); });
    refreshHelpers();
    pushHistory({
      undo:function(){ targets.forEach(function(o){ register(o); }); },
      redo:function(){ targets.forEach(function(o){ unregister(o); }); refreshHelpers(); }
    });
    refreshChrome();
  }
  function snapshotOf(list){
    return list.map(function(o){
      return { o:o, p:o.position.clone(), e:o.rotation.clone(), s:o.scale.clone() };
    });
  }
  function applySnapshot(snap){
    snap.forEach(function(st){
      st.o.position.copy(st.p); st.o.rotation.copy(st.e); st.o.scale.copy(st.s);
    });
    refreshHelpers();
    if (selected){ updateSelHeightUI(); syncRotUI(); }
  }
  function transformSelected(apply){
    if (!selection.length) return;
    // Every move / turn / resize goes through here, so this one guard
    // keeps locked parts out of all of them at once.
    var targets = unlockedOnly(selection);
    if (!targets.length){ lockHint(); setLockStatus('That change was skipped — the selected part is locked. Unlock it to move, turn, or resize it.'); refreshHelpers(); return; }
    if (targets.length < selection.length) setLockStatus('Changed the free parts — the locked ones stayed put.');
    var before = snapshotOf(targets);
    targets.forEach(apply);
    var after = snapshotOf(targets);
    pushHistory({ undo:function(){ applySnapshot(before); }, redo:function(){ applySnapshot(after); } });
    refreshHelpers();
    refreshChrome();
  }
  function clampS(v){ return Math.max(MIN_SCALE, Math.min(MAX_SCALE, v)); }
  document.getElementById('sel-up').addEventListener('click', function(){
    transformSelected(function(o){ o.position.y = Math.min(MAX_HEIGHT, o.position.y + 0.4); });
  });
  document.getElementById('sel-down').addEventListener('click', function(){
    transformSelected(function(o){ o.position.y = Math.max(0.15, o.position.y - 0.4); });
  });
  document.getElementById('sel-rot').addEventListener('click', function(){
    transformSelected(function(o){ o.rotation.y += Math.PI/6; });
  });
  document.getElementById('sel-grow').addEventListener('click', function(){
    transformSelected(function(o){ o.scale.set(clampS(o.scale.x*1.2), clampS(o.scale.y*1.2), clampS(o.scale.z*1.2)); });
  });
  document.getElementById('sel-shrink').addEventListener('click', function(){
    transformSelected(function(o){ o.scale.set(clampS(o.scale.x*0.84), clampS(o.scale.y*0.84), clampS(o.scale.z*0.84)); });
  });
  document.getElementById('sel-wide').addEventListener('click', function(){
    transformSelected(function(o){ o.scale.x = clampS(o.scale.x * 1.22); });
  });
  document.getElementById('sel-narrow').addEventListener('click', function(){
    transformSelected(function(o){ o.scale.x = clampS(o.scale.x * 0.82); });
  });
  document.getElementById('sel-tall').addEventListener('click', function(){
    transformSelected(function(o){ o.scale.y = clampS(o.scale.y * 1.22); });
  });
  document.getElementById('sel-short').addEventListener('click', function(){
    transformSelected(function(o){ o.scale.y = clampS(o.scale.y * 0.82); });
  });
  document.getElementById('sel-mirror').addEventListener('click', function(){
    if (!selection.length) return;
    var copies = [];
    selection.slice().forEach(function(src){
      var copy = src.clone();
      copy.traverse(function(n){ if (n.isMesh){ n.castShadow = true; if (n.material && n.material.clone) n.material = n.material.clone(); if (n.geometry && n.geometry.clone) n.geometry = n.geometry.clone(); } });
      copy.userData = Object.assign({}, src.userData, { id:idSeq++, name:src.userData.name + ' mirrored', locked:false });
      if (src.userData.kind === 'stroke' && src.userData.points){
        var mpaths = strokePaths(src).map(function(path){ return path.map(function(q){ return [-q[0], q[1], q[2]]; }); });
        copy.userData.paths = mpaths;
        copy.userData.points = mpaths[0];
        rebuildStrokeMesh(copy, mpaths, src.userData.radius || brushRadius());
      } else {
        copy.position.x = -src.position.x;
        copy.rotation.y = -src.rotation.y;
        copy.rotation.z = -src.rotation.z;
        copy.scale.x = -src.scale.x;
        if (src.userData.points) copy.userData.points = src.userData.points.map(function(q){ return q.slice(); });
      }
      register(copy);
      copies.push(copy);
    });
    pushHistory({
      undo:function(){ copies.forEach(function(c){ unregister(c); }); },
      redo:function(){ copies.forEach(function(c){ register(c); }); }
    });
    setSelection(copies, copies[copies.length-1]);
    refreshChrome();
  });
  // ---------- Part editing: Repair, Smooth, Symmetrize, Separate lines ----------
  function partMeshes(o){
    var out = [];
    o.traverse(function(n){ if (n.isMesh && n.geometry && n.geometry.attributes.position && !n.userData.isTattoo && !n.userData.flag) out.push(n); });
    return out;
  }
  function editTargets(){
    var targets = unlockedOnly(selection);
    if (!targets.length){ lockHint(); return null; }
    return targets;
  }
  function editPartGeometry(targets, fn){
    var edits = [];
    targets.forEach(function(o){
      partMeshes(o).forEach(function(m){
        var before = m.geometry.clone();
        var after = fn(m.geometry);
        if (after && after !== m.geometry){
          edits.push({ mesh:m, before:before, after:after });
          m.geometry = after;
        }
      });
      if (o.userData.kind === 'stroke'){
        var oldP = strokePaths(o).map(function(path){ return path.map(function(q){ return q.slice(); }); });
        var newP = fn(null, oldP);
        if (newP) edits.push({ stroke:o, beforePaths:oldP, afterPaths:newP });
      }
    });
    if (!edits.length) return false;
    edits.forEach(function(e){ if (e.stroke) setStrokePaths(e.stroke, e.afterPaths); });
    targets.forEach(function(o){ if (o.userData.kind !== 'stroke') o.userData.editedGeo = true; });
    pushHistory({
      undo:function(){ edits.forEach(function(e){ if (e.stroke) setStrokePaths(e.stroke, e.beforePaths); else e.mesh.geometry = e.before; }); refreshHelpers(); },
      redo:function(){ edits.forEach(function(e){ if (e.stroke) setStrokePaths(e.stroke, e.afterPaths); else e.mesh.geometry = e.after; }); refreshHelpers(); }
    });
    refreshHelpers();
    refreshChrome();
    scheduleAutosave();
    return true;
  }
  function repairGeometry(geo){
    if (!geo || !geo.attributes.position) return null;
    if (geo.morphAttributes && Object.keys(geo.morphAttributes).length) return null;
    var pos = geo.attributes.position;
    geo.computeBoundingBox();
    var diag = geo.boundingBox ? geo.boundingBox.min.distanceTo(geo.boundingBox.max) : 1;
    var tol = Math.max(1e-6, diag * 1e-5);
    function keyOf(i){
      var k = Math.round(pos.getX(i) / tol) + ',' + Math.round(pos.getY(i) / tol) + ',' + Math.round(pos.getZ(i) / tol);
      var uv = geo.attributes.uv;
      if (uv) k += '|' + Math.round(uv.getX(i) / 1e-4) + ',' + Math.round(uv.getY(i) / 1e-4);
      var si = geo.attributes.skinIndex, sw = geo.attributes.skinWeight;
      if (si && sw) k += '|' + si.getX(i) + ',' + si.getY(i) + ',' + si.getZ(i) + ',' + si.getW(i) + ',' +
        Math.round(sw.getX(i) / 1e-3) + ',' + Math.round(sw.getY(i) / 1e-3) + ',' + Math.round(sw.getZ(i) / 1e-3) + ',' + Math.round(sw.getW(i) / 1e-3);
      return k;
    }
    var map = {}, remap = new Array(pos.count), firstOf = [];
    for (var i = 0; i < pos.count; i++){
      var k = keyOf(i);
      if (map[k] === undefined){ map[k] = firstOf.length; firstOf.push(i); }
      remap[i] = map[k];
    }
    var srcIndex = geo.index ? geo.index.array : null;
    var triCount = srcIndex ? srcIndex.length / 3 : pos.count / 3;
    function triAt(t, c){ return srcIndex ? srcIndex[t * 3 + c] : t * 3 + c; }
    var groups = (geo.groups && geo.groups.length) ? geo.groups : [{ start:0, count:triCount * 3, materialIndex:0 }];
    var newIndex = [], newGroups = [];
    var pa = pos.array;
    groups.forEach(function(g){
      var start = newIndex.length;
      var t0 = Math.floor(g.start / 3), t1 = Math.floor((g.start + g.count) / 3);
      for (var t = t0; t < t1; t++){
        var a = remap[triAt(t, 0)], b = remap[triAt(t, 1)], c = remap[triAt(t, 2)];
        if (a === b || b === c || a === c) continue;
        var ia = firstOf[a] * 3, ib = firstOf[b] * 3, ic = firstOf[c] * 3;
        var ux = pa[ib] - pa[ia], uy = pa[ib + 1] - pa[ia + 1], uz = pa[ib + 2] - pa[ia + 2];
        var vx = pa[ic] - pa[ia], vy = pa[ic + 1] - pa[ia + 1], vz = pa[ic + 2] - pa[ia + 2];
        var cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
        if (cx * cx + cy * cy + cz * cz < 1e-14) continue;
        newIndex.push(a, b, c);
      }
      newGroups.push({ start:start, count:newIndex.length - start, materialIndex:g.materialIndex || 0 });
    });
    var out = new THREE.BufferGeometry();
    Object.keys(geo.attributes).forEach(function(name){
      if (name === 'normal') return;
      var attr = geo.attributes[name], sz = attr.itemSize, arr = new Float32Array(firstOf.length * sz);
      for (var v = 0; v < firstOf.length; v++){
        for (var s2 = 0; s2 < sz; s2++) arr[v * sz + s2] = attr.array[firstOf[v] * sz + s2];
      }
      out.setAttribute(name, new THREE.BufferAttribute(arr, sz));
    });
    out.setIndex(newIndex);
    if (geo.groups && geo.groups.length) newGroups.forEach(function(g){ out.addGroup(g.start, g.count, g.materialIndex); });
    out.computeVertexNormals();
    return out;
  }
  function smoothGeometry(geo){
    if (!geo || !geo.attributes.position) return null;
    if (geo.morphAttributes && Object.keys(geo.morphAttributes).length) return null;
    var g = geo.index ? geo : repairGeometry(geo);
    if (!g) return null;
    var pos = g.attributes.position, idx = g.index.array;
    var tol = 1e-6;
    var groupOf = new Array(pos.count), groups = [];
    var gmap = {};
    for (var i = 0; i < pos.count; i++){
      var k = Math.round(pos.getX(i) / tol) + ',' + Math.round(pos.getY(i) / tol) + ',' + Math.round(pos.getZ(i) / tol);
      if (gmap[k] === undefined){ gmap[k] = groups.length; groups.push({ verts:[], nbrs:{} }); }
      groupOf[i] = gmap[k];
      groups[gmap[k]].verts.push(i);
    }
    for (var t = 0; t < idx.length; t += 3){
      var tri = [groupOf[idx[t]], groupOf[idx[t + 1]], groupOf[idx[t + 2]]];
      for (var e = 0; e < 3; e++){
        var a2 = tri[e], b2 = tri[(e + 1) % 3];
        if (a2 !== b2){ groups[a2].nbrs[b2] = true; groups[b2].nbrs[a2] = true; }
      }
    }
    var gp = groups.map(function(gr){
      var v = gr.verts[0];
      return [pos.getX(v), pos.getY(v), pos.getZ(v)];
    });
    function taubinStep(factor){
      var next = gp.map(function(p, gi){
        var keys = Object.keys(groups[gi].nbrs);
        if (!keys.length) return p.slice();
        var sx = 0, sy = 0, sz = 0;
        keys.forEach(function(nk){ sx += gp[nk][0]; sy += gp[nk][1]; sz += gp[nk][2]; });
        var n2 = keys.length;
        return [p[0] + factor * (sx / n2 - p[0]), p[1] + factor * (sy / n2 - p[1]), p[2] + factor * (sz / n2 - p[2])];
      });
      gp = next;
    }
    for (var it = 0; it < 3; it++){ taubinStep(0.5); taubinStep(-0.53); }
    var out = g.clone();
    var op = out.attributes.position;
    for (var v2 = 0; v2 < op.count; v2++){
      var gp2 = gp[groupOf[v2]];
      op.setXYZ(v2, gp2[0], gp2[1], gp2[2]);
    }
    op.needsUpdate = true;
    out.computeVertexNormals();
    return out;
  }
  document.getElementById('sel-repair').addEventListener('click', function(){
    var targets = editTargets(); if (!targets) return;
    var ok = editPartGeometry(targets, function(geo, paths){
      if (paths) return paths.map(function(path){
        return path.filter(function(q, i){ return i === 0 || Math.hypot(q[0] - path[i - 1][0], q[1] - path[i - 1][1], q[2] - path[i - 1][2]) > 1e-4; });
      });
      return repairGeometry(geo);
    });
    if (!ok) showErr('Nothing to repair on that part.');
  });
  document.getElementById('sel-smooth').addEventListener('click', function(){
    var targets = editTargets(); if (!targets) return;
    var ok = editPartGeometry(targets, function(geo, paths){
      if (paths) return paths.map(function(path){
        if (path.length < 3) return path;
        return path.map(function(q, i){
          if (i === 0 || i === path.length - 1) return q.slice();
          var a = path[i - 1], b = path[i + 1];
          return [(a[0] + q[0] * 2 + b[0]) / 4, (a[1] + q[1] * 2 + b[1]) / 4, (a[2] + q[2] * 2 + b[2]) / 4];
        });
      });
      return smoothGeometry(geo);
    });
    if (!ok) showErr('Nothing to smooth on that part.');
  });
  document.getElementById('sel-symmetrize').addEventListener('click', function(){
    var targets = editTargets(); if (!targets) return;
    var made = [];
    targets.forEach(function(src){
      if (src.userData.kind === 'stroke'){
        var oldP = strokePaths(src).map(function(path){ return path.map(function(q){ return q.slice(); }); });
        var inv = new THREE.Matrix4().copy(src.matrixWorld).invert();
        var mirrored = strokeWorldPaths(src).map(function(path){
          return path.map(function(q){
            var v = new THREE.Vector3(-q[0], q[1], q[2]).applyMatrix4(inv);
            return [v.x, v.y, v.z];
          });
        });
        var newP = oldP.concat(mirrored);
        setStrokePaths(src, newP);
        pushHistory({
          undo:function(){ setStrokePaths(src, oldP); refreshHelpers(); },
          redo:function(){ setStrokePaths(src, newP); refreshHelpers(); }
        });
        made.push(src);
        return;
      }
      var twin = src.clone();
      twin.traverse(function(n){ if (n.isMesh){ n.castShadow = true; if (n.material && n.material.clone) n.material = n.material.clone(); if (n.geometry && n.geometry.clone) n.geometry = n.geometry.clone(); } });
      twin.position.x = -src.position.x;
      twin.rotation.y = -src.rotation.y;
      twin.rotation.z = -src.rotation.z;
      twin.scale.x = -src.scale.x;
      var grp = new THREE.Group();
      grp.userData = { id:idSeq++, kind:'cutpiece', name:src.userData.name + ' symmetrized', colorHex:src.userData.colorHex, editedGeo:true, baseRot:[0,0,0] };
      grp.add(src);
      grp.add(twin);
      unregister(src);
      register(grp);
      pushHistory({
        undo:function(){ unregister(grp); register(src); refreshHelpers(); },
        redo:function(){ unregister(src); grp.add(src); register(grp); refreshHelpers(); }
      });
      made.push(grp);
    });
    if (made.length) setSelection(made, made[made.length - 1]);
    refreshChrome();
    scheduleAutosave();
  });
  document.getElementById('sel-separate-lines').addEventListener('click', function(){
    var targets = editTargets(); if (!targets) return;
    var made = [];
    targets.forEach(function(src){
      if (!src.userData || src.userData.kind !== 'stroke') return;
      var paths = strokePaths(src);
      if (paths.length < 2) return;
      var oldP = paths.map(function(path){ return path.map(function(q){ return q.slice(); }); });
      var extras = [];
      paths.slice(1).forEach(function(path){
        var m = new THREE.Mesh(buildStrokeGeometry([path], src.userData.radius || brushRadius()),
          new THREE.MeshStandardMaterial({ color:src.userData.colorHex, roughness:0.45, metalness:0.05 }));
        m.castShadow = true;
        m.position.copy(src.position);
        m.rotation.copy(src.rotation);
        m.scale.copy(src.scale);
        m.userData = { id:idSeq++, kind:'stroke', name:'Pen stroke', colorHex:src.userData.colorHex,
          points:path, paths:[path], radius:src.userData.radius, baseRot:[0,0,0] };
        register(m);
        extras.push(m);
      });
      setStrokePaths(src, [oldP[0]]);
      pushHistory({
        undo:function(){ extras.forEach(function(m){ unregister(m); }); setStrokePaths(src, oldP); refreshHelpers(); },
        redo:function(){ extras.forEach(function(m){ register(m); }); setStrokePaths(src, [oldP[0]]); refreshHelpers(); }
      });
      made.push(src);
      extras.forEach(function(m){ made.push(m); });
    });
    if (!made.length){ showErr('Separate lines works on a connected pen part — draw lines that touch first.'); return; }
    setSelection(made, made[made.length - 1]);
    refreshChrome();
    scheduleAutosave();
  });
  document.getElementById('sel-delete').addEventListener('click', function(){
    if (selection.length) deleteObjects(selection.slice());
  });
  document.getElementById('sel-dupe').addEventListener('click', function(){
    if (!selection.length) return;
    var copies = [];
    selection.slice().forEach(function(src){
      var copy = src.clone();
      copy.traverse(function(n){ if (n.isMesh){ n.castShadow = true; if (n.material && n.material.clone) n.material = n.material.clone(); if (n.geometry && n.geometry.clone) n.geometry = n.geometry.clone(); } });
      copy.position.x += 1.6; copy.position.z += 0.8;
      // A copy starts unlocked, even of a locked part, so the new part
      // can be moved into place right away.
      copy.userData = Object.assign({}, src.userData, { id:idSeq++, name:src.userData.name + ' copy', locked:false });
      if (src.userData.points) copy.userData.points = src.userData.points.map(function(p){ return p.slice(); });
      if (src.userData.paths) copy.userData.paths = src.userData.paths.map(function(path){ return path.map(function(p){ return p.slice(); }); });
      if (src.userData.flag){
        copy.userData.flag = {
          base: src.userData.flag.base.slice(),
          phase: Math.random() * Math.PI * 2,
          width: src.userData.flag.width
        };
        var pos = copy.geometry.attributes.position;
        for (var i = 0; i < pos.array.length; i++) pos.array[i] = copy.userData.flag.base[i];
        pos.needsUpdate = true;
        copy.geometry.computeVertexNormals();
      }
      register(copy);
      copies.push(copy);
    });
    pushHistory({
      undo:function(){ copies.forEach(function(c){ unregister(c); }); },
      redo:function(){ copies.forEach(function(c){ register(c); }); }
    });
    setSelection(copies, copies[copies.length-1]);
    refreshChrome();
  });

  // ---------- Exact height controls (Selected tray) ----------
  var selHeight = document.getElementById('sel-height');
  var selHeightVal = document.getElementById('sel-height-val');
  var selHeightNum = document.getElementById('sel-height-num');
  var selMeta = document.getElementById('sel-meta');
  var heightBefore = null;
  function fmtH(y){ return (Math.round(y * 10) / 10).toFixed(1); }
  var KIND_LABEL = { shape:'Shape', stroke:'Pen stroke', mannequin:'Mannequin', imported:'Imported model', flagcanvas:'Flag canvas', cutpiece:'Cut piece' };
  function updateSelHeightUI(){
    if (!selected) return;
    var y = selected.position.y;
    selHeight.value = Math.round(y * 10);
    selHeightVal.textContent = fmtH(y);
    if (document.activeElement !== selHeightNum) selHeightNum.value = fmtH(y);
    selMeta.textContent = (KIND_LABEL[selected.userData.kind] || 'Part') +
      (isLocked(selected) ? ' · locked' : '') +
      ' · ' + (selected.userData.colorHex || '') + ' · height ' + fmtH(y) +
      ' · X ' + fmtP(selected.position.x) + ' · Z ' + fmtP(selected.position.z) +
      (selected.userData.tattoos && selected.userData.tattoos.length ? ' · ' + selected.userData.tattoos.length + (selected.userData.tattoos.length === 1 ? ' tattoo' : ' tattoos') : '') +
      (selected.userData.fullBodyTattoo ? ' · full-body tattoo on' : '') +
      (selection.length > 1 ? ' · ' + selection.length + ' parts move together' : '');
    if (selXNum && document.activeElement !== selXNum) selXNum.value = fmtP(selected.position.x);
    if (selZNum && document.activeElement !== selZNum) selZNum.value = fmtP(selected.position.z);
  }
  // Height drag moves the whole selection, keeping each part's offset.
  var heightStarts = null; // [{o, y}]
  function captureHeightStarts(){
    // Only free parts ride the height slider; locked parts stay at
    // their height. The slider still reads the selected part's height.
    heightStarts = unlockedOnly(selection).map(function(o){ return { o:o, y:o.position.y }; });
    heightBefore = selected ? selected.position.y : null;
  }
  function setHeightLive(y){
    if (!selected) return;
    if (!heightStarts) captureHeightStarts();
    var target = Math.max(0, Math.min(MAX_HEIGHT, y));
    var delta = target - heightBefore;
    heightStarts.forEach(function(s){ s.o.position.y = Math.min(MAX_HEIGHT, Math.max(0, s.y + delta)); });
    refreshHelpers();
    updateSelHeightUI();
  }
  function commitHeight(){
    if (!heightStarts){ updateSelHeightUI(); return; }
    var starts = heightStarts;
    heightStarts = null; heightBefore = null;
    var ends = starts.map(function(s){ return { o:s.o, y:s.o.position.y }; });
    var changed = starts.some(function(s,i){ return Math.abs(s.y - ends[i].y) > 0.001; });
    if (!changed){ updateSelHeightUI(); return; }
    pushHistory({
      undo:function(){ starts.forEach(function(s){ s.o.position.y = s.y; }); refreshHelpers(); if (selected) updateSelHeightUI(); },
      redo:function(){ ends.forEach(function(s){ s.o.position.y = s.y; }); refreshHelpers(); if (selected) updateSelHeightUI(); }
    });
    refreshChrome();
  }
  selHeight.addEventListener('pointerdown', function(){ if (selected) captureHeightStarts(); });
  selHeight.addEventListener('focus', function(){ if (!heightStarts && selected) captureHeightStarts(); });
  selHeight.addEventListener('input', function(){ setHeightLive(selHeight.value / 10); });
  selHeight.addEventListener('change', function(){ commitHeight(); });
  document.getElementById('sel-height-set').addEventListener('click', function(){
    if (!selected) return;
    var v = parseFloat(selHeightNum.value);
    if (isNaN(v)){ updateSelHeightUI(); return; }
    transformSelected(function(o){ o.position.y = Math.max(0, Math.min(MAX_HEIGHT, v)); });
  });
  selHeightNum.addEventListener('keydown', function(e){
    if (e.key === 'Enter'){ e.preventDefault(); document.getElementById('sel-height-set').click(); }
  });
  document.getElementById('sel-ground').addEventListener('click', function(){
    if (!selected) return;
    transformSelected(function(o){
      var box = new THREE.Box3().setFromObject(o);
      o.position.y -= box.min.y;
      if (o.position.y < 0) o.position.y = 0;
    });
  });
  document.querySelectorAll('[data-h]').forEach(function(b){
    b.addEventListener('click', function(){
      var v = parseFloat(b.dataset.h);
      transformSelected(function(o){ o.position.y = v; });
    });
  });

  // ---------- Precision move (arrow keys, nudge pad, exact X/Z) ----------
  var nudgeStep = 0.05;
  var selXNum = document.getElementById('sel-x-num');
  var selZNum = document.getElementById('sel-z-num');
  function fmtP(v){ return (Math.round(v * 100) / 100).toFixed(2); }
  function clampObjPos(o){
    o.position.x = Math.max(-MAX_XZ, Math.min(MAX_XZ, o.position.x));
    o.position.z = Math.max(-MAX_XZ, Math.min(MAX_XZ, o.position.z));
    o.position.y = Math.max(0, Math.min(MAX_HEIGHT, o.position.y));
  }
  // Ground-plane directions that follow the camera, so "left" on the
  // keyboard is always left on screen, whatever angle you're viewing from.
  function camGroundDirs(){
    var right = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 0);
    right.y = 0;
    if (right.lengthSq() < 1e-6) right.set(1, 0, 0);
    right.normalize();
    var fwd = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), right).normalize();
    return { right:right, fwd:fwd };
  }
  // One held-key run of nudges = one undo step: the snapshot is taken on
  // the first keypress and committed when the last nudge key comes up.
  var nudgeSession = null, nudgeHeld = {};
  function beginNudge(){
    if (!nudgeSession && selection.length){
      var free = unlockedOnly(selection);
      if (free.length) nudgeSession = { targets: free, before: snapshotOf(free) };
    }
  }
  function endNudge(){
    if (!nudgeSession) return;
    var s = nudgeSession; nudgeSession = null;
    var after = snapshotOf(s.targets);
    var changed = s.before.some(function(b, i){ return b.p.distanceTo(after[i].p) > 0.000001; });
    if (changed) pushHistory({ undo:function(){ applySnapshot(s.before); }, redo:function(){ applySnapshot(after); } });
    refreshChrome();
  }
  function nudgeVectorFor(key){
    var dirs = camGroundDirs();
    switch (key){
      case 'ArrowLeft':  return { v: dirs.right.clone().multiplyScalar(-1), y: 0 };
      case 'ArrowRight': return { v: dirs.right.clone(), y: 0 };
      case 'ArrowUp':    return { v: dirs.fwd.clone(), y: 0 };
      case 'ArrowDown':  return { v: dirs.fwd.clone().multiplyScalar(-1), y: 0 };
      case 'PageUp':     return { v: new THREE.Vector3(), y: 1 };
      case 'PageDown':   return { v: new THREE.Vector3(), y: -1 };
    }
    return null;
  }
  function handleNudgeKey(e){
    if (!selection.length || e.ctrlKey || e.metaKey) return false;
    var nv = nudgeVectorFor(e.key);
    if (!nv) return false;
    e.preventDefault();
    var freeSel = unlockedOnly(selection);
    if (!freeSel.length){ lockHint(); return true; }
    var step = nudgeStep * (e.shiftKey ? 0.2 : (e.altKey ? 5 : 1));
    beginNudge();
    nudgeHeld[e.key] = true;
    freeSel.forEach(function(o){
      o.position.addScaledVector(nv.v, step);
      o.position.y += nv.y * step;
      clampObjPos(o);
    });
    refreshHelpers();
    if (selected) updateSelHeightUI();
    return true;
  }
  window.addEventListener('keyup', function(e){
    if (nudgeHeld[e.key]){
      delete nudgeHeld[e.key];
      if (!Object.keys(nudgeHeld).length) endNudge();
    }
  });
  window.addEventListener('blur', function(){ nudgeHeld = {}; endNudge(); });
  // Step size chips
  document.querySelectorAll('[data-step]').forEach(function(b){
    b.addEventListener('click', function(){
      nudgeStep = parseFloat(b.dataset.step);
      document.querySelectorAll('[data-step]').forEach(function(x){
        x.setAttribute('aria-pressed', x === b ? 'true' : 'false');
      });
      var sv = document.getElementById('nudge-step-val');
      if (sv) sv.textContent = b.dataset.step;
    });
  });
  // Nudge pad — one click = one step, same camera-relative directions as
  // the arrow keys; each click is its own undo step.
  function bindNudge(id, apply){
    var b = document.getElementById(id);
    if (!b) return;
    b.addEventListener('click', function(){
      if (!selection.length) return;
      var dirs = camGroundDirs();
      transformSelected(function(o){ apply(o, dirs); clampObjPos(o); });
    });
  }
  bindNudge('nudge-fwd',   function(o, d){ o.position.addScaledVector(d.fwd, nudgeStep); });
  bindNudge('nudge-back',  function(o, d){ o.position.addScaledVector(d.fwd, -nudgeStep); });
  bindNudge('nudge-left',  function(o, d){ o.position.addScaledVector(d.right, -nudgeStep); });
  bindNudge('nudge-right', function(o, d){ o.position.addScaledVector(d.right, nudgeStep); });
  bindNudge('nudge-up',    function(o){ o.position.y += nudgeStep; });
  bindNudge('nudge-down',  function(o){ o.position.y -= nudgeStep; });
  // Exact X/Z entry — the whole selection shifts by the same delta, so
  // grouped parts keep their spacing.
  function setExactPosition(){
    if (!selected) return;
    var tx = parseFloat(selXNum.value), tz = parseFloat(selZNum.value);
    var dx = isNaN(tx) ? 0 : tx - selected.position.x;
    var dz = isNaN(tz) ? 0 : tz - selected.position.z;
    if (!dx && !dz){ updateSelHeightUI(); return; }
    transformSelected(function(o){
      o.position.x += dx; o.position.z += dz; clampObjPos(o);
    });
  }
  document.getElementById('sel-pos-set').addEventListener('click', setExactPosition);
  [selXNum, selZNum].forEach(function(inp){
    inp.addEventListener('keydown', function(e){
      if (e.key === 'Enter'){ e.preventDefault(); setExactPosition(); }
    });
  });

  // ---------- Rotation controls (all three axes, whole selection) ----------
  var rotEls = {
    x: document.getElementById('rot-x'), y: document.getElementById('rot-y'), z: document.getElementById('rot-z')
  };
  var rotVals = {
    x: document.getElementById('rot-x-val'), y: document.getElementById('rot-y-val'), z: document.getElementById('rot-z-val')
  };
  function normDeg(rad){
    var d = rad * 180 / Math.PI;
    d = ((d + 180) % 360 + 360) % 360 - 180;
    return Math.round(d);
  }
  function syncRotUI(){
    if (!selected) return;
    ['x','y','z'].forEach(function(ax){
      if (!rotEls[ax]) return;
      var d = normDeg(selected.rotation[ax]);
      if (document.activeElement !== rotEls[ax]) rotEls[ax].value = d;
      rotVals[ax].textContent = d + '°';
    });
  }
  var rotStarts = null;
  function captureRotStarts(){ rotStarts = snapshotOf(unlockedOnly(selection)); }
  ['x','y','z'].forEach(function(ax){
    var slider = rotEls[ax];
    if (!slider) return;
    slider.addEventListener('pointerdown', function(){ if (selection.length) captureRotStarts(); });
    slider.addEventListener('focus', function(){ if (!rotStarts && selection.length) captureRotStarts(); });
    slider.addEventListener('input', function(){
      if (!selection.length) return;
      if (!rotStarts) captureRotStarts();
      var rad = parseFloat(slider.value) * Math.PI / 180;
      // Locked parts hold their angle while the free parts turn.
      unlockedOnly(selection).forEach(function(o){ o.rotation[ax] = rad; });
      rotVals[ax].textContent = slider.value + '°';
      refreshHelpers();
    });
    slider.addEventListener('change', function(){
      if (!rotStarts) return;
      var before = rotStarts; rotStarts = null;
      var after = snapshotOf(before.map(function(s){ return s.o; }));
      var changed = before.some(function(s,i){ return Math.abs(s.e[ax] - after[i].e[ax]) > 0.0001; });
      if (changed) pushHistory({ undo:function(){ applySnapshot(before); }, redo:function(){ applySnapshot(after); } });
      refreshChrome();
    });
  });
  document.querySelectorAll('[data-rot]').forEach(function(b){
    b.addEventListener('click', function(){
      var parts = b.dataset.rot.split(':');
      var ax = parts[0], deg = parseFloat(parts[1]);
      transformSelected(function(o){ o.rotation[ax] += deg * Math.PI / 180; });
    });
  });
  document.getElementById('sel-rot-reset').addEventListener('click', function(){
    transformSelected(function(o){
      var b = o.userData.baseRot || [0,0,0];
      o.rotation.set(b[0], b[1], b[2]);
    });
  });

  // ---------- Multi-select controls ----------
  var multiBtn = document.getElementById('btn-multi');
  multiBtn.addEventListener('click', function(){
    multiMode = !multiMode;
    multiBtn.setAttribute('aria-pressed', multiMode ? 'true' : 'false');
    var ml = multiBtn.querySelector('.orb-label');
    if (ml) ml.textContent = multiMode ? 'Multi ON' : 'Multi';
    var mt = multiBtn.querySelector('.tip');
    if (mt) mt.textContent = multiMode ? 'Multi-select: ON — tap parts to add/remove' : 'Multi-select: tap parts to add';
  });
  // Select all / Clear selection are HUD menu reselections: they are
  // two of the ways a tattoo-focus lock-out ends (see the Tattoo
  // focus block), so they carry the 'hud' origin into setSelection.
  document.getElementById('sel-all').addEventListener('click', function(){ selectionOrigin = 'hud'; selectAll(); });
  document.getElementById('sel-none').addEventListener('click', function(){ selectionOrigin = 'hud'; select(null); });

  // ---------- View tray ----------
  document.getElementById('btn-view').addEventListener('click', resetView);

  // ---------- Walk around ----------
  // Lloyd: "I'd much rather just be able to walk around to the other
  // side." Getting round the back used to mean switching to the Orbit
  // tool or finding the See-the-back button in this tray — and in Move
  // or Pen a drag moved a part or drew a stroke instead of moving you.
  // Now walking around is always on, in every tool:
  //  · The Around / Other side bar under the scene (and the matching
  //    orbs in this tray): a tap steps the camera 45° around whatever
  //    it is looking at, holding keeps walking, and Other side glides
  //    half a turn in one go — same height, same distance throughout.
  //  · The Walk tool: drag looks around (the orbit drag), and the
  //    W A S D keys walk you through the scene itself, moving the
  //    camera and its target together. Q / E step around; with nothing
  //    selected the arrow keys walk too (they nudge when a part is
  //    selected, as before).
  // A drag on the canvas always wins: grabbing the scene cancels any
  // glide or hold-walk already under way.
  var walkAnim = null, walkHoldRaf = null;
  function rotateCameraBy(dTheta){
    var off = camera.position.clone().sub(controls.target);
    var sph = new THREE.Spherical().setFromVector3(off);
    sph.theta += dTheta;
    camera.position.copy(controls.target).add(new THREE.Vector3().setFromSpherical(sph));
    controls.update();
  }
  function cancelWalkAnim(){
    if (walkAnim){ cancelAnimationFrame(walkAnim); walkAnim = null; }
    if (walkHoldRaf){ cancelAnimationFrame(walkHoldRaf); walkHoldRaf = null; }
    document.querySelectorAll('.walking').forEach(function(b){ b.classList.remove('walking'); });
  }
  function swingBy(delta, dur){
    cancelWalkAnim();
    if (reduced || !dur){ rotateCameraBy(delta); return; }
    var startT = performance.now(), applied = 0;
    function frame(now){
      var k = Math.min(1, (now - startT) / dur);
      var e = 1 - Math.pow(1 - k, 3);
      rotateCameraBy(delta * e - applied);
      applied = delta * e;
      if (k < 1) walkAnim = requestAnimationFrame(frame);
      else walkAnim = null;
    }
    walkAnim = requestAnimationFrame(frame);
  }
  function stepWalk(dir, mult){
    // Walk toward (or away from) where the camera is facing, on the
    // ground plane: camera and target travel together, so the view
    // moves through the scene instead of just zooming at it.
    cancelWalkAnim();
    var fwd = new THREE.Vector3();
    camera.getWorldDirection(fwd);
    fwd.y = 0;
    if (fwd.lengthSq() < 1e-6) return;
    fwd.normalize().multiplyScalar(dir * 0.6 * (mult || 1));
    var nt = controls.target.clone().add(fwd);
    nt.x = Math.max(-MAX_XZ, Math.min(MAX_XZ, nt.x));
    nt.z = Math.max(-MAX_XZ, Math.min(MAX_XZ, nt.z));
    var appliedStep = nt.sub(controls.target);
    camera.position.add(appliedStep);
    controls.target.add(appliedStep);
    controls.update();
  }
  function strafeWalk(dir, mult){
    cancelWalkAnim();
    var right = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 0);
    right.y = 0;
    if (right.lengthSq() < 1e-6) return;
    right.normalize().multiplyScalar(dir * 0.6 * (mult || 1));
    var nt = controls.target.clone().add(right);
    nt.x = Math.max(-MAX_XZ, Math.min(MAX_XZ, nt.x));
    nt.z = Math.max(-MAX_XZ, Math.min(MAX_XZ, nt.z));
    var appliedStep = nt.sub(controls.target);
    camera.position.add(appliedStep);
    controls.target.add(appliedStep);
    controls.update();
  }
  // Every [data-swing] button — the walk bar and the View-tray orbs —
  // steps around on a tap and keeps walking while held (the 180°
  // Other side glide is tap-only: holding it would just spin).
  document.querySelectorAll('[data-swing]').forEach(function(b){
    var delta = parseFloat(b.dataset.swing) * Math.PI / 180;
    var holdTimer = null, held = false, lastPointerTap = 0;
    function stopHold(){
      if (holdTimer){ clearTimeout(holdTimer); holdTimer = null; }
      if (walkHoldRaf){ cancelAnimationFrame(walkHoldRaf); walkHoldRaf = null; }
      b.classList.remove('walking');
    }
    b.addEventListener('pointerdown', function(e){
      e.preventDefault();
      held = false;
      if (Math.abs(delta) < Math.PI){
        holdTimer = setTimeout(function(){
          held = true;
          b.classList.add('walking');
          var last = performance.now(), dirSign = delta > 0 ? 1 : -1;
          (function loop(now){
            var dt = Math.min(0.05, (now - last) / 1000); last = now;
            rotateCameraBy(dirSign * 1.9 * dt);
            walkHoldRaf = requestAnimationFrame(loop);
          })(last);
        }, 380);
      }
    });
    b.addEventListener('pointerup', function(){
      var wasHeld = held;
      stopHold();
      lastPointerTap = performance.now();
      if (!wasHeld) swingBy(delta, Math.abs(delta) >= Math.PI ? 700 : 420);
    });
    b.addEventListener('pointerleave', stopHold);
    b.addEventListener('pointercancel', stopHold);
    // The tap is fully handled by the pointer events above, so the
    // click that follows a tap is swallowed — but a keyboard Enter /
    // Space fires a click with no pointer tap behind it, and that one
    // must still walk.
    b.addEventListener('click', function(e){
      e.preventDefault(); e.stopPropagation();
      if (performance.now() - lastPointerTap > 600) swingBy(delta, Math.abs(delta) >= Math.PI ? 700 : 420);
    });
  });
  document.querySelectorAll('[data-stepwalk]').forEach(function(b){
    b.addEventListener('click', function(){ stepWalk(parseFloat(b.dataset.stepwalk), 1); });
  });
  renderer.domElement.addEventListener('pointerdown', function(){ cancelWalkAnim(); });
  // Keyboard walking: W A S D + Q / E in any tool (they were unused
  // keys), arrow keys only when no part is selected — with a selection
  // the arrows keep their nudge job, which the main key handler runs
  // first. Returns true when it handled the key.
  function handleWalkKey(e){
    if (e.ctrlKey || e.metaKey || e.altKey) return false;
    var fast = e.shiftKey ? 3 : 1;
    var k = (e.key || '').toLowerCase();
    if (k === 'w'){ stepWalk(1, fast); }
    else if (k === 's'){ stepWalk(-1, fast); }
    else if (k === 'a'){ strafeWalk(-1, fast); }
    else if (k === 'd'){ strafeWalk(1, fast); }
    else if (k === 'q'){ swingBy(Math.PI / 4, 380); }
    else if (k === 'e'){ swingBy(-Math.PI / 4, 380); }
    else if (!selection.length && e.key === 'ArrowLeft'){ swingBy(Math.PI / 6, 380); }
    else if (!selection.length && e.key === 'ArrowRight'){ swingBy(-Math.PI / 6, 380); }
    else if (!selection.length && e.key === 'ArrowUp'){ stepWalk(1, fast); }
    else if (!selection.length && e.key === 'ArrowDown'){ stepWalk(-1, fast); }
    else return false;
    e.preventDefault();
    return true;
  }
  // See the back: glide the camera half a turn around whatever it is
  // looking at, keeping the same height and distance — so the back of
  // a photo, flag, or part is one tap away, and a second tap glides
  // back to the front. (It used to teleport; now it walks.)
  document.getElementById('btn-flip-view').addEventListener('click', function(){
    swingBy(Math.PI, 700);
  });
  var gridBtn = document.getElementById('btn-grid');
  gridBtn.addEventListener('click', function(){
    grid.visible = !grid.visible;
    axesGroup.visible = grid.visible;
    gridBtn.setAttribute('aria-pressed', grid.visible ? 'true' : 'false');
  });
  document.getElementById('btn-clear').addEventListener('click', function(){
    if (!items.length) return;
    // Clear all clears the free parts; locked parts stay in the scene.
    var removed = unlockedOnly(items);
    var keptLocked = items.length - removed.length;
    if (!removed.length){ lockHint(); showErr('Everything in the scene is locked — unlock a part before clearing it.'); return; }
    removed.forEach(function(o){ scene.remove(o); });
    items = items.filter(function(o){ return isLocked(o); });
    select(null);
    pushHistory({
      undo:function(){ removed.forEach(function(o){ register(o); }); },
      redo:function(){ removed.forEach(function(o){ unregister(o); }); }
    });
    if (keptLocked) showErr('Cleared the free parts — ' + keptLocked + (keptLocked === 1 ? ' locked part stays' : ' locked parts stay') + ' in the scene. Undo brings the rest back.');
    refreshChrome();
  });

  // ---------- Shared file helpers ----------
  function showErr(msg){
    errBox.style.display = 'block';
    errBox.textContent = msg;
    setTimeout(function(){ errBox.style.display = 'none'; }, 7000);
  }
  var _babCapture = null;
  function downloadBlob(blob, name){
    if (_babCapture){ _babCapture.blob = blob; _babCapture.name = name; return; }
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(function(){ URL.revokeObjectURL(url); a.remove(); }, 500);
  }
  function bufToB64(buf){
    var bytes = new Uint8Array(buf), s = '', chunk = 0x8000;
    for (var i = 0; i < bytes.length; i += chunk){
      s += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(s);
  }
  function b64ToArrayBuffer(b64){
    var s = atob(b64), bytes = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
    return bytes.buffer;
  }
  function fileToDataURL(file){
    return new Promise(function(res, rej){
      var r = new FileReader();
      r.onload = function(){ res(r.result); };
      r.onerror = rej;
      r.readAsDataURL(file);
    });
  }
  function spawnSpot(){
    var a = spawnSeq * 2.4; spawnSeq++;
    return new THREE.Vector3(Math.sin(a) * 1.6, spawnHeight(), Math.cos(a) * 1.6);
  }

  // ---------- Mannequins (built-in, add as many as you like) ----------
  var MANN_LABEL = { stand:'Standing', wave:'Waving', walk:'Walking' };
  function buildMannequin(variant, hex){
    var g = new THREE.Group();
    var mat = makeMaterial(hex);
    var dark = new THREE.MeshStandardMaterial({ color:new THREE.Color(hex).multiplyScalar(0.7), roughness:0.5, metalness:0.05 });
    function part(geo, material, x, y, z, rx, ry, rz, limbName){
      var m = new THREE.Mesh(geo, material);
      if (material === dark) m.userData.shadeFactor = 0.7;
      // Limb names let locomotion swing the arms and legs (see the
      // Motion block): a mannequin has no skeleton, but its limbs are
      // separate pieces, and the walk swings those pieces.
      if (limbName) m.name = limbName;
      m.position.set(x, y, z); m.rotation.set(rx || 0, ry || 0, rz || 0);
      m.castShadow = true; m.receiveShadow = true;
      g.add(m); return m;
    }
    function cap(r, len){ return new THREE.CapsuleGeometry(r, len, 6, 14); }
    var walk = variant === 'walk', wave = variant === 'wave';
    // Legs
    part(cap(0.075, 0.34), dark,  0.11, 0.72, walk ?  0.08 : 0, walk ?  0.45 : 0, 0, 0, 'legR1');
    part(cap(0.075, 0.34), dark, -0.11, 0.72, walk ? -0.07 : 0, walk ? -0.40 : 0, 0, 0, 'legL1');
    part(cap(0.058, 0.32), mat,   0.11, 0.30, walk ?  0.16 : 0, walk ? -0.35 : 0, 0, 0, 'legR2');
    part(cap(0.058, 0.32), mat,  -0.11, 0.30, walk ? -0.02 : 0, walk ?  0.15 : 0, 0, 0, 'legL2');
    part(new THREE.BoxGeometry(0.11, 0.06, 0.25), dark,  0.11, 0.035, walk ?  0.20 : 0.05, 0, 0, 0, 'footR');
    part(new THREE.BoxGeometry(0.11, 0.06, 0.25), dark, -0.11, 0.035, walk ? -0.02 : 0.05, 0, 0, 0, 'footL');
    // Pelvis + torso + head
    part(cap(0.13, 0.12), dark, 0, 1.00, 0, 0, 0, Math.PI / 2);
    part(cap(0.155, 0.34), mat, 0, 1.32, 0, 0, 0, 0);
    part(cap(0.045, 0.06), mat, 0, 1.57, 0, 0, 0, 0);
    part(new THREE.SphereGeometry(0.125, 24, 18), mat, 0, 1.74, 0, 0, 0, wave ? 0.10 : 0);
    // Left arm (x-)
    part(cap(0.055, 0.26), mat,  -0.27, 1.32, walk ? -0.08 : 0, walk ? -0.40 : 0, 0,  0.16, 'armL1');
    part(cap(0.048, 0.24), dark, -0.32, 1.06, walk ? -0.14 : 0, walk ? -0.30 : 0, 0,  0.10, 'armL2');
    part(new THREE.SphereGeometry(0.055, 14, 10), mat, -0.34, 0.90, walk ? -0.16 : 0, 0, 0, 0, 'handL');
    // Right arm (x+) — raised when waving
    if (wave){
      part(cap(0.055, 0.26), mat,  0.34, 1.55, 0, 0, 0, -2.25, 'armR1');
      part(cap(0.048, 0.24), dark, 0.48, 1.80, 0, 0, 0, -2.70, 'armR2');
      part(new THREE.SphereGeometry(0.055, 14, 10), mat, 0.53, 1.97, 0, 0, 0, 0, 'handR');
    } else {
      part(cap(0.055, 0.26), mat,  0.27, 1.32, walk ? 0.08 : 0, walk ? 0.40 : 0, 0, -0.16, 'armR1');
      part(cap(0.048, 0.24), dark, 0.32, 1.06, walk ? 0.14 : 0, walk ? 0.30 : 0, 0, -0.10, 'armR2');
      part(new THREE.SphereGeometry(0.055, 14, 10), mat, 0.34, 0.90, walk ? 0.16 : 0, 0, 0, 0, 'handR');
    }
    g.userData = { id:0, kind:'mannequin', mannequinVariant:variant, name:'Mannequin', colorHex:hex, baseRot:[0,0,0] };
    return g;
  }
  function addMannequin(variant){
    var g = buildMannequin(variant, currentColor);
    g.userData.id = idSeq++;
    g.userData.name = 'Mannequin · ' + (MANN_LABEL[variant] || 'Standing');
    g.position.copy(spawnSpot());
    register(g);
    pushHistory(addCommand(g));
    select(g);
    refreshChrome();
    return g;
  }
  document.querySelectorAll('[data-mannequin]').forEach(function(b){
    b.addEventListener('click', function(){ addMannequin(b.dataset.mannequin); });
  });

  // ---------- Color thumbnails ----------
  // The Shapes and Mannequins trays show previews in the current working
  // color, so you can see the color on the part before you add it; they
  // update whenever the color changes. The Selected tray shows the same
  // kind of preview for the part you've picked, in that part's own
  // color. Each preview is two layers: a color disc painted with plain
  // CSS (always there, labeled underneath) and, over it, a little 3D
  // render from a tiny offscreen renderer — used only when that render
  // verifiably contains the part, never as an empty image.
  var thumbRenderer = null, thumbScene = null, thumbCam = null;
  var shapeThumbMeshes = {}, mannThumbGroups = {};
  var thumbTimer = null, selThumbKey = '';
  function initThumbs(){
    // The thumbnail renderer is a second WebGL context, and some browsers
    // and webviews refuse one or hand back a blank canvas. That must never
    // break the trays: on any failure the color discs (painted without
    // WebGL, below) still show, so this init is fully guarded.
    try {
      thumbRenderer = new THREE.WebGLRenderer({ antialias:true, alpha:true, preserveDrawingBuffer:true });
      thumbRenderer.setSize(168, 168);
      thumbRenderer.outputColorSpace = THREE.SRGBColorSpace;
      thumbRenderer.toneMapping = THREE.ACESFilmicToneMapping;
      thumbRenderer.toneMappingExposure = 1.05;
      thumbScene = new THREE.Scene();
      thumbCam = new THREE.PerspectiveCamera(36, 1, 0.1, 100);
      thumbScene.add(new THREE.HemisphereLight(0xdfe8ff, 0x2a2118, 0.9));
      var keyLight = new THREE.DirectionalLight(0xfff1d6, 2.1);
      keyLight.position.set(3, 5, 4); thumbScene.add(keyLight);
      var fillLight = new THREE.DirectionalLight(0x9db8ff, 0.8);
      fillLight.position.set(-4, 2, -3); thumbScene.add(fillLight);
    } catch(e){
      thumbRenderer = null; thumbScene = null; thumbCam = null;
    }
  }
  var thumbSample = null;
  function thumbHasPixels(){
    // A refused or lost WebGL context still returns a "successful" data
    // URL — of a fully transparent canvas. Showing that hid the shape
    // glyph and left an empty ring where the preview should be. Sample
    // the rendered canvas first; only a render with real pixels counts.
    try {
      if (!thumbSample){
        thumbSample = document.createElement('canvas');
        thumbSample.width = 24; thumbSample.height = 24;
      }
      var ctx = thumbSample.getContext('2d');
      if (!ctx) return false;
      ctx.clearRect(0, 0, 24, 24);
      ctx.drawImage(thumbRenderer.domElement, 0, 0, 24, 24);
      var data = ctx.getImageData(0, 0, 24, 24).data;
      for (var i = 3; i < data.length; i += 4){
        if (data[i] > 12) return true;
      }
    } catch(e){ return false; }
    return false;
  }
  function renderThumb(obj, dir){
    if (!thumbRenderer) initThumbs();
    if (!thumbRenderer || !thumbScene) return null;
    var url = null;
    try {
      thumbScene.add(obj);
      obj.updateMatrixWorld(true);
      var box = new THREE.Box3().setFromObject(obj);
      if (!box.isEmpty()){
        var sphere = box.getBoundingSphere(new THREE.Sphere());
        if (sphere.radius > 0){
          var d = dir.clone().normalize();
          var dist = sphere.radius / Math.sin(thumbCam.fov * Math.PI / 360) * 1.04;
          thumbCam.position.copy(sphere.center).addScaledVector(d, dist);
          thumbCam.lookAt(sphere.center);
          thumbRenderer.render(thumbScene, thumbCam);
          if (thumbHasPixels()) url = thumbRenderer.domElement.toDataURL('image/png');
        }
      }
    } catch(e){ url = null; }
    if (thumbScene) thumbScene.remove(obj);
    return url;
  }
  // ---------- Color discs (the always-there preview) ----------
  // Every shape and mannequin ball carries a disc filled with the current
  // working color, painted synchronously with plain CSS — no renderer,
  // no timer, nothing that can silently not happen. The rendered 3D
  // thumbnail layers over it when it succeeds; the disc (with the shape
  // glyph on top) is what guarantees a filled, labeled color preview.
  function discGradient(hex){
    // A deep shade of the part's own color: the disc reads as that color
    // family at a glance, while the full-color glyph or rendered part on
    // top stands out against it instead of blending into a disc of the
    // exact same brightness.
    try {
      var hsl = {};
      new THREE.Color(hex).getHSL(hsl);
      var s = Math.min(hsl.s, 0.55);
      var hi = new THREE.Color().setHSL(hsl.h, s, 0.37);
      var lo = new THREE.Color().setHSL(hsl.h, s, 0.24);
      return 'radial-gradient(circle at 32% 26%, #' + hi.getHexString() + ', #' + lo.getHexString() + ' 78%)';
    } catch(e){ return hex; }
  }
  function paintDisc(ball, hex){
    if (!ball || !hex) return;
    var disc = ball.querySelector('.disc');
    if (!disc){
      disc = document.createElement('span');
      disc.className = 'disc'; disc.setAttribute('aria-hidden', 'true');
      ball.insertBefore(disc, ball.firstChild);
    }
    disc.style.background = discGradient(hex);
  }
  function paintAllDiscs(){
    if (typeof SHAPES === 'undefined') return;
    SHAPES.forEach(function(def, i){
      var btn = shapesWrap.children[i];
      if (btn) paintDisc(btn.querySelector('.orb-ball'), def.blank ? '#f5f2ea' : currentColor);
    });
    document.querySelectorAll('[data-mannequin]').forEach(function(b){
      paintDisc(b.querySelector('.orb-ball'), currentColor);
    });
  }
  function setOrbThumb(ball, url){
    if (!ball || !url) return;
    var img = ball.querySelector('img.thumb');
    if (!img){
      img = document.createElement('img');
      img.className = 'thumb'; img.alt = '';
      ball.appendChild(img);
    }
    img.src = url;
    ball.classList.add('has-thumb');
  }
  function buildThumbs(){
    paintAllDiscs();
    if (typeof SHAPES === 'undefined' || typeof buildMannequin !== 'function') return;
    var shapeView = new THREE.Vector3(1.5, 1.0, 2.3);
    SHAPES.forEach(function(def, i){
      var rec = shapeThumbMeshes[def.id];
      if (!rec){
        var m = new THREE.Mesh(def.geo(), makeMaterial(def.blank ? '#f5f2ea' : currentColor));
        if (def.id === 'flag') m.material.side = THREE.DoubleSide;
        if (def.id === 'torus') m.rotation.x = Math.PI / 2;
        if (def.id === 'pyramid') m.rotation.y = Math.PI / 4;
        rec = shapeThumbMeshes[def.id] = { mesh:m };
      }
      if (!def.blank) rec.mesh.material.color.set(currentColor);
      var btn = shapesWrap.children[i];
      if (btn) setOrbThumb(btn.querySelector('.orb-ball'), renderThumb(rec.mesh, shapeView));
    });
    var mannView = new THREE.Vector3(0.85, 0.3, 2.4);
    document.querySelectorAll('[data-mannequin]').forEach(function(b){
      var v = b.dataset.mannequin;
      var g = mannThumbGroups[v];
      if (!g) g = mannThumbGroups[v] = buildMannequin(v, currentColor);
      else setObjColor(g, currentColor);
      setOrbThumb(b.querySelector('.orb-ball'), renderThumb(g, mannView));
    });
  }
  function refreshThumbs(){
    // Discs repaint right now, in step with the color change; only the
    // WebGL renders wait for the debounce timer.
    paintAllDiscs();
    if (thumbTimer) return;
    thumbTimer = setTimeout(function(){ thumbTimer = null; buildThumbs(); }, 50);
  }
  var BLANK_PX = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=';
  function updateSelThumb(){
    var img = document.getElementById('sel-thumb');
    if (!img) return;
    if (!selected){ img.style.display = 'none'; selThumbKey = ''; return; }
    var key = selected.userData.id + '|' + (selected.userData.colorHex || '') + '|' +
      selected.scale.x.toFixed(2) + ',' + selected.scale.y.toFixed(2) + ',' + selected.scale.z.toFixed(2) + '|' +
      selected.rotation.x.toFixed(1) + ',' + selected.rotation.y.toFixed(1) + ',' + selected.rotation.z.toFixed(1);
    if (key === selThumbKey && img.style.display !== 'none') return;
    selThumbKey = key;
    // The preview box always shows, filled with the part's own color —
    // the rendered picture layers over that fill when it succeeds, and
    // the fill alone still reads as the part's color when it can't.
    var hex = selected.userData.colorHex || '#f5f2ea';
    img.style.background = discGradient(hex);
    img.style.display = 'block';
    var clone = selected.clone(true);
    clone.position.set(0, 0, 0);
    var url = renderThumb(clone, new THREE.Vector3(1.5, 1.0, 2.3));
    img.src = url || BLANK_PX;
  }
  refreshThumbs();

  // ---------- Import mannequin .glb files (one or several at once) ----------
  // ---------- Model import: every format, one door ----------
  // .glb / .gltf ride the bundled GLTFLoader; .obj, .stl, and .ply are
  // parsed by hand below (the bundle carries no loaders for them), so
  // Load / Import, the Mannequins tray, and the Flag tray all take the
  // same five model formats. Whatever the format, the model lands as a
  // wrapped, centred, ground-sitting part whose original file bytes are
  // kept (importB64 + importFormat), so a scene Save keeps it whole and
  // exporting it again in its own format returns the original file.
  function modelExt(name){ var m = /\.([a-z0-9]+)$/i.exec(name || ''); return m ? m[1].toLowerCase() : ''; }
  var MODEL_EXTS = ['glb', 'gltf', 'obj', 'stl', 'ply', 'off', 'xyz', 'pts', 'pcd', 'dae', 'amf', 'x3d', 'wrl'];
  function isModelFile(name){ return MODEL_EXTS.indexOf(modelExt(name)) >= 0; }
  function srgbToLinear(r, g, b){
    var c = new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace);
    return [c.r, c.g, c.b];
  }
  function finishModelWrap(inner, fileName, fmt, b64, animInfo){
    var wrapG = new THREE.Group();
    wrapG.add(inner);
    inner.traverse(function(n){ if (n.isMesh){ n.castShadow = true; n.receiveShadow = true; } });
    wrapG.updateMatrixWorld(true);
    var box = new THREE.Box3().setFromObject(wrapG);
    var size = box.getSize(new THREE.Vector3());
    if (size.y > 0.001 && (size.y > 2.6 || size.y < 0.9)) inner.scale.multiplyScalar(1.8 / size.y);
    wrapG.updateMatrixWorld(true);
    box = new THREE.Box3().setFromObject(wrapG);
    var c = box.getCenter(new THREE.Vector3());
    inner.position.x -= c.x; inner.position.z -= c.z; inner.position.y -= box.min.y;
    wrapG.userData = { id:idSeq++, kind:'imported',
      name:fileName.replace(/\.[^.]+$/, ''), colorHex:'#ffffff',
      importB64:b64 || null, importName:fileName, importFormat:fmt, baseRot:[0,0,0] };
    // Locomotion evidence, kept on the wrap: a rigged file brings its
    // skeleton and its animation clips with it, and the Motion section
    // in the Selected tray plays those clips with the file's own bones.
    // An unrigged file has neither — the Motion section says so plainly
    // and walks it whole-body instead. The clips and skeleton are part
    // of the original file bytes, so a saved scene re-detects them when
    // the model is re-imported from importB64 on load.
    if (animInfo){
      wrapG.userData._animRoot = inner;
      wrapG.userData._clips = animInfo.clips || [];
      wrapG.userData._hasSkeleton = !!animInfo.hasSkeleton;
    } else {
      wrapG.userData._clips = [];
      wrapG.userData._hasSkeleton = false;
    }
    return wrapG;
  }
  function gltfAnimInfo(gltf){
    var hasSkeleton = false;
    if (gltf.scene) gltf.scene.traverse(function(n){
      if (n.isSkinnedMesh || n.isBone) hasSkeleton = true;
    });
    return { clips: gltf.animations || [], hasSkeleton: hasSkeleton };
  }
  function importGLBBuffer(buf, fileName, b64){
    return new Promise(function(resolve){
      if (typeof THREE.GLTFLoader !== 'function'){ showErr('This build cannot read .glb files.'); resolve(null); return; }
      new THREE.GLTFLoader().parse(buf, '', function(gltf){
        try { resolve(finishModelWrap(gltf.scene, fileName, 'glb', b64, gltfAnimInfo(gltf))); }
        catch(e){ showErr('Could not place that model: ' + e.message); resolve(null); }
      }, function(err){
        showErr('Could not read "' + fileName + '": ' + (err && err.message ? err.message : 'not a valid .glb'));
        resolve(null);
      });
    });
  }
  function importGLTFText(buf, fileName, b64){
    return new Promise(function(resolve){
      if (typeof THREE.GLTFLoader !== 'function'){ showErr('This build cannot read .gltf files.'); resolve(null); return; }
      var text;
      try { text = new TextDecoder().decode(buf); }
      catch(e){ showErr('Could not read "' + fileName + '".'); resolve(null); return; }
      new THREE.GLTFLoader().parse(text, '', function(gltf){
        try { resolve(finishModelWrap(gltf.scene, fileName, 'gltf', b64, gltfAnimInfo(gltf))); }
        catch(e){ showErr('Could not place that model: ' + e.message); resolve(null); }
      }, function(err){
        showErr('Could not read "' + fileName + '": ' + (err && err.message ? err.message : 'not a valid .gltf — one that links a separate .bin file cannot be read here; its .glb twin can'));
        resolve(null);
      });
    });
  }
  // --- .obj (+ .mtl colors) ---
  function parseMTL(text){
    var mats = {}, cur = null;
    String(text || '').split(/\r?\n/).forEach(function(line){
      var p = line.trim().split(/\s+/);
      if (p[0] === 'newmtl'){ cur = { color:null }; if (p[1]) mats[p[1]] = cur; }
      else if (p[0] === 'Kd' && cur) cur.color = [parseFloat(p[1]) || 0, parseFloat(p[2]) || 0, parseFloat(p[3]) || 0];
    });
    return mats;
  }
  function parseOBJ(text, mtl){
    var vs = [], vts = [], vns = [], vcs = [];
    var group = new THREE.Group();
    var curName = 'part', curMat = null;
    var pos = [], nor = [], uv = [], col = [];
    function flush(){
      if (!pos.length) return;
      var geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      if (nor.length === pos.length) geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      else geo.computeVertexNormals();
      if (uv.length === pos.length / 3 * 2) geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      var matDef = (curMat && mtl && mtl[curMat]) ? mtl[curMat] : null;
      var material = new THREE.MeshStandardMaterial({ roughness:0.55, metalness:0.05 });
      if (matDef && matDef.color){
        material.color.setRGB(matDef.color[0], matDef.color[1], matDef.color[2], THREE.SRGBColorSpace);
      } else if (col.length === pos.length){
        var lin = [];
        for (var ci = 0; ci < col.length; ci += 3){
          var lc = srgbToLinear(col[ci], col[ci + 1], col[ci + 2]);
          lin.push(lc[0], lc[1], lc[2]);
        }
        geo.setAttribute('color', new THREE.Float32BufferAttribute(lin, 3));
        material.vertexColors = true; material.color.set(0xffffff);
      } else {
        material.color.set(0xcfd3da);
      }
      var mesh = new THREE.Mesh(geo, material);
      mesh.name = curName;
      group.add(mesh);
      pos = []; nor = []; uv = []; col = [];
    }
    function idx(arr, s){
      var i = parseInt(s, 10);
      if (isNaN(i) || i === 0) return -1;
      return i < 0 ? arr.length + i : i - 1;
    }
    String(text).split(/\r?\n/).forEach(function(raw){
      var line = raw.trim();
      if (!line || line.charAt(0) === '#') return;
      var parts = line.split(/\s+/), kw = parts[0];
      if (kw === 'v'){
        vs.push([parseFloat(parts[1]) || 0, parseFloat(parts[2]) || 0, parseFloat(parts[3]) || 0]);
        vcs.push(parts.length >= 7 ? [parseFloat(parts[4]) || 0, parseFloat(parts[5]) || 0, parseFloat(parts[6]) || 0] : null);
      }
      else if (kw === 'vt') vts.push([parseFloat(parts[1]) || 0, parseFloat(parts[2]) || 0]);
      else if (kw === 'vn') vns.push([parseFloat(parts[1]) || 0, parseFloat(parts[2]) || 0, parseFloat(parts[3]) || 0]);
      else if (kw === 'o' || kw === 'g'){ if (pos.length) flush(); if (parts[1]) curName = parts.slice(1).join(' '); }
      else if (kw === 'usemtl'){ if (pos.length) flush(); curMat = parts[1] || null; }
      else if (kw === 'f'){
        var corners = [];
        for (var ci = 1; ci < parts.length; ci++){
          var bits = parts[ci].split('/');
          var vi = idx(vs, bits[0]);
          if (vi < 0 || !vs[vi]) continue;
          corners.push({ v:vi,
            t: bits.length > 1 && bits[1] !== '' ? idx(vts, bits[1]) : -1,
            n: bits.length > 2 && bits[2] !== '' ? idx(vns, bits[2]) : -1 });
        }
        for (var k = 1; k < corners.length - 1; k++){
          [corners[0], corners[k], corners[k + 1]].forEach(function(cn){
            var p = vs[cn.v]; pos.push(p[0], p[1], p[2]);
            var vc = vcs[cn.v]; if (vc) col.push(vc[0], vc[1], vc[2]);
            if (cn.n >= 0 && vns[cn.n]){ var n = vns[cn.n]; nor.push(n[0], n[1], n[2]); }
            if (cn.t >= 0 && vts[cn.t]){ var t = vts[cn.t]; uv.push(t[0], t[1]); }
          });
        }
      }
    });
    flush();
    return group;
  }
  // --- .stl (binary or ASCII) ---
  function parseSTL(buf){
    var dv = new DataView(buf);
    var triCount = buf.byteLength >= 84 ? dv.getUint32(80, true) : 0;
    var positions = [];
    if (triCount > 0 && 84 + triCount * 50 === buf.byteLength){
      var off = 84;
      for (var i = 0; i < triCount; i++){
        off += 12; // stored face normal — recomputed below for a clean shade
        for (var j = 0; j < 9; j++){ positions.push(dv.getFloat32(off, true)); off += 4; }
        off += 2;
      }
    } else {
      var text = new TextDecoder().decode(buf);
      if (!/^\s*solid/.test(text) || text.indexOf('vertex') < 0) throw new Error('not an STL file');
      text.split(/\r?\n/).forEach(function(line){
        var p = line.trim().split(/\s+/);
        if (p[0] === 'vertex') positions.push(parseFloat(p[1]) || 0, parseFloat(p[2]) || 0, parseFloat(p[3]) || 0);
      });
      if (!positions.length) throw new Error('no triangles in that STL');
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.computeVertexNormals();
    var mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color:0xcfd3da, roughness:0.55, metalness:0.05 }));
    mesh.name = 'STL model';
    return mesh;
  }
  // --- .ply (ASCII or binary little-endian, with normals / colors / UVs) ---
  function parsePLY(buf){
    var bytes = new Uint8Array(buf);
    var head = '', headerEnd = -1;
    var scanMax = Math.min(bytes.length, 1 << 16);
    for (var i = 0; i < scanMax; i++){
      head += String.fromCharCode(bytes[i]);
      if (head.slice(-10) === 'end_header'){ headerEnd = i + 1; break; }
    }
    if (headerEnd < 0) throw new Error('not a PLY file');
    if (bytes[headerEnd] === 13 && bytes[headerEnd + 1] === 10) headerEnd += 2;
    else if (bytes[headerEnd] === 10 || bytes[headerEnd] === 13) headerEnd += 1;
    var format = 'ascii', elements = [], curEl = null;
    head.split(/\r?\n/).forEach(function(line){
      var p = line.trim().split(/\s+/);
      if (p[0] === 'format') format = p[1];
      else if (p[0] === 'element'){ curEl = { name:p[1], count:parseInt(p[2], 10) || 0, props:[] }; elements.push(curEl); }
      else if (p[0] === 'property' && curEl){
        if (p[1] === 'list') curEl.props.push({ name:p[4], list:true, countType:p[2], itemType:p[3] });
        else curEl.props.push({ name:p[2], type:p[1] });
      }
    });
    var vEl = null, fEl = null;
    elements.forEach(function(e){ if (e.name === 'vertex') vEl = e; if (e.name === 'face') fEl = e; });
    if (!vEl) throw new Error('that PLY has no vertices');
    function readVal(dv, off, type){
      switch (type){
        case 'char': case 'int8': return [dv.getInt8(off), 1];
        case 'uchar': case 'uint8': return [dv.getUint8(off), 1];
        case 'short': case 'int16': return [dv.getInt16(off, true), 2];
        case 'ushort': case 'uint16': return [dv.getUint16(off, true), 2];
        case 'int': case 'int32': return [dv.getInt32(off, true), 4];
        case 'uint': case 'uint32': return [dv.getUint32(off, true), 4];
        case 'float': case 'float32': return [dv.getFloat32(off, true), 4];
        case 'double': case 'float64': return [dv.getFloat64(off, true), 8];
      }
      return [0, 1];
    }
    var rows = {};
    if (format === 'ascii'){
      var tokens = new TextDecoder().decode(buf.slice(headerEnd)).split(/\s+/).filter(function(s){ return s.length; });
      var ti = 0;
      elements.forEach(function(el){
        var arr = [];
        for (var r = 0; r < el.count; r++){
          var row = {};
          el.props.forEach(function(pr){
            if (pr.list){
              var cnt = parseInt(tokens[ti++], 10) || 0, vals = [];
              for (var k = 0; k < cnt; k++) vals.push(parseFloat(tokens[ti++]));
              row[pr.name] = vals;
            } else row[pr.name] = parseFloat(tokens[ti++]);
          });
          arr.push(row);
        }
        rows[el.name] = arr;
      });
    } else if (format === 'binary_little_endian'){
      var dv = new DataView(buf, headerEnd);
      var off = 0;
      elements.forEach(function(el){
        var arr = [];
        for (var r = 0; r < el.count; r++){
          var row = {};
          el.props.forEach(function(pr){
            if (pr.list){
              var cr = readVal(dv, off, pr.countType); off += cr[1];
              var vals = [];
              for (var k = 0; k < cr[0]; k++){ var vr = readVal(dv, off, pr.itemType); off += vr[1]; vals.push(vr[0]); }
              row[pr.name] = vals;
            } else { var sr = readVal(dv, off, pr.type); off += sr[1]; row[pr.name] = sr[0]; }
          });
          arr.push(row);
        }
        rows[el.name] = arr;
      });
    } else {
      throw new Error('PLY format "' + format + '" is not supported — use ascii or binary_little_endian');
    }
    function hasProp(n){ return vEl.props.some(function(p){ return p.name === n; }); }
    function propType(n){ var pr = vEl.props.filter(function(p){ return p.name === n; })[0]; return pr ? pr.type : null; }
    var vrows = rows.vertex || [];
    var positions = new Float32Array(vrows.length * 3);
    var useN = hasProp('nx') && hasProp('ny') && hasProp('nz');
    var rName = hasProp('red') ? 'red' : (hasProp('diffuse_red') ? 'diffuse_red' : null);
    var useUV = (hasProp('u') && hasProp('v')) || (hasProp('s') && hasProp('t'));
    var normals = useN ? new Float32Array(vrows.length * 3) : null;
    var colors = rName ? new Float32Array(vrows.length * 3) : null;
    var uvs = useUV ? new Float32Array(vrows.length * 2) : null;
    var colScale = 1;
    if (rName && (propType(rName) === 'uchar' || propType(rName) === 'uint8')) colScale = 1 / 255;
    vrows.forEach(function(row, i){
      positions[i * 3] = row.x || 0; positions[i * 3 + 1] = row.y || 0; positions[i * 3 + 2] = row.z || 0;
      if (normals){ normals[i * 3] = row.nx || 0; normals[i * 3 + 1] = row.ny || 0; normals[i * 3 + 2] = row.nz || 0; }
      if (colors){
        var lc = srgbToLinear((row[rName] || 0) * colScale,
          (row[rName.replace('red', 'green')] || 0) * colScale,
          (row[rName.replace('red', 'blue')] || 0) * colScale);
        colors[i * 3] = lc[0]; colors[i * 3 + 1] = lc[1]; colors[i * 3 + 2] = lc[2];
      }
      if (uvs){ uvs[i * 2] = row[hasProp('u') ? 'u' : 's'] || 0; uvs[i * 2 + 1] = row[hasProp('v') ? 'v' : 't'] || 0; }
    });
    var indices = [];
    if (fEl){
      var listProp = fEl.props.filter(function(p){ return p.list; })[0];
      (rows.face || []).forEach(function(row){
        var face = listProp ? row[listProp.name] : null;
        if (!face || face.length < 3) return;
        for (var k = 1; k < face.length - 1; k++) indices.push(face[0], face[k], face[k + 1]);
      });
    }
    if (!indices.length) throw new Error('that PLY has no faces — a point cloud cannot be placed as a part yet');
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    if (normals) geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    if (colors) geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    if (uvs) geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    if (!normals) geo.computeVertexNormals();
    var material = new THREE.MeshStandardMaterial({ color: colors ? 0xffffff : 0xcfd3da, roughness:0.55, metalness:0.05 });
    if (colors) material.vertexColors = true;
    var mesh = new THREE.Mesh(geo, material);
    mesh.name = 'PLY model';
    return mesh;
  }
  function meshFromPositions(positions, indices, color){
    var geo=new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions,3));
    if(indices && indices.length) geo.setIndex(indices);
    geo.computeVertexNormals();
    var mesh=new THREE.Mesh(geo, new THREE.MeshStandardMaterial({color:color||0xcfd3da, roughness:0.55, metalness:0.05, side:THREE.DoubleSide}));
    return mesh;
  }
  function parseOFF(text){
    var lines=text.split(/\r?\n/).map(function(l){return l.trim();}).filter(function(l){return l && l[0]!=='#';});
    if(!lines.length || lines[0].toUpperCase().indexOf('OFF')!==0) throw new Error('not an OFF file');
    var counts=lines[1].split(/\s+/).map(Number); var nv=counts[0], nf=counts[1];
    var pos=[]; for(var i=0;i<nv;i++){ var v=lines[2+i].split(/\s+/).map(Number); pos.push(v[0],v[1],v[2]); }
    var idx=[]; for(var f=0;f<nf;f++){ var p=lines[2+nv+f].split(/\s+/).map(Number); var n=p[0]; for(var k=1;k<n-1;k++){ idx.push(p[1],p[1+k],p[2+k]); } }
    return meshFromPositions(pos, idx);
  }
  function parsePoints(text){
    var pos=[]; text.split(/\r?\n/).forEach(function(l){ var p=l.trim().split(/[\s,]+/).map(Number); if(p.length>=3 && isFinite(p[0]) && isFinite(p[1]) && isFinite(p[2])) pos.push(p[0],p[1],p[2]); });
    if(!pos.length) throw new Error('no points found');
    var geo=new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos,3));
    return new THREE.Points(geo, new THREE.PointsMaterial({color:0x9fd8ff, size:0.06}));
  }
  function parsePCD(text){
    var lines=text.split(/\r?\n/); var start=lines.findIndex(function(l){return /^DATA\s+ascii/i.test(l);});
    if(start<0) throw new Error('only ASCII PCD is supported');
    return parsePoints(lines.slice(start+1).join('\n'));
  }
  function parseAMF(text){
    var verts=[]; var vre=/<coordinates>\s*<x>([^<]+)<\/x>\s*<y>([^<]+)<\/y>\s*<z>([^<]+)<\/z>/gi; var m;
    while((m=vre.exec(text))){ verts.push(parseFloat(m[1]),parseFloat(m[2]),parseFloat(m[3])); }
    var idx=[]; var tre=/<triangle>\s*<v1>(\d+)<\/v1>\s*<v2>(\d+)<\/v2>\s*<v3>(\d+)<\/v3>/gi;
    while((m=tre.exec(text))){ idx.push(+m[1],+m[2],+m[3]); }
    if(!verts.length || !idx.length) throw new Error('no AMF mesh found');
    return meshFromPositions(verts, idx);
  }
  function parseDAE(text){
    var doc=new DOMParser().parseFromString(text,'text/xml');
    var sources={};
    doc.querySelectorAll('source').forEach(function(src){ var fa=src.querySelector('float_array'); if(fa) sources[src.getAttribute('id')]=fa.textContent.trim().split(/\s+/).map(Number); });
    var vertSrc=null;
    doc.querySelectorAll('vertices input').forEach(function(inp){ if(inp.getAttribute('semantic')==='POSITION') vertSrc=(inp.getAttribute('source')||'').replace('#',''); });
    var pos=sources[vertSrc]; if(!pos) throw new Error('no DAE positions found');
    var idx=[];
    doc.querySelectorAll('triangles, polylist').forEach(function(prim){
      var inputs=Array.prototype.slice.call(prim.querySelectorAll('input')); var stride=Math.max(1,inputs.length); var off=0;
      inputs.forEach(function(inp){ if(inp.getAttribute('semantic')==='VERTEX') off=parseInt(inp.getAttribute('offset')||'0',10); });
      var p=prim.querySelector('p'); if(!p) return; var nums=p.textContent.trim().split(/\s+/).map(Number);
      if(prim.tagName.toLowerCase()==='triangles'){ for(var i=0;i+2*stride<nums.length+1 && i+2*stride<=nums.length;i+=3*stride){ idx.push(nums[i+off],nums[i+stride+off],nums[i+2*stride+off]); } }
      else { var vc=prim.querySelector('vcount'); var counts=vc?vc.textContent.trim().split(/\s+/).map(Number):[]; var at=0; counts.forEach(function(n){ var face=[]; for(var k=0;k<n;k++){ face.push(nums[at+off]); at+=stride; } for(var k2=1;k2<n-1;k2++) idx.push(face[0],face[k2],face[k2+1]); }); }
    });
    if(!idx.length) throw new Error('no DAE triangles found');
    return meshFromPositions(pos, idx);
  }
  function parseX3D(text){
    var pm=/point\s*=\s*"([^"]+)"/i.exec(text) || /point\s+([\d\s.\-+eE]+)/i.exec(text);
    var im=/coordIndex\s*=\s*"([^"]+)"/i.exec(text) || /coordIndex\s+([\d\s\-]+)/i.exec(text);
    if(!pm || !im) throw new Error('no X3D/VRML face set found');
    var pos=pm[1].trim().split(/[\s,]+/).map(Number).filter(function(n){return isFinite(n);});
    var raw=im[1].trim().split(/[\s,]+/).map(Number); var idx=[]; var face=[];
    raw.forEach(function(v){ if(v===-1){ for(var k=1;k<face.length-1;k++) idx.push(face[0],face[k],face[k+1]); face=[]; } else if(isFinite(v)) face.push(v); });
    if(face.length>2){ for(var k2=1;k2<face.length-1;k2++) idx.push(face[0],face[k2],face[k2+1]); }
    if(!pos.length || !idx.length) throw new Error('no X3D/VRML geometry found');
    return meshFromPositions(pos, idx);
  }

  // --- One door for every model file ---
  function importModelBuffer(buf, fileName, b64, mtlText){
    var ext = modelExt(fileName);
    try {
      if (ext === 'glb') return importGLBBuffer(buf, fileName, b64);
      if (ext === 'gltf') return importGLTFText(buf, fileName, b64);
      if (ext === 'obj'){
        var inner = parseOBJ(new TextDecoder().decode(buf), mtlText ? parseMTL(mtlText) : null);
        if (!inner.children.length){ showErr('No geometry in "' + fileName + '".'); return Promise.resolve(null); }
        return Promise.resolve(finishModelWrap(inner, fileName, 'obj', b64));
      }
      if (ext === 'stl') return Promise.resolve(finishModelWrap(parseSTL(buf), fileName, 'stl', b64));
      if (ext === 'ply') return Promise.resolve(finishModelWrap(parsePLY(buf), fileName, 'ply', b64));
      if (ext === 'off') return Promise.resolve(finishModelWrap(parseOFF(new TextDecoder().decode(buf)), fileName, 'off', b64));
      if (ext === 'xyz' || ext === 'pts') return Promise.resolve(finishModelWrap(parsePoints(new TextDecoder().decode(buf)), fileName, ext, b64));
      if (ext === 'pcd') return Promise.resolve(finishModelWrap(parsePCD(new TextDecoder().decode(buf)), fileName, 'pcd', b64));
      if (ext === 'dae') return Promise.resolve(finishModelWrap(parseDAE(new TextDecoder().decode(buf)), fileName, 'dae', b64));
      if (ext === 'amf') return Promise.resolve(finishModelWrap(parseAMF(new TextDecoder().decode(buf)), fileName, 'amf', b64));
      if (ext === 'x3d' || ext === 'wrl') return Promise.resolve(finishModelWrap(parseX3D(new TextDecoder().decode(buf)), fileName, ext, b64));
    } catch(e){
      showErr('Could not read "' + fileName + '": ' + e.message);
      return Promise.resolve(null);
    }
    showErr('"' + fileName + '" is not a model format Mesh Maker reads — use .glb, .gltf, .obj, .stl, .ply, .off, .xyz, .pts, .pcd, .dae, .amf, .x3d, or .wrl.');
    return Promise.resolve(null);
  }
  function importModelFiles(fileList){
    var files = Array.prototype.slice.call(fileList || []);
    if (!files.length) return Promise.resolve(0);
    var mtlFile = null;
    files.forEach(function(f){ if (/\.mtl$/i.test(f.name)) mtlFile = f; });
    var mtlReady = mtlFile ? mtlFile.text().catch(function(){ return null; }) : Promise.resolve(null);
    return mtlReady.then(function(mtlText){
      var placed = 0;
      var placedGroups = [];
      var chain = Promise.resolve();
      files.forEach(function(f){
        if (/\.mtl$/i.test(f.name)) return;
        chain = chain.then(function(){
          return f.arrayBuffer().then(function(buf){
            return importModelBuffer(buf, f.name, bufToB64(buf), mtlText);
          }).then(function(g){ if (g){ placeImported(g); placedGroups.push(g); placed++; } })
          .catch(function(){ showErr('Could not read "' + f.name + '".'); });
        });
      });
      return chain.then(function(){
        if (placed){
          // A multi-import lands as one selection, so every new part is
          // visibly counted and movable together right away.
          if (placedGroups.length > 1) setSelection(placedGroups.slice(), placedGroups[placedGroups.length - 1]);
          ioStatus('Imported ' + placed + (placed === 1 ? ' model' : ' models') + ' — each is its own movable part now.');
        }
        return placed;
      });
    });
  }
  function placeImported(group){
    if (!group) return;
    group.position.copy(spawnSpot());
    register(group);
    pushHistory(addCommand(group));
    select(group);
    refreshChrome();
  }
  var mannInput = document.getElementById('file-mannequin');
  document.getElementById('btn-import-mannequin').addEventListener('click', function(){ mannInput.click(); });
  mannInput.addEventListener('change', function(){
    var files = Array.prototype.slice.call(mannInput.files || []);
    mannInput.value = '';
    importModelFiles(files);
  });

  // ---------- Plugin · Flag Canvas Tool ----------
  // The Flag Canvas Tool stays its own app; this is its connection point
  // inside Mesh Maker. Its export (.json), a .glb, or the flag image itself
  // all land here as a shaped, waving flag-canvas part.
  function flagGeometryFor(spec){
    var w = spec.width || 2.3, h = spec.height || 1.5;
    if (spec.points && spec.points.length >= 3){
      var xs = spec.points.map(function(p){ return p[0]; }), ys = spec.points.map(function(p){ return p[1]; });
      var minX = Math.min.apply(null, xs), maxX = Math.max.apply(null, xs);
      var minY = Math.min.apply(null, ys), maxY = Math.max.apply(null, ys);
      var pw = (maxX - minX) || 1, ph = (maxY - minY) || 1;
      var shape = new THREE.Shape();
      spec.points.forEach(function(p, i){
        var x = ((p[0] - minX) / pw - 0.5) * w;
        var y = ((p[1] - minY) / ph - 0.5) * h;
        if (i === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
      });
      shape.closePath();
      return new THREE.ShapeGeometry(shape, 4);
    }
    var s = (spec.shape || 'rectangle').toLowerCase();
    if (s === 'triangle' || s === 'pennant')
      return flagGeometryFor({ points:[[-1,1],[1,0],[-1,-1]], width:w, height:h });
    if (s === 'swallowtail')
      return flagGeometryFor({ points:[[-1,1],[1,1],[0.45,0],[1,-1],[-1,-1]], width:w, height:h });
    if (s === 'circle' || s === 'round' || s === 'disc')
      return new THREE.CircleGeometry(w / 2, 44);
    return new THREE.PlaneGeometry(w, h, 24, 16);
  }
  function remapFlagUVs(geo){
    geo.computeBoundingBox();
    var bb = geo.boundingBox, pos = geo.attributes.position, uv = geo.attributes.uv;
    if (!uv) return;
    var sx = (bb.max.x - bb.min.x) || 1, sy = (bb.max.y - bb.min.y) || 1;
    for (var i = 0; i < pos.count; i++){
      uv.setXY(i, (pos.getX(i) - bb.min.x) / sx, (pos.getY(i) - bb.min.y) / sy);
    }
    uv.needsUpdate = true;
  }
  function applyFlagTexture(mesh, dataUrl){
    var img = new Image();
    img.onload = function(){
      var tex = new THREE.CanvasTexture(img);
      tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
      mesh.material.map = tex;
      mesh.material.color.set(0xffffff);
      mesh.material.needsUpdate = true;
    };
    img.src = dataUrl;
  }
  function buildFlagCanvas(spec){
    var w = spec.width || 2.3, h = spec.height || 1.5;
    var geo = flagGeometryFor(spec);
    remapFlagUVs(geo);
    var mat = new THREE.MeshStandardMaterial({
      color: spec.image ? 0xffffff : (spec.color || '#f5f2ea'),
      roughness:0.65, metalness:0, side:THREE.DoubleSide
    });
    var mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.userData = { id:0, kind:'flagcanvas', name: spec.name || 'Flag canvas',
      colorHex: spec.color || '#f5f2ea',
      flagSpec:{ shape: spec.shape || 'rectangle', points: spec.points || null,
        width:w, height:h, image: spec.image || null, color: spec.color || null },
      baseRot:[0,0,0] };
    mesh.userData.flag = { base: geo.attributes.position.array.slice(), phase: Math.random() * Math.PI * 2, width: w };
    if (spec.image) applyFlagTexture(mesh, spec.image);
    return mesh;
  }
  function addFlagCanvas(spec){
    var mesh = buildFlagCanvas(spec);
    mesh.userData.id = idSeq++;
    mesh.position.copy(spawnSpot());
    register(mesh);
    pushHistory(addCommand(mesh));
    select(mesh);
    refreshChrome();
    return mesh;
  }
  function flagSpecFromExport(d, fallbackName){
    function num(v){ var n = parseFloat(v); return isNaN(n) ? null : n; }
    var w = num(d.width), h = num(d.height);
    if (w && h && (w > 20 || h > 20)){ var sc = 2.3 / w; w = 2.3; h = h * sc; }
    if (!w) w = 2.3;
    if (!h) h = Math.round(w * 0.65 * 100) / 100;
    return {
      shape: String(d.shape || d.shapeName || 'rectangle').toLowerCase(),
      points: d.points || d.outline || null,
      width: w, height: h,
      image: d.image || d.imageDataUrl || d.dataUrl || d.texture || null,
      color: d.color || d.tint || null,
      name: d.name || fallbackName
    };
  }
  var flagInput = document.getElementById('file-flag');
  document.getElementById('btn-import-flag').addEventListener('click', function(){ flagInput.click(); });
  flagInput.addEventListener('change', function(){
    var files = Array.prototype.slice.call(flagInput.files || []);
    flagInput.value = '';
    files.forEach(function(f){
      var base = f.name.replace(/\.[^.]+$/, '');
      if (isModelFile(f.name) || /\.mtl$/i.test(f.name)){
        importModelFiles([f]);
      } else if (/\.json$/i.test(f.name) || f.type === 'application/json'){
        f.text().then(function(txt){
          try { addFlagCanvas(flagSpecFromExport(JSON.parse(txt), base)); }
          catch(e){ showErr('That .json is not a Flag Canvas export.'); }
        });
      } else if (f.type.indexOf('image/') === 0){
        fileToDataURL(f).then(function(dataUrl){
          var img = new Image();
          img.onload = function(){
            var aspect = img.width / Math.max(1, img.height);
            var hh = Math.max(0.6, Math.min(3.2, 2.3 / aspect));
            addFlagCanvas({ shape:'rectangle', width:2.3, height:hh, image:dataUrl, name:base });
          };
          img.src = dataUrl;
        });
      } else {
        showErr('Bring in a Flag Canvas .json export, a model file (.glb, .gltf, .obj, .stl, .ply), or an image file.');
      }
    });
  });

  // ---------- Tattoo + Tattesh (two-way street) ----------
  // One-off tattoos still work (Add tattoo), and Tattesh now talks both
  // ways with the Maker:
  //  IN  — a Tattesh .json full-body set places every tattoo on the part
  //        it was made for (matched by name, kind, or body region), and a
  //        Tattesh wrap image covers a whole mannequin/part as its skin.
  //  OUT — a part, its tattoos, or the whole scene export as a .json that
  //        Tattesh imports back (part descriptor + bounds + tattoo images
  //        and placements, plus the original .glb bytes for imported
  //        mannequins, via the normal scene serializer).
  function attachTattoo(part, data){
    var mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshStandardMaterial({ transparent:true, roughness:0.6, metalness:0,
        side:THREE.DoubleSide,
        polygonOffset:true, polygonOffsetFactor:-2 })
    );
    mesh.userData.isTattoo = true;
    mesh.name = data.name || 'Tattoo';
    var img = new Image();
    img.onload = function(){
      var tex = new THREE.CanvasTexture(img);
      tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
      mesh.material.map = tex;
      mesh.material.needsUpdate = true;
    };
    img.src = data.image;
    mesh.position.fromArray(data.position);
    mesh.quaternion.fromArray(data.quaternion);
    mesh.scale.fromArray(data.scale);
    part.add(mesh);
    return mesh;
  }
  function tatteshStatus(msg){
    ['tattesh-status', 'sel-tattesh-status'].forEach(function(id){
      var elx = document.getElementById(id);
      if (elx) elx.textContent = msg || '';
    });
  }
  // Placement for a tattoo on a part, by body region (front by default).
  // Returns attachTattoo() data in the part's local space.
  function tattooDataFor(part, imageDataUrl, img, region, name){
    part.updateWorldMatrix(true, true);
    var box = new THREE.Box3().setFromObject(part);
    var size = box.getSize(new THREE.Vector3());
    var center = box.getCenter(new THREE.Vector3());
    var r = String(region || 'front').toLowerCase().replace(/[\s_]+/g, '-');
    var frac = 0.45, yOff = 0, xOff = 0, face = 'front';
    if (r === 'full-body' || r === 'chest' || r === 'torso' || r === 'front'){ frac = r === 'full-body' ? 0.62 : 0.45; yOff = size.y * 0.16; }
    else if (r === 'back'){ face = 'back'; yOff = size.y * 0.16; }
    else if (r === 'stomach' || r === 'abdomen' || r === 'belly'){ frac = 0.34; yOff = -size.y * 0.08; }
    else if (r === 'head' || r === 'face' || r === 'neck'){ frac = 0.20; yOff = size.y * 0.40; }
    else if (r.indexOf('arm') >= 0 || r.indexOf('shoulder') >= 0){
      frac = 0.20; yOff = size.y * 0.14;
      xOff = (r.indexOf('left') >= 0 ? -1 : 1) * size.x * 0.30;
      face = r.indexOf('left') >= 0 ? 'left' : 'right';
    }
    else if (r.indexOf('leg') >= 0 || r.indexOf('thigh') >= 0 || r.indexOf('calf') >= 0){
      frac = 0.22; yOff = -size.y * 0.30;
      xOff = (r.indexOf('left') >= 0 ? -1 : 1) * size.x * 0.14;
    }
    var aspect = (img ? img.width / Math.max(1, img.height) : 1);
    var worldW = Math.max(0.14, size.x * frac);
    var worldH = worldW / aspect;
    var maxH = size.y * (r === 'full-body' ? 0.92 : 0.7);
    if (worldH > maxH){ worldH = Math.max(0.10, maxH); worldW = worldH * aspect; }
    var pos = center.clone(); pos.y += yOff; pos.x += xOff;
    var desired = new THREE.Quaternion();
    if (face === 'back'){ pos.z = box.min.z - 0.012; desired.setFromEuler(new THREE.Euler(0, Math.PI, 0)); }
    else if (face === 'left'){ pos.x = box.min.x - 0.012; pos.z = center.z; desired.setFromEuler(new THREE.Euler(0, -Math.PI / 2, 0)); }
    else if (face === 'right'){ pos.x = box.max.x + 0.012; pos.z = center.z; desired.setFromEuler(new THREE.Euler(0, Math.PI / 2, 0)); }
    else pos.z = box.max.z + 0.012;
    var ws = part.getWorldScale(new THREE.Vector3());
    var wq = part.getWorldQuaternion(new THREE.Quaternion());
    return { image:imageDataUrl, name:name || null, region:r,
      position: part.worldToLocal(pos.clone()).toArray(),
      quaternion: wq.invert().multiply(desired).toArray(),
      scale: [worldW / (ws.x || 1), worldH / (ws.y || 1), 1] };
  }
  function placeTattoo(part, imageDataUrl, img, region, name, placed){
    if (isLocked(part)){ tatteshStatus('"' + part.userData.name + '" is locked — its tattoos stay as they are. Unlock it to add more.'); return null; }
    var data = tattooDataFor(part, imageDataUrl, img, region, name);
    if (placed){ data.position = placed.position; data.quaternion = placed.quaternion; data.scale = placed.scale; if (placed.region) data.region = placed.region; if (placed.name) data.name = placed.name; }
    if (!part.userData.tattoos) part.userData.tattoos = [];
    part.userData.tattoos.push(data);
    attachTattoo(part, data);
    // A fresh tattoo can switch tattoo focus on for the selection.
    reevaluateTattooFocus(true);
    return data;
  }
  function loadImageEl(src){
    return new Promise(function(res){
      var img = new Image();
      img.onload = function(){ res(img); };
      img.onerror = function(){ res(null); };
      img.src = src;
    });
  }
  // --- Full-body wrap: the image becomes the part's skin ---
  function applyFullBodyWrap(part, imageDataUrl, name){
    part.userData.fullBodyTattoo = { image:imageDataUrl, name:name || 'Full-body tattoo' };
    reevaluateTattooFocus(true);
    loadImageEl(imageDataUrl).then(function(img){
      if (!img || items.indexOf(part) < 0) return;
      var tex = new THREE.CanvasTexture(img);
      tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
      part.traverse(function(n){
        if (!n.isMesh || n.userData.isTattoo) return;
        if (!n.userData._wrapBackup) n.userData._wrapBackup = n.material;
        var m = n.userData._wrapBackup && n.userData._wrapBackup.clone ? n.userData._wrapBackup.clone() : n.material;
        m.map = tex; if (m.color) m.color.set(0xffffff);
        m.needsUpdate = true;
        n.material = m;
      });
      refreshHelpers();
      refreshChrome();
    });
  }
  function removeFullBodyWrap(part){
    if (!part) return;
    delete part.userData.fullBodyTattoo;
    part.traverse(function(n){
      if (n.isMesh && n.userData._wrapBackup){ n.material = n.userData._wrapBackup; delete n.userData._wrapBackup; }
    });
    refreshHelpers();
    refreshChrome();
    reevaluateTattooFocus(true);
  }
  // --- Finding the part a Tattesh tattoo was made for ---
  function findTatteshTarget(entry, preferred){
    var want = String((entry && (entry.partName || entry.target || entry.part || entry.targetName)) || '').toLowerCase();
    var region = String((entry && (entry.region || entry.bodyPart || entry.area)) || '').toLowerCase();
    if (want){
      for (var i = 0; i < items.length; i++){
        if (items[i].userData.name && items[i].userData.name.toLowerCase() === want) return items[i];
      }
      for (var j = 0; j < items.length; j++){
        if (items[j].userData.name && items[j].userData.name.toLowerCase().indexOf(want) >= 0) return items[j];
      }
    }
    if (entry && typeof entry.partIndex === 'number' && items[entry.partIndex]) return items[entry.partIndex];
    if (preferred && items.indexOf(preferred) >= 0) return preferred;
    if (selected) return selected;
    var full = region === 'full-body' || (entry && (entry.fullBody || entry.wrap));
    for (var k = 0; k < items.length; k++){
      if (items[k].userData.kind === 'mannequin' || items[k].userData.kind === 'imported') return items[k];
    }
    return full ? (items[0] || null) : (items[0] || null);
  }
  // --- IN: import a Tattesh export (object already parsed) ---
  function importTatteshData(data, fallbackName, preferred){
    if (!data || typeof data !== 'object'){ showErr('That is not a Tattesh export.'); return Promise.resolve(0); }
    var jobs = [];
    var touched = [];
    function note(part){ if (part && touched.indexOf(part) < 0) touched.push(part); }
    // A Tattesh file that carries a Maker part back in (part + its tattoos):
    if (data.part && data.part.kind && !Array.isArray(data.items)){
      var existing = findTatteshTarget({ partName:data.part.name }, preferred);
      var hasExisting = existing && existing.userData.name === data.part.name;
      if (!hasExisting){
        jobs.push(Promise.resolve().then(function(){ return buildFromData(data.part); }).then(function(obj){
          if (obj){ register(obj); note(obj); }
        }));
        // buildFromData/finishLoaded already re-attaches data.part tattoos;
        // the wrap and any loose tattoos below apply once the part exists.
        return Promise.all(jobs).then(function(){
          var part = touched[0];
          if (part){
            if (data.fullBodyTattoo && data.fullBodyTattoo.image) applyFullBodyWrap(part, data.fullBodyTattoo.image, data.fullBodyTattoo.name);
            else if (data.part.fullBodyTattoo && data.part.fullBodyTattoo.image) applyFullBodyWrap(part, data.part.fullBodyTattoo.image, data.part.fullBodyTattoo.name);
            setSelection([part], part);
          }
          refreshChrome();
          tatteshStatus(part ? 'Imported "' + part.userData.name + '" back from Tattesh, tattoos on.' : '');
          return part ? 1 : 0;
        });
      }
      preferred = existing;
    }
    // A whole Maker scene Tattesh held onto: apply per-item tattoos by name.
    var perItem = Array.isArray(data.items) ? data.items : null;
    if (perItem){
      perItem.forEach(function(d){
        var part = findTatteshTarget({ partName:d.name }, null);
        if (!part) return;
        note(part);
        if (d.fullBodyTattoo && d.fullBodyTattoo.image) applyFullBodyWrap(part, d.fullBodyTattoo.image, d.fullBodyTattoo.name);
        (d.tattoos || []).forEach(function(t){
          if (!t.image) return;
          jobs.push(loadImageEl(t.image).then(function(img){ placeTattoo(part, t.image, img, t.region, t.name, t); }));
        });
      });
    }
    // The tattoo set itself: full-body sets list every tattoo + its part/region.
    var list = data.tattoos || data.layers || data.placements || [];
    list.forEach(function(t){
      var image = t && (t.image || t.imageDataUrl || t.dataUrl || t.texture);
      if (!image) return;
      var part = findTatteshTarget(t, preferred);
      if (!part) return;
      note(part);
      if (t.fullBody || t.wrap || String(t.region || '').toLowerCase() === 'full-body'){
        applyFullBodyWrap(part, image, t.name || data.name);
        return;
      }
      var placed = (t.position && t.quaternion && t.scale) ? t : null;
      jobs.push(loadImageEl(image).then(function(img){ placeTattoo(part, image, img, t.region || t.bodyPart || t.area, t.name, placed); }));
    });
    // A single wrap / full-body image at the top level.
    var topImage = data.image || data.imageDataUrl || data.dataUrl || data.texture ||
      (data.fullBody && data.fullBody.image) || (data.wrap && data.wrap.image) ||
      (data.fullBodyTattoo && data.fullBodyTattoo.image);
    if (topImage && !list.length && !perItem){
      var target = findTatteshTarget(data, preferred);
      if (target){ note(target); applyFullBodyWrap(target, topImage, data.name || fallbackName); }
    }
    return Promise.all(jobs).then(function(){
      if (!touched.length){ showErr('No part in the scene matched that Tattesh file. Add or select the mannequin/part first, then import again.'); return 0; }
      setSelection([touched[touched.length - 1]], touched[touched.length - 1]);
      refreshHelpers();
      refreshChrome();
      tatteshStatus('Imported from Tattesh onto ' + touched.map(function(p){ return p.userData.name; }).join(', ') + ' — full-body set on, saved with the parts.');
      return touched.length;
    });
  }
  // --- OUT: exports Tattesh imports back ---
  function partBounds(part){
    part.updateWorldMatrix(true, true);
    var box = new THREE.Box3().setFromObject(part);
    var size = box.getSize(new THREE.Vector3());
    return { size:[size.x, size.y, size.z] };
  }
  function exportPartForTattesh(part){
    if (!part) return;
    var payload = { app:'Tattesh', type:'maker-part', from:'Mesh Maker 1.0', version:1,
      exportedAt:new Date().toISOString(),
      part: serializeItem(part), bounds: partBounds(part),
      tattoos: part.userData.tattoos || [],
      fullBodyTattoo: part.userData.fullBodyTattoo || null };
    downloadBlob(new Blob([JSON.stringify(payload, null, 1)], { type:'application/json' }),
      safeFileName(part.userData.name).replace(/\.glb$/i, '') + '-for-tattesh.json');
    tatteshStatus('Sent "' + part.userData.name + '" to Tattesh — it imports as a part there, tattoos and all.');
  }
  function exportTattoosForTattesh(list, filename){
    var tattoos = [], wraps = [];
    list.forEach(function(part){
      (part.userData.tattoos || []).forEach(function(t){
        tattoos.push(Object.assign({}, t, { partName:part.userData.name, partKind:part.userData.kind }));
      });
      if (part.userData.fullBodyTattoo){
        wraps.push({ partName:part.userData.name, partKind:part.userData.kind, region:'full-body',
          name:part.userData.fullBodyTattoo.name, image:part.userData.fullBodyTattoo.image });
      }
    });
    var payload = { app:'Tattesh', type: wraps.length || tattoos.length > 1 ? 'full-body-tattoo-set' : 'tattoo-set',
      from:'Mesh Maker 1.0', version:1, exportedAt:new Date().toISOString(),
      tattoos: tattoos.concat(wraps),
      items: list.map(serializeItem) };
    downloadBlob(new Blob([JSON.stringify(payload, null, 1)], { type:'application/json' }), filename);
    tatteshStatus('Sent ' + payload.tattoos.length + (payload.tattoos.length === 1 ? ' tattoo' : ' tattoos') + ' to Tattesh in "' + filename + '".');
    return payload;
  }
  // --- Wiring: one-off tattoo (unchanged behaviour) ---
  var tattooTarget = null;
  var tattooInput = document.getElementById('file-tattoo');
  document.getElementById('sel-tattoo-import-direct').addEventListener('click', function(){
    if (!selected){ showErr('Select a part first, then import its tat.'); return; }
    if (isLocked(selected)){ lockHint(); return; }
    tattooTarget = selected;
    tattooInput.click();
  });
  document.getElementById('sel-tattoo-add').addEventListener('click', function(){
    if (!selected){ showErr('Select a part first, then add its tattoo.'); return; }
    if (isLocked(selected)){ lockHint(); return; }
    tattooTarget = selected;
    tattooInput.click();
  });
  tattooInput.addEventListener('change', function(){
    var f = tattooInput.files && tattooInput.files[0];
    tattooInput.value = '';
    var part = tattooTarget; tattooTarget = null;
    if (!f || !part || items.indexOf(part) < 0) return;
    fileToDataURL(f).then(function(dataUrl){
      loadImageEl(dataUrl).then(function(img){
        if (!img) return;
        placeTattoo(part, dataUrl, img, 'front', null, null);
        refreshHelpers();
        refreshChrome();
      });
    });
  });
  document.getElementById('sel-tattoo-remove').addEventListener('click', function(){
    if (selected && isLocked(selected)){ lockHint(); return; }
    if (!selected || !selected.userData.tattoos || !selected.userData.tattoos.length) return;
    selected.userData.tattoos.pop();
    for (var i = selected.children.length - 1; i >= 0; i--){
      if (selected.children[i].userData.isTattoo){ selected.remove(selected.children[i]); break; }
    }
    refreshHelpers();
    refreshChrome();
    // Removing the last tattoo can end the part's tattoo involvement.
    reevaluateTattooFocus(true);
  });
  // --- Wiring: Tattesh import (set .json, or a wrap image) ---
  var tatteshTarget = null, tatteshMode = 'auto';
  var tatteshInput = document.getElementById('file-tattesh');
  function openTatteshImport(part, mode){
    tatteshTarget = part || null;
    tatteshMode = mode || 'auto';
    tatteshInput.click();
  }
  document.querySelectorAll('.btn-import-tattesh').forEach(function(b){
    b.addEventListener('click', function(){ openTatteshImport(selected, 'auto'); });
  });
  document.getElementById('sel-tattesh-import').addEventListener('click', function(){
    if (!selected){ showErr('Select the mannequin or part first, then import its Tattesh tattoos.'); return; }
    openTatteshImport(selected, 'auto');
  });
  document.getElementById('sel-tattesh-wrap').addEventListener('click', function(){
    if (!selected){ showErr('Select the mannequin or part first, then wrap its full-body tattoo.'); return; }
    openTatteshImport(selected, 'wrap');
  });
  document.getElementById('sel-tattesh-unwrap').addEventListener('click', function(){
    if (selected && isLocked(selected)){ lockHint(); return; }
    if (!selected || !selected.userData.fullBodyTattoo){ tatteshStatus('No full-body wrap on this part.'); return; }
    removeFullBodyWrap(selected);
    tatteshStatus('Full-body wrap removed from "' + selected.userData.name + '". Its placed tattoos stay.');
  });
  tatteshInput.addEventListener('change', function(){
    var f = tatteshInput.files && tatteshInput.files[0];
    tatteshInput.value = '';
    var preferred = tatteshTarget, mode = tatteshMode;
    tatteshTarget = null; tatteshMode = 'auto';
    if (!f) return;
    var base = f.name.replace(/\.[^.]+$/, '');
    if (/\.json$/i.test(f.name) || f.type === 'application/json'){
      f.text().then(function(txt){
        try { importTatteshData(JSON.parse(txt), base, preferred); }
        catch(e){ showErr('That .json is not a Tattesh export.'); }
      });
    } else if (f.type.indexOf('image/') === 0){
      fileToDataURL(f).then(function(dataUrl){
        var target = preferred || selected ||
          items.filter(function(i){ return i.userData.kind === 'mannequin' || i.userData.kind === 'imported'; })[0] || items[0];
        if (!target){ showErr('Add or select a mannequin/part first, then wrap its full-body tattoo.'); return; }
        if (mode === 'wrap'){
          applyFullBodyWrap(target, dataUrl, base);
          setSelection([target], target);
          tatteshStatus('Full-body tattoo wrapped onto "' + target.userData.name + '" — saved and exported with it.');
        } else {
          loadImageEl(dataUrl).then(function(img){
            if (!img) return;
            placeTattoo(target, dataUrl, img, 'front', base, null);
            setSelection([target], target);
            refreshChrome();
            tatteshStatus('Tattoo from Tattesh placed on "' + target.userData.name + '". For a whole-body cover, use Wrap full-body tattoo in Selected.');
          });
        }
      });
    } else {
      showErr('Bring in a Tattesh .json set, or a tattoo image.');
    }
  });
  // --- Wiring: Tattesh export ---
  document.getElementById('sel-export-part-tattesh').addEventListener('click', function(){
    if (!selected){ showErr('Select a part first, then export it for Tattesh.'); return; }
    exportPartForTattesh(selected);
  });
  document.getElementById('sel-save-part').addEventListener('click', function(){
    if (!selected){ showErr('Select a part first, then save it.'); return; }
    var payload = { app:'Build-A-Beast', type:'part', version:1, exportedAt:new Date().toISOString(), items:[serializeItem(selected)] };
    downloadBlob(new Blob([JSON.stringify(payload, null, 1)], { type:'application/json' }), safeFileName(selected.userData.name) + '-part.json');
  });
  document.getElementById('sel-export-tattoos-tattesh').addEventListener('click', function(){
    if (!selected){ showErr('Select a part first, then export its tattoos.'); return; }
    if (!(selected.userData.tattoos && selected.userData.tattoos.length) && !selected.userData.fullBodyTattoo){
      showErr('This part has no tattoos to send to Tattesh yet.'); return;
    }
    exportTattoosForTattesh([selected], safeFileName(selected.userData.name).replace(/\.glb$/i, '') + '-tattoos-for-tattesh.json');
  });
  document.querySelectorAll('.btn-export-tattesh-scene').forEach(function(b){
    b.addEventListener('click', function(){
      if (!items.length){ showErr('Nothing to send to Tattesh yet.'); return; }
      exportTattoosForTattesh(items.slice(), 'mesh-maker-for-tattesh.json');
    });
  });

  // ---------- Tattesh Studio (the Tattesh bench, built in) ----------
  // Tattesh's own functions, working inside Mesh Maker on tattoo art:
  // pieces on a checkerboard stage — Move / Draw / Erase / Cut
  // (the finger route: a closed loop cuts a piece out, an open line
  // splits along the exact path drawn, on finger lift — or a dragged
  // shape: rectangle, circle, triangle, diamond, star), corner-colour background
  // removal with a feather, lettering, ink looks (full colour, black
  // ink, stencil outline, inverted), duplicate / flip / centre / put
  // back / reset, a tray to park pieces in, and studio undo / redo.
  // Send-out lands the art in the scene: place on a part (cut pieces
  // keep their offsets, so a cut-up image goes back together on the
  // part), wrap a part in it, add it as a flag part, or download PNG.
  // The trays also get two direct actions: Remove background on the
  // selected part's tattoo / wrap, and Dip — wrap a part in the flag
  // canvas's image, hydrographic style.
  function removeBgDataURL(dataUrl, tol){
    return loadImageEl(dataUrl).then(function(img){
      if (!img) return null;
      var iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
      if (!iw || !ih) return null;
      var c = document.createElement('canvas'); c.width = iw; c.height = ih;
      var g = c.getContext('2d'); g.drawImage(img, 0, 0);
      var data;
      try { data = g.getImageData(0, 0, iw, ih); } catch(e){ return null; }
      var d = data.data, corners = [[0, 0], [iw - 1, 0], [0, ih - 1], [iw - 1, ih - 1]], br = 0, bg = 0, bb = 0, ba = 0;
      corners.forEach(function(p){ var i = (p[1] * iw + p[0]) * 4; br += d[i]; bg += d[i + 1]; bb += d[i + 2]; ba += d[i + 3]; });
      br /= 4; bg /= 4; bb /= 4; ba /= 4;
      if (ba < 12) return { url:dataUrl, removed:0, already:true };
      var feather = tol * 1.7, removed = 0;
      for (var i = 0; i < d.length; i += 4){
        if (d[i + 3] === 0) continue;
        var dist = Math.sqrt(Math.pow(d[i] - br, 2) + Math.pow(d[i + 1] - bg, 2) + Math.pow(d[i + 2] - bb, 2));
        if (dist <= tol){ d[i + 3] = 0; removed++; }
        else if (dist < feather) d[i + 3] = Math.round(d[i + 3] * (dist - tol) / (feather - tol));
      }
      g.putImageData(data, 0, 0);
      return { url:c.toDataURL('image/png'), removed:removed, already:false };
    });
  }
  function bgRemoveOnPart(part){
    if (!part){ tatteshStatus('Select a part first, then Remove background works on its tattoo or wrap.'); return; }
    if (isLocked(part)){ lockHint(); return; }
    var tolEl = document.getElementById('tattesh-bg-tol');
    var tol = tolEl ? (+tolEl.value || 70) : 70;
    if (part.userData.fullBodyTattoo && part.userData.fullBodyTattoo.image){
      var wrapName = part.userData.fullBodyTattoo.name;
      removeBgDataURL(part.userData.fullBodyTattoo.image, tol).then(function(r){
        if (!r){ tatteshStatus('That wrap image could not be read for background removal.'); return; }
        if (r.already){ tatteshStatus('The wrap on "' + part.userData.name + '" already has a transparent background — nothing to remove.'); return; }
        applyFullBodyWrap(part, r.url, wrapName);
        refreshChrome(); scheduleAutosave();
        tatteshStatus('Background removed from the wrap on "' + part.userData.name + '" — cleared ' + r.removed.toLocaleString() + ' pixels. If it ate into the art, raise the part again with a lower BG cut.');
      });
      return;
    }
    if (part.userData.tattoos && part.userData.tattoos.length){
      var t = part.userData.tattoos[part.userData.tattoos.length - 1];
      removeBgDataURL(t.image, tol).then(function(r){
        if (!r){ tatteshStatus('That tattoo image could not be read for background removal.'); return; }
        if (r.already){ tatteshStatus('That tattoo already has a transparent background — nothing to remove.'); return; }
        var nt = Object.assign({}, t, { image:r.url });
        part.userData.tattoos[part.userData.tattoos.length - 1] = nt;
        for (var i = part.children.length - 1; i >= 0; i--){
          if (part.children[i].userData.isTattoo){ part.remove(part.children[i]); break; }
        }
        attachTattoo(part, nt);
        refreshHelpers(); refreshChrome(); scheduleAutosave();
        tatteshStatus('Background removed from the tattoo on "' + part.userData.name + '" — cleared ' + r.removed.toLocaleString() + ' pixels. If it ate into the art, remove the tattoo and place a fresh copy with a lower BG cut.');
      });
      return;
    }
    tatteshStatus('"' + part.userData.name + '" has no tattoo or wrap image to clean yet — add one first (the Tattesh Studio can).');
  }
  function dipPartInFlag(){
    var source = null;
    if (selected && selected.userData.kind === 'flagcanvas' && selected.userData.flagSpec && selected.userData.flagSpec.image) source = selected;
    if (!source) source = items.filter(function(i){ return i.userData.kind === 'flagcanvas' && i.userData.flagSpec && i.userData.flagSpec.image; })[0] || null;
    if (!source){ tatteshStatus('Dip needs a flag canvas with an image in the scene first — bring one in from the Flag sphere or the Studio.'); return; }
    var target = (selected && selected !== source && !isLocked(selected)) ? selected : null;
    if (!target) target = items.filter(function(i){ return i !== source && !isLocked(i) && (i.userData.kind === 'mannequin' || i.userData.kind === 'imported'); })[0]
      || items.filter(function(i){ return i !== source && !isLocked(i); })[0] || null;
    if (!target){ tatteshStatus('Dip needs a part to dip — add or unlock one, then try again.'); return; }
    applyFullBodyWrap(target, source.userData.flagSpec.image, source.userData.name + ' dip');
    setSelection([target], target);
    refreshChrome(); scheduleAutosave();
    tatteshStatus('Dipped "' + target.userData.name + '" through "' + source.userData.name + '" — the flag image now wraps it as its skin. Remove the wrap from the Selected sphere when you want it off.');
  }
  var trayBgTol = document.getElementById('tattesh-bg-tol');
  if (trayBgTol) trayBgTol.addEventListener('input', function(){
    var v = document.getElementById('tattesh-bg-tol-val');
    if (v) v.textContent = trayBgTol.value;
  });
  var bgRemoveBtn = document.getElementById('btn-bg-remove');
  if (bgRemoveBtn) bgRemoveBtn.addEventListener('click', function(){ bgRemoveOnPart(selected); });
  var selBgRemoveBtn = document.getElementById('sel-bg-remove');
  if (selBgRemoveBtn) selBgRemoveBtn.addEventListener('click', function(){ bgRemoveOnPart(selected); });
  var dipBtn = document.getElementById('btn-dip');
  if (dipBtn) dipBtn.addEventListener('click', dipPartInFlag);

  // --- Studio state ---
  var tsStudio = document.getElementById('tattesh-studio');
  var tsStage = document.getElementById('ts-stage');
  var tsStageWrap = document.getElementById('ts-stage-wrap');
  var tsPieces = [], tsTrayPieces = [], tsSelId = null, tsTool = 'move', tsIdSeq = 0;
  var tsStageW = 300, tsStageH = 200;
  var tsCutPath = null, tsDrag = null, tsCutShape = 'freehand';
  var tsUndoStack = [], tsRedoStack = [];
  function tsStatus(msg){
    var elx = document.getElementById('ts-status');
    if (elx) elx.textContent = msg || '';
  }
  function tsSel(){
    for (var i = 0; i < tsPieces.length; i++) if (tsPieces[i].id === tsSelId) return tsPieces[i];
    return null;
  }
  function tsUpdateTarget(){
    var elx = document.getElementById('ts-target');
    if (elx) elx.textContent = selected
      ? 'Target part: ' + selected.userData.name + ' — Place / Wrap land on it'
      : 'Target part: none selected — Place / Wrap use the first mannequin or part';
  }
  function tsFit(){
    if (!tsStageWrap) return;
    var r = tsStageWrap.getBoundingClientRect();
    tsStageW = Math.max(120, r.width); tsStageH = Math.max(120, r.height);
    var dpr = window.devicePixelRatio || 1;
    tsStage.width = Math.round(tsStageW * dpr);
    tsStage.height = Math.round(tsStageH * dpr);
  }
  function tsRender(){
    if (!tsStage || tsStudio.hidden) return;
    var g = tsStage.getContext('2d');
    var dpr = window.devicePixelRatio || 1;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, tsStageW, tsStageH);
    tsPieces.forEach(function(p){
      g.save();
      g.globalAlpha = p.opacity;
      g.translate(p.x + p.w / 2, p.y + p.h / 2);
      g.scale(p.flipH ? -1 : 1, p.flipV ? -1 : 1);
      g.drawImage(p.canvas, -p.w / 2, -p.h / 2, p.w, p.h);
      g.restore();
      if (p.id === tsSelId){
        g.strokeStyle = '#f2b33d'; g.lineWidth = 2;
        g.strokeRect(p.x - 3, p.y - 3, p.w + 6, p.h + 6);
      }
    });
    if (tsCutPath && tsCutPath.length > 1){
      g.strokeStyle = '#f2b33d'; g.lineWidth = 2; g.lineJoin = 'round'; g.lineCap = 'round';
      g.beginPath();
      tsCutPath.forEach(function(pt, i){ if (i) g.lineTo(pt[0], pt[1]); else g.moveTo(pt[0], pt[1]); });
      g.stroke();
    }
    var nm = document.getElementById('ts-piece-name');
    var sp = tsSel();
    if (nm) nm.textContent = sp ? sp.name : 'No piece selected — tap a piece on the stage.';
    var opEl = document.getElementById('ts-opacity');
    if (opEl && sp && document.activeElement !== opEl){
      opEl.value = Math.round(sp.opacity * 100);
      var ov = document.getElementById('ts-opacity-val');
      if (ov) ov.textContent = Math.round(sp.opacity * 100) + '%';
    }
    var em = document.getElementById('ts-empty');
    if (em) em.style.display = tsPieces.length ? 'none' : 'flex';
  }
  function tsBuildTray(){
    var box = document.getElementById('ts-tray-list');
    if (!box) return;
    box.innerHTML = '';
    if (!tsTrayPieces.length){
      var s = document.createElement('span');
      s.className = 'counts'; s.style.margin = '0';
      s.textContent = 'Empty — park a piece here to keep it safe while you cut the rest.';
      box.appendChild(s);
      return;
    }
    tsTrayPieces.forEach(function(p){
      var b = document.createElement('button');
      b.className = 'ts-tray-item';
      b.setAttribute('aria-label', 'Bring back ' + p.name);
      var img = document.createElement('img');
      img.alt = ''; img.src = p.canvas.toDataURL('image/png');
      var lab = document.createElement('span'); lab.textContent = p.name;
      b.appendChild(img); b.appendChild(lab);
      b.addEventListener('click', function(){
        tsPushHistory();
        tsTrayPieces = tsTrayPieces.filter(function(x){ return x !== p; });
        p.x = Math.min(Math.max(0, p.homeX), Math.max(0, tsStageW - p.w));
        p.y = Math.min(Math.max(0, p.homeY), Math.max(0, tsStageH - p.h));
        tsPieces.push(p); tsSelId = p.id;
        tsStatus('"' + p.name + '" is back on the stage.');
        tsBuildTray(); tsRender();
      });
      box.appendChild(b);
    });
  }
  // --- Studio history (snapshots of pieces + tray) ---
  function tsSerPiece(p){
    return { name:p.name, data:p.canvas.toDataURL('image/png'), x:p.x, y:p.y, w:p.w, h:p.h,
      flipH:p.flipH, flipV:p.flipV, opacity:p.opacity,
      originFull:p.originFull, offX:p.offX, offY:p.offY, homeX:p.homeX, homeY:p.homeY, srcData:p.srcData };
  }
  function tsSnapshot(){ return JSON.stringify({ pieces:tsPieces.map(tsSerPiece), tray:tsTrayPieces.map(tsSerPiece), sel:tsSelId }); }
  function tsPushHistory(){
    tsUndoStack.push(tsSnapshot());
    if (tsUndoStack.length > 25) tsUndoStack.shift();
    tsRedoStack.length = 0;
    tsSyncUndoBtns();
  }
  function tsRestore(json){
    var data;
    try { data = JSON.parse(json); } catch(e){ return; }
    function revive(s){
      return loadImageEl(s.data).then(function(img){
        if (!img) return null;
        var c = document.createElement('canvas');
        c.width = img.naturalWidth || img.width; c.height = img.naturalHeight || img.height;
        c.getContext('2d').drawImage(img, 0, 0);
        return { id:++tsIdSeq, name:s.name, canvas:c, x:s.x, y:s.y, w:s.w, h:s.h,
          flipH:!!s.flipH, flipV:!!s.flipV, opacity:s.opacity != null ? s.opacity : 1,
          originFull:s.originFull || { w:c.width, h:c.height }, offX:s.offX || 0, offY:s.offY || 0,
          homeX:s.homeX || 0, homeY:s.homeY || 0, srcData:s.srcData || s.data };
      });
    }
    Promise.all((data.pieces || []).map(revive)).then(function(ps){
      return Promise.all((data.tray || []).map(revive)).then(function(ts){
        tsPieces = ps.filter(Boolean);
        tsTrayPieces = ts.filter(Boolean);
        var names = tsPieces.map(function(p){ return p.name; });
        tsSelId = tsPieces.length ? tsPieces[tsPieces.length - 1].id : null;
        tsBuildTray(); tsRender();
      });
    });
  }
  function tsSyncUndoBtns(){
    var u = document.getElementById('ts-undo'), r = document.getElementById('ts-redo');
    if (u) u.disabled = !tsUndoStack.length;
    if (r) r.disabled = !tsRedoStack.length;
  }
  document.getElementById('ts-undo').addEventListener('click', function(){
    if (!tsUndoStack.length) return;
    tsRedoStack.push(tsSnapshot());
    tsRestore(tsUndoStack.pop());
    tsSyncUndoBtns();
  });
  document.getElementById('ts-redo').addEventListener('click', function(){
    if (!tsRedoStack.length) return;
    tsUndoStack.push(tsSnapshot());
    tsRestore(tsRedoStack.pop());
    tsSyncUndoBtns();
  });
  // --- Pieces ---
  function tsImageToCanvasCapped(img){
    var w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
    if (!w || !h) return null;
    var cap = 1200, s = Math.min(1, cap / Math.max(w, h));
    var c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * s)); c.height = Math.max(1, Math.round(h * s));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c;
  }
  function tsMakePiece(canvas, name){
    return { id:++tsIdSeq, name:name || 'Piece', canvas:canvas, x:0, y:0, w:canvas.width, h:canvas.height,
      flipH:false, flipV:false, opacity:1,
      originFull:{ w:canvas.width, h:canvas.height }, offX:0, offY:0, homeX:0, homeY:0,
      srcData:canvas.toDataURL('image/png') };
  }
  function tsAddImagePiece(img, name){
    var c = tsImageToCanvasCapped(img);
    if (!c) return null;
    var p = tsMakePiece(c, name);
    var s = Math.min(1, (tsStageW * 0.8) / c.width, (tsStageH * 0.8) / c.height);
    p.w = Math.max(24, c.width * s); p.h = Math.max(24, c.height * s);
    p.x = (tsStageW - p.w) / 2; p.y = (tsStageH - p.h) / 2;
    p.homeX = p.x; p.homeY = p.y;
    tsPieces.push(p); tsSelId = p.id;
    return p;
  }
  function tsBake(p){
    // Fold flips + opacity into the pixels before an op that works in
    // raw piece space (draw, erase, cut, looks, background).
    if (!p.flipH && !p.flipV && p.opacity >= 1) return;
    var c = document.createElement('canvas');
    c.width = p.canvas.width; c.height = p.canvas.height;
    var g = c.getContext('2d');
    g.globalAlpha = p.opacity;
    g.translate(p.flipH ? c.width : 0, p.flipV ? c.height : 0);
    g.scale(p.flipH ? -1 : 1, p.flipV ? -1 : 1);
    g.drawImage(p.canvas, 0, 0);
    p.canvas = c; p.flipH = false; p.flipV = false; p.opacity = 1;
  }
  function tsExportCanvas(p){
    var c = document.createElement('canvas');
    c.width = p.canvas.width; c.height = p.canvas.height;
    var g = c.getContext('2d');
    g.globalAlpha = p.opacity;
    g.translate(p.flipH ? c.width : 0, p.flipV ? c.height : 0);
    g.scale(p.flipH ? -1 : 1, p.flipV ? -1 : 1);
    g.drawImage(p.canvas, 0, 0);
    return c;
  }
  function tsPartImage(part){
    if (!part) return null;
    if (part.userData.tattoos && part.userData.tattoos.length){
      var t = part.userData.tattoos[part.userData.tattoos.length - 1];
      return { url:t.image, name:t.name || (part.userData.name + ' tattoo') };
    }
    if (part.userData.fullBodyTattoo && part.userData.fullBodyTattoo.image)
      return { url:part.userData.fullBodyTattoo.image, name:part.userData.fullBodyTattoo.name || (part.userData.name + ' wrap') };
    if (part.userData.kind === 'flagcanvas' && part.userData.flagSpec && part.userData.flagSpec.image)
      return { url:part.userData.flagSpec.image, name:part.userData.name };
    return null;
  }
  // --- Tools + stage gestures ---
  function tsSetTool(t){
    tsTool = t;
    document.querySelectorAll('.ts-tool').forEach(function(b){
      b.setAttribute('aria-pressed', b.dataset.tstool === t ? 'true' : 'false');
    });
    tsStage.style.cursor = t === 'move' ? 'grab' : 'crosshair';
    var shapeRow = document.getElementById('ts-cut-shapes');
    if (shapeRow) shapeRow.hidden = t !== 'cut';
  }
  document.querySelectorAll('.ts-tool').forEach(function(b){
    b.addEventListener('click', function(){ tsSetTool(b.dataset.tstool); });
  });
  // --- Cut shapes: the finger route, or a dragged shape outline ---
  function tsSetCutShape(s){
    tsCutShape = s;
    document.querySelectorAll('.ts-cutshape').forEach(function(b){
      b.setAttribute('aria-pressed', b.dataset.shape === s ? 'true' : 'false');
    });
    var names = { rect:'rectangle', ellipse:'circle', triangle:'triangle', diamond:'diamond', star:'star' };
    tsStatus(s === 'freehand'
      ? 'Cut along the route of your finger: loop around a piece to cut it out, or draw right across to split it. The cut lands when your finger lifts.'
      : 'Drag the ' + (names[s] || s) + ' over the art — the cut lands along its outline when your finger lifts.');
  }
  document.querySelectorAll('.ts-cutshape').forEach(function(b){
    b.addEventListener('click', function(){ tsSetCutShape(b.dataset.shape); });
  });
  // Outline points (stage space) for a shape dragged from (x0, y0) to
  // (x1, y1) — the box the finger swept, turned into a closed loop.
  function tsShapePoints(shape, x0, y0, x1, y1){
    var minX = Math.min(x0, x1), maxX = Math.max(x0, x1);
    var minY = Math.min(y0, y1), maxY = Math.max(y0, y1);
    var cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
    var rx = (maxX - minX) / 2, ry = (maxY - minY) / 2, pts = [], i, a;
    if (shape === 'rect'){
      pts = [[minX, minY], [maxX, minY], [maxX, maxY], [minX, maxY]];
    } else if (shape === 'triangle'){
      pts = [[cx, minY], [maxX, maxY], [minX, maxY]];
    } else if (shape === 'diamond'){
      pts = [[cx, minY], [maxX, cy], [cx, maxY], [minX, cy]];
    } else if (shape === 'star'){
      for (i = 0; i < 10; i++){
        a = -Math.PI / 2 + i * Math.PI / 5;
        var rr = i % 2 === 0 ? 1 : 0.45;
        pts.push([cx + Math.cos(a) * rx * rr, cy + Math.sin(a) * ry * rr]);
      }
    } else { // ellipse
      for (i = 0; i < 40; i++){
        a = i / 40 * Math.PI * 2;
        pts.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]);
      }
    }
    pts.push(pts[0].slice());
    return pts;
  }
  function tsPos(e){
    var r = tsStage.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  }
  function tsToPiece(p, pt){
    var k = p.canvas.width / p.w;
    return [(pt[0] - p.x) * k, (pt[1] - p.y) * k];
  }
  function tsHit(pt){
    for (var i = tsPieces.length - 1; i >= 0; i--){
      var p = tsPieces[i];
      if (pt[0] < p.x || pt[0] > p.x + p.w || pt[1] < p.y || pt[1] > p.y + p.h) continue;
      var cp = tsToPiece(p, pt);
      if (p.flipH) cp[0] = p.canvas.width - cp[0];
      if (p.flipV) cp[1] = p.canvas.height - cp[1];
      try {
        var a = p.canvas.getContext('2d').getImageData(Math.max(0, Math.min(p.canvas.width - 1, cp[0] | 0)), Math.max(0, Math.min(p.canvas.height - 1, cp[1] | 0)), 1, 1).data[3];
        if (a > 10) return p;
      } catch(e){ return p; }
    }
    return null;
  }
  function tsPaintSeg(p, from, to){
    var g = p.canvas.getContext('2d');
    var sizeEl = document.getElementById('ts-brush-size');
    var size = (sizeEl ? +sizeEl.value : 10) * (p.canvas.width / p.w);
    g.lineCap = 'round'; g.lineJoin = 'round'; g.lineWidth = size;
    if (tsTool === 'erase'){ g.globalCompositeOperation = 'destination-out'; g.strokeStyle = 'rgba(0,0,0,1)'; }
    else { g.globalCompositeOperation = 'source-over'; g.strokeStyle = document.getElementById('ts-brush-color').value; }
    g.beginPath();
    if (from){ g.moveTo(from[0], from[1]); g.lineTo(to[0], to[1]); }
    else { g.moveTo(to[0], to[1]); g.lineTo(to[0] + 0.01, to[1] + 0.01); }
    g.stroke();
    g.globalCompositeOperation = 'source-over';
  }
  tsStage.addEventListener('pointerdown', function(e){
    var pt = tsPos(e);
    try { tsStage.setPointerCapture(e.pointerId); } catch(err){}
    if (tsTool === 'cut'){
      tsDrag = { cut:true, shape:tsCutShape, sx:pt[0], sy:pt[1] };
      tsCutPath = tsCutShape === 'freehand' ? [pt] : tsShapePoints(tsCutShape, pt[0], pt[1], pt[0], pt[1]);
      tsRender(); return;
    }
    var p = tsHit(pt);
    if (!p){ tsSelId = null; tsDrag = null; tsRender(); return; }
    tsSelId = p.id;
    if (tsTool === 'move'){
      tsDrag = { move:true, p:p, dx:pt[0] - p.x, dy:pt[1] - p.y, moved:false };
      // Bring the touched piece to the front, like Tattesh's stage.
      tsPieces = tsPieces.filter(function(x){ return x !== p; });
      tsPieces.push(p);
    } else {
      tsPushHistory();
      tsBake(p);
      tsDrag = { paint:true, p:p, last:tsToPiece(p, pt) };
      tsPaintSeg(p, null, tsDrag.last);
    }
    tsRender();
  });
  tsStage.addEventListener('pointermove', function(e){
    if (!tsDrag) return;
    var pt = tsPos(e);
    if (tsDrag.cut){
      if (tsDrag.shape && tsDrag.shape !== 'freehand'){
        tsCutPath = tsShapePoints(tsDrag.shape, tsDrag.sx, tsDrag.sy, pt[0], pt[1]);
        tsRender();
        return;
      }
      // Follow the finger's exact route: fold in every coalesced
      // sample the browser batched into this one event, so a fast
      // swipe doesn't come out as a few straight chords.
      var samples = [e];
      if (e.getCoalescedEvents){
        var co = e.getCoalescedEvents();
        if (co && co.length) samples = co;
      }
      var added = false;
      samples.forEach(function(ev){
        var sp = tsPos(ev);
        var last = tsCutPath[tsCutPath.length - 1];
        if (Math.hypot(sp[0] - last[0], sp[1] - last[1]) > 2){ tsCutPath.push(sp); added = true; }
      });
      if (added) tsRender();
      return;
    }
    if (tsDrag.move){
      tsDrag.p.x = pt[0] - tsDrag.dx;
      tsDrag.p.y = pt[1] - tsDrag.dy;
      tsDrag.moved = true;
      tsRender();
      return;
    }
    if (tsDrag.paint){
      var cur = tsToPiece(tsDrag.p, pt);
      tsPaintSeg(tsDrag.p, tsDrag.last, cur);
      tsDrag.last = cur;
      tsRender();
    }
  });
  function tsEndGesture(){
    if (!tsDrag) return;
    if (tsDrag.cut){ tsApplyCut(tsDrag.shape && tsDrag.shape !== 'freehand'); }
    else if (tsDrag.move && tsDrag.moved){ /* position is the state; history snapshot taken on next op */ }
    tsDrag = null;
  }
  tsStage.addEventListener('pointerup', tsEndGesture);
  tsStage.addEventListener('pointercancel', function(){ tsDrag = null; tsCutPath = null; tsRender(); });
  // --- Freehand cut: loop cuts out, line splits along the path ---
  function tsPathLen(pts){
    var L = 0;
    for (var i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    return L;
  }
  function tsIsClosed(pts){
    if (!pts || pts.length < 4) return false;
    var a = pts[0], b = pts[pts.length - 1];
    // A finger loop rarely lands exactly back on its start — allow a
    // generous gap before calling the route an open line instead.
    return Math.hypot(b[0] - a[0], b[1] - a[1]) <= Math.max(64, tsPathLen(pts) * 0.2);
  }
  function tsExtended(pts, dist){
    if (pts.length < 2) return pts.slice();
    var out = pts.slice();
    function ext(pt, ref){
      var dx = pt[0] - ref[0], dy = pt[1] - ref[1], L = Math.hypot(dx, dy);
      if (L < 0.001) return pt;
      return [pt[0] + dx / L * dist, pt[1] + dy / L * dist];
    }
    out[0] = ext(pts[0], pts[1]);
    out[out.length - 1] = ext(pts[pts.length - 1], pts[pts.length - 2]);
    return out;
  }
  function tsMasked(src, poly, mode){
    var c = document.createElement('canvas');
    c.width = src.width; c.height = src.height;
    var g = c.getContext('2d');
    g.beginPath();
    poly.forEach(function(pt, i){ if (i) g.lineTo(pt[0], pt[1]); else g.moveTo(pt[0], pt[1]); });
    g.closePath();
    if (mode === 'in'){ g.save(); g.clip(); g.drawImage(src, 0, 0); g.restore(); }
    else { g.drawImage(src, 0, 0); g.globalCompositeOperation = 'destination-out'; g.fill(); }
    return c;
  }
  function tsSegInt(p1, p2, p3, p4){
    var d = (p2[0] - p1[0]) * (p4[1] - p3[1]) - (p2[1] - p1[1]) * (p4[0] - p3[0]);
    if (!d) return null;
    var t = ((p3[0] - p1[0]) * (p4[1] - p3[1]) - (p3[1] - p1[1]) * (p4[0] - p3[0])) / d;
    var u = ((p3[0] - p1[0]) * (p2[1] - p1[1]) - (p3[1] - p1[1]) * (p2[0] - p1[0])) / d;
    if (t < 0 || t > 1 || u < 0 || u > 1) return null;
    return { t:t, u:u, point:[p1[0] + t * (p2[0] - p1[0]), p1[1] + t * (p2[1] - p1[1])] };
  }
  function tsSidePolygons(P, W, H){
    var edges = [[[0, 0], [W, 0]], [[W, 0], [W, H]], [[W, H], [0, H]], [[0, H], [0, 0]]];
    var corners = [[0, 0], [W, 0], [W, H], [0, H]];
    var crossings = [];
    for (var i = 0; i < P.length - 1; i++){
      for (var e = 0; e < 4; e++){
        var hit = tsSegInt(P[i], P[i + 1], edges[e][0], edges[e][1]);
        if (hit) crossings.push({ order:i + hit.t, s:e + hit.u, point:hit.point });
      }
    }
    if (crossings.length < 2) return null;
    crossings.sort(function(a, b){ return a.order - b.order; });
    var entry = crossings[0], exit = crossings[crossings.length - 1];
    var portion = [entry.point];
    for (var j = Math.floor(entry.order) + 1; j <= Math.floor(exit.order); j++){ if (P[j]) portion.push(P[j]); }
    portion.push(exit.point);
    function chainUp(fromS, toS){
      var total = (toS - fromS + 4) % 4, list = [];
      for (var c = 0; c < 4; c++){
        var d = (c - fromS + 4) % 4;
        if (d > 0.0001 && d < total - 0.0001) list.push({ d:d, pt:corners[c] });
      }
      list.sort(function(a, b){ return a.d - b.d; });
      return list.map(function(x){ return x.pt; });
    }
    function chainDown(fromS, toS){
      var total = (fromS - toS + 4) % 4, list = [];
      for (var c = 0; c < 4; c++){
        var d = (fromS - c + 4) % 4;
        if (d > 0.0001 && d < total - 0.0001) list.push({ d:d, pt:corners[c] });
      }
      list.sort(function(a, b){ return a.d - b.d; });
      return list.map(function(x){ return x.pt; });
    }
    return [portion.concat(chainUp(exit.s, entry.s)), portion.concat(chainDown(exit.s, entry.s))];
  }
  function tsSplitComponents(c){
    var w = c.width, h = c.height;
    if (!w || !h) return [];
    var g = c.getContext('2d');
    var data;
    try { data = g.getImageData(0, 0, w, h).data; } catch(e){ return []; }
    var labels = new Int32Array(w * h);
    var comps = [], stack = [];
    for (var s = 0; s < w * h; s++){
      if (labels[s] || data[s * 4 + 3] <= 16) continue;
      var id = comps.length + 1;
      var minX = w, minY = h, maxX = 0, maxY = 0, count = 0;
      stack.length = 0; stack.push(s); labels[s] = id;
      while (stack.length){
        var cur = stack.pop();
        var cx = cur % w, cy = (cur / w) | 0;
        count++;
        if (cx < minX) minX = cx; if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy; if (cy > maxY) maxY = cy;
        if (cx > 0 && !labels[cur - 1] && data[(cur - 1) * 4 + 3] > 16){ labels[cur - 1] = id; stack.push(cur - 1); }
        if (cx < w - 1 && !labels[cur + 1] && data[(cur + 1) * 4 + 3] > 16){ labels[cur + 1] = id; stack.push(cur + 1); }
        if (cy > 0 && !labels[cur - w] && data[(cur - w) * 4 + 3] > 16){ labels[cur - w] = id; stack.push(cur - w); }
        if (cy < h - 1 && !labels[cur + w] && data[(cur + w) * 4 + 3] > 16){ labels[cur + w] = id; stack.push(cur + w); }
      }
      comps.push({ id:id, count:count, minX:minX, minY:minY, maxX:maxX, maxY:maxY });
    }
    var out = [];
    comps.forEach(function(cp){
      if (cp.count < 10) return;
      var cw = cp.maxX - cp.minX + 1, ch = cp.maxY - cp.minY + 1;
      var cc = document.createElement('canvas');
      cc.width = cw; cc.height = ch;
      var cg = cc.getContext('2d');
      var img = cg.createImageData(cw, ch);
      for (var y = cp.minY; y <= cp.maxY; y++){
        for (var x = cp.minX; x <= cp.maxX; x++){
          var si = y * w + x;
          if (labels[si] !== cp.id) continue;
          var di = ((y - cp.minY) * cw + (x - cp.minX)) * 4, so = si * 4;
          img.data[di] = data[so]; img.data[di + 1] = data[so + 1]; img.data[di + 2] = data[so + 2]; img.data[di + 3] = data[so + 3];
        }
      }
      cg.putImageData(img, 0, 0);
      out.push({ canvas:cc, offX:cp.minX, offY:cp.minY });
    });
    return out;
  }
  function tsApplyCut(forceClosed){
    var path = tsCutPath;
    tsCutPath = null;
    if (!path || path.length < 2 || tsPathLen(path) < 12){
      if (path && path.length >= 2) tsStatus('That cut was too small to land — drag a bigger loop, line, or shape. Nothing was changed.');
      tsRender(); return;
    }
    // The piece the cut touches: the topmost piece whose bounds the
    // path crosses (Tattesh cuts what the path touches).
    var minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9;
    path.forEach(function(pt){
      if (pt[0] < minX) minX = pt[0]; if (pt[0] > maxX) maxX = pt[0];
      if (pt[1] < minY) minY = pt[1]; if (pt[1] > maxY) maxY = pt[1];
    });
    var p = null;
    for (var i = tsPieces.length - 1; i >= 0; i--){
      var q = tsPieces[i];
      if (maxX >= q.x && minX <= q.x + q.w && maxY >= q.y && minY <= q.y + q.h){ p = q; break; }
    }
    if (!p){ tsStatus('That cut was drawn over empty stage — nothing there to cut, and nothing was changed.'); tsRender(); return; }
    tsBake(p);
    var k = p.canvas.width / p.w;
    var pts = path.map(function(s){ return [(s[0] - p.x) * k, (s[1] - p.y) * k]; });
    var closed = !!forceClosed || tsIsClosed(pts);
    var found = [];
    if (closed){
      var inP = tsSplitComponents(tsMasked(p.canvas, pts, 'in'));
      if (!inP.length){ tsStatus('That loop held no art — nothing there to cut, and nothing was changed.'); tsRender(); return; }
      var outP = tsSplitComponents(tsMasked(p.canvas, pts, 'out'));
      found = outP.map(function(r){ return { r:r, cutout:false }; })
        .concat(inP.map(function(r){ return { r:r, cutout:true }; }));
    } else {
      var ext = tsExtended(pts, Math.hypot(p.canvas.width, p.canvas.height) + 64);
      var polys = tsSidePolygons(ext, p.canvas.width, p.canvas.height);
      if (!polys){ tsStatus('That line did not cross the piece — draw right across it, or close a loop around the part you want out. Nothing was changed.'); tsRender(); return; }
      var aP = tsSplitComponents(tsMasked(p.canvas, polys[0], 'in'));
      var bP = tsSplitComponents(tsMasked(p.canvas, polys[1], 'in'));
      found = aP.concat(bP).map(function(r){ return { r:r, cutout:false }; });
      if (found.length < 2){ tsStatus('That line ran along the piece without splitting it — draw right across the art. Nothing was changed.'); tsRender(); return; }
    }
    tsPushHistory();
    var idx = tsPieces.indexOf(p);
    var made = found.map(function(f){
      var np = tsMakePiece(f.r.canvas, p.name + (f.cutout ? ' — cut-out piece' : ' — piece'));
      np.originFull = p.originFull;
      np.offX = p.offX + f.r.offX; np.offY = p.offY + f.r.offY;
      np.x = p.x + f.r.offX / k; np.y = p.y + f.r.offY / k;
      np.w = f.r.canvas.width / k; np.h = f.r.canvas.height / k;
      np.homeX = np.x; np.homeY = np.y;
      np.srcData = f.r.canvas.toDataURL('image/png');
      np.wasCutout = f.cutout;
      return np;
    });
    tsPieces.splice.apply(tsPieces, [idx, 1].concat(made));
    var firstCut = null;
    made.forEach(function(m){ if (m.wasCutout && !firstCut) firstCut = m; });
    tsSelId = (firstCut || made[0]).id;
    tsSetTool('move');
    tsStatus(closed
      ? 'Cut out along your loop — ' + made.length + ' separate piece(s) on the stage, the cut-out piece is selected. Drag any piece with Move, park one in the tray, or delete it. Studio Undo restores it whole.'
      : 'Cut along your line — ' + made.length + ' separate piece(s). Drag any piece with Move, park one in the tray, or delete it. Studio Undo restores it whole.');
    tsRender();
  }
  // --- Panel wiring: bring in ---
  var studioImageInput = document.getElementById('file-studio-image');
  document.getElementById('ts-add-image').addEventListener('click', function(){ studioImageInput.click(); });
  studioImageInput.addEventListener('change', function(){
    var f = studioImageInput.files && studioImageInput.files[0];
    studioImageInput.value = '';
    if (!f) return;
    tsPushHistory();
    fileToDataURL(f).then(function(url){
      return loadImageEl(url);
    }).then(function(img){
      if (!img){ tsStatus('That image could not be read.'); return; }
      var p = tsAddImagePiece(img, f.name.replace(/\.[^.]+$/, ''));
      if (p){ tsStatus('"' + p.name + '" is on the stage — cut it, clean it, then send it out below.'); tsRender(); }
    });
  });
  document.getElementById('ts-pull-part').addEventListener('click', function(){
    var src = tsPartImage(selected);
    if (!src){ tsStatus(selected ? '"' + selected.userData.name + '" has no tattoo, wrap, or flag image to pull in yet.' : 'Select a part in the scene first, then pull its tattoo in.'); return; }
    tsPushHistory();
    loadImageEl(src.url).then(function(img){
      if (!img){ tsStatus('That image could not be read.'); return; }
      var p = tsAddImagePiece(img, src.name);
      if (p){ tsStatus('Pulled "' + src.name + '" in from "' + selected.userData.name + '" — edits here do not touch the part until you send them out.'); tsRender(); }
    });
  });
  document.getElementById('ts-add-text').addEventListener('click', function(){
    var input = document.getElementById('ts-text');
    var text = (input.value || '').trim();
    if (!text){ tsStatus('Type the lettering first, then tap Add lettering.'); return; }
    tsPushHistory();
    var px = 64;
    var meas = document.createElement('canvas').getContext('2d');
    meas.font = '700 ' + px + 'px ui-rounded, "SF Pro Rounded", system-ui, sans-serif';
    var tw = Math.max(2, Math.ceil(meas.measureText(text).width));
    var c = document.createElement('canvas');
    c.width = tw + 16; c.height = px + 28;
    var g = c.getContext('2d');
    g.font = meas.font;
    g.fillStyle = document.getElementById('ts-brush-color').value;
    g.textBaseline = 'middle';
    g.fillText(text, 8, c.height / 2 + 2);
    var p = tsMakePiece(c, 'Lettering — ' + text);
    var s = Math.min(1, (tsStageW * 0.8) / c.width, (tsStageH * 0.5) / c.height);
    p.w = Math.max(24, c.width * s); p.h = Math.max(16, c.height * s);
    p.x = (tsStageW - p.w) / 2; p.y = (tsStageH - p.h) / 2;
    p.homeX = p.x; p.homeY = p.y;
    tsPieces.push(p); tsSelId = p.id;
    input.value = '';
    tsStatus('Lettering added as its own piece — move, cut, or place it like any other.');
    tsRender();
  });
  // --- Panel wiring: piece ops ---
  function tsNeedPiece(){
    var p = tsSel();
    if (!p) tsStatus('Select a piece on the stage first.');
    return p;
  }
  document.getElementById('ts-dup').addEventListener('click', function(){
    var p = tsNeedPiece(); if (!p) return;
    tsPushHistory();
    var c = document.createElement('canvas');
    c.width = p.canvas.width; c.height = p.canvas.height;
    c.getContext('2d').drawImage(p.canvas, 0, 0);
    var np = tsMakePiece(c, p.name + ' copy');
    np.x = p.x + 18; np.y = p.y + 18; np.w = p.w; np.h = p.h;
    np.homeX = np.x; np.homeY = np.y;
    np.flipH = p.flipH; np.flipV = p.flipV; np.opacity = p.opacity;
    np.originFull = p.originFull; np.offX = p.offX; np.offY = p.offY;
    tsPieces.push(np); tsSelId = np.id;
    tsRender();
  });
  document.getElementById('ts-flip-h').addEventListener('click', function(){
    var p = tsNeedPiece(); if (!p) return;
    tsPushHistory(); p.flipH = !p.flipH; tsRender();
  });
  document.getElementById('ts-flip-v').addEventListener('click', function(){
    var p = tsNeedPiece(); if (!p) return;
    tsPushHistory(); p.flipV = !p.flipV; tsRender();
  });
  document.getElementById('ts-centre').addEventListener('click', function(){
    var p = tsNeedPiece(); if (!p) return;
    p.x = (tsStageW - p.w) / 2; p.y = (tsStageH - p.h) / 2;
    tsRender();
  });
  document.getElementById('ts-putback').addEventListener('click', function(){
    var p = tsNeedPiece(); if (!p) return;
    p.x = p.homeX; p.y = p.homeY;
    tsStatus('"' + p.name + '" is back where it was cut from — pieces put back this way line up again.');
    tsRender();
  });
  document.getElementById('ts-reset').addEventListener('click', function(){
    var p = tsNeedPiece(); if (!p) return;
    tsPushHistory();
    loadImageEl(p.srcData).then(function(img){
      if (!img) return;
      var c = document.createElement('canvas');
      c.width = img.naturalWidth || img.width; c.height = img.naturalHeight || img.height;
      c.getContext('2d').drawImage(img, 0, 0);
      p.canvas = c; p.flipH = false; p.flipV = false; p.opacity = 1;
      p.x = p.homeX; p.y = p.homeY;
      tsStatus('"' + p.name + '" reset to how it arrived.');
      tsRender();
    });
  });
  document.getElementById('ts-bigger').addEventListener('click', function(){
    var p = tsNeedPiece(); if (!p) return;
    var cx = p.x + p.w / 2, cy = p.y + p.h / 2;
    p.w *= 1.15; p.h *= 1.15; p.x = cx - p.w / 2; p.y = cy - p.h / 2;
    tsRender();
  });
  document.getElementById('ts-smaller').addEventListener('click', function(){
    var p = tsNeedPiece(); if (!p) return;
    var cx = p.x + p.w / 2, cy = p.y + p.h / 2;
    p.w = Math.max(16, p.w / 1.15); p.h = Math.max(16, p.h / 1.15);
    p.x = cx - p.w / 2; p.y = cy - p.h / 2;
    tsRender();
  });
  document.getElementById('ts-to-tray').addEventListener('click', function(){
    var p = tsNeedPiece(); if (!p) return;
    tsPushHistory();
    tsPieces = tsPieces.filter(function(x){ return x !== p; });
    tsTrayPieces.push(p);
    tsSelId = tsPieces.length ? tsPieces[tsPieces.length - 1].id : null;
    tsStatus('"' + p.name + '" is parked in the tray — tap it down there to bring it back.');
    tsBuildTray(); tsRender();
  });
  document.getElementById('ts-delete').addEventListener('click', function(){
    var p = tsNeedPiece(); if (!p) return;
    tsPushHistory();
    tsPieces = tsPieces.filter(function(x){ return x !== p; });
    tsSelId = tsPieces.length ? tsPieces[tsPieces.length - 1].id : null;
    tsStatus('"' + p.name + '" deleted — Studio Undo brings it back.');
    tsRender();
  });
  // --- Panel wiring: background + looks + sliders ---
  document.getElementById('ts-bg-remove').addEventListener('click', function(){
    var p = tsNeedPiece(); if (!p) return;
    var tol = +document.getElementById('ts-bg-tol').value || 70;
    tsPushHistory();
    tsBake(p);
    removeBgDataURL(p.canvas.toDataURL('image/png'), tol).then(function(r){
      if (!r){ tsStatus('That piece could not be read for background removal.'); return; }
      if (r.already){ tsStatus('Its corners are already transparent — no background to remove.'); return; }
      loadImageEl(r.url).then(function(img){
        if (!img) return;
        var c = document.createElement('canvas');
        c.width = img.naturalWidth || img.width; c.height = img.naturalHeight || img.height;
        c.getContext('2d').drawImage(img, 0, 0);
        p.canvas = c;
        tsStatus('Background removed from "' + p.name + '" — cleared ' + r.removed.toLocaleString() + ' pixels. If it ate into the art, Undo and lower BG cut.');
        tsRender();
      });
    });
  });
  document.querySelectorAll('.ts-look').forEach(function(b){
    b.addEventListener('click', function(){
      var p = tsNeedPiece(); if (!p) return;
      var mode = b.dataset.look;
      if (mode === 'full'){ tsStatus('"' + p.name + '" is in full colour — the other looks bake in, and Studio Undo steps back.'); return; }
      tsPushHistory();
      tsBake(p);
      var c = p.canvas, g = c.getContext('2d');
      var data;
      try { data = g.getImageData(0, 0, c.width, c.height); } catch(e){ tsStatus('That piece could not be read.'); return; }
      var d = data.data, i;
      if (mode === 'black'){
        for (i = 0; i < d.length; i += 4){ d[i] = 0; d[i + 1] = 0; d[i + 2] = 0; }
      } else if (mode === 'invert'){
        for (i = 0; i < d.length; i += 4){ if (d[i + 3]){ d[i] = 255 - d[i]; d[i + 1] = 255 - d[i + 1]; d[i + 2] = 255 - d[i + 2]; } }
      } else if (mode === 'stencil'){
        var w = c.width, h = c.height, lum = new Float32Array(w * h);
        for (i = 0; i < w * h; i++) lum[i] = (d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114) / 255;
        for (var y = 0; y < h; y++){
          for (var x = 0; x < w; x++){
            var idx = y * w + x, o = idx * 4;
            if (!d[o + 3]) continue;
            var gx = lum[y * w + Math.min(w - 1, x + 1)] - lum[y * w + Math.max(0, x - 1)];
            var gy = lum[Math.min(h - 1, y + 1) * w + x] - lum[Math.max(0, y - 1) * w + x];
            var edge = Math.min(1, (Math.abs(gx) + Math.abs(gy)) * 2.2);
            d[o] = 0; d[o + 1] = 0; d[o + 2] = 0;
            d[o + 3] = Math.round(d[o + 3] * edge);
          }
        }
      }
      g.putImageData(data, 0, 0);
      tsStatus('Look applied to "' + p.name + '" — Studio Undo steps back.');
      tsRender();
    });
  });
  var tsOpacityEl = document.getElementById('ts-opacity');
  tsOpacityEl.addEventListener('input', function(){
    var p = tsSel(); if (!p) return;
    p.opacity = +tsOpacityEl.value / 100;
    var ov = document.getElementById('ts-opacity-val');
    if (ov) ov.textContent = tsOpacityEl.value + '%';
    tsRender();
  });
  var tsDarkEl = document.getElementById('ts-dark');
  tsDarkEl.addEventListener('input', function(){
    var dv = document.getElementById('ts-dark-val');
    if (dv) dv.textContent = tsDarkEl.value + '%';
  });
  tsDarkEl.addEventListener('change', function(){
    var p = tsSel(); if (!p) { tsDarkEl.value = 0; return; }
    var v = +tsDarkEl.value;
    tsDarkEl.value = 0;
    var dv = document.getElementById('ts-dark-val');
    if (dv) dv.textContent = '0%';
    if (!v) return;
    tsPushHistory();
    tsBake(p);
    var c = p.canvas, g = c.getContext('2d');
    try {
      var data = g.getImageData(0, 0, c.width, c.height), d = data.data, f = 1 - v / 100;
      for (var i = 0; i < d.length; i += 4){ d[i] *= f; d[i + 1] *= f; d[i + 2] *= f; }
      g.putImageData(data, 0, 0);
    } catch(e){}
    tsStatus('Darkened "' + p.name + '" by ' + v + '%.');
    tsRender();
  });
  var tsBrushSizeEl = document.getElementById('ts-brush-size');
  tsBrushSizeEl.addEventListener('input', function(){
    var bv = document.getElementById('ts-brush-size-val');
    if (bv) bv.textContent = tsBrushSizeEl.value;
  });
  var tsBgTolEl = document.getElementById('ts-bg-tol');
  tsBgTolEl.addEventListener('input', function(){
    var bv = document.getElementById('ts-bg-tol-val');
    if (bv) bv.textContent = tsBgTolEl.value;
  });
  // --- Panel wiring: send out ---
  function tsTargetPart(){
    if (selected) return selected;
    return items.filter(function(i){ return i.userData.kind === 'mannequin' || i.userData.kind === 'imported'; })[0] || items[0] || null;
  }
  document.getElementById('ts-place').addEventListener('click', function(){
    var p = tsNeedPiece(); if (!p) return;
    var part = tsTargetPart();
    if (!part){ tsStatus('The scene has no part to place on yet — add a shape or mannequin first.'); return; }
    if (isLocked(part)){ tsStatus('"' + part.userData.name + '" is locked — unlock it to place a tattoo on it.'); return; }
    var out = tsExportCanvas(p);
    var url = out.toDataURL('image/png');
    loadImageEl(url).then(function(img){
      if (!img) return;
      // Place against the full image this piece came from, offset by
      // where the piece sits inside it — so pieces cut from one image
      // land back together, in place, on the part.
      var full = tattooDataFor(part, url, { width:p.originFull.w, height:p.originFull.h }, 'front', p.name);
      var sx = full.scale[0] * (out.width / p.originFull.w);
      var sy = full.scale[1] * (out.height / p.originFull.h);
      var dx = ((p.offX + out.width / 2) / p.originFull.w - 0.5) * full.scale[0];
      var dy = (0.5 - (p.offY + out.height / 2) / p.originFull.h) * full.scale[1];
      var q = new THREE.Quaternion().fromArray(full.quaternion);
      var off = new THREE.Vector3(dx, dy, 0).applyQuaternion(q);
      var pos = new THREE.Vector3().fromArray(full.position).add(off);
      var placed = { position:pos.toArray(), quaternion:full.quaternion, scale:[sx, sy, 1], region:'front', name:p.name };
      var before = part.userData.tattoos ? part.userData.tattoos.length : 0;
      placeTattoo(part, url, img, 'front', p.name, placed);
      if (part.userData.tattoos && part.userData.tattoos.length > before){
        refreshHelpers(); refreshChrome(); scheduleAutosave();
        tsUpdateTarget();
        tsStatus('Placed "' + p.name + '" on "' + part.userData.name + '" — it moves, saves, and exports with the part.');
      }
    });
  });
  document.getElementById('ts-wrap').addEventListener('click', function(){
    var p = tsNeedPiece(); if (!p) return;
    var part = tsTargetPart();
    if (!part){ tsStatus('The scene has no part to wrap yet — add a shape or mannequin first.'); return; }
    if (isLocked(part)){ tsStatus('"' + part.userData.name + '" is locked — unlock it to wrap it.'); return; }
    var url = tsExportCanvas(p).toDataURL('image/png');
    applyFullBodyWrap(part, url, p.name);
    setSelection([part], part);
    refreshChrome(); scheduleAutosave();
    tsUpdateTarget();
    tsStatus('Wrapped "' + part.userData.name + '" in "' + p.name + '" — the image is its skin now. Remove the wrap from the Selected sphere.');
  });
  document.getElementById('ts-flag').addEventListener('click', function(){
    var p = tsNeedPiece(); if (!p) return;
    var out = tsExportCanvas(p);
    var url = out.toDataURL('image/png');
    var mesh = addFlagCanvas({ shape:'rectangle', width:2.3, height:Math.max(0.4, Math.round(2.3 * out.height / out.width * 100) / 100), image:url, name:p.name });
    if (mesh) tsStatus('"' + p.name + '" is in the scene as a flag canvas part — close the Studio to move it.');
  });
  document.getElementById('ts-png').addEventListener('click', function(){
    var p = tsSel();
    if (p){
      downloadBlob(new Blob([dataURLtoBlobBytes(tsExportCanvas(p).toDataURL('image/png'))], { type:'image/png' }),
        safeBaseName(p.name) + '.png');
      tsStatus('Downloaded "' + p.name + '" as a transparent PNG.');
      return;
    }
    if (!tsPieces.length){ tsStatus('Nothing on the stage to download yet.'); return; }
    var c = document.createElement('canvas');
    c.width = Math.round(tsStageW); c.height = Math.round(tsStageH);
    var g = c.getContext('2d');
    tsPieces.forEach(function(pc){
      g.save();
      g.globalAlpha = pc.opacity;
      g.translate(pc.x + pc.w / 2, pc.y + pc.h / 2);
      g.scale(pc.flipH ? -1 : 1, pc.flipV ? -1 : 1);
      g.drawImage(pc.canvas, -pc.w / 2, -pc.h / 2, pc.w, pc.h);
      g.restore();
    });
    downloadBlob(new Blob([dataURLtoBlobBytes(c.toDataURL('image/png'))], { type:'image/png' }), 'tattesh-stage.png');
    tsStatus('Downloaded the whole stage as a transparent PNG.');
  });
  function dataURLtoBlobBytes(dataUrl){
    var b64 = String(dataUrl).split(',')[1] || '';
    return b64ToArrayBuffer(b64);
  }
  // --- Open / close ---
  function tsOpen(){
    tsStudio.hidden = false;
    requestAnimationFrame(function(){
      tsFit();
      tsUpdateTarget();
      if (!tsPieces.length && !tsTrayPieces.length){
        var src = tsPartImage(selected);
        if (src){
          loadImageEl(src.url).then(function(img){
            if (!img) return;
            var p = tsAddImagePiece(img, src.name);
            if (p){ tsStatus('Pulled "' + src.name + '" in from the selected part — cut, clean, or wrap it, then send it back out.'); tsRender(); }
          });
        }
      }
      tsBuildTray();
      tsSyncUndoBtns();
      tsRender();
    });
  }
  function tsCloseStudio(){
    tsStudio.hidden = true;
    tsCutPath = null; tsDrag = null;
  }
  document.getElementById('ts-close').addEventListener('click', tsCloseStudio);
  var openStudioBtn = document.getElementById('btn-open-studio');
  if (openStudioBtn) openStudioBtn.addEventListener('click', function(){ closeTrays(); tsOpen(); });
  var selStudioBtn = document.getElementById('sel-studio-open');
  if (selStudioBtn) selStudioBtn.addEventListener('click', function(){ closeTrays(); tsOpen(); });
  window.addEventListener('resize', function(){ if (!tsStudio.hidden){ tsFit(); tsRender(); } });

  // ---------- Locomotion (Motion) ----------
  // Every part can move, but not every part can move the same way —
  // and the UI says which kind it is, plainly:
  //  · A rigged import (.glb/.gltf carrying a skeleton + animation
  //    clips) plays its own clips through an AnimationMixer, with the
  //    bones the file came with.
  //  · An unrigged import (.obj/.stl/.ply, or a .glb with no skeleton
  //    or clips) has nothing to bend, so locomotion is whole-body:
  //    bob, sway, limb-less travel. It is never dressed up as rigging.
  //  · A built-in mannequin has no skeleton either, but its arms and
  //    legs are separate meshes, so the walk swings those pieces.
  //  · A cut piece is still: whole-body motion only; the original's
  //    skeleton and clips stay with the uncut original (Undo's way back).
  // Whole-body offsets are applied as deltas (this frame's bob minus
  // last frame's), so dragging, nudging, or height changes made while
  // a part walks are never fought or undone by the walk itself.
  function locoOf(o){
    if (!o) return null;
    if (!o.userData.loco) o.userData.loco = { mode:'idle', speed:1, playing:false, clip:null };
    return o.userData.loco;
  }
  function locoRigInfo(o){
    if (!o || !o.userData) return { clips:[], skeleton:false };
    return { clips: o.userData._clips || [], skeleton: !!o.userData._hasSkeleton };
  }
  var locoStates = {};
  function locoState(o){
    var id = o.userData.id;
    if (!locoStates[id]) locoStates[id] = { phase:Math.random() * 6.28, lastBob:0, lastSway:0, mixer:null, action:null, clipName:null, limbBase:null };
    return locoStates[id];
  }
  function locoEnsureAction(o){
    var st = locoState(o), L = locoOf(o), rig = locoRigInfo(o);
    if (!rig.clips.length) return null;
    var root = o.userData._animRoot || o;
    if (!st.mixer){
      if (typeof THREE.AnimationMixer !== 'function') return null;
      st.mixer = new THREE.AnimationMixer(root);
    }
    var clip = null;
    rig.clips.forEach(function(c){ if (c.name === L.clip) clip = c; });
    if (!clip) clip = rig.clips[0];
    if (st.action && st.clipName === clip.name){ st.action.paused = false; return st.action; }
    if (st.action) st.action.stop();
    st.action = st.mixer.clipAction(clip);
    st.clipName = clip.name; L.clip = clip.name;
    st.action.reset(); st.action.play();
    return st.action;
  }
  function locoRestoreLimbs(o, st){
    if (!st || !st.limbBase) return;
    o.traverse(function(n){
      if (n.isMesh && st.limbBase[n.name] != null) n.rotation.x = st.limbBase[n.name];
    });
  }
  function locoStop(o, resetPose){
    if (!o) return;
    var L = locoOf(o); L.playing = false;
    var st = locoStates[o.userData.id];
    if (st){
      // Settle the whole-body offsets back to zero so a stopped part
      // stands exactly where it was placed.
      o.position.y -= st.lastBob; o.rotation.z -= st.lastSway;
      st.lastBob = 0; st.lastSway = 0;
      locoRestoreLimbs(o, st);
      if (st.action){
        if (resetPose){ st.action.stop(); st.action = null; st.clipName = null; if (st.mixer) st.mixer.stopAllAction(); }
        else st.action.paused = true;
      }
    }
    refreshLocoUI();
    scheduleAutosave();
  }
  var locoClockT = performance.now();
  function updateLocomotion(now){
    var dt = Math.min(0.05, (now - locoClockT) / 1000);
    locoClockT = now;
    if (dt <= 0) return;
    var ampK = reduced ? 0.35 : 1;
    items.forEach(function(o){
      var L = o.userData.loco;
      if (!L || !L.playing) return;
      var st = locoState(o), sp = L.speed || 1, rig = locoRigInfo(o);
      var clipDriven = false;
      if (rig.clips.length && o.userData._animRoot){
        if (locoEnsureAction(o) && st.mixer){ st.mixer.update(dt * sp); clipDriven = !!L.clip; }
      }
      var walking = L.mode === 'inplace' || L.mode === 'circle' || L.mode === 'fly' || L.mode === 'swim';
      st.phase += dt * sp * (walking ? 5.4 : 1.7);
      var bob = 0, sway = 0;
      if (!clipDriven){
        if (L.mode === 'fly'){ bob = (0.38 + Math.sin(st.phase) * 0.09) * ampK; sway = Math.sin(st.phase * 0.7) * 0.03 * ampK; }
        else if (L.mode === 'swim'){ bob = Math.sin(st.phase) * 0.05 * ampK; sway = Math.sin(st.phase) * 0.09 * ampK; }
        else if (walking){ bob = Math.abs(Math.sin(st.phase)) * 0.07 * ampK; sway = Math.sin(st.phase) * 0.045 * ampK; }
        else { bob = Math.sin(st.phase) * 0.016 * ampK; sway = Math.sin(st.phase * 0.5) * 0.012 * ampK; }
      }
      o.position.y += (bob - st.lastBob); st.lastBob = bob;
      o.rotation.z += (sway - st.lastSway); st.lastSway = sway;
      if (L.mode === 'circle' || L.mode === 'fly' || L.mode === 'swim'){
        // Travel: walk forward along the part's facing, turning as it
        // goes, so it walks a wide circle over the ground.
        var step = 0.95 * sp * dt;
        o.position.x += Math.sin(o.rotation.y) * step;
        o.position.z += Math.cos(o.rotation.y) * step;
        o.position.x = Math.max(-MAX_XZ, Math.min(MAX_XZ, o.position.x));
        o.position.z = Math.max(-MAX_XZ, Math.min(MAX_XZ, o.position.z));
        o.rotation.y += dt * 0.5 * sp;
      }
      if (o.userData.kind === 'mannequin'){
        if (!st.limbBase){
          st.limbBase = {};
          o.traverse(function(n){
            if (n.isMesh && /^(leg|arm|foot|hand)/.test(n.name || '')) st.limbBase[n.name] = n.rotation.x;
          });
        }
        var amp = (walking ? 0.5 : 0.05) * ampK;
        o.traverse(function(n){
          if (!n.isMesh || st.limbBase[n.name] == null) return;
          var nm = n.name, off = nm.indexOf('L') >= 0 ? 0 : Math.PI;
          if (nm.indexOf('arm') === 0 || nm.indexOf('hand') === 0) off += Math.PI; // arms counter-swing the legs
          var k = (nm.indexOf('2') >= 0 || nm.indexOf('foot') === 0 || nm.indexOf('hand') === 0) ? 0.55 : 1;
          n.rotation.x = st.limbBase[nm] + Math.sin(st.phase + off) * amp * k;
        });
      }
    });
  }
  // ---------- Locomotion UI (Selected tray → Motion) ----------
  var locoUIKey = '';
  function refreshLocoUI(){
    var note = document.getElementById('loco-rig-note');
    if (!note) return;
    var playBtn = document.getElementById('loco-play');
    var status = document.getElementById('loco-status');
    var clipsWrap = document.getElementById('loco-clips-wrap');
    var clipsBox = document.getElementById('loco-clips');
    if (!selected){
      note.textContent = 'Select a part to see how it can move.';
      if (clipsWrap) clipsWrap.hidden = true;
      locoUIKey = '';
      return;
    }
    var o = selected, L = locoOf(o), rig = locoRigInfo(o);
    if (o.userData.kind === 'imported'){
      if (rig.clips.length && rig.skeleton)
        note.innerHTML = '<b>Rigged import.</b> This file carries its own skeleton and ' + rig.clips.length + ' animation clip' + (rig.clips.length === 1 ? '' : 's') + ' — playing a clip moves the bones the file came with.';
      else if (rig.clips.length)
        note.innerHTML = '<b>Animated import.</b> This file carries ' + rig.clips.length + ' animation clip' + (rig.clips.length === 1 ? '' : 's') + ' but no skeleton was found — the clips play as recorded, moving the model as a whole rather than bending limbs.';
      else if (rig.skeleton)
        note.innerHTML = '<b>Skeleton, but no clips.</b> This file has bones but no recorded animation to play, so locomotion here is whole-body — bob, sway and travel.';
      else
        note.innerHTML = '<b>Unrigged import.</b> This file has no skeleton and no animation clips, so it cannot bend legs or arms it doesn\'t have. Locomotion here is whole-body: bob, sway and travel.';
    } else if (o.userData.kind === 'mannequin'){
      note.innerHTML = '<b>Built-in mannequin.</b> No skeleton — but its arms and legs are separate pieces, so the walk swings them while the body bobs and travels.';
    } else if (o.userData.kind === 'cutpiece'){
      note.innerHTML = '<b>Cut piece.</b> A still piece from a cut — it can bob, sway and travel whole-body, but the original\'s skeleton and clips did not carry over. Undo the cut to get the walking original back.';
    } else {
      note.innerHTML = '<b>Plain part.</b> No limbs or skeleton — locomotion is whole-body: bob, sway and travel.';
    }
    if (playBtn){
      setChipLabel(playBtn, L.playing ? 'Pause locomotion' : 'Play locomotion');
      playBtn.setAttribute('aria-pressed', L.playing ? 'true' : 'false');
    }
    document.querySelectorAll('.loco-mode').forEach(function(b){
      b.setAttribute('aria-pressed', b.dataset.locoMode === L.mode ? 'true' : 'false');
    });
    var spEl = document.getElementById('loco-speed');
    if (spEl && document.activeElement !== spEl) spEl.value = Math.round((L.speed || 1) * 100);
    var spVal = document.getElementById('loco-speed-val');
    if (spVal) spVal.textContent = (L.speed || 1).toFixed(2).replace(/0$/, '') + '×';
    if (clipsWrap && clipsBox){
      clipsWrap.hidden = !rig.clips.length;
      var key = o.userData.id + '|' + rig.clips.map(function(c){ return c.name; }).join(',') + '|' + (L.clip || '') + '|' + L.playing;
      if (key !== locoUIKey){
        locoUIKey = key;
        clipsBox.innerHTML = '';
        rig.clips.forEach(function(c, i){
          var b = document.createElement('button');
          b.className = 'chip';
          b.textContent = '▶ ' + (c.name || ('Clip ' + (i + 1)));
          b.setAttribute('aria-pressed', L.clip === c.name && L.playing ? 'true' : 'false');
          b.addEventListener('click', function(){
            if (!selected) return;
            var LL = locoOf(selected);
            LL.clip = c.name; LL.playing = true;
            var st = locoState(selected);
            if (st.action && st.clipName !== c.name){ st.action.stop(); st.action = null; }
            locoEnsureAction(selected);
            locoUIKey = '';
            refreshLocoUI();
            scheduleAutosave();
          });
          clipsBox.appendChild(b);
        });
      }
    }
    if (status){
      var modeLabel = { idle:'idle sway', inplace:'walking in place', circle:'walking a circle' }[L.mode] || L.mode;
      status.textContent = L.playing
        ? 'Playing — ' + (L.clip && rig.clips.length ? 'clip “' + L.clip + '” · ' : '') + modeLabel + ' at ' + (L.speed || 1) + '×. It saves with the scene like this.'
        : 'Not playing. Pick a travel style, then Play — or tap one of its clips above.';
    }
    // Keep the Selected tray's meta line honest about motion too.
    if (selected && L.playing) updateSelHeightUI();
  }
  var locoPlayBtn = document.getElementById('loco-play');
  if (locoPlayBtn) locoPlayBtn.addEventListener('click', function(){
    if (!selected) return;
    var L = locoOf(selected);
    if (L.playing) locoStop(selected, false);
    else {
      L.playing = true;
      if (locoRigInfo(selected).clips.length) locoEnsureAction(selected);
      refreshLocoUI();
      scheduleAutosave();
    }
  });
  var locoStopBtn = document.getElementById('loco-stop');
  if (locoStopBtn) locoStopBtn.addEventListener('click', function(){
    if (selected) locoStop(selected, true);
  });
  document.querySelectorAll('.loco-mode').forEach(function(b){
    b.addEventListener('click', function(){
      if (!selected) return;
      locoOf(selected).mode = b.dataset.locoMode;
      refreshLocoUI();
      scheduleAutosave();
    });
  });
  var locoSpeedEl = document.getElementById('loco-speed');
  if (locoSpeedEl) locoSpeedEl.addEventListener('input', function(){
    var v = +locoSpeedEl.value / 100;
    var spVal = document.getElementById('loco-speed-val');
    if (spVal) spVal.textContent = v.toFixed(2).replace(/0$/, '') + '×';
    if (selected){ locoOf(selected).speed = v; scheduleAutosave(); }
  });

  // ---------- Cut 3D: split objects & creatures along a finger path ----------
  // The same law as the Tattesh Studio cut, in 3D: the cut follows the
  // finger's exact curved route — no boxes, no straightening — and
  // lands on finger lift. A loop cuts the piece inside it out; a line
  // drawn right across splits the part in two along the line. The
  // split itself is done in screen space: every triangle of the part
  // is projected, its centre tested against the drawn path (inside
  // the loop, or which side of the line), and the triangles are
  // rebuilt into two real geometries. Both pieces stay in the scene
  // as their own parts — selectable, movable, recolorable, deletable —
  // and one Undo puts the original back together whole.
  var cutOverlay = document.getElementById('cut-overlay');
  var cutPath = null;
  var lastCutCmd = null;
  function cutSetStatus(msg){
    var e = document.getElementById('cut-status');
    if (e && msg) e.textContent = msg;
  }
  function drawCutOverlay(){
    if (!cutOverlay) return;
    var dpr = window.devicePixelRatio || 1;
    var w = window.innerWidth, h = window.innerHeight;
    if (cutOverlay.width !== Math.round(w * dpr) || cutOverlay.height !== Math.round(h * dpr)){
      cutOverlay.width = Math.round(w * dpr); cutOverlay.height = Math.round(h * dpr);
    }
    var g = cutOverlay.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    cutOverlay.classList.add('show');
    if (!cutPath || cutPath.length < 2) return;
    g.strokeStyle = '#f2b33d'; g.lineWidth = 2.5; g.lineJoin = 'round'; g.lineCap = 'round';
    g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 4;
    g.beginPath();
    cutPath.forEach(function(pt, i){ if (i) g.lineTo(pt.x, pt.y); else g.moveTo(pt.x, pt.y); });
    g.stroke();
  }
  function clearCutOverlay(){
    if (!cutOverlay) return;
    var g = cutOverlay.getContext('2d');
    g.clearRect(0, 0, cutOverlay.width, cutOverlay.height);
    cutOverlay.classList.remove('show');
  }
  function cutPathLen(pts){
    var L = 0;
    for (var i = 1; i < pts.length; i++) L += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    return L;
  }
  function cutPathClosed(pts){
    if (!pts || pts.length < 4) return false;
    var a = pts[0], b = pts[pts.length - 1];
    return Math.hypot(b.x - a.x, b.y - a.y) <= Math.max(64, cutPathLen(pts) * 0.2);
  }
  function pointInPoly(x, y, poly){
    var inside = false;
    for (var i = 0, j = poly.length - 1; i < poly.length; j = i++){
      var xi = poly[i].x, yi = poly[i].y, xj = poly[j].x, yj = poly[j].y;
      if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) inside = !inside;
    }
    return inside;
  }
  // Which side of an open drawn line a point sits on: the sign of the
  // cross product against the nearest segment of the (extended) path,
  // so the split follows the curve of the line, not a straight chord.
  function cutSideOfLine(x, y, pts){
    var best = null, bestD = Infinity;
    for (var i = 0; i < pts.length - 1; i++){
      var ax = pts[i].x, ay = pts[i].y, bx = pts[i + 1].x, by = pts[i + 1].y;
      var dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
      var t = len2 ? ((x - ax) * dx + (y - ay) * dy) / len2 : 0;
      t = Math.max(0, Math.min(1, t));
      var px = ax + t * dx, py = ay + t * dy;
      var d = (x - px) * (x - px) + (y - py) * (y - py);
      if (d < bestD){ bestD = d; best = (dx * (y - ay) - dy * (x - ax)) >= 0; }
    }
    return !!best;
  }
  function cutExtended(pts, dist){
    if (pts.length < 2) return pts.slice();
    var out = pts.slice();
    function ext(pt, ref){
      var dx = pt.x - ref.x, dy = pt.y - ref.y, L = Math.hypot(dx, dy);
      if (L < 0.001) return pt;
      return { x: pt.x + dx / L * dist, y: pt.y + dy / L * dist };
    }
    out[0] = ext(pts[0], pts[1]);
    out[out.length - 1] = ext(pts[pts.length - 1], pts[pts.length - 2]);
    return out;
  }
  var _cutV = new THREE.Vector3();
  function worldToClient(v, rect){
    _cutV.copy(v).project(camera);
    return { x: (_cutV.x * 0.5 + 0.5) * rect.width + rect.left, y: (-_cutV.y * 0.5 + 0.5) * rect.height + rect.top };
  }
  function splitMeshGeometry(mesh, classify, rect){
    var geo = mesh.geometry;
    if (!geo || !geo.attributes.position) return null;
    var g = geo.index ? geo.toNonIndexed() : geo;
    var posA = g.attributes.position, count = posA.count;
    var names = Object.keys(g.attributes);
    var buckets = { a:{}, b:{} };
    names.forEach(function(n){ buckets.a[n] = []; buckets.b[n] = []; });
    var na = 0, nb = 0, v = new THREE.Vector3();
    mesh.updateWorldMatrix(true, false);
    // Subdivide coarse faces before classifying, so a cut drawn across
    // one big triangle (or a low-poly creature face) still lands inside
    // it instead of the whole face falling on one side.
    var triTotal = Math.floor(count / 3);
    var cutDepth = triTotal <= 600 ? 4 : (triTotal <= 6000 ? 3 : (triTotal <= 60000 ? 2 : 0));
    function vertRec(idx){
      var rec = {};
      names.forEach(function(n){
        var at = g.attributes[n], comps = [];
        for (var c = 0; c < at.itemSize; c++) comps.push(at.getComponent(idx, c));
        rec[n] = comps;
      });
      return rec;
    }
    function midRec(a, b){
      var rec = {};
      names.forEach(function(n){
        var comps = [];
        for (var c = 0; c < a[n].length; c++) comps.push((a[n][c] + b[n][c]) / 2);
        rec[n] = comps;
      });
      return rec;
    }
    function screenOf(rec){
      v.set(rec.position[0], rec.position[1], rec.position[2]).applyMatrix4(mesh.matrixWorld);
      return worldToClient(v, rect);
    }
    function pushSubTri(a, b, c, depth){
      if (depth > 0){
        var ab = midRec(a, b), bc = midRec(b, c), ca = midRec(c, a);
        pushSubTri(a, ab, ca, depth - 1);
        pushSubTri(ab, b, bc, depth - 1);
        pushSubTri(ca, bc, c, depth - 1);
        pushSubTri(ab, bc, ca, depth - 1);
        return;
      }
      var sa = screenOf(a), sb = screenOf(b), sc = screenOf(c);
      var side = classify((sa.x + sb.x + sc.x) / 3, (sa.y + sb.y + sc.y) / 3) ? 'a' : 'b';
      [a, b, c].forEach(function(rec){
        names.forEach(function(n){
          for (var c = 0; c < rec[n].length; c++) buckets[side][n].push(rec[n][c]);
        });
      });
      if (side === 'a') na++; else nb++;
    }
    for (var i = 0; i + 2 < count; i += 3){
      pushSubTri(vertRec(i), vertRec(i + 1), vertRec(i + 2), cutDepth);
    }
    function build(side, n){
      if (!n) return null;
      var ng = new THREE.BufferGeometry();
      names.forEach(function(nm){
        // Skinning attributes can't survive the split (the pieces are
        // still meshes, not skinned ones) — everything else carries.
        if (nm === 'skinIndex' || nm === 'skinWeight') return;
        ng.setAttribute(nm, new THREE.Float32BufferAttribute(buckets[side][nm], g.attributes[nm].itemSize));
      });
      if (!ng.attributes.normal) ng.computeVertexNormals();
      return ng;
    }
    return { a: build('a', na), b: build('b', nb), na: na, nb: nb };
  }
  function splitNodeInto(node, classify, rect, counts, outA, outB){
    if (node.isMesh){
      if (node.userData.isTattoo) return;
      var r = splitMeshGeometry(node, classify, rect);
      if (!r) return;
      counts.a += r.na; counts.b += r.nb;
      function mk(g){
        if (!g) return null;
        // Each piece gets its own copy of the material, so recoloring
        // one piece never recolors the other through a shared material.
        var mat = Array.isArray(node.material) ? node.material.map(function(mm){ return mm.clone(); }) : (node.material && node.material.clone ? node.material.clone() : node.material);
        var m = new THREE.Mesh(g, mat);
        m.name = node.name;
        m.position.copy(node.position); m.rotation.copy(node.rotation); m.scale.copy(node.scale);
        m.castShadow = true; m.receiveShadow = true;
        return m;
      }
      var ma = mk(r.a), mb = mk(r.b);
      if (ma) outA.push(ma);
      if (mb) outB.push(mb);
      return;
    }
    var ga = new THREE.Group(), gb = new THREE.Group();
    ga.name = node.name; gb.name = node.name;
    ga.position.copy(node.position); ga.rotation.copy(node.rotation); ga.scale.copy(node.scale);
    gb.position.copy(node.position); gb.rotation.copy(node.rotation); gb.scale.copy(node.scale);
    var kidsA = [], kidsB = [];
    node.children.forEach(function(ch){ splitNodeInto(ch, classify, rect, counts, kidsA, kidsB); });
    kidsA.forEach(function(k){ ga.add(k); });
    kidsB.forEach(function(k){ gb.add(k); });
    if (ga.children.length) outA.push(ga);
    if (gb.children.length) outB.push(gb);
  }
  function pickCutTarget(path){
    var minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9;
    path.forEach(function(pt){
      if (pt.x < minX) minX = pt.x; if (pt.x > maxX) maxX = pt.x;
      if (pt.y < minY) minY = pt.y; if (pt.y > maxY) maxY = pt.y;
    });
    var rect = renderer.domElement.getBoundingClientRect();
    var cands = [];
    items.forEach(function(o){
      if (isLocked(o)) return;
      if (tattooFocus && focusSet.indexOf(o) < 0) return; // locked out of the focus, so locked out of cutting too
      var box = new THREE.Box3().setFromObject(o);
      if (box.isEmpty()) return;
      var sx0 = 1e9, sy0 = 1e9, sx1 = -1e9, sy1 = -1e9;
      for (var xi = 0; xi < 2; xi++) for (var yi = 0; yi < 2; yi++) for (var zi = 0; zi < 2; zi++){
        var sp = worldToClient(new THREE.Vector3(xi ? box.max.x : box.min.x, yi ? box.max.y : box.min.y, zi ? box.max.z : box.min.z), rect);
        if (sp.x < sx0) sx0 = sp.x; if (sp.x > sx1) sx1 = sp.x;
        if (sp.y < sy0) sy0 = sp.y; if (sp.y > sy1) sy1 = sp.y;
      }
      if (maxX < sx0 || minX > sx1 || maxY < sy0 || minY > sy1) return;
      var inside = 0;
      path.forEach(function(pt){ if (pt.x >= sx0 && pt.x <= sx1 && pt.y >= sy0 && pt.y <= sy1) inside++; });
      cands.push({ o:o, inside:inside });
    });
    if (!cands.length) return null;
    if (selected && !isLocked(selected)){
      for (var i = 0; i < cands.length; i++) if (cands[i].o === selected) return selected;
    }
    cands.sort(function(a, b){ return b.inside - a.inside; });
    return cands[0].o;
  }
  function applyCut3D(){
    var path = cutPath;
    cutPath = null;
    clearCutOverlay();
    if (!path || path.length < 2) return;
    if (cutPathLen(path) < 12){
      cutSetStatus('That cut was too small to land — drag a bigger loop or a line right across the part. Nothing was changed.');
      showErr('That cut was too small to land — drag a bigger loop or a line right across the part. Nothing was changed.');
      return;
    }
    var target = (selected && !isLocked(selected)) ? selected : pickCutTarget(path);
    if (!target){
      cutSetStatus('That path was drawn over empty ground — nothing there to cut, and nothing was changed. Draw across a part to cut it.');
      showErr('That path was drawn over empty ground — nothing there to cut. Draw across a part to cut it.');
      return;
    }
    var closed = cutPathClosed(path);
    var classify;
    if (closed){
      classify = function(x, y){ return pointInPoly(x, y, path); };
    } else {
      var ext = cutExtended(path, 4000);
      classify = function(x, y){ return cutSideOfLine(x, y, ext); };
    }
    var rect = renderer.domElement.getBoundingClientRect();
    var counts = { a:0, b:0 };
    var kidsA = [], kidsB = [];
    target.updateMatrixWorld(true);
    if (target.isMesh){
      var r0 = splitMeshGeometry(target, classify, rect);
      if (r0){
        counts.a += r0.na; counts.b += r0.nb;
        function mkRoot(g){
          if (!g) return null;
          var mat = Array.isArray(target.material) ? target.material.map(function(mm){ return mm.clone(); }) : (target.material && target.material.clone ? target.material.clone() : target.material);
          var m = new THREE.Mesh(g, mat);
          m.name = target.name; m.castShadow = true; m.receiveShadow = true;
          return m;
        }
        var ra = mkRoot(r0.a), rb = mkRoot(r0.b);
        if (ra) kidsA.push(ra);
        if (rb) kidsB.push(rb);
      }
    } else {
      target.children.forEach(function(ch){ splitNodeInto(ch, classify, rect, counts, kidsA, kidsB); });
    }
    if (!kidsA.length || !kidsB.length || !counts.a || !counts.b){
      // Assume rule fallback: the path was meant to cut the selected part,
      // so split at the path centroid across the part's screen bounds.
      var cx = 0, cy = 0; path.forEach(function(pt){ cx += pt.x; cy += pt.y; }); cx /= path.length; cy /= path.length;
      var spreadX = 0, spreadY = 0; path.forEach(function(pt){ spreadX = Math.max(spreadX, Math.abs(pt.x - cx)); spreadY = Math.max(spreadY, Math.abs(pt.y - cy)); });
      var fb = spreadX >= spreadY ? function(x, y){ return x < cx; } : function(x, y){ return y < cy; };
      counts = { a:0, b:0 }; kidsA = []; kidsB = [];
      if (target.isMesh){
        var r1 = splitMeshGeometry(target, fb, rect);
        if (r1){ counts.a += r1.na; counts.b += r1.nb; var mk2 = function(g){ if (!g) return null; var mat = Array.isArray(target.material) ? target.material.map(function(mm){ return mm.clone(); }) : (target.material && target.material.clone ? target.material.clone() : target.material); var m = new THREE.Mesh(g, mat); m.name = target.name; m.castShadow = true; m.receiveShadow = true; return m; }; var fa = mk2(r1.a), fbb = mk2(r1.b); if (fa) kidsA.push(fa); if (fbb) kidsB.push(fbb); }
      } else {
        target.children.forEach(function(ch){ splitNodeInto(ch, fb, rect, counts, kidsA, kidsB); });
      }
    }
    if (!kidsA.length || !kidsB.length || !counts.a || !counts.b){
      cutSetStatus('That path did not split "' + target.userData.name + '" — ' + (closed
        ? 'the loop needs art on both sides of it: around part of the piece, not the whole thing or empty space.'
        : 'draw the line right across the part so there is art on both sides of it.') + ' Nothing was changed.');
      showErr('That path did not split "' + target.userData.name + '" — it needs art on both sides of the path. Nothing was changed.');
      return;
    }
    if (target.userData.loco && target.userData.loco.playing) locoStop(target, true);
    var smallerSide = counts.a <= counts.b ? 'a' : 'b';
    function makePiece(kids, side){
      var g = new THREE.Group();
      kids.forEach(function(k){ g.add(k); });
      g.position.copy(target.position); g.rotation.copy(target.rotation); g.scale.copy(target.scale);
      g.userData = { id:idSeq++, kind:'cutpiece',
        name: target.userData.name + (side === smallerSide ? ' · cut piece' : ' · piece'),
        colorHex: target.userData.colorHex || '#ffffff', baseRot:[0,0,0] };
      return g;
    }
    var pieceA = makePiece(kidsA, 'a');
    var pieceB = makePiece(kidsB, 'b');
    var pieces = [pieceA, pieceB];
    unregister(target);
    pieces.forEach(function(p){ register(p); });
    var cmd = {
      undo:function(){ pieces.forEach(function(p){ unregister(p); }); register(target); },
      redo:function(){ unregister(target); pieces.forEach(function(p){ register(p); }); }
    };
    lastCutCmd = cmd;
    pushHistory(cmd);
    var smallPiece = smallerSide === 'a' ? pieceA : pieceB;
    setSelection(pieces.slice(), smallPiece);
    refreshChrome();
    cutSetStatus('Cut "' + target.userData.name + '" along your exact path — two pieces, both selected, the cut piece named. Drag them apart with Move, recolor or delete either one, or tap “Put back together” / Undo to restore the original whole.');
    showTray('tray-selected', selSphere);
  }
  var cutStartBtn = document.getElementById('sel-cut-start');
  if (cutStartBtn) cutStartBtn.addEventListener('click', function(){
    if (!selected){ showErr('Select the part to cut first, then draw its path.'); return; }
    if (isLocked(selected)){ lockHint(); return; }
    setTool('cut');
    closeTrays();
    showErr('Cut mode: draw the exact curve across "' + selected.userData.name + '" — a loop cuts a piece out, a line right across splits it in two. The cut lands when your finger lifts.');
  });
  var cutJoinBtn = document.getElementById('sel-cut-join');
  if (cutJoinBtn) cutJoinBtn.addEventListener('click', function(){
    if (lastCutCmd && undoStack.length && undoStack[undoStack.length - 1] === lastCutCmd){
      lastCutCmd = null;
      doUndo();
      cutSetStatus('Put back together — the original part is whole again, skeleton, clips and all.');
    } else {
      showErr('“Put back together” works straight after a cut. Otherwise use Undo (top-left sphere) and step back until the cut is undone.');
    }
  });

  // ---------- Save / Load scene (.json file, no account needed) ----------
  function serializeItem(o){
    var d = { kind:o.userData.kind, name:o.userData.name, colorHex:o.userData.colorHex,
      position:o.position.toArray(),
      rotation:[o.rotation.x, o.rotation.y, o.rotation.z],
      scale:o.scale.toArray() };
    if (o.userData.kind === 'shape') d.shapeId = o.userData.shapeId;
    if (o.userData.kind === 'stroke'){ d.points = o.userData.points; d.paths = strokePaths(o); d.radius = o.userData.radius; }
    if (o.userData.kind === 'mannequin') d.variant = o.userData.mannequinVariant;
    if (o.userData.kind === 'imported'){ d.importB64 = o.userData.importB64; d.importName = o.userData.importName; if (o.userData.importFormat) d.importFormat = o.userData.importFormat; }
    if (o.userData.kind === 'flagcanvas') d.flagSpec = o.userData.flagSpec;
    if (o.userData.kind === 'cutpiece') d.cutChildren = serializeCutChildren(o);
    if (o.userData.editedGeo){ d.editedGeo = true; d.cutChildren = serializeCutChildren(o); d.meshEdits = serializeMeshEdits(o); }
    if (o.userData.tattoos && o.userData.tattoos.length) d.tattoos = o.userData.tattoos;
    if (o.userData.fullBodyTattoo) d.fullBodyTattoo = o.userData.fullBodyTattoo;
    if (o.userData.locked) d.locked = true;
    if (o.userData.loco) d.loco = { mode:o.userData.loco.mode, speed:o.userData.loco.speed,
      playing:!!o.userData.loco.playing, clip:o.userData.loco.clip || null };
    return d;
  }
  // A cut piece has no original file to re-import, so its geometry
  // travels inside the scene file: every child mesh's vertices as
  // base64 float data, plus its transform and material colour.
  function f32ToB64(arr){
    var f = arr instanceof Float32Array ? arr : new Float32Array(arr);
    return bufToB64(f.buffer.slice(f.byteOffset, f.byteOffset + f.byteLength));
  }
  function b64ToF32(b64){
    var buf = b64ToArrayBuffer(b64);
    return new Float32Array(buf);
  }
  function u32ToB64(arr){
    var u = arr instanceof Uint32Array ? arr : new Uint32Array(arr);
    return bufToB64(u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength));
  }
  function b64ToU32(b64){
    return new Uint32Array(b64ToArrayBuffer(b64));
  }
  // Edited geometry (Repair / Smooth) travels per mesh, so a part
  // keeps its own materials, skeleton and clips across save/load —
  // only the vertices change.
  function serializeMeshEdits(root){
    var out = [];
    root.traverse(function(n){
      if (!n.isMesh || !n.geometry || !n.geometry.attributes.position || n.userData.isTattoo) return;
      var geo = n.geometry, rec = { name:n.name || '', attrs:{} };
      Object.keys(geo.attributes).forEach(function(name){
        var attr = geo.attributes[name];
        rec.attrs[name] = { size:attr.itemSize, data:f32ToB64(attr.array) };
      });
      if (geo.index) rec.index = u32ToB64(geo.index.array);
      if (geo.groups && geo.groups.length) rec.groups = geo.groups.map(function(g){ return { start:g.start, count:g.count, materialIndex:g.materialIndex }; });
      out.push(rec);
    });
    return out;
  }
  function applyMeshEdits(root, edits){
    if (!edits || !edits.length) return;
    var meshes = [];
    root.traverse(function(n){ if (n.isMesh && n.geometry && n.geometry.attributes.position && !n.userData.isTattoo) meshes.push(n); });
    if (meshes.length !== edits.length) return;
    meshes.forEach(function(m, i){
      var rec = edits[i], geo = new THREE.BufferGeometry();
      Object.keys(rec.attrs).forEach(function(name){
        geo.setAttribute(name, new THREE.BufferAttribute(b64ToF32(rec.attrs[name].data), rec.attrs[name].size));
      });
      if (rec.index) geo.setIndex(new THREE.BufferAttribute(b64ToU32(rec.index), 1));
      if (rec.groups) rec.groups.forEach(function(g){ geo.addGroup(g.start, g.count, g.materialIndex); });
      m.geometry = geo;
    });
  }
  function serializeCutChildren(root){
    var out = [];
    root.updateMatrixWorld(true);
    var rootInv = new THREE.Matrix4().copy(root.matrixWorld).invert();
    var tmp = new THREE.Matrix4();
    root.traverse(function(n){
      if (!n.isMesh || !n.geometry || !n.geometry.attributes.position || n.userData.isTattoo) return;
      var geo = n.geometry.index ? n.geometry.toNonIndexed() : n.geometry;
      var mat = Array.isArray(n.material) ? n.material[0] : n.material;
      var rec = { name:n.name || '',
        pos: f32ToB64(geo.attributes.position.array),
        colorHex: mat && mat.color ? '#' + mat.color.getHexString() : '#cfd3da',
        matrix: tmp.multiplyMatrices(rootInv, n.matrixWorld).elements.slice() };
      if (geo.attributes.normal) rec.nor = f32ToB64(geo.attributes.normal.array);
      if (geo.attributes.uv) rec.uv = f32ToB64(geo.attributes.uv.array);
      if (geo.attributes.color) rec.col = f32ToB64(geo.attributes.color.array);
      if (mat && mat.map && mat.map.image && typeof mat.map.image.src === 'string' && mat.map.image.src.indexOf('data:') === 0)
        rec.tex = mat.map.image.src;
      out.push(rec);
    });
    return out;
  }
  function buildCutPiece(d){
    var g = new THREE.Group();
    (d.cutChildren || []).forEach(function(rec){
      var geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(b64ToF32(rec.pos), 3));
      if (rec.nor) geo.setAttribute('normal', new THREE.BufferAttribute(b64ToF32(rec.nor), 3));
      else geo.computeVertexNormals();
      if (rec.uv) geo.setAttribute('uv', new THREE.BufferAttribute(b64ToF32(rec.uv), 2));
      var hasCol = !!rec.col;
      if (hasCol) geo.setAttribute('color', new THREE.BufferAttribute(b64ToF32(rec.col), 3));
      var mat = new THREE.MeshStandardMaterial({ color: hasCol ? 0xffffff : (rec.colorHex || '#cfd3da'),
        roughness:0.55, metalness:0.05, vertexColors: hasCol });
      var mesh = new THREE.Mesh(geo, mat);
      mesh.name = rec.name || '';
      if (rec.matrix) mesh.applyMatrix4(new THREE.Matrix4().fromArray(rec.matrix));
      mesh.castShadow = true; mesh.receiveShadow = true;
      if (rec.tex){
        var img = new Image();
        img.onload = function(){
          var tex = new THREE.CanvasTexture(img);
          tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
          mat.map = tex; mat.color.set(0xffffff); mat.vertexColors = false; mat.needsUpdate = true;
        };
        img.src = rec.tex;
      }
      g.add(mesh);
    });
    g.userData = { id:0, kind:'cutpiece', name:d.name || 'Cut piece', colorHex:d.colorHex || '#ffffff', baseRot:[0,0,0] };
    return g;
  }
  function buildShapeMesh(def, hex){
    var mat = makeMaterial(hex);
    if (def.id === 'flag') mat.side = THREE.DoubleSide;
    var mesh = new THREE.Mesh(def.geo(), mat);
    mesh.castShadow = true; mesh.receiveShadow = true;
    if (def.id === 'torus') mesh.rotation.x = Math.PI / 2;
    if (def.id === 'pyramid') mesh.rotation.y = Math.PI / 4;
    mesh.userData = { id:0, kind:'shape', shapeId:def.id, name:def.name, colorHex:hex,
      baseRot:[mesh.rotation.x, mesh.rotation.y, mesh.rotation.z] };
    if (def.id === 'flag'){
      mesh.userData.flag = { base: mesh.geometry.attributes.position.array.slice(),
        phase: Math.random() * Math.PI * 2, width: 2.3 };
    }
    return mesh;
  }
  function buildStrokeMesh(d){
    var rad = d.radius || 0.05;
    var paths = (d.paths && d.paths.length) ? d.paths : [d.points || []];
    var mesh = new THREE.Mesh(buildStrokeGeometry(paths, rad),
      new THREE.MeshStandardMaterial({ color:d.colorHex || currentColor, roughness:0.45, metalness:0.05 }));
    mesh.castShadow = true;
    mesh.userData = { id:0, kind:'stroke', name:'Pen stroke', colorHex:d.colorHex || currentColor,
      points:paths[0] || [], paths:paths, radius:rad, baseRot:[0,0,0] };
    return mesh;
  }
  function buildFromData(d){
    var obj = null;
    if (d.editedGeo && d.kind === 'cutpiece' && d.cutChildren && d.cutChildren.length){
      obj = buildCutPiece(d);
      obj.userData.kind = 'cutpiece';
      obj.userData.editedGeo = true;
    } else if (d.kind === 'shape'){
      var def = null;
      SHAPES.forEach(function(s){ if (s.id === d.shapeId) def = s; });
      obj = buildShapeMesh(def || SHAPES[0], d.colorHex || currentColor);
    } else if (d.kind === 'stroke'){
      obj = buildStrokeMesh(d);
    } else if (d.kind === 'mannequin'){
      obj = buildMannequin(d.variant || 'stand', d.colorHex || currentColor);
    } else if (d.kind === 'flagcanvas'){
      obj = buildFlagCanvas(Object.assign({}, d.flagSpec || {}, { name:d.name }));
    } else if (d.kind === 'cutpiece'){
      obj = buildCutPiece(d);
    } else if (d.kind === 'imported'){
      if (!d.importB64) return Promise.resolve(null);
      return importModelBuffer(b64ToArrayBuffer(d.importB64), d.importName || 'model.glb', d.importB64, null)
        .then(function(g){ if (g) finishLoaded(g, d); return g; });
    }
    if (obj) finishLoaded(obj, d);
    return Promise.resolve(obj);
  }
  function finishLoaded(obj, d){
    obj.userData.id = idSeq++;
    if (d.editedGeo){ obj.userData.editedGeo = true; applyMeshEdits(obj, d.meshEdits); }
    if (d.locked) obj.userData.locked = true;
    if (d.loco) obj.userData.loco = { mode:d.loco.mode || 'idle', speed:d.loco.speed || 1,
      playing:!!d.loco.playing, clip:d.loco.clip || null };
    if (d.name) obj.userData.name = d.name;
    if (d.position) obj.position.fromArray(d.position);
    if (d.rotation) obj.rotation.set(d.rotation[0], d.rotation[1], d.rotation[2]);
    if (d.scale) obj.scale.fromArray(d.scale);
    if (d.tattoos && d.tattoos.length){
      obj.userData.tattoos = d.tattoos;
      d.tattoos.forEach(function(t){ attachTattoo(obj, t); });
    }
    if (d.fullBodyTattoo && d.fullBodyTattoo.image){
      // Wrap re-applies once the part is in the scene; applyFullBodyWrap is
      // async on the image, so deferring a tick is enough and safe if the
      // part is registered right after (loadScene registers synchronously
      // in the same turn for built parts, imported .glb parts register
      // in their promise — the wrap checks membership at image load).
      var wrapData = d.fullBodyTattoo;
      setTimeout(function(){ applyFullBodyWrap(obj, wrapData.image, wrapData.name); }, 0);
    }
  }
  // ---------- Remembered scene file name ----------
  // A loaded scene keeps its file name here, so the next Save downloads
  // under that same name with no retyping. The name is also shown (and
  // editable) in the Files tray's File name field.
  var DEFAULT_SCENE_NAME = 'mesh-maker-scene.json';
  var currentSceneFileName = DEFAULT_SCENE_NAME;
  var sceneNameFromLoad = false;
  var sceneNameInput = document.getElementById('scene-name');
  var sceneNameStatus = document.getElementById('scene-name-status');
  var btnSave = document.getElementById('btn-save');
  function sanitizeSceneFileName(name){
    var s = String(name == null ? '' : name).trim();
    s = s.split(/[\\/]/).pop(); // keep just the file name, no folder part
    s = s.replace(/[<>:"|?*]/g, '').trim();
    if (!s || s === '.' || s === '..') return DEFAULT_SCENE_NAME;
    if (!/\.json$/i.test(s)) s += '.json';
    return s;
  }
  function sceneBaseName(){
    return currentSceneFileName.replace(/\.json$/i, '');
  }
  function refreshSceneNameUI(){
    if (sceneNameInput && document.activeElement !== sceneNameInput) sceneNameInput.value = currentSceneFileName;
    if (btnSave){
      btnSave.setAttribute('aria-label', 'Save scene as ' + currentSceneFileName);
      var tip = btnSave.querySelector('.tip');
      if (tip) tip.textContent = 'Save scene as ' + currentSceneFileName;
    }
    if (sceneNameStatus){
      sceneNameStatus.textContent = 'Save name: ' + currentSceneFileName;
    }
  }
  function setCurrentSceneFileName(name, fromLoad){
    currentSceneFileName = sanitizeSceneFileName(name);
    sceneNameFromLoad = !!fromLoad;
    refreshSceneNameUI();
  }
  if (sceneNameInput){
    // Commit the typed name when the field is left (or Enter is pressed),
    // so later saves keep using it without anyone retyping it.
    sceneNameInput.addEventListener('change', function(){ setCurrentSceneFileName(sceneNameInput.value, true); sceneNameInput.value = currentSceneFileName; });
    sceneNameInput.addEventListener('keydown', function(e){ if (e.key === 'Enter'){ e.preventDefault(); sceneNameInput.blur(); } });
  }
  refreshSceneNameUI();

  function loadScene(data, fileName){
    if (!data || !Array.isArray(data.items)){ showErr('That file is not a Mesh Maker scene.'); return; }
    var prevName = currentSceneFileName, prevFromLoad = sceneNameFromLoad;
    var newName = fileName ? sanitizeSceneFileName(fileName)
      : (data.fileName ? sanitizeSceneFileName(data.fileName) : prevName);
    setCurrentSceneFileName(newName, !!fileName || !!data.fileName);
    var oldItems = items.slice();
    setSelection([], null);
    oldItems.forEach(function(o){ unregister(o); });
    var slots = new Array(data.items.length).fill(null);
    var jobs = data.items.map(function(d, i){
      return Promise.resolve().then(function(){ return buildFromData(d); })
        .then(function(obj){ slots[i] = obj; })
        .catch(function(){ slots[i] = null; });
    });
    return Promise.all(jobs).then(function(){
      var built = slots.filter(Boolean);
      built.forEach(function(o){ register(o); });
      pushHistory({
        undo:function(){ built.forEach(function(o){ unregister(o); }); oldItems.forEach(function(o){ register(o); }); setCurrentSceneFileName(prevName, prevFromLoad); },
        redo:function(){ oldItems.forEach(function(o){ unregister(o); }); built.forEach(function(o){ register(o); }); setCurrentSceneFileName(newName, !!fileName || !!data.fileName); }
      });
      if (built.length) setSelection([built[built.length - 1]], built[built.length - 1]);
      refreshChrome();
    });
  }
  btnSave.addEventListener('click', function(){
    // Save under the remembered name: the loaded file's name, or whatever
    // is currently in the File name field if it was changed there.
    var nameToSave = sanitizeSceneFileName(sceneNameInput ? sceneNameInput.value : currentSceneFileName);
    setCurrentSceneFileName(nameToSave, true);
    if (sceneNameInput) sceneNameInput.value = currentSceneFileName;
    var data = { app:'Mesh Maker 1.0', version:1, savedAt:new Date().toISOString(), fileName:currentSceneFileName,
      items: items.map(serializeItem) };
    downloadBlob(new Blob([JSON.stringify(data, null, 1)], { type:'application/json' }), currentSceneFileName);
  });
  var loadInput = document.getElementById('file-load');
  document.getElementById('btn-load').addEventListener('click', function(){ loadInput.click(); });
  loadInput.addEventListener('change', function(){
    var files = Array.prototype.slice.call(loadInput.files || []);
    loadInput.value = '';
    if (!files.length) return;
    // One door, every format: a Mesh Maker scene (.json) replaces the
    // scene; a model (.glb / .gltf / .obj / .stl / .ply, with an .mtl
    // riding along for an .obj's colors) is added as a part; a Flag
    // Canvas export and a Tattesh file (.json) are recognised and
    // routed to their own importers. Files are handled in turn, so a
    // scene and the models for it can be picked together.
    var chain = Promise.resolve();
    var babFiles = files.filter(function(f){ return /\.bab$/i.test(f.name); });
    babFiles.forEach(function(f){
      chain = chain.then(function(){
        return f.arrayBuffer().then(function(buf){
          var entries = babUnzipStored(buf);
          if (!entries || !entries['beast.glb']){ showErr('"' + f.name + '" is not a Build-A-Beast .bab package.'); return null; }
          var glb = entries['beast.glb'];
          return importModelBuffer(glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength), f.name.replace(/\.bab$/i, '.glb'), bufToB64(glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength)), null)
            .then(function(g){ if (g) placeImported(g); });
        }).catch(function(){ showErr('Could not read "' + f.name + '".'); });
      });
    });
    var modelFiles = files.filter(function(f){ return isModelFile(f.name) || /\.mtl$/i.test(f.name); });
    var jsonFiles = files.filter(function(f){ return /\.json$/i.test(f.name) || f.type === 'application/json'; });
    files.forEach(function(f){
      if (modelFiles.indexOf(f) < 0 && jsonFiles.indexOf(f) < 0 && babFiles.indexOf(f) < 0)
        showErr('"' + f.name + '" is not a file Mesh Maker loads — scenes are .json; models are .glb, .gltf, .obj, .stl, .ply.');
    });
    jsonFiles.forEach(function(f){
      chain = chain.then(function(){
        return f.text().then(function(txt){
          var data;
          try { data = JSON.parse(txt); }
          catch(e){ showErr('"' + f.name + '" is not valid JSON.'); return null; }
          var base = f.name.replace(/\.[^.]+$/, '');
          if (data && data.app === 'Tattesh') return importTatteshData(data, base, selected);
          if (data && Array.isArray(data.items)) return loadScene(data, f.name);
          if (data && (data.tattoos || data.part)) return importTatteshData(data, base, selected);
          if (data && (data.shape || data.points || data.image || data.width)){ addFlagCanvas(flagSpecFromExport(data, base)); return null; }
          showErr('"' + f.name + '" is not a Mesh Maker scene, a Flag Canvas export, or a Tattesh file.');
          return null;
        }).catch(function(){ showErr('Could not read "' + f.name + '".'); });
      });
    });
    if (modelFiles.length) chain = chain.then(function(){ return importModelFiles(modelFiles); });
    return chain;
  });

  // ---------- Export .glb (built-in writer; no extra panels) ----------
  function imageToPngBuffer(img){
    return new Promise(function(res){
      try {
        var c = document.createElement('canvas');
        c.width = img.naturalWidth || img.width; c.height = img.naturalHeight || img.height;
        if (!c.width || !c.height){ res(null); return; }
        var ctx = c.getContext('2d');
        ctx.translate(0, c.height); ctx.scale(1, -1); // glTF textures are not Y-flipped
        ctx.drawImage(img, 0, 0);
        c.toBlob(function(b){
          if (!b){ res(null); return; }
          b.arrayBuffer().then(function(ab){ res(ab); }, function(){ res(null); });
        }, 'image/png');
      } catch(e){ res(null); }
    });
  }
  async function exportGLB(roots, filename, asText){
    // The untouched-original shortcut is .glb-only: for .gltf text (or
    // any model that came in as another format) the generic builder
    // below does the work, so the export always matches the format asked.
    if (!asText && roots.length === 1 && roots[0].userData.importB64 &&
        (!roots[0].userData.importFormat || roots[0].userData.importFormat === 'glb')){
      downloadBlob(new Blob([b64ToArrayBuffer(roots[0].userData.importB64)], { type:'model/gltf-binary' }), filename);
      return;
    }
    if (!roots.length){ showErr('Nothing to export yet.'); return; }
    scene.updateMatrixWorld(true);
    var meshes = [];
    roots.forEach(function(r){ r.traverse(function(n){
      if (n.isMesh && n.geometry && n.geometry.attributes.position) meshes.push(n);
    }); });
    if (!meshes.length){ showErr('Nothing to export yet.'); return; }
    var binParts = [], binLen = 0, bufferViews = [], accessors = [];
    function pushBin(arr){
      var view = { buffer:0, byteOffset:binLen, byteLength:arr.byteLength };
      bufferViews.push(view); binParts.push(arr); binLen += arr.byteLength;
      var pad = (4 - (arr.byteLength % 4)) % 4;
      if (pad){ binParts.push(new Uint8Array(pad)); binLen += pad; }
      return bufferViews.length - 1;
    }
    var materials = [], matKeys = {}, images = [], textures = [];
    var meshDefs = [], nodes = [];
    for (var mi = 0; mi < meshes.length; mi++){
      var mesh = meshes[mi];
      var mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      var col = (mat && mat.color) ? mat.color : { r:1, g:1, b:1 };
      var key = [col.r, col.g, col.b, mat ? mat.roughness : 1, mat ? mat.metalness : 0,
        mat && mat.side === THREE.DoubleSide ? 'd' : 's',
        mat && mat.transparent ? 't' : 'o',
        mat && mat.map ? mat.map.uuid : ''].join('|');
      var matIdx = matKeys[key];
      if (matIdx === undefined){
        var pbr = { baseColorFactor:[col.r, col.g, col.b, mat && mat.transparent ? (mat.opacity != null ? mat.opacity : 1) : 1],
          metallicFactor: mat && mat.metalness != null ? mat.metalness : 0,
          roughnessFactor: mat && mat.roughness != null ? mat.roughness : 1 };
        if (mat && mat.map && mat.map.image){
          var png = await imageToPngBuffer(mat.map.image);
          if (png){
            var bv = pushBin(new Uint8Array(png));
            images.push({ mimeType:'image/png', bufferView:bv });
            textures.push({ sampler:0, source:images.length - 1 });
            pbr.baseColorTexture = { index:textures.length - 1 };
          }
        }
        var mDef = { pbrMetallicRoughness:pbr };
        if (mat && mat.side === THREE.DoubleSide) mDef.doubleSided = true;
        if (mat && mat.transparent) mDef.alphaMode = 'BLEND';
        matIdx = materials.length;
        materials.push(mDef);
        matKeys[key] = matIdx;
      }
      var geo = mesh.geometry;
      var posAttr = geo.attributes.position;
      var posArr = posAttr.array instanceof Float32Array ? posAttr.array : new Float32Array(posAttr.array);
      var min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
      for (var vi = 0; vi < posArr.length; vi += 3){
        for (var k = 0; k < 3; k++){
          var v = posArr[vi + k];
          if (v < min[k]) min[k] = v;
          if (v > max[k]) max[k] = v;
        }
      }
      var prim = { attributes:{}, material:matIdx, mode:4 };
      prim.attributes.POSITION = accessors.length;
      accessors.push({ bufferView:pushBin(posArr), componentType:5126, count:posAttr.count, type:'VEC3', min:min, max:max });
      if (geo.attributes.normal){
        var nArr = geo.attributes.normal.array instanceof Float32Array ? geo.attributes.normal.array : new Float32Array(geo.attributes.normal.array);
        prim.attributes.NORMAL = accessors.length;
        accessors.push({ bufferView:pushBin(nArr), componentType:5126, count:geo.attributes.normal.count, type:'VEC3' });
      }
      if (geo.attributes.uv && textures.length){
        var uArr = geo.attributes.uv.array instanceof Float32Array ? geo.attributes.uv.array : new Float32Array(geo.attributes.uv.array);
        prim.attributes.TEXCOORD_0 = accessors.length;
        accessors.push({ bufferView:pushBin(uArr), componentType:5126, count:geo.attributes.uv.count, type:'VEC2' });
      }
      if (geo.index){
        var iArr = geo.index.array;
        prim.indices = accessors.length;
        accessors.push({ bufferView:pushBin(iArr),
          componentType: iArr instanceof Uint32Array ? 5125 : 5123, count:geo.index.count, type:'SCALAR' });
      }
      meshDefs.push({ primitives:[prim] });
      nodes.push({ name: mesh.name || mesh.userData.name || 'part', mesh: meshDefs.length - 1,
        matrix: mesh.matrixWorld.elements.slice() });
    }
    var gltf = { asset:{ version:'2.0', generator:'Mesh Maker 1.0' },
      scene:0, scenes:[{ nodes: nodes.map(function(_, i){ return i; }) }],
      nodes:nodes, meshes:meshDefs, materials:materials,
      accessors:accessors, bufferViews:bufferViews, buffers:[{ byteLength:binLen }] };
    if (images.length){
      gltf.images = images; gltf.textures = textures;
      gltf.samplers = [{ magFilter:9729, minFilter:9729, wrapS:10497, wrapT:10497 }];
    }
    var jsonBytes = new TextEncoder().encode(JSON.stringify(gltf));
    var jsonPad = (4 - (jsonBytes.length % 4)) % 4;
    var bin = new Uint8Array(binLen);
    var off = 0;
    binParts.forEach(function(p){ bin.set(p, off); off += p.byteLength; });
    if (asText){
      // .gltf: the same document as JSON text, its one buffer carried
      // inside as a data URI, so the file stands alone anywhere.
      var textJson = JSON.parse(JSON.stringify(gltf));
      textJson.buffers = [{ byteLength:binLen, uri:'data:application/octet-stream;base64,' + bufToB64(bin.buffer) }];
      downloadBlob(new Blob([JSON.stringify(textJson)], { type:'model/gltf+json' }), filename);
      return;
    }
    var total = 12 + 8 + jsonBytes.length + jsonPad + 8 + binLen;
    var out = new Uint8Array(total);
    var dv = new DataView(out.buffer);
    dv.setUint32(0, 0x46546C67, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true);
    dv.setUint32(12, jsonBytes.length + jsonPad, true); dv.setUint32(16, 0x4E4F534A, true);
    out.set(jsonBytes, 20);
    for (var pi = 0; pi < jsonPad; pi++) out[20 + jsonBytes.length + pi] = 0x20;
    var binStart = 20 + jsonBytes.length + jsonPad;
    dv.setUint32(binStart, binLen, true); dv.setUint32(binStart + 4, 0x004E4942, true);
    out.set(bin, binStart + 8);
    downloadBlob(new Blob([out], { type:'model/gltf-binary' }), filename);
  }
  function safeFileName(name){
    var s = String(name || 'mesh-part').replace(/[^\w\- ]+/g, '').trim();
    return (s || 'mesh-part') + '.glb';
  }
  // ---------- Export writers: .obj (+ .mtl), .stl, .ply ----------
  // .glb / .gltf come from the glTF writer above; these three are
  // written by hand from the same scene, with each part's world
  // transform baked in. Tattoos are skipped here — they are image
  // decals, and these formats carry geometry, not decals (the .glb /
  // .gltf / scene .json exports keep them).
  function collectExportMeshes(roots){
    scene.updateMatrixWorld(true);
    var meshes = [];
    roots.forEach(function(r){ r.traverse(function(n){
      if (n.isMesh && n.geometry && n.geometry.attributes.position && !n.userData.isTattoo) meshes.push(n);
    }); });
    return meshes;
  }
  function exportMeshData(roots){
    var out = [];
    var v = new THREE.Vector3(), nv = new THREE.Vector3();
    collectExportMeshes(roots).forEach(function(mesh){
      var geo = mesh.geometry;
      var posA = geo.attributes.position;
      var norA = geo.attributes.normal || null;
      var uvA = geo.attributes.uv || null;
      var colA = geo.attributes.color || null;
      var mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      var mcol = null;
      if (!colA && mat && mat.color) mcol = mat.color.clone().convertLinearToSRGB();
      var nm = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
      var idx = geo.index ? geo.index.array : null;
      var count = idx ? idx.length : posA.count;
      function corner(ci){
        var vi = idx ? idx[ci] : ci;
        v.fromBufferAttribute(posA, vi).applyMatrix4(mesh.matrixWorld);
        var c = { p:[v.x, v.y, v.z] };
        if (norA){ nv.fromBufferAttribute(norA, vi).applyMatrix3(nm).normalize(); c.n = [nv.x, nv.y, nv.z]; }
        if (uvA) c.uv = [uvA.getX(vi), uvA.getY(vi)];
        if (colA) c.col = [colA.getX(vi), colA.getY(vi), colA.getZ(vi)];
        else if (mcol) c.col = [mcol.r, mcol.g, mcol.b];
        return c;
      }
      var tris = [];
      for (var i = 0; i + 2 < count; i += 3) tris.push([corner(i), corner(i + 1), corner(i + 2)]);
      if (tris.length) out.push({
        name: mesh.name || (mesh.parent && mesh.parent.userData && mesh.parent.userData.name) || 'part',
        material: mat, tris: tris });
    });
    return out;
  }
  function fmtNum(x){ return Math.round(x * 100000) / 100000; }
  function exportOBJ(roots, baseName){
    var data = exportMeshData(roots);
    if (!data.length){ showErr('Nothing to export yet.'); return false; }
    var mtlByKey = {}, mtlDefs = [];
    function matName(mat){
      var col = (mat && mat.color) ? mat.color.clone().convertLinearToSRGB() : { r:0.8, g:0.8, b:0.85 };
      var key = col.r + ',' + col.g + ',' + col.b;
      if (!(key in mtlByKey)){
        mtlByKey[key] = 'mat' + mtlDefs.length;
        mtlDefs.push({ name:mtlByKey[key], col:col });
      }
      return mtlByKey[key];
    }
    var lines = ['# Exported from Mesh Maker 1.0', 'mtllib ' + baseName + '.mtl'];
    var off = 1;
    data.forEach(function(md){
      lines.push('o ' + String(md.name).replace(/\s+/g, '_'));
      lines.push('usemtl ' + matName(md.material));
      md.tris.forEach(function(tri){
        tri.forEach(function(c){
          var col = c.col || [1, 1, 1];
          lines.push('v ' + fmtNum(c.p[0]) + ' ' + fmtNum(c.p[1]) + ' ' + fmtNum(c.p[2]) + ' ' + fmtNum(col[0]) + ' ' + fmtNum(col[1]) + ' ' + fmtNum(col[2]));
          if (c.n) lines.push('vn ' + fmtNum(c.n[0]) + ' ' + fmtNum(c.n[1]) + ' ' + fmtNum(c.n[2]));
          if (c.uv) lines.push('vt ' + fmtNum(c.uv[0]) + ' ' + fmtNum(c.uv[1]));
        });
      });
      var vi = off;
      md.tris.forEach(function(tri){
        var f = 'f';
        tri.forEach(function(c){
          var tok = ' ' + vi;
          if (c.uv && c.n) tok += '/' + vi + '/' + vi;
          else if (c.uv) tok += '/' + vi;
          else if (c.n) tok += '//' + vi;
          f += tok; vi++;
        });
        lines.push(f);
      });
      off = vi;
    });
    var mtlLines = ['# Mesh Maker 1.0 materials'];
    mtlDefs.forEach(function(d){
      mtlLines.push('newmtl ' + d.name);
      mtlLines.push('Kd ' + fmtNum(d.col.r) + ' ' + fmtNum(d.col.g) + ' ' + fmtNum(d.col.b));
      mtlLines.push('Ka 0.1 0.1 0.1');
      mtlLines.push('Ks 0.2 0.2 0.2');
      mtlLines.push('Ns 24');
    });
    downloadBlob(new Blob([lines.join('\n')], { type:'text/plain' }), baseName + '.obj');
    downloadBlob(new Blob([mtlLines.join('\n')], { type:'text/plain' }), baseName + '.mtl');
    return true;
  }
  function exportSTL(roots, filename){
    var data = exportMeshData(roots);
    var total = 0;
    data.forEach(function(md){ total += md.tris.length; });
    if (!total){ showErr('Nothing to export yet.'); return false; }
    var buf = new ArrayBuffer(84 + total * 50);
    var dv = new DataView(buf);
    dv.setUint32(80, total, true);
    var off = 84;
    var a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(),
        ab = new THREE.Vector3(), ac = new THREE.Vector3(), n = new THREE.Vector3();
    data.forEach(function(md){
      md.tris.forEach(function(tri){
        a.fromArray(tri[0].p); b.fromArray(tri[1].p); c.fromArray(tri[2].p);
        ab.subVectors(b, a); ac.subVectors(c, a); n.crossVectors(ab, ac);
        if (n.lengthSq() > 0) n.normalize();
        dv.setFloat32(off, n.x, true); dv.setFloat32(off + 4, n.y, true); dv.setFloat32(off + 8, n.z, true); off += 12;
        tri.forEach(function(cn){
          dv.setFloat32(off, cn.p[0], true); dv.setFloat32(off + 4, cn.p[1], true); dv.setFloat32(off + 8, cn.p[2], true); off += 12;
        });
        dv.setUint16(off, 0, true); off += 2;
      });
    });
    downloadBlob(new Blob([buf], { type:'model/stl' }), filename);
    return true;
  }
  function exportPLY(roots, filename){
    var data = exportMeshData(roots);
    var vCount = 0, fCount = 0;
    data.forEach(function(md){ fCount += md.tris.length; vCount += md.tris.length * 3; });
    if (!fCount){ showErr('Nothing to export yet.'); return false; }
    var lines = ['ply', 'format ascii 1.0', 'comment Exported from Mesh Maker 1.0',
      'element vertex ' + vCount,
      'property float x', 'property float y', 'property float z',
      'property float nx', 'property float ny', 'property float nz',
      'property uchar red', 'property uchar green', 'property uchar blue',
      'element face ' + fCount,
      'property list uchar int vertex_indices', 'end_header'];
    function chan(x){ return Math.round(Math.max(0, Math.min(1, x)) * 255); }
    data.forEach(function(md){
      md.tris.forEach(function(tri){
        tri.forEach(function(c){
          var n = c.n || [0, 1, 0];
          var col = c.col || [1, 1, 1];
          lines.push(fmtNum(c.p[0]) + ' ' + fmtNum(c.p[1]) + ' ' + fmtNum(c.p[2]) + ' ' +
            fmtNum(n[0]) + ' ' + fmtNum(n[1]) + ' ' + fmtNum(n[2]) + ' ' +
            chan(col[0]) + ' ' + chan(col[1]) + ' ' + chan(col[2]));
        });
      });
    });
    var vi = 0;
    data.forEach(function(md){
      md.tris.forEach(function(){
        lines.push('3 ' + vi + ' ' + (vi + 1) + ' ' + (vi + 2));
        vi += 3;
      });
    });
    downloadBlob(new Blob([lines.join('\n')], { type:'text/plain' }), filename);
    return true;
  }

  // ---------- Export format choice + dispatch ----------
  var exportFormat = 'glb';
  var EXPORT_MIME = { glb:'model/gltf-binary', gltf:'model/gltf+json', obj:'text/plain', stl:'model/stl', ply:'text/plain' };
  function safeBaseName(name){
    var s = String(name || 'mesh-part').replace(/[^\w\- ]+/g, '').trim();
    return s || 'mesh-part';
  }
  function ioStatus(msg){
    var elx = document.getElementById('io-status');
    if (elx) elx.textContent = msg || '';
  }
  function refreshExportUI(){
    document.querySelectorAll('.export-fmt').forEach(function(b){
      b.setAttribute('aria-pressed', b.dataset.fmt === exportFormat ? 'true' : 'false');
    });
    document.querySelectorAll('.btn-export-sel').forEach(function(b){
      if (b.classList.contains('orb')){
        b.setAttribute('aria-label', 'Export selected (.' + exportFormat + ')');
        var tip = b.querySelector('.tip');
        if (tip) tip.textContent = 'Export selected (.' + exportFormat + ')';
      } else {
        setChipLabel(b, 'Export selected (.' + exportFormat + ')');
      }
    });
    var allBtn = document.getElementById('btn-export-scene');
    if (allBtn){
      allBtn.setAttribute('aria-label', 'Export whole scene (.' + exportFormat + ')');
      var tip2 = allBtn.querySelector('.tip');
      if (tip2) tip2.textContent = 'Export whole scene (.' + exportFormat + ')';
    }
  }
  document.querySelectorAll('.export-fmt').forEach(function(b){
    b.addEventListener('click', function(){ exportFormat = b.dataset.fmt; refreshExportUI(); });
  });
  // ---------- .bab — Build-A-Beast's own export ----------
  // A .bab is a plain ZIP (stored, no compression tricks) holding
  // beast.glb (the model every 3D tool can import) and beast.json
  // (the build sheet: parts, kinds, colors, placement, locomotion).
  // Any tool can unzip it and take the .glb; Build-A-Beast reads the
  // whole package back in through Load / Import.
  function babCrc32(bytes){
    var table = babCrc32._t;
    if (!table){
      table = babCrc32._t = [];
      for (var n = 0; n < 256; n++){
        var c = n;
        for (var k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
        table[n] = c >>> 0;
      }
    }
    var crc = 0xFFFFFFFF;
    for (var i = 0; i < bytes.length; i++) crc = table[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }
  function babZipStored(entries){
    var enc = new TextEncoder();
    var chunks = [], central = [], offset = 0;
    entries.forEach(function(e){
      var nameBytes = enc.encode(e.name);
      var data = e.data instanceof Uint8Array ? e.data : new Uint8Array(e.data);
      var crc = babCrc32(data);
      var local = new DataView(new ArrayBuffer(30));
      local.setUint32(0, 0x04034b50, true); local.setUint16(4, 20, true);
      local.setUint16(8, 0, true); local.setUint32(14, crc, true);
      local.setUint32(18, data.length, true); local.setUint32(22, data.length, true);
      local.setUint16(26, nameBytes.length, true);
      chunks.push(new Uint8Array(local.buffer), nameBytes, data);
      var cen = new DataView(new ArrayBuffer(46));
      cen.setUint32(0, 0x02014b50, true); cen.setUint16(4, 20, true); cen.setUint16(6, 20, true);
      cen.setUint32(16, crc, true); cen.setUint32(20, data.length, true); cen.setUint32(24, data.length, true);
      cen.setUint16(28, nameBytes.length, true); cen.setUint32(42, offset, true);
      central.push(new Uint8Array(cen.buffer), nameBytes);
      offset += 30 + nameBytes.length + data.length;
    });
    var cenSize = central.reduce(function(s, c){ return s + c.length; }, 0);
    var end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, entries.length, true); end.setUint16(10, entries.length, true);
    end.setUint32(12, cenSize, true); end.setUint32(16, offset, true);
    return new Blob(chunks.concat(central, [new Uint8Array(end.buffer)]), { type:'application/vnd.crumbsvault.bab+zip' });
  }
  function babUnzipStored(buf){
    var bytes = new Uint8Array(buf), view = new DataView(buf), out = {}, pos = 0;
    while (pos + 30 <= bytes.length && view.getUint32(pos, true) === 0x04034b50){
      var method = view.getUint16(pos + 8, true);
      var size = view.getUint32(pos + 18, true);
      var nameLen = view.getUint16(pos + 26, true), extraLen = view.getUint16(pos + 28, true);
      var name = new TextDecoder().decode(bytes.subarray(pos + 30, pos + 30 + nameLen));
      var start = pos + 30 + nameLen + extraLen;
      if (method !== 0) return null;
      out[name] = bytes.slice(start, start + size);
      pos = start + size;
    }
    return out;
  }
  async function exportBAB(roots, baseName){
    _babCapture = {};
    await exportGLB(roots, 'beast.glb');
    var cap = _babCapture; _babCapture = null;
    if (!cap || !cap.blob){ showErr('Nothing to export yet.'); return false; }
    var glbBytes = new Uint8Array(await cap.blob.arrayBuffer());
    var sheet = {
      format:'build-a-beast', version:1, name:baseName,
      exported:new Date().toISOString(),
      model:'beast.glb',
      parts:roots.map(function(r){
        return { name:r.userData.name, kind:r.userData.kind, colorHex:r.userData.colorHex,
          position:r.position.toArray(), rotation:[r.rotation.x, r.rotation.y, r.rotation.z],
          scale:r.scale.toArray(), loco:r.userData.loco || null,
          tattoos:(r.userData.tattoos || []).length };
      })
    };
    var zip = babZipStored([
      { name:'beast.json', data:new TextEncoder().encode(JSON.stringify(sheet, null, 2)) },
      { name:'beast.glb', data:glbBytes }
    ]);
    downloadBlob(zip, baseName + '.bab');
    return true;
  }
  function doExport(roots, baseName){
    if (!roots.length){ showErr('Nothing to export yet.'); return; }
    // A model that came in as a file, exported again in that same
    // format, goes back out as its original file, untouched — the
    // long-standing .glb behaviour, now true for every format.
    if (roots.length === 1 && roots[0].userData.importB64){
      var srcFmt = (roots[0].userData.importFormat || 'glb').toLowerCase();
      if (srcFmt === exportFormat){
        downloadBlob(new Blob([b64ToArrayBuffer(roots[0].userData.importB64)],
          { type: EXPORT_MIME[exportFormat] || 'application/octet-stream' }), baseName + '.' + exportFormat);
        ioStatus('Exported "' + roots[0].userData.name + '" as .' + exportFormat + ' — its original file, untouched.');
        return;
      }
    }
    var ok = true;
    if (exportFormat === 'bab'){ exportBAB(roots, baseName); return; }
    else if (exportFormat === 'glb') exportGLB(roots, baseName + '.glb');
    else if (exportFormat === 'gltf') exportGLB(roots, baseName + '.gltf', true);
    else if (exportFormat === 'obj') ok = exportOBJ(roots, baseName);
    else if (exportFormat === 'stl') ok = exportSTL(roots, baseName + '.stl');
    else if (exportFormat === 'ply') ok = exportPLY(roots, baseName + '.ply');
    if (ok) ioStatus('Exported ' + (roots.length === 1 ? '"' + (roots[0].userData.name || 'part') + '"' : roots.length + ' parts') +
      ' as .' + exportFormat + (exportFormat === 'obj' ? ' — plus its .mtl materials file.' : '.'));
  }
  document.querySelectorAll('.btn-export-sel').forEach(function(b){
    b.addEventListener('click', function(){
      if (!selection.length){ showErr('Select a part first, then export it.'); return; }
      doExport(selection.slice(), safeBaseName(selection.length > 1 ? 'selected-parts' : selected.userData.name));
    });
  });
  document.getElementById('btn-export-scene').addEventListener('click', function(){
    doExport(items.slice(), safeBaseName(sceneBaseName()));
  });
  refreshExportUI();

  // ---------- Icon spheres with hover labels ----------
  // Word chips become icon spheres: the icon (or thumbnail, or the
  // number itself for value chips) sits in the sphere, and the words
  // ride as a floating label that shows on hover or keyboard focus.
  function chipIconSVG(label){
    var l = label.toLowerCase();
    function p(d){ return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + d + '"/></svg>'; }
    if (/unlock/.test(l)) return p('M7 11V7a5 5 0 0 1 9.9-1M5 11h14v10H5z');
    if (/lock/.test(l)) return p('M7 11V7a5 5 0 0 1 10 0v4M5 11h14v10H5z');
    if (/delete|remove|erase/.test(l)) return p('M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6');
    if (/duplicate|copy/.test(l)) return p('M9 9h11v11H9zM5 15V4h11');
    if (/mirror|symmetrize/.test(l)) return p('M12 3v18M8 7L4 12l4 5M16 7l4 5-4 5');
    if (/repair/.test(l)) return p('M14 7a4 4 0 0 1 5.6-3.6L16 7l1 3 3.6-1A4 4 0 0 1 17 14l-7.5 7.5a2.1 2.1 0 0 1-3-3L14 11');
    if (/smooth/.test(l)) return p('M3 14c3-6 6-6 9 0s6 6 9 0M3 19c3-6 6-6 9 0s6 6 9 0');
    if (/separate/.test(l)) return p('M12 3v18M8 8H4M8 16H4M16 8h4M16 16h4');
    if (/tour/.test(l)) return p('M12 21s-7-5.5-7-11a7 7 0 0 1 14 0c0 5.5-7 11-7 11ZM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z');
    if (/hints/.test(l)) return p('M9.5 9a2.5 2.5 0 1 1 3.4 2.3c-.7.3-.9.8-.9 1.7M12 17.5h.01');
    if (/cut/.test(l)) return p('M6 6l12 12M18 6L6 18M6 4a2 2 0 1 0 0 4 2 2 0 0 0 0-4M6 16a2 2 0 1 0 0 4 2 2 0 0 0 0-4');
    if (/export/.test(l)) return p('M12 15V4M7 9l5-5 5 5M5 20h14');
    if (/import|load/.test(l)) return p('M12 4v11M7 10l5 5 5-5M5 20h14');
    if (/save/.test(l)) return p('M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6');
    if (/ground/.test(l)) return p('M12 4v10M7 10l5 5 5-5M4 20h16');
    if (/height|raise/.test(l)) return p('M12 20V6M6 11l6-6 6 6M4 20h16');
    if (/lower/.test(l)) return p('M12 4v14M6 13l6 6 6-6');
    if (/position|set/.test(l)) return p('M12 21s-7-6-7-11a7 7 0 0 1 14 0c0 5-7 11-7 11M12 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4');
    if (/select all/.test(l)) return p('M4 4h16v16H4zM8 12l3 3 5-6');
    if (/clear/.test(l)) return p('M6 6l12 12M18 6L6 18');
    if (/pause/.test(l)) return p('M8 5v14M16 5v14');
    if (/play/.test(l)) return p('M7 5l12 7-12 7z');
    if (/stop/.test(l)) return p('M7 7h10v10H7z');
    if (/turn|rotate|face|tilt/.test(l)) return p('M20 12a8 8 0 1 1-2.3-5.6M20 4v4h-4');
    if (/tattoo/.test(l)) return p('M12 21c-4-3-7-6.5-7-10a7 7 0 0 1 14 0c0 3.5-3 7-7 10M12 8v6M9 11h6');
    if (/release/.test(l)) return p('M5 12h14M13 6l6 6-6 6');
    if (/keep/.test(l)) return p('M5 12l4 4 10-10');
    if (/blank/.test(l)) return p('M6 3h9l4 4v14H6z');
    if (/color/.test(l)) return p('M12 3a9 9 0 1 0 0 18c1.5 0 2-1 2-2s-.5-1.5.5-2.5S17 15 19 13.5A9 9 0 0 0 12 3M8 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3M13 7a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3');
    if (/fwd|forward/.test(l)) return p('M12 19V5M6 11l6-6 6 6');
    if (/back/.test(l)) return p('M12 5v14M6 13l6 6 6-6');
    if (/left/.test(l)) return p('M19 12H5M11 6l-6 6 6 6');
    if (/right/.test(l)) return p('M5 12h14M13 6l6 6-6 6');
    if (/add/.test(l)) return p('M12 5v14M5 12h14');
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/></svg>';
  }
  function setChipLabel(btn, text){
    if (btn._chipLabel){ btn._chipLabel.textContent = text; btn.setAttribute('aria-label', text); }
    else btn.textContent = text;
  }
  function iconifyChips(){
    document.querySelectorAll('.chip, .wide-btn').forEach(function(btn){
      if (btn._iconified) return;
      btn._iconified = true;
      var label = (btn.getAttribute('aria-label') || btn.textContent || '').replace(/\s+/g, ' ').trim();
      var isNum = /^[0-9.]+$/.test(label);
      var fmt = btn.dataset ? btn.dataset.fmt : null;
      var svg = btn.querySelector('svg');
      var ico = document.createElement('span');
      ico.className = 'chip-ico';
      if (fmt){ ico.innerHTML = '<span class="chip-num">.' + fmt + '</span>'; label = 'Export format .' + fmt; }
      else if (isNum){
        ico.innerHTML = '<span class="chip-num">' + label + '</span>';
        label = (btn.dataset.h ? 'Height ' : 'Step size ') + label;
      }
      else if (svg){ ico.appendChild(svg); }
      else ico.innerHTML = chipIconSVG(label);
      var lab = document.createElement('span');
      lab.className = 'chip-label';
      lab.textContent = label;
      btn.innerHTML = '';
      btn.appendChild(ico);
      btn.appendChild(lab);
      btn._chipLabel = lab;
      btn.setAttribute('aria-label', label);
    });
  }
  iconifyChips();

  // ---------- Lock wiring (Selected tray) ----------
  document.getElementById('lock-toggle').addEventListener('click', function(){
    if (!selection.length) return;
    var allLocked = selection.length && lockedIn(selection).length === selection.length;
    var n = applyLockStates(selection.slice(), !allLocked);
    if (n) setLockStatus(!allLocked
      ? 'Locked ' + n + (n === 1 ? ' part' : ' parts') + ' — they stay put until you unlock them. Autosave keeps the locks too.'
      : 'Unlocked ' + n + (n === 1 ? ' part' : ' parts') + ' — free to move, turn, resize, recolor, and delete again.');
  });
  document.getElementById('lock-all').addEventListener('click', function(){
    if (!items.length) return;
    var n = applyLockStates(items.slice(), true);
    setLockStatus(n ? 'Every part is locked now — the whole scene stays put. Unlock all frees everything at once.'
                     : 'Every part was already locked.');
  });
  document.getElementById('unlock-all').addEventListener('click', function(){
    if (!items.length) return;
    var n = applyLockStates(items.slice(), false);
    setLockStatus(n ? 'Unlocked every part — everything can be edited again.'
                     : 'Nothing was locked.');
  });

  // ---------- Autosave ----------
  // The scene is kept in this browser as you work: every change is
  // written a breath later, silently — no pill pops up over the canvas
  // to say so (that popup interrupted the build on every save). The
  // Files tray carries the last-saved time, and opening Mesh Maker
  // again brings the scene back on its own. It lives only in this browser on this device — Save .json in
  // the Files sphere is still the way to keep a copy anywhere else.
  // If this browser view refuses storage, autosave keeps the scene in
  // memory for this visit and says so, rather than pretending.
  var AUTOSAVE_KEY = 'mesh-maker-1.0-autosave-v1';
  var AUTOSAVE_ON_KEY = 'mesh-maker-1.0-autosave-on';
  var autosaveEnabled = true;
  var autosaveTimer = null;
  var autosaveDirty = false;
  var autosaveMemory = null; // last snapshot string, kept even if storage refuses
  var autosaveBroken = false;
  var autosaveLastAt = null;
  var pillEl = document.getElementById('autosave-pill');
  var pillText = document.getElementById('autosave-pill-text');
  var autosaveStatusEl = document.getElementById('autosave-status');
  var autosaveToggleBtn = document.getElementById('btn-autosave-toggle');
  var autosaveToggleLabel = document.getElementById('autosave-toggle-label');
  var filesSphere = document.getElementById('sphere-files');
  try {
    var storedOn = window.localStorage.getItem(AUTOSAVE_ON_KEY);
    if (storedOn === '0') autosaveEnabled = false;
  } catch(e){ /* storage refused: autosave still runs in memory */ }
  function fmtClock(d){
    try { return d.toLocaleTimeString([], { hour:'numeric', minute:'2-digit' }); }
    catch(e){ return d.toString(); }
  }
  function setAutosaveStatus(msg){ if (autosaveStatusEl) autosaveStatusEl.textContent = msg; }
  function refreshAutosaveUI(){
    if (autosaveToggleBtn) autosaveToggleBtn.setAttribute('aria-pressed', autosaveEnabled ? 'true' : 'false');
    if (autosaveToggleLabel) autosaveToggleLabel.textContent = autosaveEnabled ? 'Autosave on' : 'Autosave off';
    if (filesSphere) filesSphere.classList.toggle('has-dot', autosaveEnabled && !!autosaveLastAt);
    if (!pillEl) return;
    if (!autosaveEnabled){ pillEl.className = ''; pillEl.classList.remove('show'); return; }
    // Silent: never pop the pill up over the canvas while working.
    // The text below still updates (the Files tray shows the full
    // status, and the Files sphere keeps its green dot), the pill
    // itself just stays hidden.
    pillEl.classList.remove('show');
    pillEl.classList.toggle('dirty', autosaveDirty);
    pillEl.classList.toggle('failed', autosaveBroken);
    pillText.textContent = autosaveBroken
      ? 'Autosave can\'t store here — use Save .json'
      : (autosaveDirty ? 'Autosaving…'
        : (autosaveLastAt ? 'Autosaved ' + fmtClock(autosaveLastAt) : 'Autosave on'));
  }
  function buildAutosaveData(){
    return { app:'Mesh Maker 1.0', version:1, autosave:true,
      savedAt:new Date().toISOString(), fileName:currentSceneFileName,
      items: items.map(serializeItem) };
  }
  function saveAutosaveNow(){
    if (!autosaveEnabled) return false;
    var payload;
    try { payload = JSON.stringify(buildAutosaveData()); }
    catch(e){ return false; }
    autosaveMemory = payload;
    var stored = false;
    try {
      window.localStorage.setItem(AUTOSAVE_KEY, payload);
      stored = true; autosaveBroken = false;
    } catch(e){
      // Too big for this browser's storage (a large imported model is
      // the usual cause) or storage is refused outright: retry once
      // without the imported models' embedded file bytes, so at least
      // everything else about the scene still comes back.
      try {
        var lite = buildAutosaveData();
        lite.items = lite.items.map(function(d){
          if (d.importB64){ var c = Object.assign({}, d); delete c.importB64; c.importLostInAutosave = true; return c; }
          return d;
        });
        window.localStorage.setItem(AUTOSAVE_KEY, JSON.stringify(lite));
        stored = true; autosaveBroken = false;
        setAutosaveStatus('Autosaved ' + fmtClock(new Date()) + ' — one model too big for autosave. Use Save .json.');
      } catch(e2){ autosaveBroken = true; }
    }
    autosaveDirty = false;
    autosaveLastAt = new Date();
    if (stored && !autosaveBroken) setAutosaveStatus('Autosaved ' + fmtClock(autosaveLastAt) + '.');
    if (autosaveBroken) setAutosaveStatus('Autosave unavailable here. Use Save .json.');
    refreshAutosaveUI();
    return stored;
  }
  function scheduleAutosave(){
    if (!autosaveEnabled) return;
    autosaveDirty = true;
    refreshAutosaveUI();
    if (autosaveTimer) clearTimeout(autosaveTimer);
    autosaveTimer = setTimeout(function(){ autosaveTimer = null; saveAutosaveNow(); }, 900);
  }
  // Safety net: a change that somehow slipped past the history hooks
  // still gets saved within half a minute.
  setInterval(function(){ if (autosaveEnabled && autosaveDirty) saveAutosaveNow(); }, 30000);
  window.addEventListener('beforeunload', function(){ if (autosaveEnabled && autosaveDirty) saveAutosaveNow(); });
  document.addEventListener('visibilitychange', function(){
    if (document.visibilityState === 'hidden' && autosaveEnabled && autosaveDirty) saveAutosaveNow();
  });
  function readAutosave(){
    try {
      var raw = window.localStorage.getItem(AUTOSAVE_KEY);
      if (raw) return JSON.parse(raw);
    } catch(e){ /* fall through to the in-memory copy */ }
    if (autosaveMemory){ try { return JSON.parse(autosaveMemory); } catch(e){} }
    return null;
  }
  function clearAutosaveStorage(){
    autosaveMemory = null; autosaveLastAt = null; autosaveDirty = false;
    try { window.localStorage.removeItem(AUTOSAVE_KEY); } catch(e){}
    refreshAutosaveUI();
  }
  if (autosaveToggleBtn) autosaveToggleBtn.addEventListener('click', function(){
    autosaveEnabled = !autosaveEnabled;
    try { window.localStorage.setItem(AUTOSAVE_ON_KEY, autosaveEnabled ? '1' : '0'); } catch(e){}
    if (autosaveEnabled){
      setAutosaveStatus('Autosave is on.');
      saveAutosaveNow();
    } else {
      if (autosaveTimer){ clearTimeout(autosaveTimer); autosaveTimer = null; }
      autosaveDirty = false;
      setAutosaveStatus('Autosave is off.');
    }
    refreshAutosaveUI();
  });
  var autosaveNowBtn = document.getElementById('btn-autosave-now');
  if (autosaveNowBtn) autosaveNowBtn.addEventListener('click', function(){
    if (!autosaveEnabled){
      autosaveEnabled = true;
      try { window.localStorage.setItem(AUTOSAVE_ON_KEY, '1'); } catch(e){}
    }
    if (saveAutosaveNow()) setAutosaveStatus('Autosaved just now.');
  });
  var autosaveRestoreBtn = document.getElementById('btn-autosave-restore');
  if (autosaveRestoreBtn) autosaveRestoreBtn.addEventListener('click', function(){
    var data = readAutosave();
    if (!data || !Array.isArray(data.items) || !data.items.length){
      setAutosaveStatus('No autosave to bring back yet.');
      return;
    }
    loadScene(data, data.fileName || null);
    setAutosaveStatus('Autosave restored' + (data.savedAt ? ' from ' + fmtClock(new Date(data.savedAt)) : '') + '.');
    hideRestoreBar();
  });
  var autosaveClearBtn = document.getElementById('btn-autosave-clear');
  if (autosaveClearBtn) autosaveClearBtn.addEventListener('click', function(){
    clearAutosaveStorage();
    setAutosaveStatus('Autosave cleared.');
    hideRestoreBar();
  });
  // ---------- Restored-scene bar ----------
  var restoreBar = document.getElementById('restore-bar');
  var restoreBarText = document.getElementById('restore-bar-text');
  function showRestoreBar(msg){ if (restoreBar){ restoreBarText.textContent = msg; restoreBar.classList.add('show'); } }
  function hideRestoreBar(){ if (restoreBar) restoreBar.classList.remove('show'); }
  var restoreKeepBtn = document.getElementById('restore-keep');
  if (restoreKeepBtn) restoreKeepBtn.addEventListener('click', hideRestoreBar);
  var restoreBlankBtn = document.getElementById('restore-blank');
  if (restoreBlankBtn) restoreBlankBtn.addEventListener('click', function(){
    // Deliberate fresh start: every part goes (locked ones too — this
    // is the one tap that means it), and the autosave is forgotten so
    // the blank scene is what comes back next time.
    var all = items.slice();
    setSelection([], null);
    all.forEach(function(o){ unregister(o); });
    clearAutosaveStorage();
    pushHistory({
      undo:function(){ all.forEach(function(o){ register(o); }); },
      redo:function(){ all.forEach(function(o){ unregister(o); }); }
    });
    hideRestoreBar();
    refreshChrome();
  });
  // On open: if this browser holds an autosave, bring the scene back
  // and say so, with a one-tap way to start blank instead.
  function restoreAutosaveOnOpen(){
    refreshAutosaveUI();
    if (!autosaveEnabled) return;
    var data = null;
    try {
      var raw = window.localStorage.getItem(AUTOSAVE_KEY);
      if (raw) data = JSON.parse(raw);
    } catch(e){ data = null; }
    if (!data || !Array.isArray(data.items) || !data.items.length) return;
    autosaveLastAt = data.savedAt ? new Date(data.savedAt) : new Date();
    loadScene(data, data.fileName || null);
    showRestoreBar('Welcome back — your autosaved scene from ' + fmtClock(autosaveLastAt) + ' is on the ground again, locks and all.');
    refreshAutosaveUI();
  }

  // ---------- Keyboard ----------
  window.addEventListener('keydown', function(e){
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    var mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'z'){ e.preventDefault(); e.shiftKey ? doRedo() : doUndo(); }
    else if (mod && e.key.toLowerCase() === 'y'){ e.preventDefault(); doRedo(); }
    else if (mod && e.key.toLowerCase() === 'a'){ e.preventDefault(); selectAll(); }
    else if (handleNudgeKey(e)){ }
    else if (handleWalkKey(e)){ }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && selection.length){ deleteObjects(selection.slice()); }
    else if ((e.key === 'l' || e.key === 'L') && selection.length && !mod){
      var allLockedNow = lockedIn(selection).length === selection.length;
      var ln = applyLockStates(selection.slice(), !allLockedNow);
      if (ln) setLockStatus(!allLockedNow ? 'Locked with L — unlock with L again when you want it to move.' : 'Unlocked with L.');
    }
    else if ((e.key === 'h' || e.key === 'H') && !mod){ setHudHidden(!hudHidden); }
    else if ((e.key === 'p' || e.key === 'P') && !mod && openTrayId){ setTrayPeek(!trayPeek); }
    else if (e.key === 'Escape'){ stopTour(); closeTrays(); }
    else if (e.key === '1') setTool('orbit');
    else if (e.key === '2') setTool('move');
    else if (e.key === '3') setTool('pen');
    else if (e.key === '4') setTool('erase');
    else if (e.key === '5'){ setTool('walk'); showModeToast('walk'); }
    else if (e.key === '6') setTool('cut');
  });

  // ---------- Resize + loop ----------
  function resize(){
    var w = wrap.clientWidth, h = wrap.clientHeight;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    refreshViewShift();
  }
  window.addEventListener('resize', resize);
  resize();

  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var startT = performance.now();
  function waveFlags(t){
    for (var k = 0; k < items.length; k++){
      var f = items[k].userData.flag;
      if (!f) continue;
      var pos = items[k].geometry.attributes.position;
      var arr = pos.array, base = f.base;
      var amp = reduced ? 0.02 : 0.1;
      for (var i = 0; i < arr.length; i += 3){
        var x = base[i], y = base[i+1];
        var edge = (x + f.width/2) / f.width;
        arr[i+2] = Math.sin(x * 2.4 + t * 2.6 + f.phase) * amp * edge
                 + Math.sin(y * 3.1 + t * 1.9 + f.phase) * amp * 0.35 * edge;
        arr[i]   = x + Math.sin(t * 1.4 + f.phase + y) * 0.02 * edge;
      }
      pos.needsUpdate = true;
      items[k].geometry.computeVertexNormals();
    }
  }
  function tick(){
    requestAnimationFrame(tick);
    try {
      controls.update();
      waveFlags((performance.now() - startT) / 1000);
      updateLocomotion(performance.now());
      if (selected && selHelper.visible) selHelper.update();
      renderer.render(scene, camera);
    } catch(err){
      errBox.style.display='block';
      errBox.textContent = 'Render hiccup: ' + err.message;
    }
  }
  tick();
  setTool('orbit');
  refreshChrome();
  updateLockUI();
  restoreAutosaveOnOpen();
})();
