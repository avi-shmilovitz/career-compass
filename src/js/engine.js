/* Career matching engine – pure functions, usable in browser and Node. */
(function (root) {
  'use strict';

  const RIASEC = ['R', 'I', 'A', 'S', 'E', 'C'];
  const BIG5 = ['O', 'C', 'E', 'A', 'S'];
  const ABIL_KEYS = ['math', 'verbal', 'english', 'tech', 'spatial', 'people', 'creative', 'detail', 'physical', 'leadership'];
  const VALUE_KEYS = ['salary', 'stability', 'helping', 'impact', 'learning', 'creativity', 'autonomy', 'prestige', 'balance', 'team', 'variety', 'remote', 'leadership'];

  const WEIGHTS = { riasec: 0.30, abilities: 0.17, values: 0.17, personality: 0.10, areas: 0.12, market: 0.14 };

  const TYPE_INFO = {
    R: { name: 'מעשי/ת (Realistic)', short: 'מעשי', desc: 'אוהב/ת לעבוד עם הידיים, כלים, מכונות וטבע; מעדיף/ה תוצאות מוחשיות על פני דיבורים.' },
    I: { name: 'חוקר/ת (Investigative)', short: 'חוקר', desc: 'סקרן/ית, אנליטי/ת ואוהב/ת לפתור בעיות מורכבות ולהבין לעומק איך דברים עובדים.' },
    A: { name: 'אומנותי/ת (Artistic)', short: 'אומנותי', desc: 'יצירתי/ת, מקורי/ת ואוהב/ת ביטוי עצמי, עיצוב וחופש מכללים נוקשים.' },
    S: { name: 'חברתי/ת (Social)', short: 'חברתי', desc: 'אכפתי/ת ואוהב/ת לעזור, ללמד, לטפל ולעבוד עם אנשים.' },
    E: { name: 'יזמי/ת (Enterprising)', short: 'יזמי', desc: 'שאפתני/ת, משכנע/ת ואוהב/ת להוביל, לנהל ולהשפיע.' },
    C: { name: 'מאורגן/ת (Conventional)', short: 'מאורגן', desc: 'מסודר/ת, מדויק/ת ואוהב/ת מבנה ברור, נתונים ונהלים.' },
  };

  const BIG5_INFO = {
    O: { name: 'פתיחות לחוויות', high: 'סקרנות, דמיון ופתיחות לרעיונות חדשים', low: 'העדפה למוכר, למעשי ולמוכח' },
    C: { name: 'מצפוניות', high: 'אחריות, סדר והתמדה גבוהים', low: 'ספונטניות וגמישות, פחות מבנה' },
    E: { name: 'מוחצנות', high: 'אנרגיה חברתית ונוחות בקהל', low: 'העדפה לעבודה שקטה, ממוקדת ועצמאית' },
    A: { name: 'נעימות', high: 'אמפתיה, שיתוף פעולה ורצון לעזור', low: 'אסרטיביות, ישירות וחשיבה ביקורתית' },
    S: { name: 'יציבות רגשית', high: 'רוגע וחוסן במצבי לחץ', low: 'רגישות גבוהה ללחץ – עדיפה סביבה רגועה' },
  };

  const ABIL_NAMES = {
    math: 'מתמטיקה', verbal: 'יכולת ורבלית', english: 'אנגלית', tech: 'טכנולוגיה', spatial: 'חשיבה מרחבית',
    people: 'כישורים בין־אישיים', creative: 'יצירתיות', detail: 'דיוק וסבלנות', physical: 'מיומנות גופנית', leadership: 'מנהיגות',
  };

  const VALUE_NAMES = {
    salary: 'שכר גבוה', stability: 'יציבות תעסוקתית', helping: 'עזרה לאנשים', impact: 'השפעה חברתית', learning: 'אתגר ולמידה',
    creativity: 'יצירתיות', autonomy: 'עצמאות', prestige: 'יוקרה', balance: 'איזון עבודה–חיים', team: 'עבודת צוות',
    variety: 'גיוון', remote: 'גמישות ועבודה מהבית', leadership: 'התקדמות לניהול',
  };

  const AREA_NAMES = {
    tech: 'הייטק ותוכנה', engineering: 'הנדסה', health: 'רפואה ובריאות', psychology: 'פסיכולוגיה וטיפול', science: 'מדע ומחקר',
    education: 'חינוך', social: 'עבודה עם אנשים', business: 'עסקים', finance: 'כלכלה ופיננסים', law: 'משפטים', design: 'עיצוב',
    media: 'תקשורת ותוכן', trades: 'מקצועות מעשיים', construction: 'בנייה', nature: 'סביבה וטבע', security: 'ביטחון והצלה',
    sports: 'ספורט', food: 'קולינריה', transport: 'תעופה ותחבורה',
  };

  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const mean = (arr) => (arr.length ? arr.reduce((s, x) => s + x, 0) / arr.length : 0);
  const sd = (arr) => { const m = mean(arr); return Math.sqrt(mean(arr.map((x) => (x - m) ** 2))); };

  function computeProfile(answers, QB) {
    const questions = QB.QUESTIONS;
    const buckets = { riasec: {}, big5: {}, abilities: {}, values: {} };
    const rawLikert = [];
    const big5Items = {};

    questions.forEach((q) => {
      if (q.type !== 'likert') return;
      const a = answers[q.id];
      if (a == null) return;
      rawLikert.push(a);
      const v = q.reverse ? 6 - a : a;
      (buckets[q.dim][q.key] = buckets[q.dim][q.key] || []).push(v);
      if (q.dim === 'big5') (big5Items[q.key] = big5Items[q.key] || []).push({ v, reverse: !!q.reverse });
    });

    const scen = Object.fromEntries(RIASEC.map((k) => [k, 0]));
    let scenCount = 0;
    questions.filter((q) => q.type === 'scenario').forEach((q) => {
      // Up to q.max answers per question (older saves store a single string); the question's weight is split evenly.
      const raw = answers[q.id];
      const picked = (Array.isArray(raw) ? raw : raw != null ? [raw] : [])
        .map((v) => q.options.find((o) => o.v === v)).filter(Boolean);
      if (!picked.length) return;
      scenCount++;
      picked.forEach((o) => Object.entries(o.map).forEach(([k, w]) => { scen[k] += w / picked.length; }));
    });

    const riasec = {};
    RIASEC.forEach((k) => {
      const item = buckets.riasec[k] ? (mean(buckets.riasec[k]) - 1) / 4 : 0.5;
      const sc = scenCount ? clamp(scen[k] / Math.max(2, scenCount * 0.5)) : item;
      riasec[k] = clamp(0.75 * item + 0.25 * sc);
    });

    const big5 = {};
    BIG5.forEach((k) => { big5[k] = buckets.big5[k] ? mean(buckets.big5[k]) : 3; });
    const abilities = {};
    ABIL_KEYS.forEach((k) => { abilities[k] = buckets.abilities[k] ? mean(buckets.abilities[k]) : 3; });
    // Objective anchors: blend self-rating with bagrut level when available.
    const mu = Number(answers.mathUnits || 0);
    if (mu) abilities.math = 0.65 * abilities.math + 0.35 * ({ 3: 2.5, 4: 3.6, 5: 4.7 }[mu]);
    const eu = Number(answers.englishUnits || 0);
    if (eu) abilities.english = 0.65 * abilities.english + 0.35 * ({ 3: 2.5, 4: 3.5, 5: 4.5 }[eu]);

    const values = {};
    VALUE_KEYS.forEach((k) => { values[k] = buckets.values[k] ? mean(buckets.values[k]) : 3; });

    const ranked = RIASEC.slice().sort((a, b) => riasec[b] - riasec[a]);
    const hollandCode = ranked.slice(0, 3).join('');

    const reliability = assessReliability(rawLikert, big5Items, riasec, values);

    return {
      riasec, big5, abilities, values, hollandCode, ranked, reliability,
      prefs: {
        areas: Array.isArray(answers.areas) ? answers.areas : [],
        maxStudy: Number(answers.maxStudy || 99),
        studyType: answers.studyType || 'either',
        psychometric: answers.psychometric || 'notyet',
        environment: answers.environment || 'any',
        shifts: answers.shifts || 'some',
        earnSpeed: answers.earnSpeed || 'balanced',
        region: answers.region || 'any',
        budget: answers.budget || 'hard',
        mathUnits: mu,
        education: answers.education || 'bagrut',
        status: answers.status || '',
      },
      name: (answers.name || '').trim(),
    };
  }

  function assessReliability(raw, big5Items, riasec, values) {
    const notes = [];
    let score = 100;
    if (raw.length >= 20) {
      const s = sd(raw);
      if (s < 0.55) { score -= 35; notes.push('רוב התשובות זהות – ייתכן שהשאלון מולא במהירות. מומלץ לעבור עליו שוב בריכוז.'); }
      let run = 1; let maxRun = 1;
      for (let i = 1; i < raw.length; i++) { run = raw[i] === raw[i - 1] ? run + 1 : 1; maxRun = Math.max(maxRun, run); }
      if (maxRun >= 12 && s >= 0.55) { score -= 10; notes.push('זוהה רצף ארוך של תשובות זהות.'); }
    }
    let inconsistent = 0;
    Object.values(big5Items).forEach((items) => {
      const rev = items.filter((i) => i.reverse);
      const fwd = items.filter((i) => !i.reverse);
      if (!rev.length || fwd.length < 2) return;
      if (Math.abs(mean(rev.map((i) => i.v)) - mean(fwd.map((i) => i.v))) >= 2.5) inconsistent++;
    });
    if (inconsistent) { score -= inconsistent * 8; notes.push(`נמצאו ${inconsistent} סתירות בין שאלות הפוכות באישיות – חלק מהמסקנות פחות חדות.`); }
    const rv = Object.values(riasec);
    if (Math.max(...rv) - Math.min(...rv) < 0.15) { score -= 12; notes.push('פרופיל תחומי העניין שטוח יחסית (מעט הבדלים בין התחומים) – ההמלצות פחות חד־משמעיות, וכדאי לבדוק כמה כיוונים.'); }
    const vv = Object.values(values);
    if (mean(vv) > 4.6) { score -= 8; notes.push('כמעט כל הערכים סומנו כ״חשוב מאוד״ – כדאי לחשוב מה באמת הכי חשוב לך.'); }
    score = clamp(score, 20, 100);
    const level = score >= 80 ? 'גבוהה' : score >= 60 ? 'בינונית' : 'נמוכה';
    return { score: Math.round(score), level, notes };
  }

  // Salary midpoint (mid-career) mapped to 1-5 "salary offered".
  function salaryValue(p) {
    const mid = (p.salary[1][0] + p.salary[1][1]) / 2;
    return 1 + 4 * clamp((mid - 10000) / 28000);
  }

  function offered(p, k) {
    if (k === 'salary') return salaryValue(p);
    if (p.val && p.val[k] != null) return p.val[k];
    if (k === 'remote' && p.env !== 'office') return 1;
    return 3;
  }

  function riasecFit(u, p) {
    const uv = RIASEC.map((k) => u[k]);
    const jv = p.riasec.map((x) => x / 5);
    const um = mean(uv); const jm = mean(jv);
    const uc = uv.map((x) => x - um); const jc = jv.map((x) => x - jm);
    const dot = uc.reduce((s, x, i) => s + x * jc[i], 0);
    const nu = Math.hypot(...uc); const nj = Math.hypot(...jc);
    const shape = nu < 1e-6 || nj < 1e-6 ? 0.5 : (dot / (nu * nj) + 1) / 2;
    const level = jv.reduce((s, x, i) => s + x * uv[i], 0) / jv.reduce((s, x) => s + x, 0);
    return clamp(0.6 * shape + 0.4 * level);
  }

  function abilityFit(abil, p) {
    let w = 0; let def = 0;
    const gaps = [];
    ABIL_KEYS.forEach((k) => {
      const req = (p.abil && p.abil[k]) || 1;
      if (req <= 1) return;
      const wk = req / 5;
      const d = Math.max(0, req - abil[k]) / 4;
      w += wk; def += wk * d;
      if (req - abil[k] >= 1.5) gaps.push(k);
    });
    return { fit: w ? clamp(1 - (def / w) * 1.6) : 0.7, gaps };
  }

  function valuesFit(vals, p) {
    let w = 0; let s = 0;
    VALUE_KEYS.forEach((k) => {
      const v = vals[k]; const o = offered(p, k);
      const wk = v * v;
      w += wk;
      s += wk * (1 - Math.max(0, v - o) / 4);
    });
    return w ? clamp((s / w - 0.5) / 0.5) : 0.5;
  }

  function personalityFit(b5, p) {
    let w = 0; let d = 0;
    BIG5.forEach((k, i) => {
      const ideal = p.big5[i];
      const wk = Math.abs(ideal - 3) + 0.5;
      w += wk;
      d += wk * Math.max(0, Math.abs(b5[k] - ideal) - 0.5);
    });
    return clamp(1 - d / (w * 3));
  }

  function areaFit(areas, p) {
    if (!areas.length) return 0.6;
    const hits = p.tags.filter((t) => areas.includes(t)).length;
    if (!hits) return 0.25;
    return hits >= 2 ? 1 : 0.9;
  }

  function marketScore(p) {
    return clamp((p.demand / 5) * 0.75 + (1 - (p.ai - 1) / 4) * 0.25);
  }

  const PSYCH_RANK = { high: 3, mid: 2, low: 1, notyet: 2, avoid: 0 };
  const PSYCH_REQ = { none: 0, low: 1, mid: 2, high: 3 };

  function feasibility(prof, p) {
    let f = 1;
    const notes = [];
    const st = p.study;
    if (st.years > prof.maxStudy) {
      const diff = st.years - prof.maxStudy;
      f *= Math.max(0.6, 1 - 0.1 * diff);
      notes.push(`הדרך למקצוע אורכת כ־${fmtYears(st.years)} – יותר ממה שציינת שאת/ה מוכן/ה להשקיע.`);
    }
    if (prof.studyType === 'practical' && st.type === 'academic') { f *= 0.82; notes.push('המקצוע דורש תואר אקדמי, בעוד שהעדפת מסלול מעשי.'); }
    if (prof.studyType === 'academic' && st.type === 'practical') f *= 0.93;
    if (st.math && prof.mathUnits && prof.mathUnits < st.math) {
      f *= prof.mathUnits + 1 < st.math ? 0.85 : 0.93;
      notes.push(`במסלולים המובילים נדרשות לרוב ${st.math} יח״ל מתמטיקה – אפשר להשלים דרך מכינה קדם־אקדמית או שיפור בגרות.`);
    }
    const req = PSYCH_REQ[st.psych] || 0;
    if (st.type !== 'practical' && req) {
      if (prof.psychometric === 'avoid') { f *= req >= 3 ? 0.82 : 0.9; notes.push('רוב המסלולים דורשים פסיכומטרי (קיימות חלופות: מכינה, האוניברסיטה הפתוחה, מכללות).'); }
      else if (PSYCH_RANK[prof.psychometric] < req && ['low', 'mid'].includes(prof.psychometric)) {
        f *= req - PSYCH_RANK[prof.psychometric] >= 2 ? 0.86 : 0.94;
        notes.push('ציון הפסיכומטרי שלך נמוך מהנדרש לרוב במוסדות המובילים – כדאי לשקול שיפור ציון, מכללה או מסלול השלמה.');
      }
    }
    if (p.shifts && prof.shifts === 'no') { f *= 0.86; notes.push('המקצוע כולל לרוב משמרות, לילות או כוננויות.'); }
    if (prof.environment !== 'any') {
      const env = p.env === 'mixed' ? prof.environment : p.env;
      if (env !== prof.environment) f *= 0.92;
    }
    if (prof.earnSpeed === 'fast' && st.years >= 4) f *= 0.92;
    if (st.expensive && prof.budget === 'no') { f *= 0.7; notes.push('ההכשרה יקרה מאוד (מאות אלפי ₪).'); }
    else if (st.expensive && prof.budget === 'hard') { f *= 0.88; notes.push('ההכשרה יקרה – כדאי לבדוק מימון והלוואות ייעודיות.'); }
    return { factor: f, notes };
  }

  function fmtYears(y) {
    if (y < 1) return 'פחות משנה';
    if (y === 1) return 'שנה';
    if (y === 2) return 'שנתיים';
    return `${y} שנים`;
  }

  function scoreProfession(profile, p) {
    const parts = {
      riasec: riasecFit(profile.riasec, p),
      abilities: abilityFit(profile.abilities, p).fit,
      values: valuesFit(profile.values, p),
      personality: personalityFit(profile.big5, p),
      areas: areaFit(profile.prefs.areas, p),
      market: marketScore(p),
    };
    // Users who prioritise salary/stability get more weight on market demand.
    const w = { ...WEIGHTS };
    const pragmatic = (profile.values.stability + profile.values.salary) / 10;
    w.market *= 0.7 + 0.6 * pragmatic;
    const wsum = Object.values(w).reduce((s, x) => s + x, 0);
    const raw = Object.keys(parts).reduce((s, k) => s + parts[k] * w[k], 0) / wsum;
    const feas = feasibility(profile.prefs, p);
    const final = raw * feas.factor;
    const pct = Math.round(clamp((final - 0.35) / 0.6) * 100);
    return { id: p.id, prof: p, raw, final, pct: Math.max(5, Math.min(97, pct)), parts, feas, ...explain(profile, p, parts, feas) };
  }

  function explain(profile, p, parts, feas) {
    const reasons = []; const cautions = [];
    const u = profile.riasec;
    const strongTypes = RIASEC.map((k, i) => ({ k, j: p.riasec[i], u: u[k] }))
      .filter((x) => x.j >= 4 && x.u >= 0.6).sort((a, b) => b.u - a.u).slice(0, 2);
    if (strongTypes.length) {
      reasons.push(`תחומי העניין שלך – ${strongTypes.map((x) => TYPE_INFO[x.k].short).join(' ו')} – הם בדיוק ליבת המקצוע.`);
    } else if (parts.riasec >= 0.6) {
      reasons.push('פרופיל תחומי העניין שלך דומה לפרופיל האופייני לאנשים שמצליחים ומרוצים במקצוע.');
    }

    const strongAb = ABIL_KEYS.filter((k) => (p.abil && p.abil[k] >= 4) && profile.abilities[k] >= 3.8)
      .sort((a, b) => profile.abilities[b] - profile.abilities[a]).slice(0, 3);
    if (strongAb.length) reasons.push(`היכולות החזקות שלך (${strongAb.map((k) => ABIL_NAMES[k]).join(', ')}) הן בדיוק מה שהמקצוע דורש.`);

    const matchedVals = VALUE_KEYS.filter((k) => profile.values[k] >= 4 && offered(p, k) >= 4)
      .sort((a, b) => profile.values[b] - profile.values[a]).slice(0, 3);
    if (matchedVals.length) reasons.push(`חשובים לך ${matchedVals.map((k) => VALUE_NAMES[k]).join(', ')} – והמקצוע מציע אותם.`);

    const traitMatch = BIG5.map((k, i) => ({ k, ideal: p.big5[i], u: profile.big5[k] }))
      .filter((x) => Math.abs(x.ideal - 3) >= 1 && Math.abs(x.u - x.ideal) <= 0.75);
    if (traitMatch.length) {
      const t = traitMatch[0];
      reasons.push(`האישיות שלך מתאימה: ${t.ideal > 3 ? BIG5_INFO[t.k].high : BIG5_INFO[t.k].low}.`);
    }
    const areaHits = p.tags.filter((t) => profile.prefs.areas.includes(t));
    if (areaHits.length) reasons.push(`בחרת בתחום ${areaHits.map((t) => AREA_NAMES[t]).join(' / ')}.`);
    if (p.demand >= 5) reasons.push('ביקוש גבוה מאוד בשוק הישראלי – סיכויי השמה גבוהים.');
    else if (p.demand >= 4) reasons.push('ביקוש טוב בשוק העבודה בישראל.');

    const gaps = abilityFit(profile.abilities, p).gaps;
    if (gaps.length) cautions.push(`כדאי לחזק: ${gaps.map((k) => ABIL_NAMES[k]).join(', ')}.`);
    VALUE_KEYS.filter((k) => profile.values[k] >= 4.5 && offered(p, k) <= 2).slice(0, 2)
      .forEach((k) => cautions.push(`${VALUE_NAMES[k]} חשוב/ה לך, אך פחות בולט/ת במקצוע הזה.`));
    BIG5.forEach((k, i) => {
      const ideal = p.big5[i];
      if (Math.abs(ideal - 3) >= 1.5 && Math.abs(profile.big5[k] - ideal) >= 2) {
        cautions.push(`המקצוע דורש לרוב ${ideal > 3 ? BIG5_INFO[k].high : BIG5_INFO[k].low} – שווה לבדוק איך זה מרגיש לך בפועל.`);
      }
    });
    if (p.ai >= 4) cautions.push('חשיפה גבוהה לאוטומציה ו־AI – כדאי לבחור התמחות שמשלבת שיקול דעת, יצירתיות או עבודה מול אנשים.');
    feas.notes.forEach((n) => cautions.push(n));
    return { reasons: reasons.slice(0, 5), cautions: cautions.slice(0, 4) };
  }

  // Greedy diversity-aware selection: each extra pick from the same category costs a small penalty,
  // so a clearly stronger match still wins over a weak "diverse" one.
  function recommend(profile, professions, opts = {}) {
    const n = opts.top || 6;
    const penalty = opts.diversityPenalty ?? 0.035;
    const all = professions.map((p) => scoreProfession(profile, p)).sort((a, b) => b.final - a.final);
    const pool = all.slice(); const top = []; const catCount = {};
    while (top.length < n && pool.length) {
      let best = 0; let bestScore = -Infinity;
      pool.forEach((r, i) => {
        const s = r.final - penalty * (catCount[r.prof.cat] || 0);
        if (s > bestScore) { bestScore = s; best = i; }
      });
      const [r] = pool.splice(best, 1);
      catCount[r.prof.cat] = (catCount[r.prof.cat] || 0) + 1;
      top.push(r);
    }
    top.sort((a, b) => b.final - a.final);
    const topIds = new Set(top.map((r) => r.id));
    const more = all.filter((r) => !topIds.has(r.id)).slice(0, 6);
    return { top, more, all };
  }

  root.CareerEngine = {
    RIASEC, BIG5, TYPE_INFO, BIG5_INFO, ABIL_NAMES, VALUE_NAMES, AREA_NAMES, WEIGHTS,
    computeProfile, scoreProfession, recommend, salaryValue, fmtYears,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.CareerEngine;
})(typeof window !== 'undefined' ? window : globalThis);
