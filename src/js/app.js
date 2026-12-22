(function () {
  'use strict';

  const QB = window.CAREER_QUESTIONS;
  const D = window.CAREER_DATA;
  const E = window.CareerEngine;
  const STORE_KEY = 'careerCompass.v1';
  const SEC_PER_Q = 7;

  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const nis = (n) => `₪${Math.round(n).toLocaleString('he-IL')}`;
  const range = ([a, b]) => `${nis(a)}–${Math.round(b).toLocaleString('he-IL')}`;

  const app = $('#app');
  const REQUIRED = QB.QUESTIONS.filter((q) => !q.optional);
  const ORDER = Object.fromEntries(QB.QUESTIONS.map((q, i) => [q.id, i + 1]));

  let state = freshState();
  let saveTimer = null;
  let lastResult = null;

  function freshState() {
    return { version: 1, answers: {}, page: 0, status: 'new', startedAt: null, updatedAt: null, completedAt: null, sid: null, loggedStart: false, loggedDone: false, checked: [], feedbackSent: false };
  }

  /* ---------- usage tracking (optional, see js/config.js) ---------- */
  const USAGE_URL = (window.CAREER_CONFIG && window.CAREER_CONFIG.usageEndpoint) || '';
  const APP_VERSION = (window.CAREER_VERSION && window.CAREER_VERSION.current) || '';

  function optionLabel(qid) {
    const q = QB.byId[qid];
    const o = q && q.options && q.options.find(([v]) => v === state.answers[qid]);
    return o ? o[1] : '';
  }

  // Events: start | finish | check | feedback. The sheet keeps one row per user (sid) and updates it.
  function logUsage(event, extra = {}) {
    if (!USAGE_URL) return;
    if (!state.sid) state.sid = Math.random().toString(36).slice(2, 10);
    const payload = {
      event, sid: state.sid, version: APP_VERSION,
      name: String(state.answers.name || '').trim().slice(0, 40),
      age: optionLabel('age'), status: optionLabel('status'),
      ...extra,
    };
    try {
      // text/plain + no-cors keeps this a "simple" request that Apps Script accepts without CORS preflight.
      fetch(USAGE_URL, { method: 'POST', mode: 'no-cors', keepalive: true, headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(payload) })
        .catch(() => {});
    } catch (e) { /* tracking must never break the app */ }
  }

  /* ---------- persistence ---------- */
  function load() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (raw) {
        const s = JSON.parse(raw);
        if (s && s.version === 1 && s.answers) state = { ...freshState(), ...s };
      }
    } catch (e) { /* corrupted storage – start fresh */ }
    state.page = Math.min(Math.max(0, state.page || 0), QB.PAGES.length - 1);
  }

  function save(immediate) {
    state.updatedAt = new Date().toISOString();
    const write = () => {
      try {
        localStorage.setItem(STORE_KEY, JSON.stringify(state));
        flashSaved();
      } catch (e) { toast('לא ניתן לשמור במכשיר זה (מצב גלישה פרטית?)'); }
    };
    clearTimeout(saveTimer);
    if (immediate) { saveTimer = null; write(); } else saveTimer = setTimeout(() => { saveTimer = null; write(); }, 250);
  }

  function flashSaved() {
    const el = $('#saveIndicator');
    el.textContent = '✓ ההתקדמות נשמרה';
    el.classList.add('show');
    clearTimeout(flashSaved.t);
    flashSaved.t = setTimeout(() => el.classList.remove('show'), 1600);
  }

  /* ---------- helpers ---------- */
  // Scenario answers were single strings before multi-select; normalise both shapes.
  const asArray = (a) => (Array.isArray(a) ? a : a != null && a !== '' ? [a] : []);

  function isAnswered(q) {
    const a = state.answers[q.id];
    if (q.type === 'multi' || q.type === 'scenario') return asArray(a).length > 0;
    if (q.type === 'text') return !!(a && String(a).trim());
    return a != null && a !== '';
  }
  const answeredRequired = () => REQUIRED.filter(isAnswered).length;
  const progressPct = () => Math.round((answeredRequired() / REQUIRED.length) * 100);

  function toast(msg, ms = 2800) {
    const t = $('#toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toast.t);
    toast.t = setTimeout(() => { t.hidden = true; }, ms);
  }

  function openModal(html) {
    $('#modalBody').innerHTML = html;
    $('#modal').hidden = false;
    const first = $('#modalBody input, #modalBody button');
    if (first) first.focus();
  }
  function closeModal() { $('#modal').hidden = true; }

  function gematria(n) {
    const ones = ['', 'א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ז', 'ח', 'ט'];
    const tens = ['', 'י', 'כ', 'ל', 'מ', 'נ', 'ס', 'ע', 'פ', 'צ'];
    const hund = ['', 'ק', 'ר', 'ש', 'ת', 'תק', 'תר', 'תש', 'תת', 'תתק'];
    const h = Math.floor(n / 100); const t = Math.floor((n % 100) / 10); const o = n % 10;
    let s = hund[h];
    if (t === 1 && (o === 5 || o === 6)) s += o === 5 ? 'טו' : 'טז';
    else s += tens[t] + ones[o];
    return s.length > 1 ? `${s.slice(0, -1)}״${s.slice(-1)}` : `${s}׳`;
  }

  function academicCalendar(now = new Date()) {
    const m = now.getMonth();
    const startYear = m <= 5 ? now.getFullYear() : now.getFullYear() + 1;
    const heb = gematria((startYear + 3761) % 1000);
    const open = m >= 10 || m <= 5;
    return {
      startYear, heb,
      status: open
        ? `כעת (${now.toLocaleDateString('he-IL', { month: 'long', year: 'numeric' })}) ההרשמה לשנה״ל ${heb} פתוחה ברוב המוסדות – מומלץ להירשם מוקדם, במיוחד למגמות מבוקשות.`
        : `ההרשמה לשנה״ל ${heb} צפויה להיפתח בסביבות נובמבר–דצמבר. במכללות ייתכנו עדיין מקומות לשנה הקרובה.`,
    };
  }

  /* ---------- router ---------- */
  function go(view) {
    if (view === 'welcome') renderWelcome();
    else if (view === 'quiz') renderQuiz();
    else if (view === 'report') renderReport();
    else if (view === 'catalog') renderCatalog();
    const tl = document.querySelector('.top-link');
    if (tl) tl.textContent = state.status === 'completed' ? '📊 ההתאמה שלי לכל המקצועות' : '📚 מאגר המקצועות';
    if (view !== 'report' && fbObserver) { fbObserver.disconnect(); fbObserver = null; }
    window.scrollTo(0, 0);
  }

  /* ---------- professions catalog ---------- */
  const CAT_NAMES = {
    tech: 'הייטק ותוכנה', engineering: 'הנדסה', design: 'עיצוב ואדריכלות', health: 'רפואה ובריאות', psychology: 'פסיכולוגיה וטיפול',
    social: 'חברה וקהילה', education: 'חינוך והוראה', science: 'מדע ומחקר', finance: 'כלכלה ופיננסים', law: 'משפטים',
    business: 'עסקים וניהול', media: 'תקשורת, אמנות ותוכן', trades: 'מקצועות מעשיים', beauty: 'יופי וטיפוח',
    food: 'קולינריה ואירוח', transport: 'תעופה ותחבורה', security: 'ביטחון והצלה', sports: 'ספורט', nature: 'טבע וחקלאות',
  };
  const STUDY_TXT = { academic: 'תואר אקדמי', practical: 'הכשרה מעשית', either: 'אקדמי או מעשי' };
  const catalog = { cat: 'all', q: '', sort: 'fit', short: false, sortChosen: false };

  function catalogItems() {
    const fit = state.status === 'completed' ? Object.fromEntries((lastResult || computeResult()).rec.all.map((r) => [r.id, r.pct])) : null;
    const nq = norm(catalog.q);
    let items = D.PROFESSIONS.filter((p) => (catalog.cat === 'all' || p.cat === catalog.cat)
      && (!catalog.short || p.study.years <= 1)
      && (!nq || norm(`${p.title} ${p.desc} ${CAT_NAMES[p.cat] || ''}`).includes(nq)));
    const sort = catalog.sort === 'fit' && !fit ? 'name' : catalog.sort;
    const mid = (p) => (p.salary[1][0] + p.salary[1][1]) / 2;
    const cmp = {
      fit: (a, b) => fit[b.id] - fit[a.id],
      name: (a, b) => a.title.localeCompare(b.title, 'he'),
      salary: (a, b) => mid(b) - mid(a),
      demand: (a, b) => b.demand - a.demand || mid(b) - mid(a),
      years: (a, b) => a.study.years - b.study.years,
    }[sort];
    items = items.slice().sort(cmp);
    return { items, fit };
  }

  function catalogCardHTML(p, fit) {
    const yrs = p.study.years ? E.fmtYears(p.study.years) : 'ללא לימודים פורמליים';
    return `<article class="cat-card">
      <div class="cat-head">
        <span class="ico">${p.icon}</span>
        <div class="grow"><h3>${esc(p.title)}</h3><span class="cat-label">${esc(CAT_NAMES[p.cat] || p.cat)}</span></div>
        ${fit ? `<span class="pct-chip" title="ההתאמה שלך">${fit[p.id]}%</span>` : ''}
      </div>
      <p class="note">${esc(p.desc)}</p>
      <div class="cat-facts">
        <span>💰 התחלתי ${range(p.salary[0])}</span><span>📈 בכיר/ה ${range(p.salary[2])}</span>
        <span>🔥 ביקוש ${DEMAND_TXT[p.demand]}</span><span>🎓 ${STUDY_TXT[p.study.type]} · ${yrs}</span>
      </div>
      <details>
        <summary>פרטים נוספים</summary>
        <h4>מה עושים ביום־יום</h4><ul>${p.tasks.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
        <h4>תחזית</h4><p>${esc(p.outlook)}</p>
        <h4>איך לומדים</h4><ul>${p.paths.map((x) => `<li><b>${esc(x.name)}</b> (${esc(x.years)} שנים) – ${x.inst.map((k) => esc(D.INSTITUTIONS[k].name)).join(', ')}. <span class="note">${esc(x.req)}</span></li>`).join('')}</ul>
        <div class="note">חשיפה לאוטומציה ו־AI: ${AI_TXT[p.ai]}${p.shifts ? ' · כולל משמרות' : ''}</div>
      </details>
      ${fit ? `<button class="btn btn-secondary btn-sm" data-action="catalog-check" data-id="${p.id}">🔎 ניתוח התאמה מלא בדוח שלי</button>` : ''}
    </article>`;
  }

  function renderCatalogList() {
    const { items, fit } = catalogItems();
    $('#catCount').textContent = `${items.length} מקצועות`;
    $('#catList').innerHTML = items.length ? items.map((p) => catalogCardHTML(p, fit)).join('')
      : '<p class="note">לא נמצאו מקצועות. נסו חיפוש אחר או קטגוריה אחרת.</p>';
    $$('[data-action="cat-filter"]').forEach((b) => b.classList.toggle('sel', b.dataset.cat === catalog.cat));
    $$('[data-action="cat-short"]').forEach((b) => b.classList.toggle('sel', catalog.short));
  }

  function renderCatalog() {
    const completed = state.status === 'completed';
    if (!catalog.sortChosen) catalog.sort = completed ? 'fit' : 'name';
    const counts = {};
    D.PROFESSIONS.forEach((p) => { counts[p.cat] = (counts[p.cat] || 0) + 1; });
    const cats = Object.keys(CAT_NAMES).filter((c) => counts[c]);
    app.innerHTML = `
      <section class="catalog">
        <div class="cat-top">
          <h1>📚 מאגר המקצועות</h1>
          <button class="btn btn-ghost" data-action="${completed ? 'view-report' : 'home'}">${completed ? '← חזרה לדוח' : '← חזרה'}</button>
        </div>
        <p class="note">כל ${D.PROFESSIONS.length} המקצועות שהמערכת מכירה, עם שכר, ביקוש ומסלולי לימוד.${completed ? ' האחוז בכל כרטיס הוא ההתאמה האישית שלך.' : ' אחרי מילוי השאלון יוצג כאן גם אחוז ההתאמה האישי שלך לכל מקצוע.'}</p>
        <div class="cat-controls">
          <input type="search" id="catSearch" placeholder="חיפוש מקצוע…" value="${esc(catalog.q)}" />
          <select id="catSort" aria-label="מיון">
            ${completed ? `<option value="fit" ${catalog.sort === 'fit' ? 'selected' : ''}>לפי ההתאמה שלי</option>` : ''}
            <option value="name" ${catalog.sort === 'name' ? 'selected' : ''}>לפי שם (א–ת)</option>
            <option value="salary" ${catalog.sort === 'salary' ? 'selected' : ''}>לפי שכר</option>
            <option value="demand" ${catalog.sort === 'demand' ? 'selected' : ''}>לפי ביקוש</option>
            <option value="years" ${catalog.sort === 'years' ? 'selected' : ''}>לפי משך לימודים</option>
          </select>
        </div>
        <div class="cat-chips">
          <button class="chip" data-action="cat-filter" data-cat="all">הכול (${D.PROFESSIONS.length})</button>
          ${cats.map((c) => `<button class="chip" data-action="cat-filter" data-cat="${c}">${esc(CAT_NAMES[c])} (${counts[c]})</button>`).join('')}
          <button class="chip chip-alt" data-action="cat-short">⚡ לימודים עד שנה</button>
        </div>
        <div class="note" id="catCount"></div>
        <div class="cat-grid" id="catList"></div>
      </section>`;
    renderCatalogList();
  }

  /* ---------- welcome ---------- */
  function renderWelcome() {
    const answered = answeredRequired();
    const inProgress = state.status === 'in-progress' && answered > 0;
    const completed = state.status === 'completed';
    const mins = Math.ceil((REQUIRED.length * SEC_PER_Q) / 60);
    const pct = progressPct();
    const updated = state.updatedAt ? new Date(state.updatedAt).toLocaleString('he-IL', { dateStyle: 'short', timeStyle: 'short' }) : '';

    app.innerHTML = `
      <section class="hero">
        <h1>הכוונה תעסוקתית – <span class="grad">המצפן של אבא</span></h1>
        <p class="lead"><b>גלו את המקצוע שבאמת מתאים לכם.</b> אבחון תעסוקתי מעמיק המבוסס על מודלים מקצועיים מוכרים (הולנד RIASEC, חמשת הגורמים הגדולים, יכולות וערכים) ומותאם לשוק העבודה בישראל.
        בסיום תקבלו דוח אישי עם מקצועות מומלצים, נימוקים, מסלולי לימוד, מועדי הרשמה וטווחי שכר.</p>
        <div class="hero-actions">
          ${inProgress ? '' : `<button class="btn btn-primary btn-lg" data-action="start">${completed ? 'מילוי חדש' : 'בואו נתחיל'} ←</button>`}
          ${completed ? '<button class="btn btn-primary btn-lg" data-action="view-report">📄 הצגת הדוח שלי</button>' : ''}
          <button class="btn btn-secondary btn-lg" data-action="catalog">${completed ? `📊 ההתאמה שלי לכל ${D.PROFESSIONS.length} המקצועות` : `📚 כל ${D.PROFESSIONS.length} המקצועות`}</button>
        </div>
      </section>

      ${inProgress ? `
      <div class="card resume-card">
        <div>
          <h3>👋 ברוכים השבים${state.answers.name ? `, ${esc(state.answers.name)}` : ''}!</h3>
          <div>השאלון נשמר בנקודה שבה עצרת: עמוד ${state.page + 1} מתוך ${QB.PAGES.length} · ${pct}% הושלמו</div>
          <div class="note">עודכן לאחרונה: ${esc(updated)}</div>
          <div class="mini-progress"><span style="width:${pct}%"></span></div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn btn-primary" data-action="resume">המשך מאיפה שעצרתי ←</button>
          <button class="btn btn-ghost" data-action="restart">התחלה מחדש</button>
        </div>
      </div>` : ''}

      <div class="features">
        <div class="feature"><div class="ico">🧠</div><h3>אבחון רב־ממדי</h3><p>${REQUIRED.length} שאלות על תחומי עניין, אישיות, יכולות, ערכים ואילוצים מעשיים.</p></div>
        <div class="feature"><div class="ico">🇮🇱</div><h3>מותאם לשוק הישראלי</h3><p>${D.PROFESSIONS.length} מקצועות עם נתוני ביקוש, שכר, חשיפה ל־AI ומוסדות לימוד בישראל.</p></div>
        <div class="feature"><div class="ico">🎯</div><h3>המלצות מנומקות</h3><p>לכל המלצה: למה היא מתאימה, ממה להיזהר, איך מגיעים ולאן אפשר להתקדם.</p></div>
        <div class="feature"><div class="ico">💾</div><h3>נשמר אוטומטית</h3><p>אפשר לצאת בכל רגע ולחזור בדיוק לאותה נקודה. הדוח ניתן לשמירה כ־PDF ולשליחה.</p></div>
      </div>

      <div class="card how">
        <h3 style="margin-top:0">איך זה עובד?</h3>
        <ol>
          <li>עונים על השאלון (כ־${mins} דקות), בכמה שאלות בכל עמוד, ורואים את ההתקדמות כל הזמן.</li>
          <li>המערכת בונה פרופיל אישי ומשווה אותו לפרופיל של כל מקצוע לפי 6 מדדים משוקללים.</li>
          <li>מקבלים דוח מפורט עם 6 המלצות מובילות והמלצות נוספות – וגם צעדים מעשיים להמשך.</li>
        </ol>
        <p class="note">טיפ: ענו בכנות ולפי התחושה הראשונה. אין תשובות נכונות – יש רק תשובות שמתארות אתכם.</p>
        ${USAGE_URL ? '<p class="note">🔒 לצורך מעקב אחר השימוש נשמרים אצל מפעיל האתר: השם, זמני השימוש, הגרסה, טווח הגילאים, המצב הנוכחי, ההמלצות המובילות, מקצועות שבדקת ומשוב ששלחת. שאר התשובות נשמרות במכשיר שלך בלבד.</p>' : ''}
      </div>`;
  }

  /* ---------- quiz ---------- */
  function progressHTML() {
    const pct = progressPct();
    const remainingQ = REQUIRED.length - answeredRequired();
    const mins = Math.max(1, Math.ceil((remainingQ * SEC_PER_Q) / 60));
    const curSection = QB.PAGES[state.page].section;
    const curIdx = QB.SECTIONS.findIndex((s) => s.id === curSection);
    return `
      <div class="progress-meta">
        <span><strong>${pct}%</strong> הושלמו · ${answeredRequired()} מתוך ${REQUIRED.length} שאלות</span>
        <span>עמוד ${state.page + 1} מתוך ${QB.PAGES.length} · ${remainingQ ? `כ־${mins} דק׳ נותרו` : 'כמעט סיימת!'}</span>
      </div>
      <div class="progress-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><span style="width:${pct}%"></span></div>
      <div class="stepper">
        ${QB.SECTIONS.map((s, i) => `<span class="step ${i < curIdx ? 'done' : i === curIdx ? 'active' : ''}">${i < curIdx ? '✓' : s.icon} ${s.title}</span>`).join('')}
      </div>`;
  }

  function questionHTML(q) {
    const a = state.answers[q.id];
    let body = '';
    if (q.type === 'likert') {
      const labels = QB.SCALES[q.scale];
      body = `<div class="likert" role="radiogroup">${labels.map((l, i) => `
        <button type="button" role="radio" aria-checked="${a === i + 1}" class="${a === i + 1 ? 'sel' : ''}" data-q="${q.id}" data-v="${i + 1}">
          <span class="dot"></span><span>${esc(l)}</span></button>`).join('')}</div>`;
    } else if (q.type === 'single') {
      body = `<div class="options" role="radiogroup">${q.options.map(([v, l]) => `
        <button type="button" role="radio" aria-checked="${a === v}" class="opt ${a === v ? 'sel' : ''}" data-q="${q.id}" data-v="${esc(v)}">${esc(l)}</button>`).join('')}</div>`;
    } else if (q.type === 'scenario') {
      const arr = asArray(a);
      body = `<div class="q-hint">אפשר לבחור עד ${q.max || 1} תשובות</div><div class="options scenario">${q.options.map((o) => `
        <button type="button" aria-pressed="${arr.includes(o.v)}" class="opt ${arr.includes(o.v) ? 'sel' : ''}" data-q="${q.id}" data-v="${o.v}">${esc(o.label)}</button>`).join('')}</div>`;
    } else if (q.type === 'multi') {
      const arr = Array.isArray(a) ? a : [];
      body = `${q.hint ? `<div class="q-hint">${esc(q.hint)}</div>` : ''}<div class="chips">${q.options.map(([v, l]) => `
        <button type="button" aria-pressed="${arr.includes(v)}" class="chip ${arr.includes(v) ? 'sel' : ''}" data-q="${q.id}" data-v="${esc(v)}" data-multi="1">${esc(l)}</button>`).join('')}</div>`;
    } else if (q.type === 'text') {
      body = `${q.hint && USAGE_URL ? `<div class="q-hint">${esc(q.hint)}</div>` : ''}<input class="text-input" type="text" maxlength="40" data-q="${q.id}" placeholder="${esc(q.placeholder || '')}" value="${esc(a || '')}">`;
    }
    return `<div class="q ${isAnswered(q) ? 'answered' : ''}" id="q-${q.id}">
      <div class="q-title"><span class="q-num">${ORDER[q.id]}</span><span>${esc(q.text)}${q.optional ? ' <span class="note">(רשות)</span>' : ''}</span></div>
      ${body}</div>`;
  }

  function renderQuiz() {
    if (!state.startedAt) state.startedAt = new Date().toISOString();
    if (state.status !== 'in-progress') { state.status = 'in-progress'; save(true); }
    const page = QB.PAGES[state.page];
    const sec = QB.SECTIONS.find((s) => s.id === page.section);
    const isLast = state.page === QB.PAGES.length - 1;
    const secPages = QB.PAGES.filter((p) => p.section === sec.id);
    const secPageIdx = secPages.indexOf(page);
    app.innerHTML = `
      <div class="progress-wrap" id="progressWrap">${progressHTML()}</div>
      <div class="section-head">
        <h2>${sec.icon} ${esc(sec.title)}${secPages.length > 1 ? ` <span class="note">(${secPageIdx + 1}/${secPages.length})</span>` : ''}</h2>
        <p>${esc(sec.intro)}</p>
      </div>
      ${page.questions.map((id) => questionHTML(QB.byId[id])).join('')}
      <div class="quiz-nav">
        <button class="btn btn-secondary" data-action="prev" ${state.page === 0 ? 'disabled' : ''}>→ הקודם</button>
        <span class="spacer"></span>
        <button class="btn btn-ghost" data-action="save-exit">💾 שמירה ויציאה</button>
        <button class="btn btn-primary" data-action="next">${isLast ? 'סיום וקבלת הדוח ✓' : 'הבא ←'}</button>
      </div>`;
  }

  function refreshProgress() {
    const w = $('#progressWrap');
    if (w) w.innerHTML = progressHTML();
  }

  function answer(btn) {
    const q = QB.byId[btn.dataset.q];
    if (!q) return;
    const card = btn.closest('.q');
    if (q.type === 'multi' || q.type === 'scenario') {
      const arr = asArray(state.answers[q.id]).slice();
      const v = btn.dataset.v;
      const i = arr.indexOf(v);
      if (i >= 0) arr.splice(i, 1);
      else {
        if (q.max && arr.length >= q.max) { toast(`אפשר לבחור עד ${q.max} ${q.type === 'multi' ? 'תחומים' : 'תשובות'}`); return; }
        arr.push(v);
      }
      state.answers[q.id] = arr;
      btn.classList.toggle('sel', arr.includes(v));
      btn.setAttribute('aria-pressed', arr.includes(v));
    } else {
      const v = q.type === 'likert' ? Number(btn.dataset.v) : btn.dataset.v;
      state.answers[q.id] = v;
      $$('button[data-q]', card).forEach((b) => {
        const on = b === btn;
        b.classList.toggle('sel', on);
        b.setAttribute('aria-checked', on);
      });
      scrollToNextUnanswered(card);
    }
    card.classList.toggle('answered', isAnswered(q));
    card.classList.remove('missing');
    save();
    refreshProgress();
  }

  function scrollToNextUnanswered(card) {
    const page = QB.PAGES[state.page];
    const idx = page.questions.indexOf(card.id.slice(2));
    const next = page.questions.slice(idx + 1).map((id) => QB.byId[id]).find((q) => !q.optional && !isAnswered(q));
    if (next) setTimeout(() => { const el = $(`#q-${next.id}`); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 180);
  }

  function nextPage() {
    const page = QB.PAGES[state.page];
    const missing = page.questions.map((id) => QB.byId[id]).filter((q) => !q.optional && !isAnswered(q));
    if (missing.length) {
      missing.forEach((q) => { const el = $(`#q-${q.id}`); el.classList.remove('missing'); void el.offsetWidth; el.classList.add('missing'); });
      $(`#q-${missing[0].id}`).scrollIntoView({ behavior: 'smooth', block: 'center' });
      toast(missing.length === 1 ? 'נשארה שאלה אחת שלא נענתה בעמוד הזה' : `נשארו ${missing.length} שאלות שלא נענו בעמוד הזה`);
      return;
    }
    if (state.page < QB.PAGES.length - 1) {
      if (state.page === 0 && !state.loggedStart) { logUsage('start'); state.loggedStart = true; }
      state.page++;
      save(true);
      go('quiz');
    } else {
      finish();
    }
  }

  function finish() {
    const firstMissing = QB.PAGES.findIndex((p) => p.questions.some((id) => { const q = QB.byId[id]; return !q.optional && !isAnswered(q); }));
    if (firstMissing >= 0) { state.page = firstMissing; save(true); go('quiz'); toast('יש שאלות שלא נענו – העברנו אותך אליהן'); return; }
    state.status = 'completed';
    state.completedAt = new Date().toISOString();
    const { rec } = computeResult();
    logUsage('finish', { top: rec.top.slice(0, 3).map((r) => `${r.prof.title} (${r.pct}%)`) });
    state.loggedDone = true;
    save(true);
    renderAnalyzing();
  }

  function renderAnalyzing() {
    const steps = ['מנתח את תחומי העניין (מודל RIASEC)', 'בונה פרופיל אישיות', 'משקלל יכולות, ערכים ואילוצים',
      `משווה מול ${D.PROFESSIONS.length} מקצועות בשוק הישראלי`, 'מכין את הדוח האישי שלך'];
    app.innerHTML = `<div class="analyzing card"><div class="spinner"></div><h2>מנתחים את התשובות שלך…</h2>
      <ul>${steps.map((s) => `<li>${s}</li>`).join('')}</ul></div>`;
    window.scrollTo(0, 0);
    const lis = $$('.analyzing li');
    lis.forEach((li, i) => setTimeout(() => li.classList.add('on'), 350 * i));
    setTimeout(() => go('report'), 350 * steps.length + 300);
  }

  /* ---------- report ---------- */
  function radarSVG(riasec) {
    const size = 340; const c = size / 2; const R = 112;
    const keys = E.RIASEC;
    const pt = (i, r) => {
      const ang = (-90 + i * 60) * (Math.PI / 180);
      return [c + r * Math.cos(ang), c + r * Math.sin(ang)];
    };
    const poly = (r) => keys.map((_, i) => pt(i, r).join(',')).join(' ');
    const grid = [0.25, 0.5, 0.75, 1].map((f) => `<polygon points="${poly(R * f)}" fill="none" stroke="#e5e7eb" stroke-width="1"/>`).join('');
    const axes = keys.map((_, i) => { const [x, y] = pt(i, R); return `<line x1="${c}" y1="${c}" x2="${x}" y2="${y}" stroke="#e5e7eb"/>`; }).join('');
    const data = keys.map((k, i) => pt(i, R * Math.max(0.04, riasec[k])).join(',')).join(' ');
    const labels = keys.map((k, i) => {
      const [x, y] = pt(i, R + 30);
      return `<text x="${x}" y="${y}" text-anchor="middle" dominant-baseline="middle" font-size="13" font-weight="600" fill="#374151">${E.TYPE_INFO[k].short}</text>
        <text x="${x}" y="${y + 15}" text-anchor="middle" dominant-baseline="middle" font-size="11" fill="#6b7280">${Math.round(riasec[k] * 100)}%</text>`;
    }).join('');
    const dots = keys.map((k, i) => { const [x, y] = pt(i, R * Math.max(0.04, riasec[k])); return `<circle cx="${x}" cy="${y}" r="4" fill="#4f46e5"/>`; }).join('');
    return `<svg class="radar" viewBox="0 0 ${size} ${size + 10}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="פרופיל תחומי עניין">
      ${grid}${axes}<polygon points="${data}" fill="rgba(79,70,229,.22)" stroke="#4f46e5" stroke-width="2.5"/>${dots}${labels}</svg>`;
  }

  function ringSVG(pct) {
    const r = 30; const C = 2 * Math.PI * r;
    const color = pct >= 75 ? '#0d9488' : pct >= 55 ? '#4f46e5' : '#b45309';
    return `<svg class="ring" width="84" height="84" viewBox="0 0 84 84" aria-label="${pct}% התאמה">
      <circle cx="42" cy="42" r="${r}" fill="none" stroke="#eef0f6" stroke-width="8"/>
      <circle cx="42" cy="42" r="${r}" fill="none" stroke="${color}" stroke-width="8" stroke-linecap="round"
        stroke-dasharray="${(C * pct) / 100} ${C}" transform="rotate(-90 42 42)"/>
      <text x="42" y="40" text-anchor="middle" font-size="18" font-weight="800" fill="${color}">${pct}%</text>
      <text x="42" y="57" text-anchor="middle" font-size="10" fill="#6b7280">התאמה</text></svg>`;
  }

  const dots = (n, cls = '') => `<div class="dots ${cls}">${[1, 2, 3, 4, 5].map((i) => `<i class="${i <= n ? 'on' : ''}"></i>`).join('')}</div>`;
  const DEMAND_TXT = ['', 'נמוך', 'נמוך־בינוני', 'בינוני', 'גבוה', 'גבוה מאוד'];
  const AI_TXT = ['', 'נמוכה מאוד', 'נמוכה', 'בינונית', 'גבוהה', 'גבוהה מאוד'];

  function sortInst(keys, region) {
    return keys.map((k) => ({ k, ...D.INSTITUTIONS[k] }))
      .map((i) => ({ ...i, near: region !== 'any' && i.region === region }))
      .sort((a, b) => Number(b.near) - Number(a.near));
  }

  function regInfo(p) {
    const cal = academicCalendar();
    const t = p.study.type;
    const parts = [];
    if (p.reg) parts.push(`<b>שימו לב:</b> ${esc(p.reg)}`);
    if (t === 'academic' || t === 'either') {
      parts.push(`<b>אקדמיה – שנה״ל ${cal.heb} (פתיחה באוקטובר ${cal.startYear}):</b> ההרשמה נפתחת לרוב בנובמבר–דצמבר; במגמות המבוקשות היא נסגרת בין מרץ ליוני, ובמכללות לעיתים עד הקיץ. ${esc(cal.status)}`);
    }
    if (t === 'practical' || t === 'either') {
      parts.push('<b>הכשרה מעשית:</b> מכללות טכנולוגיות (הנדסאים) – הרשמה בעיקר באביב ובקיץ ופתיחה באוקטובר–נובמבר. קורסים מקצועיים ותוכניות הכשרה נפתחים כמה פעמים בשנה – כדאי לברר על המחזור הקרוב.');
    }
    return parts.map((x) => `<div>${x}</div>`).join('<div style="height:6px"></div>');
  }

  function nextSteps(r, profile) {
    const p = r.prof; const pr = profile.prefs;
    const inst = sortInst(p.paths[0].inst, pr.region)[0];
    const steps = [];
    steps.push(`השתתף/י ביום פתוח או במפגש מידע ב־${esc(inst.name)}${p.paths[0].inst.length > 1 ? ' ובמוסד נוסף להשוואה' : ''}.`);
    steps.push(`שוחח/י עם 2–3 אנשים שעובדים כ${esc(p.title)} – שאל/י על יום עבודה טיפוסי, אתגרים ושכר בפועל.`);
    if (p.study.type !== 'practical' && p.study.psych !== 'none' && !['high'].includes(pr.psychometric) && pr.psychometric !== 'avoid') {
      steps.push('קבע/י מועד לבחינה הפסיכומטרית ותכנן/י הכנה של 3–4 חודשים.');
    }
    if (p.study.math && pr.mathUnits && pr.mathUnits < p.study.math) steps.push(`בדוק/י שיפור בגרות במתמטיקה ל־${p.study.math} יח״ל או מכינה קדם־אקדמית.`);
    steps.push('״טעימה״ מהתחום: קורס מבוא מקוון, התנדבות, עבודה זמנית או צפייה ביום עבודה (Shadowing).');
    steps.push('בדוק/י מלגות וזכאויות – מלגות המוסד, קרן החיילים המשוחררים ותוכניות מימון ייעודיות.');
    return steps;
  }

  function recCardHTML(r, i, profile, salaryMax, opts = {}) {
    const p = r.prof;
    const levels = [['התחלתי', p.salary[0]], ['4–7 שנות ניסיון', p.salary[1]], ['בכיר/ה', p.salary[2]]];
    const factorNames = { riasec: 'תחומי עניין', abilities: 'יכולות', values: 'ערכים', personality: 'אישיות', areas: 'תחומים שבחרת', market: 'שוק העבודה' };
    return `
    <article class="rec-card${opts.cls ? ` ${opts.cls}` : ''}"${opts.id ? ` id="${opts.id}"` : ''}>
      <div class="rec-head avoid-break">
        <span class="icon">${p.icon}</span>
        <div class="grow">
          <div class="rec-rank">${opts.label || `המלצה #${i + 1}`}</div>
          <h3>${esc(p.title)}</h3>
          <div class="note">${esc(p.desc)}</div>
        </div>
        ${ringSVG(r.pct)}
        ${opts.removable ? `<button type="button" class="btn btn-ghost remove-check no-print" data-action="remove-check" data-id="${r.id}" title="הסרת הבדיקה מהדוח">✕ הסרה</button>` : ''}
      </div>
      <div class="rec-body">
        ${opts.verdict || ''}
        <section class="avoid-break">
          <h4>✅ למה זה מתאים לך</h4>
          <ul class="why">${r.reasons.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
        </section>
        ${r.cautions.length ? `<section class="caution-box avoid-break"><h4 style="color:var(--warn)">⚠️ כדאי לשים לב</h4>
          <ul class="caution">${r.cautions.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></section>` : ''}
        <section class="avoid-break">
          <h4>📐 פירוט ההתאמה</h4>
          <div class="factor-grid">${Object.entries(factorNames).map(([k, n]) => `<div class="factor"><b>${Math.round(r.parts[k] * 100)}%</b>${n}</div>`).join('')}</div>
        </section>
        <section class="avoid-break">
          <h4>🗓️ מה עושים ביום־יום</h4>
          <div class="tag-list">${p.tasks.map((t) => `<span class="tag">${esc(t)}</span>`).join('')}</div>
        </section>
        <section class="avoid-break">
          <h4>💰 טווחי שכר (ברוטו חודשי, משרה מלאה)</h4>
          <div class="salary-table">${levels.map(([l, s]) => `
            <div class="salary-row"><span>${l}</span>
              <div class="salary-track"><span class="salary-range" style="right:${(s[0] / salaryMax) * 100}%;width:${((s[1] - s[0]) / salaryMax) * 100}%"></span></div>
              <span class="salary-val">${range(s)}</span></div>`).join('')}</div>
          <div class="note" style="margin-top:6px">הערכה לפי סקרי שכר ציבוריים בישראל (2024–2025). השכר משתנה לפי מעסיק, אזור, התמחות ותוספות (משמרות, עמלות, כוננויות).</div>
        </section>
        <section class="avoid-break">
          <h4>📊 שוק העבודה</h4>
          <div class="meters">
            <div class="meter"><b>ביקוש בישראל:</b> ${DEMAND_TXT[p.demand]}${dots(p.demand)}</div>
            <div class="meter risk"><b>חשיפה לאוטומציה / AI:</b> ${AI_TXT[p.ai]}${dots(p.ai)}</div>
          </div>
          <p style="margin:8px 0 0">${esc(p.outlook)}</p>
        </section>
        <section>
          <h4>🎓 איך לומדים את המקצוע</h4>
          <table class="paths-table">
            <thead><tr><th>מסלול</th><th>משך (שנים)</th><th>היכן לומדים</th><th>דרישות עיקריות</th></tr></thead>
            <tbody>${p.paths.map((pa) => `
              <tr class="avoid-break"><td><b>${esc(pa.name)}</b></td><td><span dir="ltr">${esc(pa.years)}</span></td>
              <td><div class="inst-list">${sortInst(pa.inst, profile.prefs.region).map((ins) => `<a class="inst ${ins.near ? 'near' : ''}" href="${esc(ins.url)}" target="_blank" rel="noopener">${ins.near ? '📍 ' : ''}${esc(ins.name)}</a>`).join('')}</div></td>
              <td>${esc(pa.req)}</td></tr>`).join('')}</tbody>
          </table>
          ${profile.prefs.region !== 'any' ? '<div class="note" style="margin-top:6px">📍 = מוסד באזור שהעדפת</div>' : ''}
        </section>
        <section class="avoid-break">
          <h4>📅 מועדי הרשמה</h4>
          <div class="reg-box">${regInfo(p)}</div>
        </section>
        <section class="avoid-break">
          <h4>🚀 הצעדים הבאים שלך</h4>
          <ol class="steps">${nextSteps(r, profile).map((s) => `<li>${s}</li>`).join('')}</ol>
        </section>
      </div>
    </article>`;
  }

  function computeResult() {
    const profile = E.computeProfile(state.answers, QB);
    const rec = E.recommend(profile, D.PROFESSIONS, { top: 6 });
    lastResult = { profile, rec };
    return lastResult;
  }

  function renderReport() {
    if (state.status !== 'completed') { go('welcome'); return; }
    const { profile, rec } = computeResult();
    const name = profile.name;
    const date = new Date(state.completedAt || Date.now()).toLocaleDateString('he-IL', { day: 'numeric', month: 'long', year: 'numeric' });
    const code = profile.hollandCode.split('');
    const checkedRecs = (state.checked || []).map((id) => rec.all.find((r) => r.id === id)).filter(Boolean);
    const salaryMax = Math.max(...rec.top.concat(checkedRecs).map((r) => r.prof.salary[2][1])) * 1.05;
    const rel = profile.reliability;
    const relCls = rel.score >= 80 ? 'high' : rel.score >= 60 ? 'mid' : 'low';

    const b5 = E.BIG5.map((k) => {
      const v = profile.big5[k];
      const lvl = v >= 3.7 ? 'גבוהה' : v <= 2.3 ? 'נמוכה' : 'בינונית';
      const info = E.BIG5_INFO[k];
      const interp = v >= 3.7 ? info.high : v <= 2.3 ? info.low : `איזון בין ${info.high.split(' ')[0]} ל${info.low.split(' ')[0]}`;
      return `<div class="bar-row"><div class="bar-label"><b>${info.name}</b><span class="lvl">${lvl}</span></div>
        <div class="bar"><span style="width:${((v - 1) / 4) * 100}%"></span></div><div class="interp">${esc(interp)}</div></div>`;
    }).join('');

    const topValues = Object.entries(profile.values).sort((a, b) => b[1] - a[1]).slice(0, 5);
    const abil = Object.entries(profile.abilities).sort((a, b) => b[1] - a[1]);
    const strengths = abil.slice(0, 4);
    const develop = abil.slice(-2).filter(([, v]) => v < 3.5);

    app.innerHTML = `
      <div class="report-actions no-print">
        <button class="btn btn-primary" data-action="pdf">⬇️ הורדת PDF</button>
        <button class="btn btn-secondary" data-action="share-email">✉️ שליחה למייל</button>
        <button class="btn btn-whatsapp" data-action="share-whatsapp">💬 שליחה בוואטסאפ</button>
        <button class="btn btn-secondary" data-action="print">🖨️ הדפסה</button>
        <button class="btn btn-secondary" data-action="catalog">📊 ההתאמה שלי לכל ${D.PROFESSIONS.length} המקצועות</button>
        <button class="btn btn-feedback" data-action="goto-feedback">💬 משוב והצעות</button>
        <button class="btn btn-ghost" data-action="edit">✏️ עריכת תשובות</button>
        <button class="btn btn-ghost" data-action="restart">↺ מילוי חדש</button>
      </div>

      <div class="report" id="report">
        <header class="report-header avoid-break">
          <h1>דוח התאמה תעסוקתית${name ? ` – ${esc(name)}` : ''}</h1>
          <div class="sub">הופק ב־${date} · הכוונה תעסוקתית – המצפן של אבא${APP_VERSION ? ` · גרסה ${APP_VERSION}` : ''}</div>
          <div class="badges">
            <span class="badge">קוד הולנד: ${profile.hollandCode}</span>
            <span class="badge">${code.map((k) => E.TYPE_INFO[k].short).join(' · ')}</span>
            <span class="badge">אמינות התשובות: ${rel.level} (${rel.score})</span>
          </div>
        </header>

        <section class="card r-section avoid-break">
          <h2>📝 תקציר מנהלים</h2>
          <p style="margin:0">הפרופיל שלך מוביל בתחום <b>${E.TYPE_INFO[code[0]].name}</b>, ולצידו <b>${E.TYPE_INFO[code[1]].name}</b> ו<b>${E.TYPE_INFO[code[2]].name}</b>.
          ${esc(E.TYPE_INFO[code[0]].desc)} הערכים החשובים לך ביותר: ${topValues.slice(0, 3).map(([k]) => E.VALUE_NAMES[k]).join(', ')}.
          על בסיס שקלול של תחומי עניין, אישיות, יכולות, ערכים, אילוצים מעשיים ונתוני שוק העבודה בישראל – אלה המקצועות המתאימים לך ביותר:</p>
          <div class="summary-top">${rec.top.map((r) => `<div class="summary-pill"><span class="ico">${r.prof.icon}</span><div><div><b>${esc(r.prof.title)}</b></div><span class="pct">${r.pct}% התאמה</span> · <span class="note">התחלתי ${range(r.prof.salary[0])}</span></div></div>`).join('')}</div>
          <div class="reliability ${relCls}" style="margin-top:14px">
            <span>${relCls === 'high' ? '🟢' : relCls === 'mid' ? '🟡' : '🔴'}</span>
            <div><b>מדד אמינות: ${rel.level}.</b> ${rel.notes.length ? esc(rel.notes.join(' ')) : 'התשובות עקביות ומובחנות – ההמלצות מבוססות היטב.'}</div>
          </div>
        </section>

        <section class="card r-section avoid-break">
          <h2>🧭 פרופיל תחומי העניין (RIASEC)</h2>
          <div class="profile-grid">
            ${radarSVG(profile.riasec)}
            <div class="type-list">${code.map((k, i) => `<div class="type-item"><b>${i + 1}. ${E.TYPE_INFO[k].name} – ${Math.round(profile.riasec[k] * 100)}%</b><span>${esc(E.TYPE_INFO[k].desc)}</span></div>`).join('')}
            <div class="note">מודל הולנד (RIASEC) הוא המודל הנפוץ בעולם לייעוץ תעסוקתי: אנשים מרוצים ומצליחים יותר כשסביבת העבודה תואמת את תחומי העניין שלהם.</div></div>
          </div>
        </section>

        <section class="card r-section avoid-break">
          <h2>🧠 אישיות, יכולות וערכים</h2>
          <div class="two-col">
            <div><h3 style="margin-top:0">פרופיל אישיות (חמשת הגורמים הגדולים)</h3><div class="bars">${b5}</div></div>
            <div>
              <h3 style="margin-top:0">החוזקות שלך</h3>
              <div class="tag-list">${strengths.map(([k]) => `<span class="tag teal">💪 ${E.ABIL_NAMES[k]}</span>`).join('')}</div>
              ${develop.length ? `<h3>תחומים לפיתוח</h3><div class="tag-list">${develop.map(([k]) => `<span class="tag">🌱 ${E.ABIL_NAMES[k]}</span>`).join('')}</div>` : ''}
              <h3>מה הכי חשוב לך בעבודה</h3>
              <div class="tag-list">${topValues.map(([k, v]) => `<span class="tag">${'★'.repeat(Math.round(v))} ${E.VALUE_NAMES[k]}</span>`).join('')}</div>
            </div>
          </div>
        </section>

        <h2 style="margin:10px 0 0">🎯 המקצועות המומלצים עבורך</h2>
        ${rec.top.map((r, i) => recCardHTML(r, i, profile, salaryMax)).join('')}

        <section class="card r-section avoid-break">
          <h2>🔍 כדאי לבדוק גם</h2>
          <div class="more-grid">${rec.more.map((r) => `<div class="more-item"><span class="ico">${r.prof.icon}</span>
            <div class="grow"><b>${esc(r.prof.title)}</b><div class="sal">שכר התחלתי ${range(r.prof.salary[0])} · ביקוש ${DEMAND_TXT[r.prof.demand]}</div></div>
            <span class="pct-chip">${r.pct}%</span></div>`).join('')}</div>
        </section>

        ${checkedRecs.length ? `<h2 style="margin:10px 0 0" id="checkedTitle">🔎 מקצועות שבדקת</h2>
        ${checkedRecs.map((r) => recCardHTML(r, 0, profile, salaryMax, { label: 'המקצוע שבדקת', cls: 'checked-card', removable: true, id: `chk-${r.id}`, verdict: verdictHTML(r, rec) })).join('')}` : ''}

        <section class="card r-section avoid-break">
          <h2>📌 מידע שימושי ולוח זמנים</h2>
          <ul>
            <li><b>הבחינה הפסיכומטרית:</b> מתקיימת בדרך כלל חמש פעמים בשנה (פברואר, אפריל, יולי, ספטמבר, דצמבר). מועדים והרשמה: <a href="https://www.nite.org.il" target="_blank" rel="noopener">המרכז הארצי לבחינות ולהערכה</a>.</li>
            <li><b>${esc(academicCalendar().status)}</b></li>
            <li><b>מכינות קדם־אקדמיות:</b> מאפשרות לשפר בגרות ולהתקבל ללימודים גם בלי פסיכומטרי או בתנאים מקלים – לרוב בהשתתפות במימון לחיילים משוחררים.</li>
            <li><b>חיילים/ות משוחררים/ות:</b> בדקו זכאות למענקים, מלגות ומימון לימודים ב<a href="https://www.hachvana.mod.gov.il" target="_blank" rel="noopener">אגף להכוונת חיילים משוחררים</a>.</li>
            <li><b>השוואת מוסדות ומסלולים מוכרים:</b> <a href="https://www.che.org.il" target="_blank" rel="noopener">המועצה להשכלה גבוהה</a>.</li>
          </ul>
        </section>

        <section class="card r-section disclaimer avoid-break">
          <h2 style="font-size:1.1rem">🔬 על המתודולוגיה</h2>
          <p>ההתאמה מחושבת לכל מקצוע לפי שישה מדדים: תחומי עניין (מודל הולנד, ${Math.round(E.WEIGHTS.riasec * 100)}%), יכולות (${Math.round(E.WEIGHTS.abilities * 100)}%), ערכים (${Math.round(E.WEIGHTS.values * 100)}%),
          אישיות (${Math.round(E.WEIGHTS.personality * 100)}%), התחומים שבחרת (${Math.round(E.WEIGHTS.areas * 100)}%) וביקוש בשוק (${Math.round(E.WEIGHTS.market * 100)}%, ומשקל רב יותר למי שיציבות ושכר חשובים לו/ה).
          על הציון מוחל מקדם היתכנות לפי האילוצים שציינת (משך לימודים, סוג מסלול, פסיכומטרי, מתמטיקה, משמרות ותקציב). רשימת ההמלצות מגוונת בין תחומים כדי לפתוח אפשרויות.</p>
          <p>נתוני השכר, הביקוש ומועדי ההרשמה הם הערכות על בסיס מידע ציבורי (סקרי שכר, פרסומי הלמ״ס, אתרי המוסדות) ועשויים להשתנות – יש לאמת מול המוסדות לפני קבלת החלטה.
          הדוח הוא כלי עזר ואינו מחליף אבחון אישי של פסיכולוג/ית תעסוקתי/ת או יועץ/ת קריירה.</p>
        </section>
      </div>

      <section class="card post-panel no-print" id="checkPanel">
        <h2>🤔 חושב/ת על מקצוע אחר?</h2>
        <p class="note">הקלד/י מקצוע שאת/ה שוקל/ת, והמערכת תנתח עד כמה הוא מתאים לך לפי התשובות והפרופיל שלך. הבדיקה תתווסף לדוח ול־PDF.</p>
        <form class="check-form" data-form="check" autocomplete="off">
          <input type="text" id="checkInput" list="profList" placeholder="למשל: אדריכלות, פסיכולוגיה, מתכנת…" maxlength="60" />
          <datalist id="profList">${D.PROFESSIONS.map((p) => `<option value="${esc(p.title)}"></option>`).join('')}</datalist>
          <button class="btn btn-primary" type="submit">בדוק התאמה</button>
        </form>
        <div id="checkMsg" class="check-msg" aria-live="polite"></div>
      </section>

      <section class="card post-panel no-print" id="feedbackPanel">
        <h2>💬 משוב והצעות לשיפור</h2>
        ${state.feedbackSent ? '<p class="thanks">🙏 תודה רבה על המשוב! אפשר לשלוח משוב נוסף בכל עת.</p>' : ''}
        <form class="feedback-form" data-form="feedback">
          <label>עד כמה הדוח היה מועיל לך?</label>
          <div class="stars" role="radiogroup">${[1, 2, 3, 4, 5].map((n) => `<label class="star"><input type="radio" name="rating" value="${n}"><span>${'★'.repeat(n)}</span></label>`).join('')}</div>
          <label for="fbText">משוב חופשי</label>
          <textarea id="fbText" rows="3" maxlength="1000" placeholder="מה אהבת? מה היה חסר או לא מדויק?"></textarea>
          <label for="fbFeatures">רעיונות ובקשות לפיצ'רים חדשים</label>
          <textarea id="fbFeatures" rows="3" maxlength="1000" placeholder="מה היית רוצה שהמערכת תדע לעשות?"></textarea>
          <button class="btn btn-primary" type="submit">שליחת משוב</button>
        </form>
      </section>
      <button class="fab-feedback no-print" data-action="goto-feedback" aria-label="מעבר לטופס המשוב">💬 <span class="fab-long">${state.feedbackSent ? 'עוד משוב?' : 'ספרו לנו מה דעתכם'}</span><span class="fab-short">משוב</span></button>`;
    watchFeedbackPanel();
  }

  /* ---------- "check a profession I'm considering" ---------- */
  const ALIASES = {
    'מתכנת': 'software', 'מתכנתת': 'software', 'תכנות': 'software', 'הייטק': 'software', 'מפתח': 'software', 'רופא': 'physician', 'רפואה': 'physician',
    'אחות': 'nurse', 'אח': 'nurse', 'סיעוד': 'nurse', 'מורה': 'teacher', 'הוראה': 'teacher', 'גננת': 'earlyed', 'גנן': 'earlyed',
    'פסיכולוג': 'psychologist', 'עורך דין': 'lawyer', 'עוד': 'lawyer', 'משפטים': 'lawyer', 'רואה חשבון': 'cpa', 'ראיית חשבון': 'cpa',
    'סייבר': 'cyber', 'אבטחת מידע': 'cyber', 'האקר': 'cyber', 'דאטה': 'datasci', 'דאטה סיינטיסט': 'datasci', 'בינה מלאכותית': 'ai',
    'ai': 'ai', 'אנליסט': 'analyst', 'qa': 'qa', 'בודק תוכנה': 'qa', 'ux': 'ux', 'עיצוב': 'graphic', 'חשמלאי': 'electrician',
    'מכונאי': 'autotech', 'מכונאי רכב': 'autotech', 'מוסכניק': 'autotech', 'טכנאי מזגנים': 'hvac', 'מיזוג': 'hvac',
    'עיתונאי': 'content', 'כתב': 'content', 'קופירייטר': 'content', 'עורך וידאו': 'video', 'יוטיובר': 'video', 'יוצר תוכן': 'video',
    'ביולוג': 'biotech', 'ביולוגיה': 'biotech', 'ביוטכנולוגיה': 'biotech', 'חוקר': 'biotech', 'חקלאות': 'agro',
    'תזונאי': 'dietitian', 'דיאטנית': 'dietitian', 'דיאטן': 'dietitian', 'אופטומטריסט': 'optometrist', 'אופטיקאי': 'optometrist',
    'פרמדיק': 'paramedic', 'פראמדיק': 'paramedic', 'חובש': 'paramedic', 'רוקחות': 'pharmacist', 'שיניים': 'dentist',
    'מרפאה בעיסוק': 'ot', 'ריפוי בעיסוק': 'ot', 'קלינאית תקשורת': 'slp', 'עובדת סוציאלית': 'socialwork', 'עבודה סוציאלית': 'socialwork',
    'שיווק': 'marketing', 'משווק': 'marketing', 'איש מכירות': 'sales', 'מכירות': 'sales', 'משאבי אנוש': 'hr', 'לוגיסטיקה': 'logistics',
    'מנהל עבודה': 'sitemanager', 'קבלן': 'sitemanager', 'מהנדס בניין': 'civil', 'הנדסה אזרחית': 'civil', 'הנדסת תעשייה וניהול': 'ie',
    'כלכלה': 'economist', 'מנהלת חשבונות': 'bookkeeper', 'חשב שכר': 'bookkeeper', 'אדריכלות': 'architect',
    'מאמן': 'fitness', 'מאמן כושר': 'fitness', 'מדריך כושר': 'fitness', 'שוטר': 'police', 'טייס': 'pilot', 'שף': 'chef', 'טבח': 'chef',
    'מנהל מוצר': 'product', 'פרודקט': 'product', 'איכות הסביבה': 'environment', 'קיימות': 'environment',
    'וטרינר': 'vet', 'רופא חיות': 'vet', 'רנטגנאי': 'radiographer', 'דימות': 'radiographer', 'מיילדת': 'midwife', 'שיננית': 'dentalhyg',
    'מטפל באמנות': 'arttherapist', 'תרפיה באמנות': 'arttherapist', 'נטורופת': 'naturopath', 'רפלקסולוג': 'naturopath', 'רפואה משלימה': 'naturopath',
    'יועצת': 'counselor', 'יועץ חינוכי': 'counselor', 'חינוך מיוחד': 'specialed', 'מרצה': 'lecturer', 'דוקטורט': 'lecturer', 'מדריך נוער': 'youthworker',
    'רב': 'rabbi', 'רבנות': 'rabbi', 'דיין': 'rabbi', 'ר״מ': 'rabbi', 'מורה לנהיגה': 'drivinginstructor', 'מדריך טיולים': 'tourguide', 'ספרן': 'librarian',
    'מורה לספורט': 'peteacher', 'פיזיקה': 'physicist', 'כימיה': 'chemist', 'גאולוגיה': 'geologist', 'מתמטיקה': 'mathematician', 'סטטיסטיקאי': 'mathematician',
    'מהנדס כימיה': 'chemeng', 'הנדסה כימית': 'chemeng', 'אווירונאוטיקה': 'aero', 'חלל': 'aero', 'רובוטיקה': 'robotics', 'מכטרוניקה': 'robotics',
    'משחקים': 'gamedev', 'מפתח משחקים': 'gamedev', 'איש it': 'itadmin', 'it': 'itadmin', 'הנדסאי': 'practeng', 'מודד': 'surveyor',
    'עיצוב פנים': 'interior', 'אופנה': 'fashion', 'מעצב מוצר': 'industrial', 'עיצוב תעשייתי': 'industrial', 'צלם חתונות': 'eventphoto', 'צלם אירועים': 'eventphoto', 'צלם מוצרים': 'commercialphoto', 'צילום מוצרים': 'commercialphoto', 'צלם אופנה': 'commercialphoto', 'צלם אוכל': 'commercialphoto', 'צלם מסחרי': 'commercialphoto', 'צלם עיתונות': 'photojournalist', 'צלם חדשות': 'photojournalist', 'צלם וידאו': 'cinematographer', 'צלם קולנוע': 'cinematographer', 'צלם טלוויזיה': 'cinematographer', 'מנהל צילום': 'cinematographer', 'רחפן': 'dronephoto', 'רחפנים': 'dronephoto', 'צלם רחפנים': 'dronephoto', 'צלם פורטרטים': 'photographer', 'צלם סטודיו': 'photographer',
    'שחקן': 'actor', 'זמר': 'musician', 'מוזיקאי': 'musician', 'מתורגמן': 'translator', 'חייל': 'careerofficer', 'מאבטח': 'police', 'מוזיקה': 'musician', 'מפיק מוזיקלי': 'musician', 'אנימציה': 'animator', 'יחסי ציבור': 'pr', 'דובר': 'pr',
    'תרגום': 'translator', 'ספר': 'hairstylist', 'מספרה': 'hairstylist', 'קוסמטיקאית': 'cosmetician', 'מאפרת': 'cosmetician', 'איפור': 'cosmetician',
    'אקטואריה': 'actuary', 'יועץ השקעות': 'investadvisor', 'יועץ פנסיוני': 'investadvisor', 'ביטוח': 'insurance', 'בנקאות': 'banker', 'בנק': 'banker',
    'מתווך': 'realestate', 'נדלן': 'realestate', 'שמאי': 'appraiser', 'יזם': 'entrepreneur', 'עסק עצמאי': 'entrepreneur', 'סטארטאפ': 'entrepreneur',
    'מזכירה': 'officemgr', 'מזכיר': 'officemgr', 'מנהלת משרד': 'officemgr', 'מנהל פרויקטים': 'projectmgr', 'שירות המדינה': 'publicadmin', 'מדיניות ציבורית': 'publicadmin',
    'שגריר': 'diplomat', 'משרד החוץ': 'diplomat', 'שרברב': 'plumber', 'אינסטלציה': 'plumber', 'נגרות': 'carpenter', 'רתך': 'welder', 'מסגר': 'welder',
    'סולארי': 'solar', 'סולאר': 'solar', 'cnc': 'cnc', 'חרט': 'cnc', 'טכנאי מטוסים': 'aircraftmech', 'טכנאי מחשבים': 'comptech', 'טכנאי סלולר': 'comptech',
    'כבאי': 'firefighter', 'כיבוי אש': 'firefighter', 'קבע': 'careerofficer', 'קצין בצבא': 'careerofficer', 'צבא': 'careerofficer', 'נהג': 'driver',
    'נהג משאית': 'driver', 'נהג אוטובוס': 'driver', 'בקר טיסה': 'atc', 'דיילת': 'flightattendant', 'דייל': 'flightattendant', 'אופה': 'baker', 'קונדיטורית': 'baker',
    'מלונאות': 'hotelmgr', 'תיירות': 'hotelmgr', 'חקלאי': 'farmer', 'רפתן': 'farmer', 'אדריכל נוף': 'landscape', 'פקח': 'ranger', 'רשות הטבע והגנים': 'ranger',
  };

  const FINALS = { 'ם': 'מ', 'ן': 'נ', 'ץ': 'צ', 'ף': 'פ', 'ך': 'כ' };
  const norm = (s) => String(s || '').toLowerCase().replace(/[םןץףך]/g, (c) => FINALS[c]).replace(/["'״׳`]/g, '').replace(/[()\-–/,.]/g, ' ')
    .split(/\s+/).filter(Boolean).map((w) => (w.length > 3 ? w.replace(/(ית|ות|ים|ה|ת)$/, '') : w)).join(' ');

  // Words match when equal, or when one is a prefix of the other (e.g. "מהנדס" ~ "מהנדסת"), ignoring tiny fragments.
  const wordHit = (qw, tw) => qw === tw || (qw.length >= 3 && tw.length >= 3 && (tw.startsWith(qw) || qw.startsWith(tw)));
  const titleWords = (p) => norm(p.title).split(' ').filter((w) => w.length >= 2);

  // Returns { match } only when we are sure which profession was meant; otherwise { candidates } for the user to choose.
  // Never guesses silently – a wrong guess would analyse a different profession than the one the user typed.
  function findProfession(query) {
    const q = String(query || '').trim();
    const P = D.PROFESSIONS;
    if (!q) return { candidates: [] };
    const exact = P.find((p) => p.title === q);
    if (exact) return { match: exact };
    const nq = norm(q);
    if (!nq) return { candidates: [] };
    const alias = Object.keys(ALIASES).find((a) => norm(a) === nq);
    if (alias) return { match: P.find((p) => p.id === ALIASES[alias]) };
    const GENERIC = { [norm('צילום')]: norm('צלם') };
    if (GENERIC[nq]) return findProfession(GENERIC[nq]);
    const same = P.find((p) => norm(p.title) === nq);
    if (same) return { match: same };

    const qWords = nq.split(' ').filter((w) => w.length >= 2);
    const scored = P.map((p) => {
      const tw = titleWords(p);
      const hits = qWords.filter((w) => tw.some((x) => wordHit(w, x))).length;
      return { p, hits, full: hits === qWords.length };
    }).filter((x) => x.hits > 0).sort((x, y) => y.hits - x.hits);
    const full = scored.filter((x) => x.full);
    if (full.length === 1) return { match: full[0].p };
    return { candidates: (full.length ? full : scored).slice(0, 8).map((x) => x.p) };
  }
  function verdictHTML(r, rec) {
    const rank = rec.all.findIndex((x) => x.id === r.id) + 1;
    const top = rec.top[0];
    const lvl = r.pct >= 70 ? 'high' : r.pct >= 50 ? 'mid' : 'low';
    const head = { high: '🟢 התאמה גבוהה', mid: '🟡 התאמה חלקית', low: '🔴 התאמה נמוכה' }[lvl];
    const text = {
      high: 'המקצוע הזה תואם היטב את הפרופיל שלך – שווה לשקול אותו ברצינות לצד ההמלצות המובילות.',
      mid: 'יש במקצוע הזה רכיבים שמתאימים לך, אבל גם פערים. כדאי לבדוק לעומק (שיחה עם אנשי מקצוע, יום חשיפה) לפני החלטה.',
      low: 'לפי התשובות שלך, המקצוע הזה פחות תואם את תחומי העניין, היכולות או הערכים שלך. אם הוא בכל זאת מושך אותך – בדוק/י מה בדיוק מושך, ואולי מקצוע קרוב יתאים יותר.',
    }[lvl];
    const gap = top && top.id !== r.id ? top.pct - r.pct : 0;
    const factorNames = { riasec: 'תחומי עניין', abilities: 'יכולות', values: 'ערכים', personality: 'אישיות', areas: 'תחומים שבחרת', market: 'שוק העבודה' };
    const parts = Object.entries(r.parts || {}).filter(([k]) => factorNames[k]).sort((a, b) => b[1] - a[1]);
    const strong = parts.slice(0, 2).map(([k]) => factorNames[k]).join(' ו');
    const weak = parts.slice(-2).filter(([, v]) => v < 0.6).map(([k]) => factorNames[k]).join(' ו');
    return `<section class="avoid-break verdict ${lvl}">
      <h4>${head} – ${r.pct}%</h4>
      <p>${text}</p>
      <ul>
        <li>דירוג: מקום <b>${rank}</b> מתוך ${rec.all.length} מקצועות במאגר.</li>
        ${gap > 0 ? `<li>ההמלצה המובילה שלך (${esc(top.prof.title)}) גבוהה ממנו ב־${gap} נקודות אחוז.</li>` : ''}
        ${strong ? `<li>נקודות חוזק בהתאמה: ${strong}.</li>` : ''}
        ${weak ? `<li>פערים עיקריים: ${weak}.</li>` : ''}
        ${r.feas && r.feas.factor < 0.95 ? '<li>חלק מהאילוצים שציינת (משך לימודים, תנאי קבלה, תקציב וכו׳) מקשים על המסלול הזה – ראו "שימו לב" למטה.</li>' : ''}
      </ul>
    </section>`;
  }

  let pendingQuery = '';

  function notInDb(query) {
    $('#checkMsg').innerHTML = `לא מצאנו את "${esc(query)}" במאגר של ${D.PROFESSIONS.length} המקצועות. נסו ניסוח אחר או בחרו מהרשימה שנפתחת בהקלדה. (הבקשה נרשמה ותעזור לנו להרחיב את המאגר.)`;
    logUsage('check', { profession: `${String(query).trim().slice(0, 60)} (לא במאגר)` });
  }

  function checkProfession(query) {
    const msg = $('#checkMsg');
    msg.innerHTML = '';
    const found = findProfession(query);
    if (!found.match) {
      if (!found.candidates.length) { notInDb(query); return; }
      pendingQuery = String(query).trim().slice(0, 60);
      msg.innerHTML = `<div class="pick">לא מצאנו בדיוק את "${esc(query)}". למה התכוונת?</div>
        <div class="pick-list">${found.candidates.map((c) => `<button type="button" class="btn btn-secondary" data-action="check-pick" data-id="${c.id}">${c.icon} ${esc(c.title)}</button>`).join('')}
        <button type="button" class="btn btn-ghost" data-action="check-none">אף אחד מאלה</button></div>`;
      return;
    }
    analyseProfession(found.match);
  }

  function analyseProfession(p) {
    $('#checkMsg').innerHTML = '';
    const { rec } = lastResult || computeResult();
    const r = rec.all.find((x) => x.id === p.id);
    const topIdx = rec.top.findIndex((x) => x.id === p.id);
    logUsage('check', { profession: `${p.title} (${r.pct}%)` });
    if (topIdx >= 0) {
      toast(`${p.title} כבר נמצא בהמלצות שלך (המלצה #${topIdx + 1}, ${r.pct}%)`);
      const card = $$('#report > .rec-card')[topIdx];
      if (card) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    state.checked = (state.checked || []).filter((id) => id !== p.id).concat(p.id);
    save();
    renderReport();
    const el = document.getElementById(`chk-${p.id}`);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    toast(`נוספה בדיקת התאמה: ${p.title} – ${r.pct}%`);
  }

  let fbObserver = null;
  // Hide the floating feedback button while the feedback form itself is on screen.
  function watchFeedbackPanel() {
    if (fbObserver) fbObserver.disconnect();
    const panel = $('#feedbackPanel'); const fab = $('.fab-feedback');
    if (!panel || !fab || !('IntersectionObserver' in window)) return;
    fbObserver = new IntersectionObserver(([e]) => fab.classList.toggle('hidden', e.isIntersecting), { threshold: 0.15 });
    fbObserver.observe(panel);
  }

  function gotoFeedback() {
    const panel = $('#feedbackPanel');
    if (!panel) return;
    panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
    panel.classList.add('flash');
    setTimeout(() => panel.classList.remove('flash'), 1600);
  }

  function sendFeedback(form) {
    const rating = (form.querySelector('input[name="rating"]:checked') || {}).value || '';
    const feedback = $('#fbText').value.trim().slice(0, 1000);
    const features = $('#fbFeatures').value.trim().slice(0, 1000);
    if (!rating && !feedback && !features) { toast('אפשר לדרג או לכתוב משהו לפני השליחה 🙂'); return; }
    logUsage('feedback', { rating, feedback, features });
    state.feedbackSent = true;
    save();
    form.reset();
    const panel = $('#feedbackPanel');
    if (!panel.querySelector('.thanks')) panel.querySelector('h2').insertAdjacentHTML('afterend', '<p class="thanks">🙏 תודה רבה על המשוב! אפשר לשלוח משוב נוסף בכל עת.</p>');
    toast('המשוב נשלח – תודה!');
  }

  /* ---------- export & share ---------- */
  function summaryText() {
    const { profile, rec } = lastResult || computeResult();
    const lines = [];
    lines.push(`🧭 המצפן של אבא – דוח התאמה תעסוקתית${profile.name ? ` של ${profile.name}` : ''}`);
    lines.push(`קוד הולנד: ${profile.hollandCode} (${profile.hollandCode.split('').map((k) => E.TYPE_INFO[k].short).join(', ')})`);
    lines.push('');
    lines.push('המקצועות המומלצים:');
    rec.top.forEach((r, i) => lines.push(`${i + 1}. ${r.prof.title} – ${r.pct}% התאמה | שכר התחלתי ${range(r.prof.salary[0])} | בכיר/ה ${range(r.prof.salary[2])}`));
    lines.push('');
    lines.push('הדוח המלא (PDF) כולל נימוקים, מסלולי לימוד, מוסדות ומועדי הרשמה.');
    return lines.join('\n');
  }

  function pdfFileName() {
    const n = (lastResult && lastResult.profile.name) || '';
    return `דוח-המצפן-של-אבא${n ? `-${n.replace(/[\\/:*?"<>|\s]+/g, '_')}` : ''}.pdf`;
  }

  // PDF is built block-by-block: each block is rasterised by the browser itself (SVG foreignObject via
  // html-to-image), so Hebrew/RTL text renders exactly as on screen, and blocks are never split between pages.
  async function makePdfBlob() {
    const H = window.htmlToImage;
    const JsPDF = window.jspdf && window.jspdf.jsPDF;
    if (!H || !JsPDF) return null;

    const host = document.createElement('div');
    host.className = 'pdf-host';
    host.setAttribute('dir', 'rtl');
    const clone = $('#report').cloneNode(true);
    clone.removeAttribute('id');
    clone.classList.add('pdf-mode');
    host.appendChild(clone);
    document.body.appendChild(host);

    try {
      if (document.fonts && document.fonts.ready) await document.fonts.ready;
      const blocks = [];
      Array.from(clone.children).forEach((child) => {
        if (child.classList.contains('rec-card')) {
          blocks.push(child.querySelector('.rec-head'));
          child.querySelectorAll('.rec-body > section').forEach((s) => blocks.push(s));
        } else {
          blocks.push(child);
        }
      });

      const fontEmbedCSS = await H.getFontEmbedCSS(clone).catch(() => '');
      const opts = { pixelRatio: 2, backgroundColor: '#ffffff', fontEmbedCSS, skipFonts: !fontEmbedCSS };
      // Safari often returns a blank first foreignObject render; a warm-up render avoids it.
      await H.toCanvas(blocks[0], opts).catch(() => null);

      const pdf = new JsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true });
      const PW = 210; const PH = 297; const M = 10; const GAP = 3;
      const cr = clone.getBoundingClientRect();
      const k = (PW - 2 * M) / cr.width; // mm per CSS px, same scale for all blocks
      let y = M;

      for (const block of blocks) {
        const r = block.getBoundingClientRect();
        if (!r.width || !r.height) continue;
        const canvas = await H.toCanvas(block, opts);
        const x = M + (r.left - cr.left) * k;
        const w = r.width * k;
        const h = r.height * k;
        const maxH = PH - 2 * M;

        if (h <= maxH) {
          if (y + h > PH - M) { pdf.addPage(); y = M; }
          pdf.addImage(canvas.toDataURL('image/jpeg', 0.85), 'JPEG', x, y, w, h);
          y += h + GAP;
          continue;
        }
        // Oversized block (rare): slice the canvas across pages.
        const pxPerMm = canvas.height / h;
        let offset = 0;
        while (offset < h) {
          if (y > M + 1) { pdf.addPage(); y = M; }
          const sliceH = Math.min(maxH, h - offset);
          const part = document.createElement('canvas');
          part.width = canvas.width;
          part.height = Math.round(sliceH * pxPerMm);
          part.getContext('2d').drawImage(canvas, 0, Math.round(offset * pxPerMm), canvas.width, part.height, 0, 0, canvas.width, part.height);
          pdf.addImage(part.toDataURL('image/jpeg', 0.85), 'JPEG', x, y, w, sliceH);
          offset += sliceH;
          y += sliceH + GAP;
        }
      }
      return pdf.output('blob');
    } finally {
      host.remove();
    }
  }

  function downloadBlob(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  async function withBusy(btn, label, fn) {
    const orig = btn ? btn.innerHTML : '';
    if (btn) { btn.disabled = true; btn.innerHTML = label; }
    try { return await fn(); } finally { if (btn) { btn.disabled = false; btn.innerHTML = orig; } }
  }

  async function downloadPdf(btn) {
    await withBusy(btn, '⏳ מכין PDF…', async () => {
      try {
        const blob = await makePdfBlob();
        if (!blob) { toast('בחלון ההדפסה בחר/י ״שמירה כ־PDF״'); window.print(); return; }
        downloadBlob(blob, pdfFileName());
        toast('קובץ ה־PDF הורד בהצלחה');
      } catch (e) {
        console.error(e);
        toast('יצירת ה־PDF נכשלה – פותח חלון הדפסה לשמירה כ־PDF');
        window.print();
      }
    });
  }

  async function shareFile(title) {
    try {
      const blob = await makePdfBlob();
      if (!blob) return { shared: false, blob: null };
      const file = new File([blob], pdfFileName(), { type: 'application/pdf' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title, text: summaryText() });
        return { shared: true, blob };
      }
      return { shared: false, blob };
    } catch (e) {
      if (e && e.name === 'AbortError') return { shared: true, blob: null };
      console.error(e);
      return { shared: false, blob: null };
    }
  }

  function shareEmailDialog() {
    openModal(`
      <h3>✉️ שליחת הדוח במייל</h3>
      <div class="field"><label for="shareEmail">כתובת מייל</label>
        <input id="shareEmail" class="text-input" type="email" dir="ltr" placeholder="name@example.com" autocomplete="email"></div>
      <p class="note">בטלפון נייד הדוח יצורף אוטומטית כקובץ PDF. במחשב – הקובץ יורד ותוכנת המייל תיפתח עם סיכום הדוח; נותר רק לצרף את הקובץ שהורד.</p>
      <div class="actions"><button class="btn btn-ghost" data-action="close-modal">ביטול</button>
        <button class="btn btn-primary" data-action="send-email">שליחה</button></div>`);
  }

  function shareWhatsAppDialog() {
    openModal(`
      <h3>💬 שליחת הדוח בוואטסאפ</h3>
      <div class="field"><label for="sharePhone">מספר טלפון (לא חובה)</label>
        <input id="sharePhone" class="text-input" type="tel" dir="ltr" placeholder="050-1234567" autocomplete="tel"></div>
      <p class="note">בטלפון נייד אפשר לשתף את קובץ ה־PDF ישירות לוואטסאפ. במחשב – הקובץ יורד, וואטסאפ ייפתח עם סיכום הדוח; נותר לצרף את הקובץ (📎).</p>
      <div class="actions"><button class="btn btn-ghost" data-action="close-modal">ביטול</button>
        <button class="btn btn-whatsapp" data-action="send-whatsapp">פתיחת וואטסאפ</button></div>`);
  }

  async function sendEmail(btn) {
    const email = ($('#shareEmail').value || '').trim();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { toast('כתובת המייל אינה תקינה'); return; }
    await withBusy(btn, '⏳ מכין…', async () => {
      const res = await shareFile('דוח התאמה תעסוקתית');
      closeModal();
      if (res.shared) return;
      if (res.blob) downloadBlob(res.blob, pdfFileName());
      const subject = encodeURIComponent('דוח ההתאמה התעסוקתית שלי – המצפן של אבא');
      const body = encodeURIComponent(`${summaryText()}\n\n(קובץ ה־PDF המלא הורד למחשב – יש לצרף אותו להודעה)`);
      window.location.href = `mailto:${encodeURIComponent(email)}?subject=${subject}&body=${body}`;
    });
  }

  async function sendWhatsApp(btn) {
    let phone = ($('#sharePhone').value || '').replace(/\D/g, '');
    if (phone.startsWith('0')) phone = `972${phone.slice(1)}`;
    if (phone && (phone.length < 11 || phone.length > 13)) { toast('מספר הטלפון אינו תקין'); return; }
    await withBusy(btn, '⏳ מכין…', async () => {
      const res = await shareFile('דוח התאמה תעסוקתית');
      closeModal();
      if (res.shared) return;
      if (res.blob) downloadBlob(res.blob, pdfFileName());
      const text = encodeURIComponent(`${summaryText()}\n\n📎 מצורף קובץ PDF עם הדוח המלא`);
      window.open(`https://wa.me/${phone}?text=${text}`, '_blank', 'noopener');
    });
  }

  /* ---------- events ---------- */
  document.addEventListener('click', (ev) => {
    const choice = ev.target.closest('button[data-q]');
    if (choice) { answer(choice); return; }
    const el = ev.target.closest('[data-action]');
    if (!el) {
      if (ev.target.id === 'modal') closeModal();
      return;
    }
    const action = el.dataset.action;
    if (el.tagName === 'A') ev.preventDefault();
    switch (action) {
      case 'home': go('welcome'); break;
      case 'start':
        if (state.status === 'completed' && !confirm('להתחיל מילוי חדש? הדוח הקודם יימחק.')) return;
        state = freshState(); state.status = 'in-progress'; state.startedAt = new Date().toISOString(); save(true); go('quiz'); break;
      case 'resume': go('quiz'); break;
      case 'restart':
        if (!confirm('למחוק את כל התשובות ולהתחיל מחדש?')) return;
        state = freshState(); save(true); go('welcome'); break;
      case 'next': nextPage(); break;
      case 'prev': if (state.page > 0) { state.page--; save(true); go('quiz'); } break;
      case 'save-exit': save(true); go('welcome'); toast('ההתקדמות נשמרה – אפשר לחזור בכל עת ולהמשיך מאותה נקודה', 3500); break;
      case 'view-report': go('report'); break;
      case 'edit': state.status = 'in-progress'; state.page = 0; save(true); go('quiz'); toast('אפשר לעדכן תשובות ולסיים שוב כדי לקבל דוח מעודכן', 3500); break;
      case 'pdf': downloadPdf(el); break;
      case 'print': window.print(); break;
      case 'share-email': shareEmailDialog(); break;
      case 'share-whatsapp': shareWhatsAppDialog(); break;
      case 'send-email': sendEmail(el); break;
      case 'send-whatsapp': sendWhatsApp(el); break;
      case 'close-modal': closeModal(); break;
      case 'whats-new': whatsNew(); break;
      case 'catalog': go('catalog'); break;
      case 'goto-feedback': gotoFeedback(); break;
      case 'cat-filter': catalog.cat = el.dataset.cat; renderCatalogList(); break;
      case 'cat-short': catalog.short = !catalog.short; renderCatalogList(); break;
      case 'catalog-check': { const p = D.PROFESSIONS.find((x) => x.id === el.dataset.id); go('report'); if (p) analyseProfession(p); break; }
      case 'check-pick': { const p = D.PROFESSIONS.find((x) => x.id === el.dataset.id); if (p) analyseProfession(p); break; }
      case 'check-none': notInDb(pendingQuery); break;
      case 'remove-check': state.checked = (state.checked || []).filter((id) => id !== el.dataset.id); save(true); renderReport(); { const cp = $('#checkPanel'); if (cp) cp.scrollIntoView({ block: 'center' }); } break;
      default: break;
    }
  });

  document.addEventListener('input', (ev) => {
    const t = ev.target;
    if (t.id === 'catSearch') { catalog.q = t.value; renderCatalogList(); return; }
    if (t.matches('input[data-q]')) {
      state.answers[t.dataset.q] = t.value;
      const card = t.closest('.q');
      card.classList.toggle('answered', !!t.value.trim());
      card.classList.remove('missing');
      save();
      refreshProgress();
    }
  });

  document.addEventListener('change', (ev) => {
    if (ev.target.id === 'catSort') { catalog.sort = ev.target.value; catalog.sortChosen = true; renderCatalogList(); }
  });

  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && !$('#modal').hidden) closeModal();
  });

  window.addEventListener('pagehide', () => {
    if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* ignore */ } }
  });

  document.addEventListener('submit', (ev) => {
    const form = ev.target.closest('form[data-form]');
    if (!form) return;
    ev.preventDefault();
    if (form.dataset.form === 'check') {
      const v = $('#checkInput').value.trim();
      if (!v) { toast('הקלד/י שם של מקצוע'); return; }
      checkProfession(v);
    } else if (form.dataset.form === 'feedback') sendFeedback(form);
  });

  function whatsNew() {
    const V = window.CAREER_VERSION;
    if (!V) return;
    openModal(`<h3>מה חדש? · גרסה ${esc(V.current)}</h3>
      <div class="release-notes">${V.notes.map((n) => `<div class="release"><h4>גרסה ${esc(n.v)} <span class="note">${esc(n.date || '')}</span></h4>
        <ul>${n.items.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>`).join('')}</div>
      <div class="actions"><button class="btn btn-primary" data-action="close-modal">סגירה</button></div>`);
  }

  load();
  const verEl = document.getElementById('appVersion');
  if (verEl) verEl.textContent = APP_VERSION;
  go('welcome');
})();
