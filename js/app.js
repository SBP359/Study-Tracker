/* ══════════════════════════════════════════════════════════════════════
   All-in-One Multi-Board & Competitive Exam Study Planner
   Pure Vanilla JS + localStorage · Built for SBP 359
══════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  const STORAGE_KEY = 'sp_allinone_v2';
  const THEME_KEY = 'r12theme';
  const FONT_KEY = 'sp_font';
  const SIZE_KEY = 'sp_font_size';
  const GLASS_KEY = 'sp_glass_style';
  const BACKDROP_KEY = 'sp_backdrop';
  const BLUR_KEY = 'sp_blur';
  const ACCENT_KEY = 'sp_accent';
  const LIQUID_KEY = 'sp_liquid_enabled';
  const FS_THEME_KEY = 'sp_fs_theme';
  const FONT_OPTIONS = [
    { id: 'jakarta', name: 'Plus Jakarta Sans', tag: 'Default · Crisp modern', stack: "'Plus Jakarta Sans', system-ui, sans-serif" },
    { id: 'dm',      name: 'DM Sans',           tag: 'Clean geometric',        stack: "'DM Sans', system-ui, sans-serif" },
    { id: 'outfit',  name: 'Outfit',            tag: 'Smooth & rounded',       stack: "'Outfit', system-ui, sans-serif" },
    { id: 'inter',   name: 'Inter',             tag: 'Classic neutral',        stack: "'Inter', system-ui, sans-serif" },
    { id: 'plex',    name: 'IBM Plex Sans',     tag: 'Sharp & technical',      stack: "'IBM Plex Sans', system-ui, sans-serif" },
    { id: 'mono',    name: 'JetBrains Mono',    tag: 'Monospace focus',        stack: "'JetBrains Mono', ui-monospace, monospace" },
    { id: 'system',  name: 'System UI',         tag: 'Native device font',     stack: "system-ui, -apple-system, sans-serif" }
  ];
  const AVATAR_COLORS = ['#2563EB', '#16A34A', '#EA580C', '#7C3AED', '#DC2626', '#0891B2', '#059669', '#4F46E5'];
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  let DB = window.SYLLABUS_DB || null;
  let STORE = { activeUserId: null, users: [] };
  let curPage = 'home';
  let curTab = 'All';
  let weekOffset = 0;
  let sessionTimerId = null;
  let sessionModeMins = 25;
  let sessionRemainingSec = 25 * 60;
  let sessionElapsedSec = 0;
  let sessionRunning = false;
  let planDate = todayISO();
  let editExamId = null;
  let asSel = null;
  let asType = null;
  let reschedId = null;
  let confirmCallback = null;
  let toastTimer = null;

  /* ── Safe localStorage helpers ── */
  function lsGet(key) {
    try { return localStorage.getItem(key); } catch (e) { return null; }
  }
  function lsSet(key, val) {
    try { localStorage.setItem(key, val); return true; } catch (e) { return false; }
  }

  function saveStore() {
    lsSet(STORAGE_KEY, JSON.stringify(STORE));
  }

  function loadStore() {
    try {
      const raw = lsGet(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.users)) {
          STORE = parsed;
          if (!STORE.users.some(u => u.id === STORE.activeUserId)) {
            STORE.activeUserId = STORE.users[0] ? STORE.users[0].id : null;
          }
          return;
        }
      }
    } catch (e) {}

    // Auto-migrate legacy Class 12 Tracker localStorage if present
    try {
      const legS = lsGet('r12v2');
      const legEx = lsGet('r12exams');
      const legPlan = lsGet('r12plan');
      const legDates = lsGet('r12boarddates');
      if (legS || legEx || legPlan || legDates) {
        const p = legPlan ? JSON.parse(legPlan) : {};
        const migrated = {
          id: 'u_' + Date.now(),
          name: 'Student',
          avatarColor: '#2563EB',
          boardId: 'cbse',
          classId: 'class-12',
          addon: null,
          selectedSubjects: ['Physics', 'Chemistry', 'Mathematics', 'English Core', 'Computer Science'],
          chapters: legS ? JSON.parse(legS) : {},
          exams: legEx ? JSON.parse(legEx) : [],
          boardDates: legDates ? JSON.parse(legDates) : {},
          plan: {
            tasks: Array.isArray(p.tasks) ? p.tasks : [],
            settings: { target: (p.settings && (p.settings.target || p.settings.tasksPerDay)) || 5 }
          }
        };
        STORE = { activeUserId: migrated.id, users: [migrated] };
        saveStore();
      }
    } catch (e) {}
  }

  function getUser() {
    return STORE.users.find(u => u.id === STORE.activeUserId) || null;
  }

  function getBoard(boardId) {
    if (!DB) return null;
    return DB.boards.find(b => b.id === boardId) || DB.boards[0];
  }

  function getClassObj(board, classId) {
    if (!board || !board.classes) return null;
    return board.classes[classId] || Object.values(board.classes)[0];
  }

  function isDark() {
    return document.documentElement.dataset.theme === 'dark';
  }

  function getSubjColor(name) {
    const meta = DB && DB.subjectMeta && DB.subjectMeta[name];
    if (!meta) return isDark() ? '#78c5e8' : '#2563EB';
    return isDark() ? meta.dark : meta.color;
  }

  function getSubjShort(name) {
    const meta = DB && DB.subjectMeta && DB.subjectMeta[name];
    return (meta && meta.short) || name;
  }

  function getSubjIconKey(name) {
    const meta = DB && DB.subjectMeta && DB.subjectMeta[name];
    return (meta && meta.icon) || 'book';
  }

  function getActiveSubjects() {
    const u = getUser();
    if (!u || !DB) return [];
    const board = getBoard(u.boardId);
    const cls = getClassObj(board, u.classId);
    if (!cls) return [];

    let pool = cls.subjects.map(s => ({ ...s, isAddon: false }));
    if (u.addon && DB.competitiveAddons && DB.competitiveAddons[u.addon]) {
      const addonObj = DB.competitiveAddons[u.addon];
      pool = pool.concat(addonObj.subjects.map(s => ({ ...s, isAddon: true, addonLabel: addonObj.short })));
    }
    const selSet = new Set(u.selectedSubjects || []);
    const active = pool.filter(s => selSet.has(s.name));
    return active.length ? active : pool.slice(0, 5);
  }

  function getStepLabels(subjObj) {
    const u = getUser();
    const board = getBoard(u && u.boardId);
    if (subjObj && subjObj.isAddon) {
      return [
        { key: 'read', title: 'Theory & Concepts', sub: 'Notes, formulas & NCERT base', short: 'Theory' },
        { key: 'ncert', title: 'DPP / Question Bank', sub: 'Solve graded practice sheets', short: 'DPP' },
        { key: 'pyq', title: 'PYQ Archive', sub: 'Last 10 years NTA / IIT PYQs', short: 'PYQ' }
      ];
    }
    return (board && board.stepLabels) || [
      { key: 'read', title: 'Read Chapter', sub: 'Go through theory & examples', short: 'Read' },
      { key: 'ncert', title: 'Textbook Questions', sub: 'Solve all chapter exercises', short: 'Book' },
      { key: 'pyq', title: 'PYQ Practice', sub: 'Previous year questions', short: 'PYQ' }
    ];
  }

  function subjAllChs(s) {
    return s.groups ? s.groups.flatMap(g => g.chs) : (s.chs || []);
  }

  function getAllChaptersFlat() {
    const list = [];
    getActiveSubjects().forEach(s => {
      const color = getSubjColor(s.name);
      subjAllChs(s).forEach(ch => list.push({ subj: s.name, ch, color, subjObj: s }));
    });
    return list;
  }

  /* ── Chapter state helpers (per active user) ── */
  function ck(subj, ch) { return subj + '§' + ch; }
  function cs(subj, ch) {
    const u = getUser();
    if (!u) return { read: false, ncert: false, pyq: false, got: '', max: '25', difficulty: 0, revisions: [false, false] };
    if (!u.chapters) u.chapters = {};
    const k = ck(subj, ch);
    if (!u.chapters[k]) u.chapters[k] = { read: false, ncert: false, pyq: false, got: '', max: '25', prep: 0, revisions: [false, false] };
    if (u.chapters[k].prep === undefined) u.chapters[k].prep = 0;
    if (!Array.isArray(u.chapters[k].revisions)) u.chapters[k].revisions = [false, false];
    return u.chapters[k];
  }
  function isDone(subj, ch) { const s = cs(subj, ch); return !!(s.read && s.ncert && s.pyq); }
  function inProg(subj, ch) { const s = cs(subj, ch); return !!(s.read || s.ncert || s.pyq) && !isDone(subj, ch); }
  function stepsCount(subj, ch) { const s = cs(subj, ch); return [s.read, s.ncert, s.pyq].filter(Boolean).length; }

  /* ── Date helpers ── */
  function toISO(d) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  function fromISO(s) {
    const parts = String(s || '').split('-').map(Number);
    return new Date(parts[0] || 2026, (parts[1] || 1) - 1, parts[2] || 1);
  }
  function todayISO() { return toISO(new Date()); }
  function fmtDate(iso) {
    if (!iso) return '';
    try { return fromISO(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }); } catch (e) { return iso; }
  }
  function dateLabel(iso) {
    const t = todayISO();
    const dtT = fromISO(t);
    const tom = toISO(new Date(dtT.getFullYear(), dtT.getMonth(), dtT.getDate() + 1));
    const yes = toISO(new Date(dtT.getFullYear(), dtT.getMonth(), dtT.getDate() - 1));
    const d = fromISO(iso);
    return {
      main: iso === t ? 'Today' : iso === tom ? 'Tomorrow' : iso === yes ? 'Yesterday' : DAYS[d.getDay()],
      sub: `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`
    };
  }
  function scoreColor(pct) { return pct >= 75 ? '#16A34A' : pct >= 40 ? '#EA580C' : '#DC2626'; }
  function prepTierClass(level) {
    if (level <= 0) return '';
    if (level <= 2) return 'lit-red';
    if (level === 3) return 'lit-orange';
    if (level === 4) return 'lit-yellow';
    return 'lit-green';
  }
  function prepTierText(level) {
    if (!level) return 'Not rated';
    const labels = ['', 'Needs prep', 'Early stage', 'Getting there', 'Almost ready', 'Exam ready'];
    return `${level}/5 · ${labels[level] || ''}`;
  }
  function escHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  /* ── Toast & Confirm Modal ── */
  function showToast(msg) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
  }

  function askConfirm(title, message, okLabel, onConfirm) {
    document.getElementById('confirmTitle').textContent = title;
    document.getElementById('confirmMsg').textContent = message;
    document.getElementById('confirmOkBtn').textContent = okLabel || 'Confirm';
    confirmCallback = onConfirm;
    openOverlay('confirmOverlay');
  }

  /* ── Overlay helpers ── */
  function syncVisualViewport() {
    const vp = window.visualViewport;
    if (!vp) return;
    document.documentElement.style.setProperty('--vv-height', `${vp.height}px`);
    document.documentElement.style.setProperty('--vv-top', `${vp.offsetTop}px`);
  }
  function openOverlay(id) {
    syncVisualViewport();
    const el = document.getElementById(id);
    if (el) el.classList.add('open');
  }
  function closeOverlay(id) {
    const el = document.getElementById(id);
    if (el) el.classList.remove('open');
  }

  /* ── Theme, Font & Appearance ── */
  function setTheme(dark) {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    lsSet(THEME_KEY, dark ? 'dark' : 'light');
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', dark ? '#09090B' : '#2563EB');
    const sunIco = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2.5 12h2M19.5 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></svg>';
    const moonIco = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';
    const sbIco = document.getElementById('sidebarThemeIco');
    const sbLbl = document.getElementById('sidebarThemeLbl');
    const mobSvg = document.getElementById('mobileThemeBtn');
    if (sbIco) sbIco.innerHTML = dark ? sunIco : moonIco;
    if (sbLbl) sbLbl.textContent = dark ? 'Light Mode' : 'Dark Mode';
    if (mobSvg) mobSvg.innerHTML = dark ? sunIco : moonIco;
    syncAppearanceUI();
    if (getUser()) {
      buildStabs();
      buildTracker();
      if (curPage === 'home') renderDashboard();
      if (curPage === 'plan') renderPlan();
      if (curPage === 'exams') renderExams();
    }
  }

  function getFontId() {
    const saved = lsGet(FONT_KEY);
    return FONT_OPTIONS.some(f => f.id === saved) ? saved : 'jakarta';
  }

  function setFont(fontId) {
    const valid = FONT_OPTIONS.some(f => f.id === fontId) ? fontId : 'jakarta';
    document.documentElement.dataset.font = valid;
    lsSet(FONT_KEY, valid);
    syncAppearanceUI();
  }

  function getFontSizeId() {
    const saved = lsGet(SIZE_KEY);
    return ['compact', 'default', 'large'].includes(saved) ? saved : 'default';
  }

  function setFontSize(sizeId) {
    const valid = ['compact', 'default', 'large'].includes(sizeId) ? sizeId : 'default';
    document.documentElement.dataset.size = valid;
    lsSet(SIZE_KEY, valid);
    syncAppearanceUI();
  }

  function getGlassStyle() {
    const saved = lsGet(GLASS_KEY);
    return ['clear', 'frosted', 'tinted'].includes(saved) ? saved : 'frosted';
  }
  function setGlassStyle(style) {
    const valid = ['clear', 'frosted', 'tinted'].includes(style) ? style : 'frosted';
    document.documentElement.dataset.glass = valid;
    lsSet(GLASS_KEY, valid);
    syncAppearanceUI();
  }

  function getBackdrop() {
    const saved = lsGet(BACKDROP_KEY);
    return ['liquid', 'aurora', 'sunset', 'ocean', 'pure'].includes(saved) ? saved : 'liquid';
  }
  function setBackdrop(bd) {
    const valid = ['liquid', 'aurora', 'sunset', 'ocean', 'pure'].includes(bd) ? bd : 'liquid';
    document.documentElement.dataset.backdrop = valid;
    lsSet(BACKDROP_KEY, valid);
    syncAppearanceUI();
  }

  function getBlurPx() {
    const saved = parseInt(lsGet(BLUR_KEY), 10);
    return (!Number.isNaN(saved) && saved >= 8 && saved <= 36) ? saved : 22;
  }
  function setBlurPx(px) {
    const val = Math.max(8, Math.min(36, parseInt(px, 10) || 22));
    document.documentElement.style.setProperty('--glass-blur', val + 'px');
    lsSet(BLUR_KEY, String(val));
    const lbl = document.getElementById('blurValLabel');
    if (lbl) lbl.textContent = val + 'px';
    const rng = document.getElementById('glassBlurRange');
    if (rng && Number(rng.value) !== val) rng.value = val;
  }

  function getAccent() {
    const saved = lsGet(ACCENT_KEY);
    return ['blue', 'indigo', 'teal', 'emerald', 'coral', 'rose'].includes(saved) ? saved : 'blue';
  }
  function setAccent(ac) {
    const valid = ['blue', 'indigo', 'teal', 'emerald', 'coral', 'rose'].includes(ac) ? ac : 'blue';
    document.documentElement.dataset.accent = valid;
    lsSet(ACCENT_KEY, valid);
    syncAppearanceUI();
  }

  function isLiquidEnabled() {
    return lsGet(LIQUID_KEY) === 'on';
  }
  function setLiquidEnabled(enabled) {
    if (enabled) {
      delete document.documentElement.dataset.liquid;
      lsSet(LIQUID_KEY, 'on');
    } else {
      document.documentElement.dataset.liquid = 'off';
      lsSet(LIQUID_KEY, 'off');
    }
    syncAppearanceUI();
  }

  function resetAppearanceDefaults() {
    setLiquidEnabled(false);
    setGlassStyle('frosted');
    setBackdrop('liquid');
    setBlurPx(22);
    setAccent('blue');
    setFont('jakarta');
    setFontSize('default');
    showToast('Liquid Glass defaults restored');
  }

  function syncAppearanceUI() {
    const liquidOn = isLiquidEnabled();
    const lToggle = document.getElementById('liquidGlassToggle');
    if (lToggle) {
      lToggle.classList.toggle('on', liquidOn);
      lToggle.setAttribute('aria-checked', String(liquidOn));
    }
    const glassControls = document.getElementById('glassOnlyControls');
    if (glassControls) {
      glassControls.classList.toggle('disabled', !liquidOn);
    }
    const dark = isDark();
    document.querySelectorAll('#themeSeg .app-seg-btn').forEach(b => {
      b.classList.toggle('active', b.dataset.themeChoice === (dark ? 'dark' : 'light'));
    });
    const curGlass = getGlassStyle();
    document.querySelectorAll('#glassStyleSeg .app-seg-btn').forEach(b => {
      b.classList.toggle('active', b.dataset.glassChoice === curGlass);
    });
    const curBd = getBackdrop();
    document.querySelectorAll('#backdropGrid .bd-chip').forEach(b => {
      b.classList.toggle('active', b.dataset.bdChoice === curBd);
    });
    const curAc = getAccent();
    document.querySelectorAll('#accentRow .accent-dot').forEach(b => {
      b.classList.toggle('active', b.dataset.accentChoice === curAc);
    });
    const curBlur = getBlurPx();
    const lbl = document.getElementById('blurValLabel');
    if (lbl) lbl.textContent = curBlur + 'px';
    const rng = document.getElementById('glassBlurRange');
    if (rng) rng.value = curBlur;

    const curSize = getFontSizeId();
    document.querySelectorAll('#sizeSeg .app-seg-btn').forEach(b => {
      b.classList.toggle('active', b.dataset.sizeChoice === curSize);
    });
    const curFont = getFontId();
    document.querySelectorAll('#fontGrid .font-card').forEach(c => {
      c.classList.toggle('active', c.dataset.fontId === curFont);
    });
  }

  function openAppearanceSheet() {
    const grid = document.getElementById('fontGrid');
    if (grid && !grid.children.length) {
      grid.innerHTML = FONT_OPTIONS.map(f => `
        <button type="button" class="font-card" data-font-id="${f.id}">
          <div class="font-card-info">
            <div class="font-card-name" style="font-family:${f.stack}">${escHtml(f.name)}</div>
            <div class="font-card-tag">${escHtml(f.tag)}</div>
          </div>
          <div class="font-card-chk">✓</div>
        </button>`).join('');
      grid.querySelectorAll('.font-card').forEach(card => {
        card.addEventListener('click', () => {
          setFont(card.dataset.fontId);
          const picked = FONT_OPTIONS.find(x => x.id === card.dataset.fontId);
          if (picked) showToast(`Font: ${picked.name}`);
        });
      });
    }
    syncAppearanceUI();
    openOverlay('appearanceOverlay');
  }

  /* ── Live Clock ── */
  const MONTHS_FULL = ['JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE', 'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER'];
  function updateClock() {
    const now = new Date();
    let h = now.getHours();
    const ampm = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    const hh = String(h).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    const timeEl = document.getElementById('dashTime');
    if (timeEl) timeEl.innerHTML = `${hh}:${mm} <span class="dash-ampm">${ampm}</span>`;
    const dateEl = document.getElementById('dashDate');
    if (dateEl) dateEl.textContent = `${MONTHS_FULL[now.getMonth()]} ${now.getDate()}`;
    const mobSub = document.getElementById('mobileClockSub');
    if (mobSub) mobSub.textContent = `${hh}:${mm} ${ampm} · ${MONTHS[now.getMonth()].toUpperCase()} ${now.getDate()}`;
  }

  function inferStreamTag(subjects) {
    const names = (subjects || []).map(s => s.toLowerCase());
    const hasP = names.some(n => n.includes('phys'));
    const hasC = names.some(n => n.includes('chem'));
    const hasM = names.some(n => n.includes('math'));
    const hasB = names.some(n => n.includes('bio'));
    const hasCS = names.some(n => n.includes('comp') || n.includes('info'));
    if (hasP && hasC && hasM && hasB) return 'PCMB';
    if (hasP && hasC && hasM && hasCS) return 'PCMC';
    if (hasP && hasC && hasM) return 'PCM';
    if (hasP && hasC && hasB) return 'PCB';
    return `${(subjects || []).length} SUBJ`;
  }

  /* ── Sidebar & Mobile Header ── */
  function renderTopbar() {
    const u = getUser();
    const sbAv = document.getElementById('sidebarAvatar');
    const mobAv = document.getElementById('mobileAvatar');
    const sbGreet = document.getElementById('sidebarGreeting');
    const sbMeta = document.getElementById('sidebarMeta');
    const sylSub = document.getElementById('syllabusSub');

    if (!u) {
      if (sbAv) { sbAv.textContent = 'U'; sbAv.style.background = '#2563EB'; }
      if (mobAv) { mobAv.textContent = 'U'; mobAv.style.background = '#2563EB'; }
      if (sbGreet) sbGreet.textContent = 'Hi User';
      if (sbMeta) sbMeta.textContent = 'TAP TO SETUP';
      return;
    }

    const board = getBoard(u.boardId);
    const cls = getClassObj(board, u.classId);
    const initial = (u.name.trim()[0] || 'U').toUpperCase();
    const avClr = u.avatarColor || '#2563EB';
    if (sbAv) { sbAv.textContent = initial; sbAv.style.background = avClr; sbAv.style.color = '#fff'; }
    if (mobAv) { mobAv.textContent = initial; mobAv.style.background = avClr; mobAv.style.color = '#fff'; }
    if (sbGreet) sbGreet.textContent = `Hi ${u.name}`;
    const stream = inferStreamTag(u.selectedSubjects);
    const metaTxt = `${board.name} · ${cls.shortLabel} · ${stream}`;
    if (sbMeta) sbMeta.textContent = metaTxt;
    const brandLogo = document.getElementById('sidebarBrandLogo');
    const brandSub = document.getElementById('sidebarBrandSub');
    if (brandLogo) brandLogo.innerHTML = window.APP_ICONS.getBoardLogoSVG(board.id, board.accent);
    if (brandSub) brandSub.textContent = `${board.name} · ${cls.shortLabel}`;
    if (sylSub) sylSub.textContent = `${board.name} ${cls.label} · ${(u.selectedSubjects || []).length} active subjects`;
    document.title = `Study Tracker — ${board.name} ${cls.shortLabel}`;
    renderShortcuts();
  }

  function renderShortcuts() {
    const wrap = document.getElementById('sidebarShortcuts');
    const u = getUser();
    if (!wrap) return;
    const list = (u && Array.isArray(u.shortcuts)) ? u.shortcuts : [];
    wrap.innerHTML = '';
    list.forEach(sc => {
      const row = document.createElement('div');
      row.className = 'snav-shortcut-row';
      row.innerHTML = `
        <button class="snav-item" type="button" title="${escHtml(sc.label)}">
          <span class="snav-ico" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>
          </span>
          <span class="snav-label">${escHtml(sc.label)}</span>
        </button>
        <button class="snav-sc-del" type="button" aria-label="Remove shortcut" title="Remove">✕</button>`;
      row.querySelector('.snav-item').addEventListener('click', () => {
        if (sc.url) {
          window.open(sc.url, '_blank', 'noopener,noreferrer');
        } else {
          gotoPage('tracker');
        }
      });
      row.querySelector('.snav-sc-del').addEventListener('click', e => {
        e.stopPropagation();
        u.shortcuts = (u.shortcuts || []).filter(x => x.id !== sc.id);
        saveStore();
        renderShortcuts();
        showToast('Shortcut removed');
      });
      wrap.appendChild(row);
    });
  }

  /* ── Page Switching ── */
  const PAGE_TITLES = { home: 'Dashboard', tracker: 'Syllabus', plan: 'Tasks', revision: 'Revision', exams: 'Tests' };
  function gotoPage(p) {
    curPage = p;
    document.querySelectorAll('.page').forEach(el => el.classList.remove('active'));
    const target = document.getElementById('page-' + p);
    if (target) target.classList.add('active');
    document.querySelectorAll('.snav-item[data-page]').forEach(b => b.classList.toggle('active', b.dataset.page === p));
    document.querySelectorAll('.mbn-item[data-page]').forEach(b => b.classList.toggle('active', b.dataset.page === p));
    const mobTitle = document.getElementById('mobilePageTitle');
    if (mobTitle) mobTitle.textContent = PAGE_TITLES[p] || 'Dashboard';
    if (p === 'home') renderDashboard();
    if (p === 'plan') renderPlan();
    if (p === 'revision') renderRevision();
    if (p === 'exams') renderExams();
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  /* ══════════════════════════════════════════════
     DASHBOARD (PROGRESS + WEEKLY REPORT + SESSION)
  ══════════════════════════════════════════════ */
  function getStudyHoursMap() {
    const u = getUser();
    if (!u) return {};
    if (!u.studyHours || typeof u.studyHours !== 'object') u.studyHours = {};
    return u.studyHours;
  }

  function computeStreakDays() {
    const u = getUser();
    if (!u) return 0;
    const hrs = getStudyHoursMap();
    const doneDates = new Set();
    Object.keys(hrs).forEach(k => { if (parseFloat(hrs[k]) > 0) doneDates.add(k); });
    getPlan().tasks.forEach(t => { if (t.done) doneDates.add(t.doneAt || t.date); });
    let streak = 0;
    const cursor = fromISO(todayISO());
    if (!doneDates.has(toISO(cursor))) {
      cursor.setDate(cursor.getDate() - 1);
    }
    while (doneDates.has(toISO(cursor))) {
      streak++;
      cursor.setDate(cursor.getDate() - 1);
    }
    return streak;
  }

  function computeAvgImprovement() {
    const u = getUser();
    const exams = (u && u.exams) || [];
    if (exams.length < 2) return null;
    const pcts = exams.map(ex => {
      const ks = Object.keys(ex.scores || {});
      const g = ks.reduce((a, k) => a + (ex.scores[k].got || 0), 0);
      const m = ks.reduce((a, k) => a + (ex.scores[k].max || 100), 0);
      return m ? (g / m * 100) : 0;
    });
    // exams[0] is newest; average delta between consecutive exams
    let sumDelta = 0;
    for (let i = 0; i < pcts.length - 1; i++) sumDelta += (pcts[i] - pcts[i + 1]);
    return sumDelta / (pcts.length - 1);
  }

  function renderWeeklyReport() {
    const wrap = document.getElementById('weeklyBarsWrap');
    if (!wrap) return;
    const hrsMap = getStudyHoursMap();
    const today = fromISO(todayISO());
    const endDate = new Date(today);
    endDate.setDate(today.getDate() + weekOffset * 7);
    const startDate = new Date(endDate);
    startDate.setDate(endDate.getDate() - 6);

    const rangeLbl = document.getElementById('weeklyRangeLbl');
    if (rangeLbl) {
      rangeLbl.textContent = weekOffset === 0
        ? `Last 7 days · ${startDate.getDate()} ${MONTHS[startDate.getMonth()]} – ${endDate.getDate()} ${MONTHS[endDate.getMonth()]}`
        : `${startDate.getDate()} ${MONTHS[startDate.getMonth()]} – ${endDate.getDate()} ${MONTHS[endDate.getMonth()]}`;
    }

    wrap.innerHTML = '';
    let sumHrs = 0, activeDays = 0;
    const weekISOs = new Set();

    for (let i = 0; i < 7; i++) {
      const d = new Date(startDate);
      d.setDate(startDate.getDate() + i);
      const iso = toISO(d);
      weekISOs.add(iso);
      const h = Math.max(0, parseFloat(hrsMap[iso]) || 0);
      if (h > 0) { sumHrs += h; activeDays++; }
      const heightPct = Math.min(100, (h / 10) * 100);
      const isToday = iso === todayISO();

      const col = document.createElement('button');
      col.type = 'button';
      col.className = 'wbar-col' + (h > 0 ? ' has-hours' : '') + (isToday ? ' is-today' : '');
      col.title = `${d.getDate()} ${MONTHS[d.getMonth()]}: ${h.toFixed(1)}h (click to edit)`;
      col.innerHTML = `
        <span class="wbar-tip">${h > 0 ? h.toFixed(1) + 'h' : ''}</span>
        <div class="wbar-track">
          <div class="wbar-fill" style="height:${h > 0 ? Math.max(8, heightPct) : 4}%"></div>
        </div>
        <div class="wbar-lbl-stack">
          <span class="wbar-wk">${DAYS[d.getDay()].slice(0, 3)}</span>
          <span class="wbar-day">${d.getDate()}</span>
        </div>`;
      col.addEventListener('click', () => openLogHoursModal(iso));
      wrap.appendChild(col);
    }

    const avgH = activeDays ? (sumHrs / activeDays) : 0;
    const totEl = document.getElementById('wrTotalHours');
    if (totEl) totEl.textContent = `${sumHrs.toFixed(1)}h total`;
    const avgEl = document.getElementById('wrAvgHours');
    if (avgEl) avgEl.textContent = avgH > 0 ? `${avgH.toFixed(1)}h` : '0.0h';

    // Peak day in this 7-day window
    let peakH = 0, peakLabel = '—';
    for (let i = 0; i < 7; i++) {
      const d = new Date(startDate);
      d.setDate(startDate.getDate() + i);
      const h = Math.max(0, parseFloat(hrsMap[toISO(d)]) || 0);
      if (h > peakH) {
        peakH = h;
        peakLabel = `${DAYS[d.getDay()].slice(0, 3)} · ${h.toFixed(1)}h`;
      }
    }
    const peakEl = document.getElementById('wrPeakDay');
    if (peakEl) peakEl.textContent = peakLabel;

    const consEl = document.getElementById('wrConsistency');
    if (consEl) consEl.textContent = `${activeDays}/7 days`;

    const weekDoneTasks = getPlan().tasks.filter(t => t.done && weekISOs.has(t.doneAt || t.date)).length;
    const rateEl = document.getElementById('wrStudyRate');
    if (rateEl) {
      if (weekDoneTasks > 0) {
        const rate = (weekDoneTasks / Math.max(1, activeDays || 1)).toFixed(1);
        rateEl.textContent = `${rate} task/d`;
      } else {
        const doneCh = getAllChaptersFlat().filter(x => isDone(x.subj, x.ch)).length;
        rateEl.textContent = doneCh ? `${doneCh} ch done` : '0 chap/day';
      }
    }

    const imp = computeAvgImprovement();
    const impEl = document.getElementById('wrImprovement');
    if (impEl) {
      if (imp === null) {
        impEl.textContent = '—';
        impEl.style.color = '';
      } else {
        impEl.textContent = `${imp >= 0 ? '+' : ''}${imp.toFixed(1)}%`;
        impEl.style.color = imp >= 0 ? 'var(--green)' : 'var(--red)';
      }
    }

    const streak = computeStreakDays();
    const streakEl = document.getElementById('wrStreak');
    if (streakEl) streakEl.textContent = `${streak} ${streak === 1 ? 'day' : 'days'}`;

    const hintEl = document.getElementById('wrPaceHint');
    if (hintEl) {
      if (sumHrs === 0) hintEl.textContent = 'Log a study session or tap any bar to track hours';
      else if (activeDays >= 5) hintEl.textContent = `Strong consistency — ${activeDays} active days (${Math.round(activeDays / 7 * 100)}%)`;
      else hintEl.textContent = `${sumHrs.toFixed(1)}h logged across ${activeDays} ${activeDays === 1 ? 'day' : 'days'} this window`;
    }
  }

  function getSubjectHoursMap() {
    const u = getUser();
    if (!u) return {};
    if (!u.subjectHours || typeof u.subjectHours !== 'object') u.subjectHours = {};
    return u.subjectHours;
  }

  function renderAnalytics() {
    const grid = document.getElementById('analyticsSubjGrid');
    if (!grid) return;
    const subjects = getActiveSubjects();
    const subjHrs = getSubjectHoursMap();
    let totalSteps = 0, doneSteps = 0, revDone = 0, revPossible = 0, prepSum = 0, prepCnt = 0;
    const subjRows = [];

    subjects.forEach(subj => {
      const chs = subjAllChs(subj);
      const sTot = chs.length * 3;
      const sDone = chs.reduce((acc, ch) => acc + stepsCount(subj.name, ch), 0);
      const chDone = chs.filter(ch => isDone(subj.name, ch)).length;
      totalSteps += sTot;
      doneSteps += sDone;
      chs.forEach(ch => {
        const st = cs(subj.name, ch);
        revPossible += 2;
        revDone += (st.revisions || []).filter(Boolean).length;
        if (st.prep > 0) { prepSum += st.prep; prepCnt++; }
      });
      const stats = subjectPlanStats(subj);
      const loggedH = parseFloat(subjHrs[subj.name]) || 0;
      subjRows.push({ subj, chCount: chs.length, chDone, coverage: stats.coverage, avg: stats.average, need: stats.need, loggedH });
    });

    const stepPct = totalSteps ? (doneSteps / totalSteps * 100) : 0;
    const prepPct = prepCnt ? ((prepSum / prepCnt) / 5 * 100) : stepPct;
    const u = getUser();
    const exams = (u && u.exams) || [];
    let examPct = stepPct;
    if (exams.length) {
      const eVals = exams.map(ex => {
        const ks = Object.keys(ex.scores || {});
        const g = ks.reduce((a, k) => a + (ex.scores[k].got || 0), 0);
        const m = ks.reduce((a, k) => a + (ex.scores[k].max || 100), 0);
        return m ? (g / m * 100) : 0;
      });
      examPct = eVals.reduce((a, b) => a + b, 0) / eVals.length;
    }
    const readiness = Math.round(stepPct * 0.55 + prepPct * 0.25 + examPct * 0.20);
    const revPct = revPossible ? Math.round(revDone / revPossible * 100) : 0;

    const rVal = document.getElementById('anReadinessVal');
    const rBar = document.getElementById('anReadinessBar');
    const rBadge = document.getElementById('anReadinessBadge');
    if (rVal) rVal.textContent = `${readiness}%`;
    if (rBar) {
      rBar.style.width = `${readiness}%`;
      rBar.style.background = readiness >= 75 ? 'var(--green)' : readiness >= 40 ? 'var(--orange)' : 'var(--blue)';
    }
    if (rBadge) {
      rBadge.textContent = readiness >= 80 ? 'Exam Ready' : readiness >= 50 ? 'On Track' : readiness > 0 ? 'Building' : 'Starting';
      rBadge.className = 'ui-badge' + (readiness >= 75 ? ' good' : readiness >= 40 ? ' warn' : ' accent');
    }

    const stVal = document.getElementById('anStepsVal');
    const stSub = document.getElementById('anStepsSub');
    if (stVal) stVal.textContent = `${doneSteps} / ${totalSteps}`;
    if (stSub) stSub.textContent = `${Math.round(stepPct)}% across Read · Book · PYQ`;

    const rvVal = document.getElementById('anRevVal');
    const rvSub = document.getElementById('anRevSub');
    if (rvVal) rvVal.textContent = `${revPct}%`;
    if (rvSub) rvSub.textContent = `${revDone}/${revPossible} revision rounds done`;

    const sortedNeed = [...subjRows].sort((a, b) => b.need - a.need);
    const topPriority = sortedNeed[0];
    const fVal = document.getElementById('anFocusSubj');
    const fSub = document.getElementById('anFocusSub');
    if (fVal) fVal.textContent = topPriority ? topPriority.subj.name : '—';
    if (fSub) fSub.textContent = topPriority ? `${topPriority.coverage}% covered · ${topPriority.chCount - topPriority.chDone} ch left` : 'Add subjects to analyze';

    grid.innerHTML = '';
    subjRows.forEach(item => {
      const clr = getSubjColor(item.subj.name);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'asubj-row';
      btn.innerHTML = `
        <div class="asubj-top">
          <div class="asubj-name-wrap">
            <span class="asubj-ico" style="background:${clr}1f;color:${clr}">${window.APP_ICONS.getSubjectIconSVG(getSubjIconKey(item.subj.name))}</span>
            <span class="asubj-name">${escHtml(item.subj.name)}</span>
          </div>
          <span class="asubj-nums">${item.coverage}%</span>
        </div>
        <div class="asubj-bar"><div class="asubj-bar-fill" style="width:${item.coverage}%;background:${clr}"></div></div>
        <div class="asubj-meta">
          <span>${item.chDone}/${item.chCount} ch done</span>
          <span>${item.loggedH > 0 ? item.loggedH.toFixed(1) + 'h logged' : '0.0h logged'}${item.avg !== null ? ' · ' + item.avg + '% avg' : ''}</span>
        </div>`;
      btn.addEventListener('click', () => {
        curTab = item.subj.name;
        buildStabs();
        applyStab();
        gotoPage('tracker');
      });
      grid.appendChild(btn);
    });
  }

  function renderTodayFocus() {
    const root = document.getElementById('dashFocusList');
    const cntEl = document.getElementById('dashTodayCount');
    if (!root) return;
    syncPlanFromTracker();
    const tIso = todayISO();
    const todayTasks = getPlan().tasks.filter(t => t.date === tIso || (t.date < tIso && !t.done));
    const doneN = todayTasks.filter(t => t.done).length;
    if (cntEl) cntEl.textContent = `${doneN}/${todayTasks.length}`;

    // Update Dashboard subtitle & Quick Action micro-subtitles
    const u = getUser();
    const subEl = document.getElementById('dashSubtitle');
    const allCh = getAllChaptersFlat();
    const doneCh = allCh.filter(x => isDone(x.subj, x.ch)).length;
    if (subEl && u) {
      const board = getBoard(u.boardId);
      const cls = getClassObj(board, u.classId);
      const pendingToday = todayTasks.length - doneN;
      subEl.textContent = `${board.name} ${cls.shortLabel} · ${doneCh} of ${allCh.length} chapters done · ${pendingToday} task${pendingToday === 1 ? '' : 's'} due today`;
    }
    const qaSubSess = document.getElementById('qaSessionSub');
    if (qaSubSess) qaSubSess.textContent = sessionModeMins > 0 ? `${sessionModeMins}m focus` : 'Stopwatch';
    const qaSubTest = document.getElementById('qaTestSub');
    if (qaSubTest) {
      const exCnt = (u && u.exams && u.exams.length) || 0;
      qaSubTest.textContent = exCnt ? `${exCnt} logged` : 'Log mock';
    }
    const qaSubRev = document.getElementById('qaReviseSub');
    if (qaSubRev) {
      const remCh = allCh.length - doneCh;
      qaSubRev.textContent = remCh ? `${remCh} ch left` : 'All done';
    }

    root.innerHTML = '';
    if (!todayTasks.length) {
      root.innerHTML = `
        <div class="focus-empty">
          <div class="focus-empty-txt">No tasks scheduled for today yet.</div>
          <button type="button" class="ui-btn" id="dashAutoFillBtn">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>
            <span>Auto-fill today</span>
          </button>
        </div>`;
      const af = root.querySelector('#dashAutoFillBtn');
      if (af) af.addEventListener('click', () => { planDate = todayISO(); autoGenerate(); renderDashboard(); });
      return;
    }

    const shown = [...todayTasks].sort((a, b) => Number(a.done) - Number(b.done)).slice(0, 4);
    shown.forEach(t => {
      const row = document.createElement('div');
      row.className = 'focus-row' + (t.done ? ' done' : '');
      const clr = t.type === 'custom' ? 'var(--muted)' : getSubjColor(t.subj);
      row.innerHTML = `
        <button type="button" class="focus-chk" aria-label="Toggle task">${t.done ? '✓' : ''}</button>
        <div class="focus-info">
          <div class="focus-name">${escHtml(t.title || t.ch)}</div>
          <div class="focus-meta"><span class="focus-dot" style="background:${clr}"></span><span>${escHtml(t.subj || 'Custom')}</span></div>
        </div>
        ${!t.done ? `<button type="button" class="focus-play-btn" title="Start focus timer for this subject" aria-label="Start session"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="6.5 4.5 19.5 12 6.5 19.5 6.5 4.5"/></svg></button>` : ''}`;
      row.querySelector('.focus-chk').addEventListener('click', () => {
        t.done = !t.done;
        if (t.done) t.doneAt = todayISO(); else delete t.doneAt;
        if (t.type !== 'custom') {
          cs(t.subj, t.ch)[t.type] = t.done;
          refreshTrackerChapter(t.subj, t.ch);
        }
        saveStore();
        renderDashboard();
      });
      const playBtn = row.querySelector('.focus-play-btn');
      if (playBtn) {
        playBtn.addEventListener('click', () => {
          openSessionModal();
          const sel = document.getElementById('sessionSubject');
          if (sel && t.subj && t.subj !== 'Custom') { sel.value = t.subj; updateSessionDisplay(); }
        });
      }
      root.appendChild(row);
    });
  }

  function renderDashboard() {
    updateOverview();
    renderWeeklyReport();
    renderAnalytics();
    renderTodayFocus();
  }

  /* ── Log Study Hours Modal ── */
  function openLogHoursModal(iso) {
    const targetIso = iso || todayISO();
    const hrsMap = getStudyHoursMap();
    const sel = document.getElementById('logHoursSubject');
    if (sel) {
      const subjs = getActiveSubjects();
      sel.innerHTML = '<option value="">All / General</option>' + subjs.map(s => `<option value="${escHtml(s.name)}">${escHtml(s.name)}</option>`).join('');
    }
    document.getElementById('logHoursDate').value = targetIso;
    document.getElementById('logHoursVal').value = hrsMap[targetIso] != null ? hrsMap[targetIso] : '';
    openOverlay('logHoursOverlay');
    setTimeout(() => document.getElementById('logHoursVal').focus(), 40);
  }

  /* ── Study Session & Full-Screen Timer (Dark / White Mode) ── */
  function formatTimer(sec) {
    const s = Math.max(0, Math.floor(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }
  function getFsTheme() {
    const saved = lsGet(FS_THEME_KEY);
    if (saved === 'white' || saved === 'dark') return saved;
    return isDark() ? 'dark' : 'white';
  }
  function setFsTheme(mode) {
    const valid = mode === 'white' ? 'white' : 'dark';
    lsSet(FS_THEME_KEY, valid);
    const ov = document.getElementById('fsTimerOverlay');
    if (ov) ov.dataset.fsTheme = valid;
    const ico = document.getElementById('fsThemeIcon');
    const lbl = document.getElementById('fsThemeLabel');
    if (ico) ico.innerHTML = valid === 'dark' ? '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2.5 12h2M19.5 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></svg>' : '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';
    if (lbl) lbl.textContent = valid === 'dark' ? 'White Mode' : 'Dark Mode';
  }
  function updateSessionDisplay() {
    const formatted = sessionModeMins > 0 ? formatTimer(sessionRemainingSec) : formatTimer(sessionElapsedSec);
    const el = document.getElementById('sessionTimerDisplay');
    if (el) el.textContent = formatted;
    const fsEl = document.getElementById('fsTimerDisplay');
    if (fsEl) fsEl.textContent = formatted;

    const btnText = sessionRunning ? 'Pause' : (sessionElapsedSec > 0 ? 'Resume' : 'Start');
    const btn = document.getElementById('sessionStartPauseBtn');
    if (btn) btn.textContent = btnText;
    const fsBtn = document.getElementById('fsStartPauseBtn');
    if (fsBtn) fsBtn.textContent = btnText;

    const fill = document.getElementById('fsProgressFill');
    if (fill) {
      if (sessionModeMins > 0) {
        const total = sessionModeMins * 60;
        const pct = Math.min(100, Math.max(0, ((total - sessionRemainingSec) / total) * 100));
        fill.style.width = `${pct.toFixed(1)}%`;
      } else {
        const pct = Math.min(100, (sessionElapsedSec % 3600) / 36);
        fill.style.width = `${pct.toFixed(1)}%`;
      }
    }
    const badge = document.getElementById('fsTimerSubjectBadge');
    const sel = document.getElementById('sessionSubject');
    if (badge) {
      const sName = (sel && sel.value) || 'Focus Session';
      const modeLbl = sessionModeMins > 0 ? `${sessionModeMins}m Focus` : 'Stopwatch';
      badge.textContent = `${sName} · ${modeLbl}`;
    }
  }
  function stopSessionInterval() {
    if (sessionTimerId) { clearInterval(sessionTimerId); sessionTimerId = null; }
    sessionRunning = false;
  }
  function setSessionPreset(mins) {
    stopSessionInterval();
    sessionModeMins = mins;
    sessionRemainingSec = mins * 60;
    sessionElapsedSec = 0;
    document.querySelectorAll('#sessionPresets .spreset, #fsPresetsRow .fs-preset').forEach(b => {
      b.classList.toggle('active', Number(b.dataset.mins) === mins);
    });
    updateSessionDisplay();
  }
  function toggleSessionRun() {
    if (sessionRunning) {
      stopSessionInterval();
      updateSessionDisplay();
    } else {
      sessionRunning = true;
      updateSessionDisplay();
      sessionTimerId = setInterval(() => {
        sessionElapsedSec++;
        if (sessionModeMins > 0) {
          sessionRemainingSec = Math.max(0, sessionRemainingSec - 1);
          if (sessionRemainingSec === 0) {
            stopSessionInterval();
            showToast('Session complete! Tap Finish & Log.');
          }
        }
        updateSessionDisplay();
      }, 1000);
    }
  }
  function finishAndLogSession() {
    stopSessionInterval();
    const minsLogged = Math.max(15, Math.round(sessionElapsedSec / 60));
    const addedHrs = Math.round((minsLogged / 60) * 10) / 10;
    const hrs = getStudyHoursMap();
    const t = todayISO();
    hrs[t] = Math.round(((parseFloat(hrs[t]) || 0) + addedHrs) * 10) / 10;
    const sel = document.getElementById('sessionSubject');
    const subjName = sel && sel.value;
    if (subjName && subjName !== 'General') {
      const sMap = getSubjectHoursMap();
      sMap[subjName] = Math.round(((parseFloat(sMap[subjName]) || 0) + addedHrs) * 10) / 10;
    }
    saveStore();
    setSessionPreset(sessionModeMins);
    closeFullscreenTimer();
    closeOverlay('sessionOverlay');
    renderDashboard();
    showToast(`Logged +${addedHrs.toFixed(1)}h${subjName ? ' · ' + subjName : ''}`);
  }
  function openFullscreenTimer() {
    setFsTheme(getFsTheme());
    updateSessionDisplay();
    closeOverlay('sessionOverlay');
    const ov = document.getElementById('fsTimerOverlay');
    if (ov) {
      ov.classList.add('open');
      ov.setAttribute('aria-hidden', 'false');
    }
    try {
      if (document.documentElement.requestFullscreen && !document.fullscreenElement) {
        document.documentElement.requestFullscreen().catch(() => {});
      }
    } catch (e) {}
  }
  function closeFullscreenTimer() {
    const ov = document.getElementById('fsTimerOverlay');
    if (ov) {
      ov.classList.remove('open');
      ov.setAttribute('aria-hidden', 'true');
    }
    try {
      if (document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
    } catch (e) {}
  }
  function openSessionModal() {
    const sel = document.getElementById('sessionSubject');
    if (sel) {
      const subjs = getActiveSubjects();
      sel.innerHTML = subjs.map(s => `<option value="${escHtml(s.name)}">${escHtml(s.name)}</option>`).join('') || '<option value="General">General Study</option>';
    }
    updateSessionDisplay();
    openOverlay('sessionOverlay');
  }

  /* ══════════════════════════════════════════════
     TRACKER PAGE
  ══════════════════════════════════════════════ */
  function buildStabs() {
    const wrap = document.getElementById('stabs');
    wrap.innerHTML = '';
    const subjects = getActiveSubjects();
    if (curTab !== 'All' && !subjects.some(s => s.name === curTab)) curTab = 'All';

    const allBtn = document.createElement('button');
    allBtn.type = 'button';
    allBtn.className = 'stab' + (curTab === 'All' ? ' active' : '');
    allBtn.dataset.s = 'All';
    allBtn.textContent = 'All';
    allBtn.addEventListener('click', () => {
      curTab = 'All';
      buildStabs();
      applyStab();
    });
    wrap.appendChild(allBtn);

    subjects.forEach(s => {
      const clr = getSubjColor(s.name);
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'stab' + (curTab === s.name ? ' active' : '');
      b.dataset.s = s.name;
      if (curTab === s.name) {
        const meta = DB && DB.subjectMeta && DB.subjectMeta[s.name];
        const pillClr = (meta && meta.color) || '#2563EB';
        b.style.background = pillClr;
        b.style.borderColor = pillClr;
        b.style.color = '#fff';
      }
      b.innerHTML = `${window.APP_ICONS.getSubjectIconSVG(getSubjIconKey(s.name))}<span>${escHtml(getSubjShort(s.name))}</span>`;
      b.addEventListener('click', () => {
        curTab = s.name;
        buildStabs();
        applyStab();
      });
      wrap.appendChild(b);
    });
  }

  function applyStab() {
    const q = (document.getElementById('chapterSearch').value || '').trim().toLowerCase();
    const grid = document.getElementById('subjCardsGrid');
    const showAllGrid = curTab === 'All' && !q;
    if (grid) { grid.hidden = !showAllGrid; grid.style.display = showAllGrid ? '' : 'none'; }

    document.querySelectorAll('.subj-block').forEach(block => {
      if (showAllGrid) {
        block.hidden = true;
        return;
      }
      const tabMatch = curTab === 'All' || block.dataset.s === curTab;
      if (!tabMatch) {
        block.hidden = true;
        return;
      }
      if (!q) {
        block.hidden = false;
        block.querySelectorAll('.ch-card').forEach(c => { c.hidden = false; });
        return;
      }
      let anyVisible = false;
      block.querySelectorAll('.ch-card').forEach(c => {
        const hit = c.dataset.ch.toLowerCase().includes(q) || c.dataset.subj.toLowerCase().includes(q);
        c.hidden = !hit;
        if (hit) anyVisible = true;
      });
      block.hidden = !anyVisible;
    });
  }

  function buildSubjectCardsGrid(subjects) {
    const grid = document.createElement('div');
    grid.className = 'subj-cards-grid';
    grid.id = 'subjCardsGrid';
    const circ = 2 * Math.PI * 21; // r=21 -> 131.95
    subjects.forEach(subj => {
      const chs = subjAllChs(subj);
      const doneN = chs.filter(ch => isDone(subj.name, ch)).length;
      const doneSteps = chs.reduce((acc, ch) => acc + stepsCount(subj.name, ch), 0);
      const totalSteps = chs.length * 3;
      const pct = totalSteps ? Math.round((doneSteps / totalSteps) * 100) : 0;
      const rated = chs.map(ch => cs(subj.name, ch).prep || 0).filter(v => v > 0);
      const avgPrep = rated.length ? (rated.reduce((a, b) => a + b, 0) / rated.length).toFixed(1) : null;
      const clr = getSubjColor(subj.name);
      const offset = circ - (pct / 100) * circ;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'subj-box-card';
      btn.dataset.s = subj.name;
      btn.innerHTML = `
        <div class="subj-ring">
          <svg width="52" height="52" viewBox="0 0 52 52">
            <circle class="subj-ring-bg" cx="26" cy="26" r="21" stroke-width="5"/>
            <circle class="subj-ring-arc" cx="26" cy="26" r="21" stroke-width="5"
              stroke="${clr}" stroke-dasharray="${circ.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}"/>
            <text class="subj-ring-pct" x="26" y="27">${pct}%</text>
          </svg>
        </div>
        <div class="subj-box-info">
          <div class="subj-box-top">
            <div class="subj-box-ico" style="background:${clr}1f;color:${clr}">${window.APP_ICONS.getSubjectIconSVG(getSubjIconKey(subj.name))}</div>
            <div class="subj-box-name">${escHtml(subj.name)}</div>
          </div>
          <div class="subj-box-meta">${doneN}/${chs.length} chapters · ${doneSteps}/${totalSteps} steps${avgPrep ? ` · ★ ${avgPrep}` : ''}</div>
        </div>
        <div class="subj-box-arrow">›</div>`;
      btn.addEventListener('click', () => {
        curTab = subj.name;
        buildStabs();
        applyStab();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
      grid.appendChild(btn);
    });
    return grid;
  }

  function refreshSubjCard(subj) {
    const card = document.querySelector(`#subjCardsGrid .subj-box-card[data-s="${CSS.escape(subj.name)}"]`);
    if (!card) return;
    const chs = subjAllChs(subj);
    const doneN = chs.filter(ch => isDone(subj.name, ch)).length;
    const doneSteps = chs.reduce((acc, ch) => acc + stepsCount(subj.name, ch), 0);
    const totalSteps = chs.length * 3;
    const pct = totalSteps ? Math.round((doneSteps / totalSteps) * 100) : 0;
    const rated = chs.map(ch => cs(subj.name, ch).prep || 0).filter(v => v > 0);
    const avgPrep = rated.length ? (rated.reduce((a, b) => a + b, 0) / rated.length).toFixed(1) : null;
    const circ = 2 * Math.PI * 21;
    const arc = card.querySelector('.subj-ring-arc');
    if (arc) arc.setAttribute('stroke-dashoffset', (circ - (pct / 100) * circ).toFixed(1));
    const pctEl = card.querySelector('.subj-ring-pct');
    if (pctEl) pctEl.textContent = pct + '%';
    const metaEl = card.querySelector('.subj-box-meta');
    if (metaEl) metaEl.textContent = `${doneN}/${chs.length} chapters · ${doneSteps}/${totalSteps} steps${avgPrep ? ` · ★ ${avgPrep}` : ''}`;
  }

  function buildTracker() {
    const root = document.getElementById('trackerContent');
    root.innerHTML = '';
    const subjects = getActiveSubjects();
    if (!subjects.length) {
      root.innerHTML = `<div class="plan-empty"><div class="pe-ico">📚</div><div class="pe-txt">No subjects selected yet.<br>Tap <b>⚙ Subjects</b> to choose your board, class, and subjects.</div></div>`;
      return;
    }

    root.appendChild(buildSubjectCardsGrid(subjects));

    subjects.forEach(subj => {
      const chs = subjAllChs(subj);
      const doneN = chs.filter(ch => isDone(subj.name, ch)).length;
      const pct = chs.length ? Math.round(doneN / chs.length * 100) : 0;
      const clr = getSubjColor(subj.name);
      const block = document.createElement('div');
      block.className = 'subj-block';
      block.dataset.s = subj.name;
      block.innerHTML = `
        <div class="subj-hdr">
          <div class="subj-hdr-ico" style="background:${clr}1f;color:${clr}">${window.APP_ICONS.getSubjectIconSVG(getSubjIconKey(subj.name))}</div>
          <div class="subj-hdr-name">${escHtml(subj.name)}${subj.isAddon ? `<span class="subj-tag">${escHtml(subj.addonLabel)}</span>` : ''}</div>
          <div class="subj-hdr-frac" style="color:${clr}">${doneN}/${chs.length}</div>
        </div>
        <div class="subj-prog"><div class="subj-prog-fill" style="background:${clr};width:${pct}%"></div></div>`;

      if (subj.groups) {
        subj.groups.forEach(g => {
          const gl = document.createElement('div');
          gl.className = 'group-label';
          gl.textContent = g.label;
          block.appendChild(gl);
          block.appendChild(buildChList(subj, g.chs));
        });
      } else {
        block.appendChild(buildChList(subj, subj.chs || []));
      }
      root.appendChild(block);
    });
    applyStab();
  }

  function buildChList(subj, chs) {
    const wrap = document.createElement('div');
    chs.forEach(ch => wrap.appendChild(buildChCard(subj, ch)));
    return wrap;
  }

  function buildChCard(subj, ch) {
    const s = cs(subj.name, ch);
    const done = isDone(subj.name, ch);
    const n = stepsCount(subj.name, ch);
    const sl = getStepLabels(subj);
    const got = s.got !== '' ? parseFloat(s.got) : null;
    const max = parseFloat(s.max) || 25;
    const spct = got !== null ? Math.min(100, (got / max) * 100) : 0;
    const scol = scoreColor(spct);
    const metaParts = [];
    if (s.read) metaParts.push(sl[0].short);
    if (s.ncert) metaParts.push(sl[1].short);
    if (s.pyq) metaParts.push(sl[2].short);
    const meta = done ? 'Completed ✓' : metaParts.length ? metaParts.join(' · ') : 'Not started';

    const card = document.createElement('div');
    card.className = 'ch-card' + (done ? ' completed' : n === 2 ? ' step2' : n >= 1 ? ' step1' : '');
    card.dataset.subj = subj.name;
    card.dataset.ch = ch;

    card.innerHTML = `
      <div class="ch-head">
        <div class="ch-stepper">${done ? '✓' : n || ''}</div>
        <div class="ch-info">
          <div class="ch-name">${escHtml(ch)}</div>
          <div class="ch-sub">${escHtml(meta)}</div>
        </div>
        <div class="ch-score-tag${got !== null ? ' scored' : ''}" style="${got !== null ? 'color:' + scol : ''}">${got !== null ? got + '/' + max : '—'}</div>
        <div class="ch-arrow">›</div>
      </div>
      <div class="ch-body">
        <div class="step-dots">
          <div class="sdot${s.read ? ' on' : ''}"></div>
          <div class="sdot${s.ncert ? ' on' : ''}"></div>
          <div class="sdot${s.pyq ? ' on' : ''}"></div>
        </div>
        <div class="cklist">
          ${sl.map((step, idx) => `
            <div class="ck-row${s[step.key] ? ' ticked' : ''}" data-t="${step.key}">
              <span class="ck-num">${idx + 1}</span>
              <div class="ck-circle">✓</div>
              <div class="ck-lbl"><strong>${escHtml(step.title)}</strong><span>${escHtml(step.sub)}</span></div>
            </div>`).join('')}
        </div>
        <div class="score-box">
          <div class="score-box-title">Test Score</div>
          <div class="score-inputs">
            <input type="number" min="0" max="9999" inputmode="numeric" value="${escHtml(s.got)}" placeholder="0">
            <span class="div">/</span>
            <input type="number" min="1" max="9999" inputmode="numeric" value="${escHtml(s.max)}" placeholder="25">
          </div>
          <div class="sbar-wrap"><div class="sbar-fill" style="width:${spct}%;background:${spct > 0 ? scol : 'transparent'}"></div></div>
          <div class="sbar-pct">${spct > 0 ? Math.round(spct) + '%' : ''}</div>
        </div>
        <div class="chapter-tools">
          <div class="chapter-tool">
            <div class="tool-label">Prep Meter</div>
            <div class="prep-set" role="group" aria-label="Rate how prepared you are from 1 to 5 stars">
              ${[1, 2, 3, 4, 5].map(level => {
                const lit = s.prep >= level ? ' ' + prepTierClass(s.prep) : '';
                return `<button type="button" class="prep-star${lit}" data-level="${level}" aria-label="Prep ${level} star" aria-pressed="${s.prep >= level}">★</button>`;
              }).join('')}
              <span class="prep-note">${escHtml(prepTierText(s.prep))}</span>
            </div>
          </div>
          <div class="chapter-tool">
            <div class="tool-label">Revision rounds</div>
            <div class="revision-set">
              ${s.revisions.map((rDone, i) => `<button type="button" class="revision-btn${rDone ? ' done' : ''}" data-round="${i}" ${(!done && !rDone || (i > 0 && !s.revisions[i - 1] && !rDone)) ? 'disabled' : ''} aria-pressed="${rDone}">Revision ${i + 1} ${rDone ? 'done' : 'pending'}</button>`).join('')}
            </div>
          </div>
        </div>
        <div class="done-banner">✓ Chapter complete!</div>
      </div>`;

    card.querySelector('.ch-head').addEventListener('click', () => card.classList.toggle('open'));

    card.querySelectorAll('.ck-row').forEach(row => {
      row.addEventListener('click', e => {
        e.stopPropagation();
        const st = cs(subj.name, ch);
        st[row.dataset.t] = !st[row.dataset.t];
        saveStore();
        refreshCard(card, subj, ch);
        updateOverview();
        refreshSubjHdr(subj);
        syncPlanFromTracker();
        if (curPage === 'plan') renderPlan();
      });
    });

    card.querySelectorAll('.prep-star').forEach(button => {
      button.addEventListener('click', e => {
        e.stopPropagation();
        const st = cs(subj.name, ch);
        const clicked = Number(button.dataset.level);
        st.prep = st.prep === clicked ? 0 : clicked;
        saveStore();
        const tier = prepTierClass(st.prep);
        card.querySelectorAll('.prep-star').forEach(item => {
          const lvl = Number(item.dataset.level);
          const lit = st.prep >= lvl;
          item.className = 'prep-star' + (lit && tier ? ' ' + tier : '');
          item.setAttribute('aria-pressed', lit);
        });
        card.querySelector('.prep-note').textContent = prepTierText(st.prep);
        refreshSubjCard(subj);
      });
    });

    card.querySelectorAll('.revision-btn').forEach(button => {
      button.addEventListener('click', e => {
        e.stopPropagation();
        const st = cs(subj.name, ch);
        const round = Number(button.dataset.round);
        if (!st.revisions[round] && (!isDone(subj.name, ch) || (round > 0 && !st.revisions[round - 1]))) return;
        st.revisions[round] = !st.revisions[round];
        if (!st.revisions[round]) {
          for (let i = round + 1; i < st.revisions.length; i++) st.revisions[i] = false;
        }
        saveStore();
        card.querySelectorAll('.revision-btn').forEach((item, i) => {
          item.classList.toggle('done', st.revisions[i]);
          item.textContent = `Revision ${i + 1} ${st.revisions[i] ? 'done' : 'pending'}`;
          item.disabled = (!isDone(subj.name, ch) && !st.revisions[i]) || (i > 0 && !st.revisions[i - 1] && !st.revisions[i]);
          item.setAttribute('aria-pressed', st.revisions[i]);
        });
      });
    });

    const [gi, mi] = card.querySelectorAll('.score-inputs input');
    gi.addEventListener('input', () => { cs(subj.name, ch).got = gi.value; saveStore(); refreshScoreBar(card, subj, ch); updateOverview(); });
    mi.addEventListener('input', () => { cs(subj.name, ch).max = mi.value || '25'; saveStore(); refreshScoreBar(card, subj, ch); updateOverview(); });
    [gi, mi].forEach(i => i.addEventListener('click', e => e.stopPropagation()));
    return card;
  }

  function refreshCard(card, subj, ch) {
    const s = cs(subj.name, ch);
    const done = isDone(subj.name, ch);
    const n = stepsCount(subj.name, ch);
    const sl = getStepLabels(subj);
    card.className = 'ch-card' + (done ? ' completed' : n === 2 ? ' step2' : n >= 1 ? ' step1' : '') + (card.classList.contains('open') ? ' open' : '');
    const stepper = card.querySelector('.ch-stepper');
    if (stepper) stepper.textContent = done ? '✓' : n || '';
    const metaParts = [];
    if (s.read) metaParts.push(sl[0].short);
    if (s.ncert) metaParts.push(sl[1].short);
    if (s.pyq) metaParts.push(sl[2].short);
    const sub = card.querySelector('.ch-sub');
    if (sub) sub.textContent = done ? 'Completed ✓' : metaParts.length ? metaParts.join(' · ') : 'Not started';
    card.querySelectorAll('.sdot').forEach((d, i) => d.classList.toggle('on', [s.read, s.ncert, s.pyq][i]));
    card.querySelectorAll('.ck-row').forEach(r => r.classList.toggle('ticked', !!s[r.dataset.t]));
    card.querySelectorAll('.revision-btn').forEach((button, i) => {
      button.disabled = (!done && !s.revisions[i]) || (i > 0 && !s.revisions[i - 1] && !s.revisions[i]);
    });
    refreshScoreBar(card, subj, ch);
  }

  function refreshScoreBar(card, subj, ch) {
    const s = cs(subj.name, ch);
    const got = s.got !== '' ? parseFloat(s.got) : null;
    const max = parseFloat(s.max) || 25;
    const pct = got !== null ? Math.min(100, (got / max) * 100) : 0;
    const c = scoreColor(pct);
    const fill = card.querySelector('.sbar-fill');
    if (fill) { fill.style.width = pct + '%'; fill.style.background = pct > 0 ? c : 'transparent'; }
    const lbl = card.querySelector('.sbar-pct');
    if (lbl) lbl.textContent = pct > 0 ? Math.round(pct) + '%' : '';
    const tag = card.querySelector('.ch-score-tag');
    if (tag) {
      tag.textContent = got !== null ? got + '/' + max : '—';
      tag.classList.toggle('scored', got !== null);
      tag.style.color = got !== null ? c : '';
    }
  }

  function refreshTrackerChapter(subjName, ch) {
    const card = Array.from(document.querySelectorAll('.ch-card')).find(item => item.dataset.subj === subjName && item.dataset.ch === ch);
    const subj = getActiveSubjects().find(item => item.name === subjName);
    if (card && subj) { refreshCard(card, subj, ch); refreshSubjHdr(subj); }
    updateOverview();
  }

  function refreshSubjHdr(subj) {
    refreshSubjCard(subj);
    const block = Array.from(document.querySelectorAll('.subj-block')).find(el => el.dataset.s === subj.name);
    if (!block) return;
    const chs = subjAllChs(subj);
    const doneN = chs.filter(ch => isDone(subj.name, ch)).length;
    const pct = chs.length ? Math.round(doneN / chs.length * 100) : 0;
    const frac = block.querySelector('.subj-hdr-frac');
    if (frac) frac.textContent = `${doneN}/${chs.length}`;
    const bar = block.querySelector('.subj-prog-fill');
    if (bar) bar.style.width = pct + '%';
  }

  function updateOverview() {
    let tot = 0, done = 0, prog = 0, scores = [];
    getActiveSubjects().forEach(subj => subjAllChs(subj).forEach(ch => {
      tot++;
      if (isDone(subj.name, ch)) done++;
      else if (inProg(subj.name, ch)) prog++;
      const s = cs(subj.name, ch);
      if (s.got !== '') {
        const g = parseFloat(s.got), m = parseFloat(s.max) || 25;
        if (!Number.isNaN(g) && m > 0) scores.push(Math.round(g / m * 100));
      }
    }));
    const u = getUser();
    if (!scores.length && u && Array.isArray(u.exams) && u.exams.length) {
      u.exams.forEach(ex => {
        const ks = Object.keys(ex.scores || {});
        const g = ks.reduce((a, k) => a + (ex.scores[k].got || 0), 0);
        const m = ks.reduce((a, k) => a + (ex.scores[k].max || 100), 0);
        if (m > 0) scores.push(Math.round(g / m * 100));
      });
    }
    const pct = tot ? Math.round(done / tot * 100) : 0;
    const avg = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null;
    const setText = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    setText('dashTotal', tot);
    setText('dashDone', done);
    setText('dashProg', prog);
    setText('dashAvg', avg !== null ? String(avg) : '—');
    setText('dashPct', pct + '%');
    const arc = document.getElementById('dashArc');
    if (arc) {
      const circ = 301.59;
      arc.setAttribute('stroke-dashoffset', (circ - (pct / 100) * circ).toFixed(2));
      arc.setAttribute('stroke', pct >= 75 ? 'var(--green)' : pct >= 40 ? 'var(--orange)' : 'var(--blue)');
    }
  }

  /* ══════════════════════════════════════════════
     PLAN PAGE
  ══════════════════════════════════════════════ */
  function getPlan() {
    const u = getUser();
    if (!u) return { tasks: [], settings: { target: 5 } };
    if (!u.plan) u.plan = { tasks: [], settings: { target: 5 } };
    if (!Array.isArray(u.plan.tasks)) u.plan.tasks = [];
    if (!u.plan.settings) u.plan.settings = { target: 5 };
    return u.plan;
  }

  function isCarryTask(task) {
    return !!task.carried || (planDate === todayISO() && task.date < todayISO());
  }

  function subjectPlanStats(subj) {
    const u = getUser();
    const exams = (u && u.exams) || [];
    const chs = subjAllChs(subj), total = chs.length * 3;
    const completed = chs.reduce((sum, ch) => sum + stepsCount(subj.name, ch), 0);
    const coverage = total ? Math.round(completed / total * 100) : 0;
    const marks = exams.flatMap(ex => {
      const score = ex.scores && ex.scores[subj.name];
      return score && score.max ? [(score.got / score.max) * 100] : [];
    });
    const average = marks.length ? Math.round(marks.reduce((a, b) => a + b, 0) / marks.length) : null;
    const need = average === null ? 100 - coverage : (100 - coverage) * 0.55 + (100 - average) * 0.45;
    return { coverage, average, need };
  }

  function renderCoverageFocus() {
    const root = document.getElementById('coverageFocus');
    const rows = getActiveSubjects().map(subj => ({ subj, ...subjectPlanStats(subj) })).sort((a, b) => b.need - a.need);
    root.innerHTML = `<div class="coverage-title">Coverage &amp; marks focus</div>${rows.map(({ subj, coverage, average }) => `
      <div class="coverage-row">
        <span class="coverage-name">${escHtml(subj.name)}</span>
        <span class="coverage-bar" title="${coverage}% chapter coverage"><span style="width:${coverage}%;background:${getSubjColor(subj.name)}"></span></span>
        <span class="coverage-marks">${average === null ? 'No marks' : average + '% marks'}</span>
      </div>`).join('')}`;
  }

  function autoGenerate() {
    const plan = getPlan();
    const date = planDate;
    const already = new Set(plan.tasks.filter(t => t.type !== 'custom').map(t => t.subj + '§' + t.ch + '§' + t.type));
    const subjects = getActiveSubjects().map(subj => {
      const candidates = [];
      subjAllChs(subj).forEach(ch => {
        if (isDone(subj.name, ch)) return;
        const state = cs(subj.name, ch);
        ['read', 'ncert', 'pyq'].forEach((type, index) => {
          const key = subj.name + '§' + ch + '§' + type;
          if (!state[type] && !already.has(key)) {
            candidates.push({ subj: subj.name, ch, type, index, steps: stepsCount(subj.name, ch), prep: state.prep || 0 });
          }
        });
      });
      candidates.sort((a, b) => a.steps - b.steps || a.prep - b.prep || a.index - b.index);
      return { subj, need: subjectPlanStats(subj).need, candidates };
    }).filter(item => item.candidates.length).sort((a, b) => b.need - a.need);

    if (!subjects.length) {
      showToast('All pending tasks are already planned or done!');
      return;
    }
    const pick = [];
    while (pick.length < plan.settings.target && subjects.some(item => item.candidates.length)) {
      subjects.forEach(item => {
        if (pick.length < plan.settings.target && item.candidates.length) pick.push(item.candidates.shift());
      });
    }
    pick.forEach(c => plan.tasks.push({ id: '' + Date.now() + Math.random(), subj: c.subj, ch: c.ch, type: c.type, date, done: false, carried: false }));
    saveStore();
    renderPlan();
    showToast(`Added ${pick.length} study tasks`);
  }

  function syncPlanFromTracker() {
    const plan = getPlan();
    let changed = false;
    plan.tasks.forEach(task => {
      if (task.type === 'custom') return;
      const done = !!cs(task.subj, task.ch)[task.type];
      if (task.done !== done) {
        task.done = done;
        if (done) task.doneAt = todayISO(); else delete task.doneAt;
        changed = true;
      }
    });
    if (changed) saveStore();
  }

  function renderPlan() {
    syncPlanFromTracker();
    renderCoverageFocus();
    const plan = getPlan();
    document.getElementById('targetVal').textContent = plan.settings.target;
    const dl = dateLabel(planDate);
    document.getElementById('dateMain').textContent = dl.main;
    document.getElementById('dateSub').textContent = dl.sub;

    const dayTasks = plan.tasks.filter(t => t.date === planDate || (planDate === todayISO() && t.date < todayISO() && !t.done));
    const doneN = dayTasks.filter(t => t.done).length;
    const tot = dayTasks.length, leftN = tot - doneN;
    const carryN = dayTasks.filter(t => isCarryTask(t) && !t.done).length;
    const pct = tot ? Math.round(doneN / tot * 100) : 0;

    document.getElementById('psDone').textContent = doneN;
    document.getElementById('psLeft').textContent = leftN;
    document.getElementById('psCarry').textContent = carryN;
    document.getElementById('planBarLabel').textContent = planDate === todayISO() ? "Today's progress" : `${dl.main}'s progress`;
    document.getElementById('planBarPct').textContent = pct + '%';
    const fill = document.getElementById('planBarFill');
    fill.style.width = pct + '%';
    fill.style.background = scoreColor(pct);

    const body = document.getElementById('planBody');
    body.innerHTML = '';
    if (!tot) {
      body.innerHTML = `<div class="plan-empty"><div class="pe-ico">📋</div><div class="pe-txt">No tasks for ${escHtml(dl.main.toLowerCase())}.<br>Tap <b>⚡ Auto-fill</b> to generate, or <b>+ Add Task</b> to add manually.</div></div>`;
      return;
    }

    const carryPend = dayTasks.filter(t => isCarryTask(t) && !t.done);
    const normPend = dayTasks.filter(t => !isCarryTask(t) && !t.done);
    const doneList = dayTasks.filter(t => t.done);
    const activeSubjects = getActiveSubjects();

    function makeGroup(title, tasks) {
      if (!tasks.length) return;
      const g = document.createElement('div');
      g.className = 'task-group';
      g.innerHTML = `<div class="tg-title">${title}<span class="tg-count">${tasks.length}</span></div>`;
      const card = document.createElement('div');
      card.className = 'task-list-card';
      tasks.forEach(t => {
        const subjObj = activeSubjects.find(s => s.name === t.subj);
        const sl = getStepLabels(subjObj);
        const pillLabel = t.type === 'custom' ? 'CUSTOM' : (sl.find(x => x.key === t.type)?.short || t.type).toUpperCase();
        const row = document.createElement('div');
        row.className = 'task-row' + (t.done ? ' t-done' : '');
        const syncedInTracker = !t.done && t.type !== 'custom' && cs(t.subj, t.ch)[t.type];
        row.innerHTML = `
          <div class="t-check">${t.done ? '✓' : ''}</div>
          <div class="task-info">
            <div class="task-text">${escHtml(t.title || t.ch)}</div>
            <div class="task-meta">
              <span class="task-sdot" style="background:${t.type === 'custom' ? '#888' : getSubjColor(t.subj)}"></span>
              <span class="task-sname">${escHtml(t.subj || 'Custom')}</span>
              <span class="t-pill ${escHtml(t.type)}">${escHtml(pillLabel)}</span>
              ${isCarryTask(t) && !t.done ? '<span class="t-carry-tag">Carried</span>' : ''}
              ${syncedInTracker ? '<span class="t-synced-tag">Done in tracker</span>' : ''}
            </div>
          </div>
          <div class="task-btns">
            ${!t.done ? '<button type="button" class="t-btn rsched-btn">📅</button>' : ''}
            <button type="button" class="t-btn del del-btn">✕</button>
          </div>`;
        row.querySelector('.t-check').addEventListener('click', () => {
          t.done = !t.done;
          if (t.done) t.doneAt = todayISO(); else delete t.doneAt;
          if (t.type !== 'custom') {
            cs(t.subj, t.ch)[t.type] = t.done;
            refreshTrackerChapter(t.subj, t.ch);
          }
          saveStore();
          renderPlan();
        });
        const rb = row.querySelector('.rsched-btn');
        if (rb) rb.addEventListener('click', e => { e.stopPropagation(); openResched(t.id); });
        row.querySelector('.del-btn').addEventListener('click', e => {
          e.stopPropagation();
          plan.tasks = plan.tasks.filter(x => x.id !== t.id);
          saveStore();
          renderPlan();
        });
        card.appendChild(row);
      });
      g.appendChild(card);
      body.appendChild(g);
    }

    if (carryPend.length) makeGroup('Carried Over', carryPend);
    if (normPend.length) makeGroup('To Do', normPend);
    if (doneList.length) makeGroup('Completed', doneList);
  }

  /* ── Assign / Custom / Reschedule modals ── */
  function openAssign() {
    asSel = null; asType = null;
    document.getElementById('asSearch').value = '';
    document.getElementById('asDate').value = planDate;
    const sl = getStepLabels(null);
    const pills = document.querySelectorAll('#assignTypePills .type-pill');
    pills.forEach((p, idx) => {
      p.className = 'type-pill';
      if (sl[idx]) p.textContent = sl[idx].short;
    });
    renderAssignList();
    openOverlay('assignOverlay');
  }

  function renderAssignList() {
    const q = (document.getElementById('asSearch').value || '').toLowerCase();
    const list = document.getElementById('asList');
    list.innerHTML = '';
    getAllChaptersFlat()
      .filter(item => !q || item.ch.toLowerCase().includes(q) || item.subj.toLowerCase().includes(q))
      .forEach(item => {
        const row = document.createElement('div');
        row.className = 'assign-row' + (asSel && asSel.ch === item.ch && asSel.subj === item.subj ? ' sel' : '');
        row.innerHTML = `<div class="arow-dot" style="background:${item.color}"></div><div class="arow-name">${escHtml(item.ch)}</div><div class="arow-subj">${escHtml(getSubjShort(item.subj))}</div>`;
        row.addEventListener('click', () => { asSel = item; renderAssignList(); });
        list.appendChild(row);
      });
  }

  function openResched(id) {
    reschedId = id;
    const t = getPlan().tasks.find(x => x.id === id);
    document.getElementById('rschedDate').value = t ? t.date : todayISO();
    openOverlay('rschedOverlay');
  }

  /* ══════════════════════════════════════════════
     REVISION PAGE
  ══════════════════════════════════════════════ */
  function renderRevisionAnalysis() {
    const u = getUser();
    const root = document.getElementById('revisionAnalysis');
    if (!u || !root) return;
    const subjects = getActiveSubjects();
    let totalCh = 0, pendingCh = 0, pendingSteps = 0, totalRevDone = 0, totalRevPossible = 0;
    let prepSum = 0, prepCount = 0, lowPrepCount = 0;
    let earliestDays = null, totalNeededStepsPerDay = 0, behindSubjs = 0, datedSubjs = 0;

    subjects.forEach(subj => {
      const chs = subjAllChs(subj);
      let subjRemCh = 0, subjRemSteps = 0;
      chs.forEach(ch => {
        totalCh++;
        const st = cs(subj.name, ch);
        const sc = stepsCount(subj.name, ch);
        if (sc < 3) { pendingCh++; subjRemCh++; }
        const remS = 3 - sc;
        pendingSteps += remS;
        subjRemSteps += remS;
        totalRevPossible += 2;
        totalRevDone += (st.revisions || []).filter(Boolean).length;
        if (st.prep > 0) {
          prepSum += st.prep;
          prepCount++;
          if (st.prep <= 2) lowPrepCount++;
        }
      });
      const iso = u.boardDates && u.boardDates[subj.name];
      if (iso) {
        datedSubjs++;
        const days = Math.round((fromISO(iso) - fromISO(todayISO())) / 86400000);
        if (days > 0) {
          if (earliestDays === null || days < earliestDays) earliestDays = days;
          totalNeededStepsPerDay += subjRemSteps / days;
          if (subjRemCh > days) behindSubjs++;
        } else if (subjRemCh > 0) {
          behindSubjs++;
        }
      }
    });

    const dailyTarget = getPlan().settings.target || 5;
    const avgPrep = prepCount ? (prepSum / prepCount).toFixed(1) : '—';
    let pillCls = 'neutral', pillTxt = 'Set Exam Dates', msg = '';

    if (pendingCh === 0 && totalCh > 0) {
      pillCls = 'ontime';
      pillTxt = 'Syllabus Complete';
      msg = `All ${totalCh} chapters are complete! Focus on Revision rounds (${totalRevDone}/${totalRevPossible} done)${lowPrepCount ? ` and boosting ${lowPrepCount} low-prep chapters` : ''}.`;
    } else if (!datedSubjs) {
      pillCls = 'neutral';
      pillTxt = 'Dates Needed';
      const daysAtTarget = Math.ceil(pendingSteps / dailyTarget);
      msg = `You have ${pendingCh} pending chapters (${pendingSteps} steps left). At your target of ${dailyTarget} tasks/day, you'll finish in ~${daysAtTarget} days. Add exam dates below to check pace.`;
    } else if (behindSubjs > 0 || totalNeededStepsPerDay > dailyTarget * 1.15) {
      pillCls = 'behind';
      pillTxt = 'Behind Pace';
      msg = `You need ~${totalNeededStepsPerDay.toFixed(1)} study steps/day across upcoming exams (your daily target is ${dailyTarget}). ${behindSubjs ? `${behindSubjs} subject(s) have more pending chapters than days left.` : 'Increase your daily target or prioritize low-prep chapters.'}`;
    } else if (totalNeededStepsPerDay > dailyTarget * 0.8) {
      pillCls = 'tight';
      pillTxt = 'Tight Pace';
      msg = `You need ~${totalNeededStepsPerDay.toFixed(1)} steps/day against your ${dailyTarget} tasks/day target${earliestDays ? ` (nearest exam in ${earliestDays}d)` : ''}. Stay consistent${lowPrepCount ? ` and review ${lowPrepCount} low-prep (≤2★) chapters` : ''}.`;
    } else {
      pillCls = 'ontime';
      pillTxt = 'On Pace';
      msg = `Looking solid — you need ~${totalNeededStepsPerDay.toFixed(1)} steps/day, comfortably inside your ${dailyTarget} tasks/day target${earliestDays ? ` (nearest exam in ${earliestDays}d)` : ''}.`;
    }

    root.innerHTML = `
      <div class="rev-analysis-card">
        <div class="rev-verdict-row">
          <div class="rev-verdict-title">Readiness &amp; Pace Analysis</div>
          <span class="rev-pace-pill ${pillCls}">${pillTxt}</span>
        </div>
        <div class="rev-verdict-msg">${escHtml(msg)}</div>
        <div class="rev-kpis">
          <div class="rev-kpi"><div class="rev-kpi-v">${pendingCh}</div><div class="rev-kpi-l">Pending Ch</div></div>
          <div class="rev-kpi"><div class="rev-kpi-v">${pendingSteps}</div><div class="rev-kpi-l">Pending Steps</div></div>
          <div class="rev-kpi"><div class="rev-kpi-v">${totalRevDone}/${totalRevPossible}</div><div class="rev-kpi-l">Rev Rounds</div></div>
          <div class="rev-kpi"><div class="rev-kpi-v">${avgPrep === '—' ? '—' : '★ ' + avgPrep}</div><div class="rev-kpi-l">Avg Prep${lowPrepCount ? ` (${lowPrepCount} low)` : ''}</div></div>
        </div>
      </div>`;
  }

  function renderRevision() {
    const u = getUser();
    if (!u) return;
    if (!u.boardDates) u.boardDates = {};
    const board = getBoard(u.boardId);
    document.getElementById('revisionExamHeading').textContent = `${board.name} exam dates`;
    const dateRoot = document.getElementById('boardExamDates');
    dateRoot.innerHTML = '';

    getActiveSubjects().forEach((subj, index) => {
      const row = document.createElement('div');
      row.className = 'exam-date-row';
      row.innerHTML = `<label class="exam-date-subj" for="board-date-${index}">${escHtml(subj.name)}</label>
        <input class="exam-date-input" id="board-date-${index}" type="date" value="${escHtml(u.boardDates[subj.name] || '')}" aria-label="${escHtml(subj.name)} exam date">
        <div class="exam-countdown"></div>`;
      const input = row.querySelector('input');
      const countdown = row.querySelector('.exam-countdown');
      const updateCountdown = (fromChange) => {
        const iso = input.value;
        const chs = subjAllChs(subj);
        const remaining = chs.filter(ch => !isDone(subj.name, ch)).length;
        const remSteps = chs.reduce((sum, ch) => sum + (3 - stepsCount(subj.name, ch)), 0);
        if (iso) u.boardDates[subj.name] = iso; else delete u.boardDates[subj.name];
        saveStore();
        if (!iso) {
          countdown.textContent = `${remaining} chapters (${remSteps} steps) pending`;
          countdown.className = 'exam-countdown';
        } else {
          const days = Math.round((fromISO(iso) - fromISO(todayISO())) / 86400000);
          if (days < 0) {
            countdown.textContent = `Exam passed ${Math.abs(days)}d ago · ${remaining} ch pending`;
            countdown.className = 'exam-countdown' + (remaining ? ' behind' : ' ontime');
          } else if (days === 0) {
            countdown.textContent = `Exam today · ${remaining} ch pending`;
            countdown.className = 'exam-countdown' + (remaining ? ' behind' : ' ontime');
          } else if (remaining > days) {
            countdown.textContent = `${days}d left · ${remaining} ch (${remSteps} steps) pending · Behind (~${(remaining / days).toFixed(1)} ch/day)`;
            countdown.className = 'exam-countdown behind';
          } else {
            countdown.textContent = `${days}d left · ${remaining} ch (${remSteps} steps) pending · On pace`;
            countdown.className = 'exam-countdown ontime';
          }
        }
        if (fromChange) renderRevisionAnalysis();
      };
      input.addEventListener('change', () => updateCountdown(true));
      updateCountdown(false);
      dateRoot.appendChild(row);
    });
    renderRevisionAnalysis();

    const grid = document.getElementById('weekGrid');
    const summary = document.getElementById('weekSummary');
    grid.innerHTML = '';
    const today = fromISO(todayISO());
    const monday = new Date(today);
    monday.setDate(today.getDate() - (today.getDay() + 6) % 7);
    const counts = Array(7).fill(0);
    getPlan().tasks.forEach(task => {
      if (!task.done) return;
      const completed = fromISO(task.doneAt || task.date);
      const dayIndex = Math.round((completed - monday) / 86400000);
      if (dayIndex >= 0 && dayIndex < 7) counts[dayIndex]++;
    });
    for (let i = 0; i < 7; i++) {
      const date = new Date(monday);
      date.setDate(monday.getDate() + i);
      const iso = toISO(date);
      const day = document.createElement('div');
      day.className = 'week-day' + (iso === todayISO() ? ' today' : '');
      const level = counts[i] === 0 ? 0 : counts[i] === 1 ? 1 : 2;
      day.innerHTML = `<div class="week-name">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][i]}</div><div class="week-date">${date.getDate()}</div><div class="week-count${level ? ' level-' + level : ''}">${counts[i]}</div>`;
      grid.appendChild(day);
    }
    const total = counts.reduce((a, b) => a + b, 0);
    const activeDays = counts.filter(Boolean).length;
    summary.textContent = `${total} tasks completed across ${activeDays} ${activeDays === 1 ? 'day' : 'days'} this week`;
  }

  /* ══════════════════════════════════════════════
     EXAMS PAGE
  ══════════════════════════════════════════════ */
  function openExamModal(id) {
    const u = getUser();
    if (!u) return;
    editExamId = id || null;
    document.getElementById('examModalTitle').textContent = id ? 'Edit Exam' : 'New Exam';
    document.getElementById('examDate').value = todayISO();
    document.getElementById('examName').value = '';
    const list = document.getElementById('escList');
    list.innerHTML = '';
    getActiveSubjects().forEach(s => {
      const row = document.createElement('div');
      row.className = 'esc-row';
      row.dataset.s = s.name;
      row.innerHTML = `<div class="esc-dot" style="background:${getSubjColor(s.name)}"></div><div class="esc-name">${escHtml(s.name)}</div>
        <div class="esc-inputs">
          <input type="number" class="eg" min="0" max="9999" inputmode="numeric" placeholder="Got">
          <span>/</span>
          <input type="number" class="em" min="1" max="9999" inputmode="numeric" placeholder="100" value="100">
        </div>`;
      list.appendChild(row);
    });
    if (id) {
      const ex = (u.exams || []).find(e => e.id === id);
      if (ex) {
        document.getElementById('examName').value = ex.name;
        document.getElementById('examDate').value = ex.date || '';
        list.querySelectorAll('.esc-row').forEach(row => {
          const sc = ex.scores[row.dataset.s];
          if (sc) { row.querySelector('.eg').value = sc.got; row.querySelector('.em').value = sc.max; }
        });
      }
    }
    openOverlay('examOverlay');
  }

  function saveExam() {
    const u = getUser();
    if (!u) return;
    if (!Array.isArray(u.exams)) u.exams = [];
    const name = document.getElementById('examName').value.trim();
    if (!name) { showToast('Enter an exam name'); return; }
    const date = document.getElementById('examDate').value;
    const scores = {};
    let any = false;
    document.querySelectorAll('#escList .esc-row').forEach(row => {
      const g = row.querySelector('.eg').value;
      const m = row.querySelector('.em').value || '100';
      if (g !== '') { scores[row.dataset.s] = { got: parseFloat(g), max: parseFloat(m) || 100 }; any = true; }
    });
    if (!any) { showToast('Enter at least one subject score'); return; }
    if (editExamId) {
      const ex = u.exams.find(e => e.id === editExamId);
      if (ex) { ex.name = name; ex.date = date; ex.scores = scores; }
    } else {
      u.exams.unshift({ id: '' + Date.now(), name, date, scores });
    }
    saveStore();
    closeOverlay('examOverlay');
    renderExams();
    renderDashboard();
    showToast('Exam saved');
  }

  function renderExams() {
    const u = getUser();
    const exams = (u && u.exams) || [];
    const subjects = getActiveSubjects();
    const listEl = document.getElementById('examList');
    const anaEl = document.getElementById('examAnalysis');
    if (!exams.length) {
      anaEl.innerHTML = `<div class="analysis-wrap">
        <div class="analysis-grid">
          <div class="acard"><div class="av" style="color:var(--muted)">—</div><div class="al">Overall Average</div></div>
          <div class="acard"><div class="av" style="color:var(--muted)">—</div><div class="al">Best Exam</div></div>
          <div class="acard"><div class="av" style="color:var(--muted)">—</div><div class="al">Lowest Exam</div></div>
          <div class="acard"><div class="av" style="color:var(--blue)">0</div><div class="al">Exams Logged</div></div>
        </div>
      </div>`;
      listEl.innerHTML = `<div class="plan-empty" style="padding:24px 16px"><div class="pe-txt">No exams logged yet. Tap <b>+ Add New Exam</b> above to track your marks.</div></div>`;
      return;
    }
    listEl.innerHTML = '';
    exams.forEach(ex => {
      const ks = Object.keys(ex.scores || {});
      const tg = ks.reduce((a, k) => a + (ex.scores[k].got || 0), 0);
      const tm = ks.reduce((a, k) => a + (ex.scores[k].max || 100), 0);
      const tp = tm ? Math.round(tg / tm * 100) : 0;
      const tc = scoreColor(tp);

      const chips = ks.map(sname => {
        const sc = ex.scores[sname];
        if (!sc) return '';
        const p = sc.max ? Math.round(sc.got / sc.max * 100) : 0;
        return `<span class="ecm-chip"><span class="ecm-chip-dot" style="background:${getSubjColor(sname)}"></span>${escHtml(getSubjShort(sname))} <span style="color:${scoreColor(p)}">${sc.got}/${sc.max}</span></span>`;
      }).join('');

      const card = document.createElement('div');
      card.className = 'exam-card-min';
      card.innerHTML = `
        <div class="ecm-top">
          <div class="ecm-info">
            <div class="ecm-name">${escHtml(ex.name)}</div>
            <div class="ecm-date">${escHtml(fmtDate(ex.date))} · ${tg}/${tm}</div>
          </div>
          <div class="ecm-badge" style="color:${tc}">${tp}%</div>
          <div class="exam-card-btns">
            <button type="button" class="exam-btn edit-btn">Edit</button>
            <button type="button" class="exam-btn del del-btn">✕</button>
          </div>
        </div>
        <div class="ecm-bar"><div class="ecm-bar-fill" style="width:${tp}%;background:${tc}"></div></div>
        <div class="ecm-chips">${chips}</div>`;

      card.querySelector('.edit-btn').addEventListener('click', () => openExamModal(ex.id));
      card.querySelector('.del-btn').addEventListener('click', () => {
        askConfirm('Delete Exam', `Remove "${ex.name}" from your exam log?`, 'Delete', () => {
          u.exams = u.exams.filter(e => e.id !== ex.id);
          saveStore();
          renderExams();
          renderDashboard();
          showToast('Exam deleted');
        });
      });
      listEl.appendChild(card);
    });

    const allTot = exams.map(ex => {
      const ks = Object.keys(ex.scores || {});
      const g = ks.reduce((a, k) => a + (ex.scores[k].got || 0), 0);
      const m = ks.reduce((a, k) => a + (ex.scores[k].max || 100), 0);
      return m ? Math.round(g / m * 100) : 0;
    });
    const avgAll = Math.round(allTot.reduce((a, b) => a + b, 0) / allTot.length);
    const best = Math.max(...allTot), worst = Math.min(...allTot);
    const trend = allTot.length > 1 ? allTot[0] - allTot[1] : null;

    const subjAvg = {};
    subjects.forEach(s => {
      const vals = exams.filter(ex => ex.scores && ex.scores[s.name]).map(ex => {
        const sc = ex.scores[s.name];
        return sc.max ? Math.round(sc.got / sc.max * 100) : 0;
      });
      if (vals.length) subjAvg[s.name] = { avg: Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) };
    });
    const se = Object.entries(subjAvg).sort((a, b) => b[1].avg - a[1].avg);
    const strong = se[0], weak = se[se.length - 1];
    let trendStr = '';
    if (trend !== null) trendStr = trend === 0 ? '→ Same as last exam' : `${trend > 0 ? '↑' : '↓'} ${Math.abs(trend)}% vs last exam`;

    anaEl.innerHTML = `<div class="analysis-wrap">
      <div class="analysis-title">Analysis</div>
      <div class="analysis-grid">
        <div class="acard"><div class="av" style="color:${scoreColor(avgAll)}">${avgAll}%</div><div class="al">Overall Average</div></div>
        <div class="acard"><div class="av" style="color:#16A34A">${best}%</div><div class="al">Best Exam</div></div>
        <div class="acard"><div class="av" style="color:#DC2626">${worst}%</div><div class="al">Lowest Exam</div></div>
        <div class="acard"><div class="av" style="color:#2563EB">${exams.length}</div><div class="al">Exams Logged</div></div>
        ${strong ? `<div class="acard wide" style="display:flex;gap:16px;align-items:center">
          <div><div class="av" style="color:${getSubjColor(strong[0])}">${strong[1].avg}%</div><div class="al">Strongest: ${escHtml(strong[0])}</div></div>
          ${weak && weak[0] !== strong[0] ? `<div style="margin-left:auto;text-align:right"><div class="av" style="color:#DC2626">${weak[1].avg}%</div><div class="al">Needs work: ${escHtml(weak[0])}</div></div>` : ''}
        </div>` : ''}
        ${trend !== null ? `<div class="acard wide"><div class="av" style="font-size:15px;color:${trend > 0 ? '#16A34A' : trend < 0 ? '#DC2626' : '#71717A'}">${trendStr}</div><div class="al">Recent Trend</div></div>` : ''}
      </div></div>`;

    if (allTot.length > 1) {
      const ce = [...exams].slice(0, 6).reverse();
      const ct = ce.map(ex => {
        const ks = Object.keys(ex.scores || {});
        const g = ks.reduce((a, k) => a + (ex.scores[k].got || 0), 0);
        const m = ks.reduce((a, k) => a + (ex.scores[k].max || 100), 0);
        return m ? Math.round(g / m * 100) : 0;
      });
      const mx = Math.max(...ct, 1);
      const bars = ce.map((ex, i) => {
        const p = ct[i], h = Math.round((p / mx) * 60), c = scoreColor(p);
        const n = ex.name.length > 7 ? ex.name.slice(0, 6) + '…' : ex.name;
        return `<div class="tcc-col"><div class="tcc-val">${p}%</div><div class="tcc-bar-wrap"><div class="tcc-bar" style="height:${h}px;background:${c}"></div></div><div class="tcc-name">${escHtml(n)}</div></div>`;
      }).join('');
      anaEl.innerHTML += `<div class="trend-chart-card"><div class="tcc-title">Score Trend (last ${ce.length} exams)</div><div class="tcc-bars">${bars}</div></div>`;
    }

    if (se.length) {
      const rows = se.map(([name, d]) => {
        const c = scoreColor(d.avg);
        return `<div class="sa-row"><div class="sa-dot" style="background:${getSubjColor(name)}"></div><div class="sa-name">${escHtml(name)}</div><div class="sa-bw"><div class="sa-b" style="width:${d.avg}%;background:${c}"></div></div><div class="sa-avg" style="color:${c}">${d.avg}%</div></div>`;
      }).join('');
      anaEl.innerHTML += `<div class="sa-card"><div class="sa-title">Subject Average (all exams)</div>${rows}</div>`;
    }
  }

  /* ══════════════════════════════════════════════
     ONBOARDING & SETUP WIZARD (4 STEPS)
  ══════════════════════════════════════════════ */
  let wiz = { mode: 'create', editId: null, step: 0, name: '', avatarColor: '#2563EB', boardId: 'cbse', classId: 'class-12', addon: null, selectedSubjects: [], boardCat: 'all', boardSearch: '' };

  function openWizard(mode, userToEdit, startStep) {
    wiz = {
      mode: mode || 'create',
      editId: userToEdit ? userToEdit.id : null,
      step: typeof startStep === 'number' ? startStep : 0,
      name: userToEdit ? userToEdit.name : '',
      avatarColor: userToEdit ? (userToEdit.avatarColor || '#2563EB') : AVATAR_COLORS[STORE.users.length % AVATAR_COLORS.length],
      boardId: userToEdit ? userToEdit.boardId : 'cbse',
      classId: userToEdit ? userToEdit.classId : 'class-12',
      addon: userToEdit ? (userToEdit.addon || null) : null,
      selectedSubjects: userToEdit ? [...(userToEdit.selectedSubjects || [])] : [],
      boardCat: 'all',
      boardSearch: ''
    };
    renderWizard();
    openOverlay('setupOverlay');
  }

  function ensureValidWizClassAndSubjects() {
    const board = getBoard(wiz.boardId);
    const classKeys = Object.keys(board.classes);
    if (!board.classes[wiz.classId]) wiz.classId = classKeys[classKeys.length - 1];
    const cls = board.classes[wiz.classId];
    if (!cls.allowCompetitive) wiz.addon = null;

    let pool = cls.subjects.map(s => s.name);
    if (wiz.addon && DB.competitiveAddons[wiz.addon]) {
      pool = pool.concat(DB.competitiveAddons[wiz.addon].subjects.map(s => s.name));
    }
    const valid = wiz.selectedSubjects.filter(s => pool.includes(s));
    if (!valid.length) {
      const defPreset = cls.presets && cls.presets[0] ? [...cls.presets[0].subjects] : pool.slice(0, 5);
      if (wiz.addon && DB.competitiveAddons[wiz.addon]) {
        DB.competitiveAddons[wiz.addon].subjects.forEach(s => { if (!defPreset.includes(s.name)) defPreset.push(s.name); });
      }
      wiz.selectedSubjects = defPreset;
    } else {
      wiz.selectedSubjects = valid;
    }
  }

  function renderWizard() {
    const stepsEl = document.querySelectorAll('#wizSteps .wiz-step');
    stepsEl.forEach((el, i) => {
      el.className = 'wiz-step' + (i < wiz.step ? ' done' : i === wiz.step ? ' now' : '');
    });

    const titleEl = document.getElementById('wizTitle');
    const subEl = document.getElementById('wizSub');
    const bodyEl = document.getElementById('wizBody');
    const btnsEl = document.getElementById('wizBtns');
    const canCancel = STORE.users.length > 0;

    if (wiz.step === 0) {
      titleEl.textContent = wiz.mode === 'edit' ? 'Edit Profile' : 'Create Your Profile';
      subEl.textContent = 'Stored privately in your browser localStorage';
      const initial = (wiz.name.trim()[0] || 'S').toUpperCase();
      bodyEl.innerHTML = `
        <div class="avatar-row">
          <div class="avatar-preview" id="wizAvPrev" style="background:${wiz.avatarColor}">${escHtml(initial)}</div>
          <div>
            <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.5px;color:var(--muted);margin-bottom:6px">Avatar Accent</div>
            <div class="color-swatches">
              ${AVATAR_COLORS.map(c => `<button type="button" class="cswatch${wiz.avatarColor === c ? ' active' : ''}" data-clr="${c}" style="background:${c}" aria-label="Color ${c}"></button>`).join('')}
            </div>
          </div>
        </div>
        <div class="field">
          <label for="wizNameInput">Your Name</label>
          <input type="text" id="wizNameInput" maxlength="40" placeholder="e.g. Arjun, Meera, Rahul…" value="${escHtml(wiz.name)}">
        </div>`;

      const inp = bodyEl.querySelector('#wizNameInput');
      inp.addEventListener('input', () => {
        wiz.name = inp.value;
        document.getElementById('wizAvPrev').textContent = (wiz.name.trim()[0] || 'S').toUpperCase();
      });
      bodyEl.querySelectorAll('.cswatch').forEach(btn => {
        btn.addEventListener('click', () => {
          wiz.avatarColor = btn.dataset.clr;
          document.getElementById('wizAvPrev').style.background = wiz.avatarColor;
          bodyEl.querySelectorAll('.cswatch').forEach(b => b.classList.toggle('active', b.dataset.clr === wiz.avatarColor));
        });
      });

      btnsEl.innerHTML = `
        ${canCancel ? '<button type="button" class="sbtn sbtn-cancel" id="wizCancel">Cancel</button>' : ''}
        <button type="button" class="sbtn sbtn-ok" id="wizNext">Choose Board →</button>`;
      if (canCancel) btnsEl.querySelector('#wizCancel').addEventListener('click', () => closeOverlay('setupOverlay'));
      btnsEl.querySelector('#wizNext').addEventListener('click', () => {
        if (!wiz.name.trim()) { showToast('Please enter your name'); inp.focus(); return; }
        wiz.step = 1;
        renderWizard();
      });
      setTimeout(() => inp.focus(), 50);
    }

    else if (wiz.step === 1) {
      titleEl.textContent = 'Select Education Board';
      subEl.textContent = `Choose from ${DB.boards.length} boards & competitive exams`;
      const cats = [
        { id: 'all', label: 'All (15)' },
        { id: 'national', label: 'National' },
        { id: 'state', label: 'State Boards' },
        { id: 'competitive', label: 'JEE & NEET' },
        { id: 'international', label: 'International' }
      ];
      bodyEl.innerHTML = `
        <input class="assign-search" id="wizBoardSearch" type="search" placeholder="Search CBSE, Kerala, ICSE, Maharashtra, JEE, NEET…" value="${escHtml(wiz.boardSearch)}">
        <div class="board-filter-pills">
          ${cats.map(c => `<button type="button" class="bfpill${wiz.boardCat === c.id ? ' active' : ''}" data-cat="${c.id}">${c.label}</button>`).join('')}
        </div>
        <div class="board-grid" id="wizBoardGrid"></div>`;

      const renderBoards = () => {
        const q = wiz.boardSearch.trim().toLowerCase();
        const grid = bodyEl.querySelector('#wizBoardGrid');
        const matches = DB.boards.filter(b => {
          const catOk = wiz.boardCat === 'all' || b.category === wiz.boardCat;
          const qOk = !q || b.name.toLowerCase().includes(q) || b.fullName.toLowerCase().includes(q) || b.region.toLowerCase().includes(q);
          return catOk && qOk;
        });
        grid.innerHTML = matches.map(b => `
          <button type="button" class="board-card${wiz.boardId === b.id ? ' sel' : ''}" data-bid="${b.id}">
            <div class="board-logo">${window.APP_ICONS.getBoardLogoSVG(b.id, b.accent)}</div>
            <div class="board-meta">
              <div class="board-name">${escHtml(b.name)}</div>
              <div class="board-sub">${escHtml(b.tagline)}</div>
            </div>
          </button>`).join('') || '<div style="grid-column:1/-1;text-align:center;padding:24px;color:var(--muted);font-size:13px">No matching board found</div>';
        grid.querySelectorAll('.board-card').forEach(card => {
          card.addEventListener('click', () => {
            if (wiz.boardId !== card.dataset.bid) {
              wiz.boardId = card.dataset.bid;
              wiz.selectedSubjects = [];
              wiz.addon = null;
            }
            renderBoards();
          });
        });
      };

      const searchInp = bodyEl.querySelector('#wizBoardSearch');
      searchInp.addEventListener('input', () => { wiz.boardSearch = searchInp.value; renderBoards(); });
      bodyEl.querySelectorAll('.bfpill').forEach(p => {
        p.addEventListener('click', () => {
          wiz.boardCat = p.dataset.cat;
          bodyEl.querySelectorAll('.bfpill').forEach(x => x.classList.toggle('active', x.dataset.cat === wiz.boardCat));
          renderBoards();
        });
      });
      renderBoards();

      btnsEl.innerHTML = `
        <button type="button" class="sbtn sbtn-cancel" id="wizBack">← Back</button>
        <button type="button" class="sbtn sbtn-ok" id="wizNext">Select Class →</button>`;
      btnsEl.querySelector('#wizBack').addEventListener('click', () => { wiz.step = 0; renderWizard(); });
      btnsEl.querySelector('#wizNext').addEventListener('click', () => {
        ensureValidWizClassAndSubjects();
        wiz.step = 2;
        renderWizard();
      });
    }

    else if (wiz.step === 2) {
      const board = getBoard(wiz.boardId);
      ensureValidWizClassAndSubjects();
      titleEl.textContent = `${board.name} — Select Class`;
      subEl.textContent = board.fullName;
      const clsEntries = Object.entries(board.classes);
      const curCls = board.classes[wiz.classId];

      bodyEl.innerHTML = `
        <div class="class-grid">
          ${clsEntries.map(([cid, cobj]) => `
            <button type="button" class="class-card${wiz.classId === cid ? ' sel' : ''}" data-cid="${cid}">
              <div class="class-card-title">${escHtml(cobj.label)}</div>
              <div class="class-card-sub">${cobj.subjects.length} subjects available</div>
            </button>`).join('')}
        </div>
        ${curCls && curCls.allowCompetitive ? `
          <div class="addon-box">
            <div class="addon-box-title">Optional Competitive Prep Add-on</div>
            <div class="addon-row">
              <button type="button" class="addon-btn${wiz.addon === null ? ' sel' : ''}" data-addon="">Board Only</button>
              <button type="button" class="addon-btn${wiz.addon === 'jee' ? ' sel' : ''}" data-addon="jee">+ JEE Prep</button>
              <button type="button" class="addon-btn${wiz.addon === 'neet' ? ' sel' : ''}" data-addon="neet">+ NEET Prep</button>
            </div>
          </div>` : ''}`;

      bodyEl.querySelectorAll('.class-card').forEach(btn => {
        btn.addEventListener('click', () => {
          if (wiz.classId !== btn.dataset.cid) {
            wiz.classId = btn.dataset.cid;
            wiz.selectedSubjects = [];
          }
          renderWizard();
        });
      });
      bodyEl.querySelectorAll('.addon-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          wiz.addon = btn.dataset.addon || null;
          wiz.selectedSubjects = [];
          ensureValidWizClassAndSubjects();
          renderWizard();
        });
      });

      btnsEl.innerHTML = `
        <button type="button" class="sbtn sbtn-cancel" id="wizBack">← Back</button>
        <button type="button" class="sbtn sbtn-ok" id="wizNext">Pick Subjects →</button>`;
      btnsEl.querySelector('#wizBack').addEventListener('click', () => { wiz.step = 1; renderWizard(); });
      btnsEl.querySelector('#wizNext').addEventListener('click', () => {
        ensureValidWizClassAndSubjects();
        wiz.step = 3;
        renderWizard();
      });
    }

    else if (wiz.step === 3) {
      const board = getBoard(wiz.boardId);
      const cls = board.classes[wiz.classId];
      let pool = cls.subjects.map(s => ({ ...s, isAddon: false }));
      if (wiz.addon && DB.competitiveAddons[wiz.addon]) {
        const ad = DB.competitiveAddons[wiz.addon];
        pool = pool.concat(ad.subjects.map(s => ({ ...s, isAddon: true, addonLabel: ad.short })));
      }
      titleEl.textContent = 'Choose Your Subjects';
      subEl.textContent = `${board.name} · ${cls.label}${wiz.addon ? ' + ' + DB.competitiveAddons[wiz.addon].short : ''}`;

      bodyEl.innerHTML = `
        <div class="preset-row">
          ${(cls.presets || []).map((p, idx) => `<button type="button" class="preset-chip" data-pidx="${idx}">${escHtml(p.name)}</button>`).join('')}
          <button type="button" class="preset-chip" data-pidx="all">Select All</button>
        </div>
        <div class="subj-pick-grid" id="wizSubjGrid"></div>`;

      const renderSubjGrid = () => {
        const grid = bodyEl.querySelector('#wizSubjGrid');
        grid.innerHTML = pool.map(s => {
          const sel = wiz.selectedSubjects.includes(s.name);
          const clr = getSubjColor(s.name);
          const cnt = subjAllChs(s).length;
          return `
            <button type="button" class="subj-pick${sel ? ' sel' : ''}" data-sn="${escHtml(s.name)}">
              <div class="subj-pick-ico" style="background:${clr}1f;color:${clr}">${window.APP_ICONS.getSubjectIconSVG(getSubjIconKey(s.name))}</div>
              <div class="subj-pick-info">
                <div class="subj-pick-name">${escHtml(s.name)}</div>
                <div class="subj-pick-cnt">${cnt} chapters${s.isAddon ? ' · ' + escHtml(s.addonLabel) : ''}</div>
              </div>
              <div class="subj-pick-chk">✓</div>
            </button>`;
        }).join('');
        grid.querySelectorAll('.subj-pick').forEach(btn => {
          btn.addEventListener('click', () => {
            const sn = btn.dataset.sn;
            if (wiz.selectedSubjects.includes(sn)) {
              wiz.selectedSubjects = wiz.selectedSubjects.filter(x => x !== sn);
            } else {
              wiz.selectedSubjects.push(sn);
            }
            renderSubjGrid();
          });
        });
      };

      bodyEl.querySelectorAll('.preset-chip').forEach(chip => {
        chip.addEventListener('click', () => {
          const idx = chip.dataset.pidx;
          if (idx === 'all') {
            wiz.selectedSubjects = pool.map(s => s.name);
          } else {
            const preset = cls.presets[Number(idx)];
            wiz.selectedSubjects = [...preset.subjects];
            if (wiz.addon && DB.competitiveAddons[wiz.addon]) {
              DB.competitiveAddons[wiz.addon].subjects.forEach(s => {
                if (!wiz.selectedSubjects.includes(s.name)) wiz.selectedSubjects.push(s.name);
              });
            }
          }
          renderSubjGrid();
        });
      });
      renderSubjGrid();

      btnsEl.innerHTML = `
        <button type="button" class="sbtn sbtn-cancel" id="wizBack">← Back</button>
        <button type="button" class="sbtn sbtn-ok" id="wizFinish">${wiz.mode === 'edit' ? 'Save Changes' : 'Start Tracking ✓'}</button>`;
      btnsEl.querySelector('#wizBack').addEventListener('click', () => { wiz.step = 2; renderWizard(); });
      btnsEl.querySelector('#wizFinish').addEventListener('click', () => {
        if (!wiz.selectedSubjects.length) { showToast('Pick at least one subject'); return; }
        if (wiz.mode === 'edit' && wiz.editId) {
          const u = STORE.users.find(x => x.id === wiz.editId);
          if (u) {
            u.name = wiz.name.trim();
            u.avatarColor = wiz.avatarColor;
            u.boardId = wiz.boardId;
            u.classId = wiz.classId;
            u.addon = wiz.addon;
            u.selectedSubjects = [...wiz.selectedSubjects];
          }
          showToast('Profile updated');
        } else {
          const newUser = {
            id: 'u_' + Date.now() + '_' + Math.floor(Math.random() * 999),
            name: wiz.name.trim(),
            avatarColor: wiz.avatarColor,
            boardId: wiz.boardId,
            classId: wiz.classId,
            addon: wiz.addon,
            selectedSubjects: [...wiz.selectedSubjects],
            chapters: {},
            exams: [],
            boardDates: {},
            plan: { tasks: [], settings: { target: 5 } }
          };
          STORE.users.push(newUser);
          STORE.activeUserId = newUser.id;
          showToast(`Welcome, ${newUser.name}!`);
        }
        saveStore();
        closeOverlay('setupOverlay');
        curTab = 'All';
        refreshAllViews();
      });
    }
  }

  /* ══════════════════════════════════════════════
     PROFILE SWITCHER
  ══════════════════════════════════════════════ */
  function openProfileSheet() {
    const list = document.getElementById('profileList');
    list.innerHTML = '';
    STORE.users.forEach(u => {
      const board = getBoard(u.boardId);
      const cls = getClassObj(board, u.classId);
      const active = u.id === STORE.activeUserId;
      const item = document.createElement('div');
      item.className = 'prof-item' + (active ? ' active' : '');
      item.innerHTML = `
        <div class="profile-avatar" style="background:${u.avatarColor || '#2563EB'};width:34px;height:34px;font-size:14px">${escHtml((u.name[0] || 'S').toUpperCase())}</div>
        <div class="prof-item-info">
          <div class="prof-item-name">${escHtml(u.name)}${active ? ' · Active' : ''}</div>
          <div class="prof-item-meta">${escHtml(board.name)} · ${escHtml(cls.shortLabel)} · ${(u.selectedSubjects || []).length} subjects</div>
        </div>
        <div class="prof-item-btns">
          ${STORE.users.length > 1 ? '<button type="button" class="t-btn del prof-del-btn" title="Delete profile">✕</button>' : ''}
        </div>`;
      item.addEventListener('click', () => {
        STORE.activeUserId = u.id;
        saveStore();
        curTab = 'All';
        closeOverlay('profileOverlay');
        refreshAllViews();
        showToast(`Switched to ${u.name}`);
      });
      const delBtn = item.querySelector('.prof-del-btn');
      if (delBtn) {
        delBtn.addEventListener('click', e => {
          e.stopPropagation();
          askConfirm('Delete Profile', `Delete "${u.name}" and all their local progress?`, 'Delete', () => {
            STORE.users = STORE.users.filter(x => x.id !== u.id);
            if (STORE.activeUserId === u.id) STORE.activeUserId = STORE.users[0] ? STORE.users[0].id : null;
            saveStore();
            closeOverlay('profileOverlay');
            refreshAllViews();
            showToast('Profile deleted');
          });
        });
      }
      list.appendChild(item);
    });
    openOverlay('profileOverlay');
  }

  /* ══════════════════════════════════════════════
     BACKUP EXPORT / IMPORT (v2 + Legacy v1)
  ══════════════════════════════════════════════ */
  function downloadBackup() {
    const payload = {
      format: 'study-planner-allinone-backup',
      version: 2,
      createdAt: new Date().toISOString(),
      store: STORE
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `study-planner-backup-${todayISO()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('Backup downloaded');
  }

  function handleRestoreFile(file) {
    file.text().then(text => {
      const parsed = JSON.parse(text);
      if (parsed && parsed.format === 'study-planner-allinone-backup' && parsed.store && Array.isArray(parsed.store.users)) {
        askConfirm('Restore Backup', `Restore ${parsed.store.users.length} profile(s)? This replaces current browser data.`, 'Restore', () => {
          STORE = parsed.store;
          saveStore();
          refreshAllViews();
          showToast('Backup restored');
        });
      } else if (parsed && parsed.format === 'class12-tracker-backup' && parsed.data) {
        askConfirm('Import Legacy Class 12 Backup', 'Import this Class 12 Tracker backup as a new CBSE Class 12 profile?', 'Import', () => {
          const d = parsed.data;
          const u = {
            id: 'u_' + Date.now(),
            name: 'Imported Class 12',
            avatarColor: '#2563EB',
            boardId: 'cbse',
            classId: 'class-12',
            addon: null,
            selectedSubjects: ['Physics', 'Chemistry', 'Mathematics', 'English Core', 'Computer Science'],
            chapters: d.r12v2 || {},
            exams: d.r12exams || [],
            boardDates: d.r12boarddates || {},
            plan: d.r12plan || { tasks: [], settings: { target: 5 } }
          };
          STORE.users.push(u);
          STORE.activeUserId = u.id;
          saveStore();
          refreshAllViews();
          showToast('Legacy backup imported');
        });
      } else {
        showToast('Unsupported backup file format');
      }
    }).catch(() => showToast('Invalid JSON backup file'));
  }

  /* ══════════════════════════════════════════════
     REFRESH ALL VIEWS & INIT
  ══════════════════════════════════════════════ */
  function refreshAllViews() {
    renderTopbar();
    buildStabs();
    buildTracker();
    renderDashboard();
    if (curPage === 'plan') renderPlan();
    if (curPage === 'revision') renderRevision();
    if (curPage === 'exams') renderExams();
  }

  function bindEvents() {
    document.getElementById('sidebarThemeBtn').addEventListener('click', () => setTheme(!isDark()));
    document.getElementById('mobileThemeBtn').addEventListener('click', () => setTheme(!isDark()));
    document.getElementById('sidebarSettingsBtn').addEventListener('click', openAppearanceSheet);
    document.getElementById('mobileSettingsBtn').addEventListener('click', openAppearanceSheet);
    const goSyl = document.getElementById('dashGotoSyllabusBtn');
    if (goSyl) goSyl.addEventListener('click', () => gotoPage('tracker'));
    const goTsk = document.getElementById('dashGotoTasksBtn');
    if (goTsk) goTsk.addEventListener('click', () => gotoPage('plan'));
    const openProfileOrSetup = () => {
      if (!STORE.users.length) openWizard('create', null, 0);
      else openProfileSheet();
    };
    document.getElementById('sidebarProfileBtn').addEventListener('click', openProfileOrSetup);
    document.getElementById('mobileProfileBtn').addEventListener('click', openProfileOrSetup);

    document.querySelectorAll('.snav-item[data-page], .mbn-item[data-page]').forEach(btn => {
      btn.addEventListener('click', () => gotoPage(btn.dataset.page));
    });

    document.getElementById('qaStartSession').addEventListener('click', openSessionModal);
    document.getElementById('qaStartTest').addEventListener('click', () => openExamModal(null));
    document.getElementById('qaRevise').addEventListener('click', () => gotoPage('revision'));

    document.getElementById('prevWeekBtn').addEventListener('click', () => { weekOffset--; renderWeeklyReport(); });
    document.getElementById('nextWeekBtn').addEventListener('click', () => { if (weekOffset < 0) { weekOffset++; renderWeeklyReport(); } });
    document.getElementById('openLogHoursBtn').addEventListener('click', () => openLogHoursModal(todayISO()));
    document.getElementById('confirmLogHoursBtn').addEventListener('click', () => {
      const iso = document.getElementById('logHoursDate').value || todayISO();
      const val = parseFloat(document.getElementById('logHoursVal').value);
      if (Number.isNaN(val) || val < 0 || val > 24) { showToast('Enter valid hours (0–24)'); return; }
      const hrs = getStudyHoursMap();
      const prev = parseFloat(hrs[iso]) || 0;
      if (val === 0) delete hrs[iso]; else hrs[iso] = Math.round(val * 10) / 10;
      const subj = document.getElementById('logHoursSubject') ? document.getElementById('logHoursSubject').value : '';
      if (subj && val > prev) {
        const sMap = getSubjectHoursMap();
        sMap[subj] = Math.round(((parseFloat(sMap[subj]) || 0) + (val - prev)) * 10) / 10;
      }
      saveStore();
      closeOverlay('logHoursOverlay');
      renderDashboard();
      showToast(`Saved ${val.toFixed(1)}h for ${fmtDate(iso)}`);
    });

    document.querySelectorAll('#sessionPresets .spreset, #fsPresetsRow .fs-preset').forEach(btn => {
      btn.addEventListener('click', () => setSessionPreset(Number(btn.dataset.mins)));
    });
    document.getElementById('sessionSubject').addEventListener('change', updateSessionDisplay);
    document.getElementById('sessionStartPauseBtn').addEventListener('click', toggleSessionRun);
    document.getElementById('sessionResetBtn').addEventListener('click', () => setSessionPreset(sessionModeMins));
    document.getElementById('sessionLogBtn').addEventListener('click', finishAndLogSession);

    document.getElementById('openFullscreenTimerBtn').addEventListener('click', openFullscreenTimer);
    document.getElementById('fsStartPauseBtn').addEventListener('click', toggleSessionRun);
    document.getElementById('fsResetBtn').addEventListener('click', () => setSessionPreset(sessionModeMins));
    document.getElementById('fsLogBtn').addEventListener('click', finishAndLogSession);
    document.getElementById('fsExitBtn').addEventListener('click', closeFullscreenTimer);
    document.getElementById('fsThemeToggleBtn').addEventListener('click', () => {
      setFsTheme(getFsTheme() === 'dark' ? 'white' : 'dark');
    });
    document.addEventListener('keydown', e => {
      const ov = document.getElementById('fsTimerOverlay');
      if (!ov || !ov.classList.contains('open')) return;
      if (e.key === 'Escape') { closeFullscreenTimer(); }
      else if (e.code === 'Space') { e.preventDefault(); toggleSessionRun(); }
      else if (e.key === 'r' || e.key === 'R') { setSessionPreset(sessionModeMins); }
    });

    document.getElementById('addShortcutBtn').addEventListener('click', () => {
      document.getElementById('scLabel').value = '';
      document.getElementById('scUrl').value = '';
      openOverlay('shortcutOverlay');
      setTimeout(() => document.getElementById('scLabel').focus(), 40);
    });
    document.getElementById('confirmShortcutBtn').addEventListener('click', () => {
      const label = document.getElementById('scLabel').value.trim();
      const rawUrl = document.getElementById('scUrl').value.trim();
      if (!label) { showToast('Enter a shortcut label'); return; }
      const u = getUser();
      if (!u) return;
      if (!Array.isArray(u.shortcuts)) u.shortcuts = [];
      let url = rawUrl;
      if (url && !/^https?:\/\//i.test(url)) url = 'https://' + url;
      u.shortcuts.push({ id: 'sc_' + Date.now(), label, url });
      saveStore();
      closeOverlay('shortcutOverlay');
      renderShortcuts();
      showToast(`Added "${label}"`);
    });
    document.querySelectorAll('#themeSeg .app-seg-btn').forEach(btn => {
      btn.addEventListener('click', () => setTheme(btn.dataset.themeChoice === 'dark'));
    });
    document.querySelectorAll('#sizeSeg .app-seg-btn').forEach(btn => {
      btn.addEventListener('click', () => setFontSize(btn.dataset.sizeChoice));
    });
    document.querySelectorAll('#glassStyleSeg .app-seg-btn').forEach(btn => {
      btn.addEventListener('click', () => setGlassStyle(btn.dataset.glassChoice));
    });
    document.querySelectorAll('#backdropGrid .bd-chip').forEach(btn => {
      btn.addEventListener('click', () => setBackdrop(btn.dataset.bdChoice));
    });
    document.querySelectorAll('#accentRow .accent-dot').forEach(btn => {
      btn.addEventListener('click', () => setAccent(btn.dataset.accentChoice));
    });
    const blurRange = document.getElementById('glassBlurRange');
    if (blurRange) {
      blurRange.addEventListener('input', () => setBlurPx(blurRange.value));
    }
    const liquidBtn = document.getElementById('liquidGlassToggle');
    if (liquidBtn) {
      liquidBtn.addEventListener('click', () => {
        const next = !isLiquidEnabled();
        setLiquidEnabled(next);
        showToast(next ? 'Liquid Glass enabled' : 'Classic solid UI enabled');
      });
    }
    const resetAppBtn = document.getElementById('resetAppearanceBtn');
    if (resetAppBtn) {
      resetAppBtn.addEventListener('click', resetAppearanceDefaults);
    }

    document.getElementById('editSubjectsQuickBtn').addEventListener('click', () => {
      const u = getUser();
      if (u) openWizard('edit', u, 3);
      else openWizard('create', null, 0);
    });
    document.getElementById('editActiveProfileBtn').addEventListener('click', () => {
      closeOverlay('profileOverlay');
      const u = getUser();
      if (u) openWizard('edit', u, 0);
    });
    document.getElementById('newProfileBtn').addEventListener('click', () => {
      closeOverlay('profileOverlay');
      openWizard('create', null, 0);
    });


    document.getElementById('chapterSearch').addEventListener('input', applyStab);

    document.getElementById('prevDayBtn').addEventListener('click', () => { const dt = fromISO(planDate); dt.setDate(dt.getDate() - 1); planDate = toISO(dt); renderPlan(); });
    document.getElementById('nextDayBtn').addEventListener('click', () => { const dt = fromISO(planDate); dt.setDate(dt.getDate() + 1); planDate = toISO(dt); renderPlan(); });
    document.getElementById('tomorrowBtn').addEventListener('click', () => { const dt = fromISO(todayISO()); dt.setDate(dt.getDate() + 1); planDate = toISO(dt); renderPlan(); });
    document.getElementById('autoFillBtn').addEventListener('click', autoGenerate);
    document.getElementById('addTaskBtn').addEventListener('click', openAssign);
    document.getElementById('customTaskBtn').addEventListener('click', () => {
      document.getElementById('customTaskTitle').value = '';
      document.getElementById('customTaskDate').value = planDate;
      openOverlay('customOverlay');
      document.getElementById('customTaskTitle').focus();
    });
    document.getElementById('targetMinusBtn').addEventListener('click', () => {
      const p = getPlan(); p.settings.target = Math.max(1, p.settings.target - 1); saveStore();
      document.getElementById('targetVal').textContent = p.settings.target;
    });
    document.getElementById('targetPlusBtn').addEventListener('click', () => {
      const p = getPlan(); p.settings.target = Math.min(20, p.settings.target + 1); saveStore();
      document.getElementById('targetVal').textContent = p.settings.target;
    });

    document.getElementById('asSearch').addEventListener('input', renderAssignList);
    document.querySelectorAll('#assignTypePills .type-pill').forEach(pill => {
      pill.addEventListener('click', () => {
        asType = pill.dataset.tp;
        document.querySelectorAll('#assignTypePills .type-pill').forEach(p => {
          p.className = 'type-pill' + (p.dataset.tp === asType ? ' sp-' + asType : '');
        });
      });
    });
    document.getElementById('confirmAssignBtn').addEventListener('click', () => {
      if (!asSel) { showToast('Select a chapter'); return; }
      if (!asType) { showToast('Select a task type'); return; }
      const date = document.getElementById('asDate').value || planDate;
      getPlan().tasks.push({ id: '' + Date.now() + Math.random(), subj: asSel.subj, ch: asSel.ch, type: asType, date, done: false, carried: false });
      saveStore();
      closeOverlay('assignOverlay');
      planDate = date;
      renderPlan();
      showToast('Task added');
    });

    document.getElementById('confirmCustomBtn').addEventListener('click', () => {
      const title = document.getElementById('customTaskTitle').value.trim();
      if (!title) { showToast('Enter a task title'); return; }
      const date = document.getElementById('customTaskDate').value || planDate;
      getPlan().tasks.push({ id: '' + Date.now() + Math.random(), subj: 'Custom', ch: title, title, type: 'custom', date, done: false, carried: false });
      saveStore();
      closeOverlay('customOverlay');
      planDate = date;
      renderPlan();
      showToast('Custom task added');
    });

    document.getElementById('confirmReschedBtn').addEventListener('click', () => {
      const nd = document.getElementById('rschedDate').value;
      if (!nd) { showToast('Pick a date'); return; }
      const t = getPlan().tasks.find(x => x.id === reschedId);
      if (t) { t.date = nd; t.carried = false; saveStore(); }
      closeOverlay('rschedOverlay');
      renderPlan();
      showToast('Task moved');
    });

    document.getElementById('addExamBtn').addEventListener('click', () => openExamModal(null));
    document.getElementById('saveExamBtn').addEventListener('click', saveExam);

    document.getElementById('exportBackup').addEventListener('click', downloadBackup);
    document.getElementById('importBackup').addEventListener('click', () => document.getElementById('backupFile').click());
    document.getElementById('backupFile').addEventListener('change', e => {
      const file = e.target.files[0];
      if (file) handleRestoreFile(file);
      e.target.value = '';
    });

    document.getElementById('confirmCancelBtn').addEventListener('click', () => closeOverlay('confirmOverlay'));
    document.getElementById('confirmOkBtn').addEventListener('click', () => {
      closeOverlay('confirmOverlay');
      if (typeof confirmCallback === 'function') confirmCallback();
      confirmCallback = null;
    });

    document.querySelectorAll('[data-close]').forEach(btn => {
      btn.addEventListener('click', () => closeOverlay(btn.dataset.close));
    });
    ['sessionOverlay', 'logHoursOverlay', 'shortcutOverlay', 'profileOverlay', 'examOverlay', 'assignOverlay', 'customOverlay', 'rschedOverlay', 'confirmOverlay', 'appearanceOverlay'].forEach(id => {
      const ov = document.getElementById(id);
      ov.addEventListener('click', e => { if (e.target === ov) closeOverlay(id); });
    });

    syncVisualViewport();
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', syncVisualViewport);
      window.visualViewport.addEventListener('scroll', syncVisualViewport);
    }
  }

  async function init() {
    setLiquidEnabled(isLiquidEnabled());
    setGlassStyle(getGlassStyle());
    setBackdrop(getBackdrop());
    setBlurPx(getBlurPx());
    setAccent(getAccent());
    setFont(getFontId());
    setFontSize(getFontSizeId());
    setTheme(lsGet(THEME_KEY) === 'dark');
    if (!DB) {
      try {
        const res = await fetch('data/syllabus.json');
        if (res.ok) DB = await res.json();
      } catch (e) {}
    }
    if (!DB) {
      showToast('Could not load syllabus database');
      return;
    }
    loadStore();
    if (!STORE.users.length) {
      const defUser = {
        id: 'u_default_' + Date.now(),
        name: 'User',
        avatarColor: '#2563EB',
        boardId: 'cbse',
        classId: 'class-12',
        addon: null,
        selectedSubjects: ['English Core', 'Physics', 'Computer Science', 'Chemistry', 'Mathematics'],
        chapters: {},
        exams: [],
        boardDates: {},
        studyHours: {},
        shortcuts: [],
        plan: { tasks: [], settings: { target: 5 } }
      };
      STORE = { activeUserId: defUser.id, users: [defUser] };
      saveStore();
    }
    bindEvents();
    updateClock();
    setInterval(updateClock, 1000);
    refreshAllViews();
    gotoPage('home');
  }

  init();
})();
