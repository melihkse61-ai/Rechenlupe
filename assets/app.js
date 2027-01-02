/* Rechenlupe Rechner. Alles läuft im Browser, es werden keine Daten verschickt. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const eur = v => new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(Math.round(v));
  const pct = v => new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 }).format(v) + ' %';
  const PROZENT = /^(._(zins|rend|rend2|inf|kosten|kosten2|steuer|tilg|dyn|st|nk|inst|wert|mst|abz))$/;
  function num(id) {
    let s = $(id).value.trim().replace(/[\s€%]/g, '');
    if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
    else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
    const v = parseFloat(s);
    if (!isFinite(v)) return 0;
    // Unsinnige Eingaben begrenzen, damit kein NaN oder Unendlich erscheint
    const max = PROZENT.test(id) ? 100 : /^(r_(alter|start|dauer|ab)|a_(alter|start)|f_rente|n_alter|._jahre)$/.test(id) ? 120 : 1e10;
    return Math.min(v, max);
  }
  const kv = rows => rows.map(([k, v]) => '<dt>' + k + '</dt><dd class="num">' + v + '</dd>').join('');
  const tiles = arr => '<div class="tiles">' + arr.map(([l, v, a]) => '<div class="tile' + (a ? ' on' : '') + '"><span>' + l + '</span><b class="num">' + v + '</b></div>').join('') + '</div>';
  // Balkenvergleich: gleiche Grundlinie, damit man Längen direkt vergleichen kann. Zeile: [Text, Wert, Farbe, Anzeige, fehlender Teil bis]
  const bild = rows => {
    const mx = Math.max(1, ...rows.map(q => Math.max(q[1], q[4] || 0))), w = v => (Math.max(0, v) / mx * 100).toFixed(2);
    return '<div class="bld">' + rows.map(([l, v, c, t, bis]) => '<div class="bld-r"><span>' + l + '</span><b class="num">' + (t || eur(v)) + '</b><div class="bld-t"><i class="b-' + c + '" style="width:' + w(v) + '%"></i>'
      + (bis > v ? '<i class="b-x" style="width:' + w(bis - v) + '%">' + (bis - v > mx * 0.24 ? '<em>' + eur(bis - v) + ' fehlen</em>' : '') + '</i>' : '') + '</div></div>').join('') + '</div>';
  };
  // Ein Ganzes und seine Teile: [Text, Wert, Farbe]
  const stapel = (teile, summe) => {
    const t = teile.filter(q => q[1] > 0), g = Math.max(1, t.reduce((a, q) => a + q[1], 0));
    return '<div class="stp"><div class="stp-b">' + t.map(q => '<i class="b-' + q[2] + '" style="width:' + (q[1] / g * 100).toFixed(2) + '%"></i>').join('') + '</div><ul>' + teile.map(q => '<li><i class="b-' + q[2] + '"></i><span>' + q[0] + '</span><b class="num">' + eur(q[1]) + '</b></li>').join('') + (summe ? '<li class="sum"><span>' + summe[0] + '</span><b class="num">' + eur(summe[1]) + '</b></li>' : '') + '</ul></div>';
  };
  function bar(label, value) { $('mb_l').textContent = label; $('mb_v').textContent = value; }

  /* Eingaben im Browser merken */
  const SHARE = { ids: [], seg: null };
  function remember(key, ids, seg) {
    SHARE.ids = ids; SHARE.seg = seg;
    try {
      const o = JSON.parse(localStorage.getItem(key) || 'null');
      if (o) { ids.forEach(i => { if (typeof o[i] === 'string') $(i).value = o[i]; }); if (seg && o.seg) Object.assign(seg, o.seg); }
    } catch (e) { /* Speicher nicht verfügbar */ }
    if (window.__rl) {
      try {
        const q = new URLSearchParams(window.__rl);
        ids.forEach(i => { if (q.has(i)) $(i).value = q.get(i); });
        if (seg) Object.keys(seg).forEach(k => { if (q.has('s_' + k)) seg[k] = q.get('s_' + k); });
      } catch (e) { /* ungültiger Link */ }
    }
    return () => { try { const o = { seg }; ids.forEach(i => o[i] = $(i).value); localStorage.setItem(key, JSON.stringify(o)); } catch (e) { /* egal */ } };
  }
  function bindSeg(seg, onChange) {
    const sync = () => document.querySelectorAll('.seg').forEach(g => g.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.val === seg[g.dataset.k]))));
    document.querySelectorAll('.seg').forEach(g => g.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      const k = g.dataset.k; if (seg[k] === b.dataset.val) return;
      seg[k] = b.dataset.val; sync(); onChange(k, b.dataset.val);
    }));
    sync();
  }

  /* ---------- Sondertilgung oder anlegen ---------- */
  function sim(p, r) {
    const N = Math.max(1, Math.round(p.jahre * 12)), g = Math.pow(1 + r / 100, 1 / 12) - 1, mz = p.zins / 100 / 12, t = p.st / 100, etf = p.art === 'etf';
    const mk = () => ({ D: p.schuld, V: 0, C: 0, y: 0, zinsen: 0 });
    const A = mk(), B = mk();
    for (let m = 0; m < N; m++) {
      const extra = (m % 12 === 0 && (p.modus === 'jahr' || m === 0)) ? p.sonder : 0;
      for (const [s, tilg] of [[A, true], [B, false]]) {
        let inv = 0;
        if (extra) { if (tilg) { const pay = Math.min(extra, s.D); s.D -= pay; inv += extra - pay; } else inv += extra; }
        const i = s.D * mz; s.zinsen += i;
        const pay = Math.min(p.rate, s.D + i); s.D = s.D + i - pay; inv += p.rate - pay;
        s.V += inv; s.C += inv; const e = s.V * g; s.V += e; s.y += e;
        if (!etf && m % 12 === 11) { s.V -= Math.max(0, s.y - p.fb) * t; s.y = 0; }
      }
    }
    for (const s of [A, B]) {
      if (!etf && s.y > 0) { s.V -= Math.max(0, s.y - p.fb) * t; s.y = 0; }
      if (etf) s.V -= Math.max(0, (s.V - s.C) * 0.7 - p.fb) * t;
      s.net = s.V - s.D;
    }
    return { A, B, diff: A.net - B.net };
  }
  function breakeven(p) {
    if (sim(p, 0).diff <= 0) return 0;
    if (sim(p, 25).diff > 0) return null;
    let lo = 0, hi = 25;
    for (let k = 0; k < 40; k++) { const mid = (lo + hi) / 2; if (sim(p, mid).diff > 0) lo = mid; else hi = mid; }
    return (lo + hi) / 2;
  }
  function initSondertilgung() {
    const seg = { modus: 'jahr', art: 'zins' };
    const ids = ['s_schuld', 's_zins', 's_rate', 's_jahre', 's_sonder', 's_rend', 's_fb', 's_st'];
    const save = remember('rechenlupe-sondertilgung', ids, seg);
    function calc() {
      const p = { schuld: num('s_schuld'), zins: num('s_zins'), rate: num('s_rate'), jahre: Math.min(40, num('s_jahre')), sonder: num('s_sonder'), rend: num('s_rend'), fb: num('s_fb'), st: num('s_st'), modus: seg.modus, art: seg.art };
      const r = sim(p, p.rend), be = breakeven(p), w = [];
      if (p.rate <= p.schuld * p.zins / 100 / 12) w.push('Die Rate deckt nicht einmal die Zinsen. Bitte Rate und Zins prüfen.');
      if (p.modus === 'jahr' && p.sonder > p.schuld * 0.05) w.push('Viele Darlehen erlauben pro Jahr nur Sondertilgungen bis 5 % der ursprünglichen Darlehenssumme. Schau in deinen Vertrag.');
      if (p.art === 'etf') w.push('Beim ETF ist die Rendite nicht garantiert. Die Sondertilgung spart den Kreditzins dagegen sicher.');
      $('s_warn').innerHTML = w.map(x => '<div>' + x + '</div>').join('');
      const win = r.diff >= 0;
      $('s_verdict').textContent = win ? 'Die Sondertilgung liegt vorne um' : 'Das Anlegen liegt vorne um';
      $('s_big').textContent = eur(Math.abs(r.diff));
      $('s_sub').textContent = be === null ? 'Anlegen lohnt sich erst ab über 25 % Rendite nach Kosten, also praktisch nie.'
        : be === 0 ? 'Anlegen lohnt sich hier schon ohne Rendite.'
        : 'Anlegen lohnt sich erst ab einer Rendite von ' + pct(be) + ' pro Jahr nach Kosten.';
      const mx = Math.max(1, r.A.D, r.B.D, r.A.V, r.B.V);
      const row = (l, v, c) => '<div class="row"><span>' + l + '</span><div class="track"><i class="' + c + '" style="width:' + (v / mx * 100).toFixed(1) + '%"></i></div><span class="num">' + eur(v) + '</span></div>';
      $('s_bars').innerHTML = bild([['Sondertilgung: gesparte Zinsen', Math.max(0, r.B.zinsen - r.A.zinsen), win ? 'e' : 'l'], ['Anlegen: Ertrag nach Steuern', Math.max(0, r.B.V - r.B.C), win ? 'l' : 'e']]);
      const total = p.modus === 'jahr' ? p.sonder * Math.ceil(Math.round(p.jahre * 12) / 12) : p.sonder;
      $('s_kv').innerHTML = kv([
        ['Eingesetzter Betrag insgesamt', eur(total)],
        ['Gesparte Kreditzinsen', eur(r.B.zinsen - r.A.zinsen)],
        ['Erträge der Anlage nach Steuern', eur(r.B.V - r.B.C)],
        ['Restschuld am Ende mit Sondertilgung', eur(r.A.D)],
        ['Vermögen minus Schulden mit Sondertilgung', eur(r.A.net)],
        ['Vermögen minus Schulden mit Anlegen', eur(r.B.net)]
      ]);
      bar(win ? 'Sondertilgung vorne' : 'Anlegen vorne', eur(Math.abs(r.diff)));
      save();
    }
    bindSeg(seg, (k, v) => { if (k === 'art') $('s_rend').value = v === 'etf' ? '6' : '2,5'; calc(); });
    $('fs').addEventListener('input', calc);
    $('fs').addEventListener('submit', e => e.preventDefault());
    calc();
  }

  /* ---------- ETF-Sparplan ---------- */
  function initSparplan() {
    const ids = ['p_start', 'p_rate', 'p_jahre', 'p_rend', 'p_dyn', 'p_inf', 'p_fb', 'p_st'];
    const save = remember('rechenlupe-sparplan', ids, null);
    const svg = $('p_svg');
    let series = [];
    let hover = null;
    function draw() {
      const W = svg.clientWidth, H = svg.clientHeight;
      if (!W || !H || series.length < 2) return;
      const L = 58, R = 12, T = 14, Bm = 26, n = series.length - 1;
      const raw = Math.max(1, ...series.map(s => s.V));
      const pow = Math.pow(10, Math.floor(Math.log10(raw))), stepV = [1, 2, 2.5, 5, 10].map(k => k * pow / 4).find(sv => raw / sv <= 4.5) || pow;
      const mx = Math.ceil(raw / stepV) * stepV;
      const x = i => L + (W - L - R) * i / n, y = v => T + (H - T - Bm) * (1 - v / mx);
      const short = v => v >= 1e6 ? (v / 1e6).toLocaleString('de-DE', { maximumFractionDigits: 1 }) + ' Mio.' : Math.round(v / 1000).toLocaleString('de-DE') + ' Tsd.';
      let g = '';
      for (let v = 0; v <= mx + 1; v += stepV) {
        g += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v) + '" y2="' + y(v) + '" stroke="currentColor" stroke-opacity="' + (v ? .1 : .25) + '"/>';
        if (v) g += '<text x="' + (L - 6) + '" y="' + (y(v) + 4) + '" text-anchor="end" font-size="11" fill="currentColor" fill-opacity=".6">' + short(v) + '</text>';
      }
      const st = n <= 10 ? (n <= 5 ? 1 : 2) : n <= 25 ? 5 : 10;
      for (let i = 0; i <= n; i += st) g += '<text x="' + x(i) + '" y="' + (H - 7) + '" text-anchor="' + (i === 0 ? 'start' : 'middle') + '" font-size="11" fill="currentColor" fill-opacity=".6">' + (i === 0 ? 'Start' : i) + '</text>';
      if (n % st) g += '<text x="' + x(n) + '" y="' + (H - 7) + '" text-anchor="end" font-size="11" fill="currentColor" fill-opacity=".6">' + n + '</text>';
      const pts = k => series.map((q, i) => x(i).toFixed(1) + ',' + y(q[k]).toFixed(1));
      const pV = pts('V'), pC = pts('C');
      const areaC = 'M' + x(0) + ',' + y(0) + 'L' + pC.join('L') + 'L' + x(n) + ',' + y(0) + 'Z';
      const areaE = 'M' + pC[0] + 'L' + pV.join('L') + 'L' + pC.slice().reverse().join('L') + 'Z';
      g += '<path d="' + areaC + '" class="c-ein"/><path d="' + areaE + '" class="c-er"/>';
      g += '<path d="M' + pV.join('L') + '" fill="none" class="c-line" stroke-width="2.5" stroke-linejoin="round"/>';
      const last = series[n];
      g += '<circle cx="' + x(n) + '" cy="' + y(last.V) + '" r="4.5" class="c-dot"/>';
      if (hover !== null && series[hover]) {
        const q = series[hover], hx = x(hover);
        const t1 = (hover === 0 ? 'Start' : 'Jahr ' + hover), t2 = eur(q.V), t3 = 'eingezahlt ' + eur(q.C);
        const bw = 150, bx = Math.min(Math.max(hx - bw / 2, L), W - R - bw), by = T;
        g += '<line x1="' + hx + '" x2="' + hx + '" y1="' + T + '" y2="' + y(0) + '" stroke="currentColor" stroke-opacity=".5" stroke-dasharray="3 3"/>'
          + '<circle cx="' + hx + '" cy="' + y(q.V) + '" r="5" class="c-dot"/>'
          + '<rect x="' + bx + '" y="' + by + '" width="' + bw + '" height="58" rx="8" class="c-tip"/>'
          + '<text x="' + (bx + 10) + '" y="' + (by + 18) + '" font-size="11" class="c-tipt" fill-opacity=".7">' + t1 + '</text>'
          + '<text x="' + (bx + 10) + '" y="' + (by + 36) + '" font-size="15" font-weight="800" class="c-tipt">' + t2 + '</text>'
          + '<text x="' + (bx + 10) + '" y="' + (by + 51) + '" font-size="11" class="c-tipt" fill-opacity=".7">' + t3 + '</text>';
      }
      svg.innerHTML = g;
    }
    const pick = ev => {
      const rc = svg.getBoundingClientRect(), n = series.length - 1, L = 58, R = 12;
      const i = Math.round((ev.clientX - rc.left - L) / (rc.width - L - R) * n);
      hover = Math.max(0, Math.min(n, i)); draw();
    };
    svg.addEventListener('pointermove', pick);
    svg.addEventListener('pointerdown', pick);
    svg.addEventListener('pointerleave', () => { hover = null; draw(); });
    const ro = new ResizeObserver(draw); ro.observe(svg);
    function calc() {
      const p = { start: num('p_start'), rate: num('p_rate'), J: Math.max(1, Math.min(60, Math.round(num('p_jahre')))), r: num('p_rend'), dyn: num('p_dyn'), inf: num('p_inf'), fb: num('p_fb'), st: num('p_st') };
      const g = Math.pow(1 + p.r / 100, 1 / 12) - 1;
      let V = p.start, C = p.start, rate = p.rate;
      series = [{ y: 0, C, V }];
      for (let y = 1; y <= p.J; y++) { for (let m = 0; m < 12; m++) { V += rate; C += rate; V *= 1 + g; } series.push({ y, C, V }); rate *= 1 + p.dyn / 100; }
      const tax = Math.max(0, (V - C) * 0.7 - p.fb) * p.st / 100, net = V - tax, real = net / Math.pow(1 + p.inf / 100, p.J);
      $('p_j').textContent = p.J; $('p_big').textContent = eur(V);
      $('p_sub').textContent = 'Nach Steuern bleiben ' + eur(net) + '. Das entspricht heute einer Kaufkraft von ' + eur(real) + '.';
      const sim2 = rr => { const gg = Math.pow(1 + Math.max(0, rr) / 100, 1 / 12) - 1; let v = p.start, q = p.rate; for (let y = 1; y <= p.J; y++) { for (let m = 0; m < 12; m++) { v += q; v *= 1 + gg; } q *= 1 + p.dyn / 100; } return v; };
      $('p_scen').innerHTML = '<h3>Drei Szenarien, vor Steuern</h3>' + tiles([['Schwächer (' + pct(Math.max(0, p.r - 3)) + ')', eur(sim2(p.r - 3))], ['Erwartet (' + pct(p.r) + ')', eur(V), true], ['Stärker (' + pct(p.r + 3) + ')', eur(sim2(p.r + 3))]]);
      $('p_kv').innerHTML = kv([['Eingezahlt', eur(C)], ['Erträge', eur(V - C)], ['Steuern beim Verkauf', eur(tax)], ['Auszahlung nach Steuern', eur(net)], ['Kaufkraft in heutigem Geld', eur(real)]]);
      const MS = [5, 10, 15, 20, 25, 30];
      if (MS.indexOf(p.J) < 0) MS.push(p.J);
      MS.sort((a, b) => a - b);
      const at = yrs => { let v = p.start, c = p.start, q = p.rate; for (let y = 1; y <= yrs; y++) { for (let m = 0; m < 12; m++) { v += q; c += q; v *= 1 + g; } q *= 1 + p.dyn / 100; } return { v, c }; };
      $('p_ms').innerHTML = '<thead><tr><th>Nach</th><th>Eingezahlt</th><th>Depotwert</th></tr></thead><tbody>'
        + MS.map(y => { const r = at(y); return '<tr' + (y === p.J ? ' class="on"' : '') + '><td>' + y + ' Jahren</td><td class="num">' + eur(r.c) + '</td><td class="num"><b>' + eur(r.v) + '</b></td></tr>'; }).join('') + '</tbody>';
      hover = null; draw();
      bar('Depotwert nach ' + p.J + ' J.', eur(V));
      save();
    }
    $('fp').addEventListener('input', calc);
    $('fp').addEventListener('submit', e => e.preventDefault());
    calc();
  }

  /* ---------- Lebensversicherung: kündigen, beitragsfrei oder weiterzahlen ---------- */
  const fvAnnuity = (b, m, n) => m === 0 ? b * n : b * ((Math.pow(1 + m, n) - 1) / m) * (1 + m); // Zahlung zu Monatsbeginn
  function irrMonthly(f) { // sucht die Nullstelle von f zwischen -4 % und +4 % pro Monat
    let lo = -0.04, hi = 0.04;
    const flo = f(lo), fhi = f(hi);
    if (flo * fhi > 0) return null;
    const up = flo < 0;
    for (let k = 0; k < 80; k++) { const mid = (lo + hi) / 2; if ((f(mid) < 0) === up) lo = mid; else hi = mid; }
    return (lo + hi) / 2;
  }
  const yearly = m => m === null ? null : (Math.pow(1 + m, 12) - 1) * 100;
  function initLv() {
    const ids = ['l_rkw', 'l_abl', 'l_bf', 'l_beitrag', 'l_jahre', 'l_alt'];
    const save = remember('rechenlupe-lv', ids, null);
    function calc() {
      const R = num('l_rkw'), A = num('l_abl'), BF = num('l_bf'), b = num('l_beitrag'), n = Math.max(1, Math.round(num('l_jahre') * 12)), ra = num('l_alt');
      const ma = Math.pow(1 + ra / 100, 1 / 12) - 1, grow = Math.pow(1 + ma, n), fvB = fvAnnuity(b, ma, n);
      const opts = [
        { k: 'Weiterzahlen', v: A },
        { k: 'Beitragsfrei stellen', v: BF + fvB },
        { k: 'Kündigen und anlegen', v: R * grow + fvB }
      ];
      const best = opts.reduce((a, c) => c.v > a.v ? c : a), second = opts.filter(o => o !== best).reduce((a, c) => c.v > a.v ? c : a);
      // Restlaufzeitrendite: Was bringt der Vertrag ab heute, wenn man weiterzahlt?
      const rWeiter = yearly(irrMonthly(m => R * Math.pow(1 + m, n) + fvAnnuity(b, m, n) - A));
      const rFrei = R > 0 && BF > 0 ? (Math.pow(BF / R, 12 / n) - 1) * 100 : null;
      const rBeitrag = b > 0 ? yearly(irrMonthly(m => fvAnnuity(b, m, n) - (A - BF))) : null;
      const w = [];
      if (BF > A) w.push('Die beitragsfreie Ablaufleistung ist höher als die bei Weiterzahlung. Bitte die Werte aus der Standmitteilung prüfen.');
      if (BF < R) w.push('Die beitragsfreie Ablaufleistung liegt unter dem heutigen Rückkaufswert. Bitte prüfen.');
      w.push('Bei Kündigung oder Beitragsfreistellung fällt der Todesfallschutz ganz oder teilweise weg. Brauchst du ihn, zum Beispiel für Familie oder Kredit, sichere ihn vorher mit einer günstigen Risikolebensversicherung ab.');
      $('l_warn').innerHTML = w.map(x => '<div>' + x + '</div>').join('');
      $('l_verdict').textContent = 'Am meisten bringt voraussichtlich';
      $('l_big').textContent = best.k;
      $('l_sub').textContent = 'Vorsprung zur zweitbesten Variante: ' + eur(best.v - second.v) + ' bis zum Vertragsende, vor Steuern.';
      const mx = Math.max(1, ...opts.map(o => o.v));
      $('l_bars').innerHTML = tiles(opts.map(o => [o.k, eur(o.v), o === best]));
      const f = v => v === null ? 'nicht berechenbar' : pct(v);
      $('l_kv').innerHTML = kv([
        ['Restlaufzeitrendite bei Weiterzahlung', f(rWeiter)],
        ['Rendite des Guthabens bei Beitragsfreistellung', f(rFrei)],
        ['Rendite der weiteren Beiträge', f(rBeitrag)],
        ['Alternative Anlage (deine Annahme)', pct(ra)],
        ['Noch zu zahlende Beiträge', eur(b * n)]
      ]);
      bar(best.k, '+' + eur(best.v - second.v));
      save();
    }
    $('fl').addEventListener('input', calc);
    $('fl').addEventListener('submit', e => e.preventDefault());
    calc();
  }

  /* ---------- Altersvorsorgedepot ab 2027 ---------- */
  function grundzulage(jahresbeitrag) {
    if (jahresbeitrag < 120) return 0;
    return Math.min(jahresbeitrag, 360) * 0.5 + Math.max(0, Math.min(jahresbeitrag, 1800) - 360) * 0.25;
  }
  function kinderzulage(jahresbeitrag, kinder) { return jahresbeitrag < 120 ? 0 : Math.min(jahresbeitrag, 300) * kinder; }
  function initAvd() {
    const seg = { jung: 'nein', kinder: '0' };
    const ids = ['a_beitrag', 'a_alter', 'a_start', 'a_rend', 'a_kosten', 'a_steuer', 'a_kosten2'];
    const save = remember('rechenlupe-avd-v3', ids, seg);
    function calc() {
      const mon = num('a_beitrag'), y = mon * 12, kinder = parseInt(seg.kinder, 10) || 0;
      const alter = Math.round(num('a_alter')), start = Math.min(70, Math.max(65, Math.round(num('a_start')))), J = Math.max(1, start - alter);
      const r = (num('a_rend') - num('a_kosten')) / 100, g = Math.pow(1 + r, 1 / 12) - 1;
      const gz = grundzulage(y), kz = kinderzulage(y, kinder), bonus = seg.jung === 'ja' && y >= 120 ? 200 : 0;
      let V = 0, V0 = 0, C = 0, Z = 0;
      for (let j = 0; j < J; j++) {
        for (let m = 0; m < 12; m++) { V += mon; V0 += mon; C += mon; V *= 1 + g; V0 *= 1 + g; }
        const z = gz + (j < 18 ? kz : 0) + (j === 0 ? bonus : 0);
        V += z; Z += z;
      }
      const zJahr = gz + kz;
      $('a_verdict').textContent = 'Staatliche Zulage pro Jahr';
      $('a_big').textContent = eur(zJahr);
      $('a_sub').textContent = y < 120 ? 'Unter 10 € im Monat gibt es keine Zulage. Der Mindestbeitrag liegt bei 120 € im Jahr.'
        : 'Auf ' + eur(y) + ' Eigenbeitrag legt der Staat ' + pct(zJahr / y * 100) + ' drauf.' + (bonus ? ' Dazu kommt einmalig der Bonus von 200 € für unter 25-Jährige.' : '');
      const w = [];
      if (y > 1800) w.push('Zulagen gibt es nur auf bis zu 1.800 € Eigenbeitrag im Jahr (150 € im Monat). Alles darüber wird nicht gefördert.');
      $('a_warn').innerHTML = w.map(x => '<div>' + x + '</div>').join('');
      const mx = Math.max(1, V);
      const row = (l, v, c) => '<div class="row"><span>' + l + '</span><div class="track"><i class="' + c + '" style="width:' + (v / mx * 100).toFixed(1) + '%"></i></div><span class="num">' + eur(v) + '</span></div>';
      $('a_bars').innerHTML = V >= C + Z ? stapel([['Deine Beiträge', C, 'd'], ['Zulagen vom Staat', Z, 'g'], ['Erträge (geschätzt)', V - C - Z, 'e']], ['Depot mit ' + start + ' Jahren', V]) : bild([['Eingezahlt mit Zulagen', C + Z, 'l'], ['Depot mit ' + start + ' Jahren', V, 'e']]);
      $('a_kv').innerHTML = kv([
        ['Grundzulage pro Jahr', eur(gz)],
        ['Kinderzulage pro Jahr', eur(kz)],
        ['Eigenbeiträge bis Rentenbeginn', eur(C)],
        ['Zulagen bis Rentenbeginn', eur(Z)],
        ['Depotwert bei Rentenbeginn', eur(V)]
      ]);
      const g2 = Math.pow(1 + (num('a_rend') - num('a_kosten2')) / 100, 1 / 12) - 1;
      let E = 0;
      for (let k = 0; k < J * 12; k++) { E += mon; E *= 1 + g2; }
      const st = Math.min(60, Math.max(0, num('a_steuer'))) / 100;
      const avdN = V * (1 - st), etfN = E - Math.max(0, E - C) * 0.7 * 0.26375, d = avdN - etfN;
      $('a_cmp_sub').textContent = C <= 0 ? '' : (d >= 0 ? 'Nach Steuern liegt das Altersvorsorgedepot um ' + eur(d) + ' vorn. Dafür ist das Geld bis zur Rente gebunden, das normale Depot bleibt jederzeit verfügbar.'
        : 'Nach Steuern liegt das normale Depot um ' + eur(-d) + ' vorn und bleibt dazu jederzeit verfügbar.');
      $('a_cmp').innerHTML = bild([['Altersvorsorgedepot nach Steuern', avdN, d >= 0 ? 'e' : 'l'], ['Normaler ETF-Sparplan nach Steuern', etfN, d < 0 ? 'e' : 'l']]);
      bar('Zulage pro Jahr', eur(zJahr));
      save();
    }
    bindSeg(seg, calc);
    $('fa').addEventListener('input', calc);
    $('fa').addEventListener('submit', e => e.preventDefault());
    calc();
  }

  /* ---------- Fondskosten: Variante A gegen Variante B ---------- */
  function costSim(p, aa, ter, depot) {
    const g = Math.pow(1 + p.r / 100, 1 / 12) * Math.pow(1 - ter / 100, 1 / 12) - 1;
    let V = p.start * (1 - aa / 100), C = p.start;
    const s = [V];
    for (let y = 1; y <= p.J; y++) {
      for (let m = 0; m < 12; m++) { V += p.rate * (1 - aa / 100); C += p.rate; V *= 1 + g; }
      V = Math.max(0, V - depot); s.push(V);
    }
    return { V, C, s };
  }
  function initKosten() {
    const ids = ['k_start', 'k_rate', 'k_jahre', 'k_rend', 'k_aa1', 'k_ter1', 'k_dep1', 'k_aa2', 'k_ter2', 'k_dep2'];
    const save = remember('rechenlupe-kosten', ids, null);
    function calc() {
      const p = { start: num('k_start'), rate: num('k_rate'), J: Math.max(1, Math.min(60, Math.round(num('k_jahre')))), r: num('k_rend') };
      const A = costSim(p, num('k_aa1'), num('k_ter1'), num('k_dep1'));
      const B = costSim(p, num('k_aa2'), num('k_ter2'), num('k_dep2'));
      const Z = costSim(p, 0, 0, 0);
      const diff = A.V - B.V, cheap = diff >= 0 ? 'A' : 'B';
      $('k_verdict').textContent = 'Kostenunterschied nach ' + p.J + ' Jahren';
      $('k_big').textContent = eur(Math.abs(diff));
      $('k_sub').textContent = 'So viel mehr Vermögen hast du am Ende mit Variante ' + cheap + '. Eingezahlt hast du in beiden Fällen ' + eur(A.C) + '.';
      const mx = Math.max(1, Z.V);
      const row = (l, v, c) => '<div class="row"><span>' + l + '</span><div class="track"><i class="' + c + '" style="width:' + (v / mx * 100).toFixed(1) + '%"></i></div><span class="num">' + eur(v) + '</span></div>';
      $('k_bars').innerHTML = tiles([['Depot mit Variante A', eur(A.V), cheap === 'A'], ['Depot mit Variante B', eur(B.V), cheap === 'B'], ['Kosten von B insgesamt', eur(Z.V - B.V)]]);
      const gain = Math.max(1, Z.V - Z.C);
      $('k_kv').innerHTML = kv([
        ['Kosten insgesamt Variante A', eur(Z.V - A.V)],
        ['Kosten insgesamt Variante B', eur(Z.V - B.V)],
        ['Anteil des Ertrags, den die Kosten bei A fressen', pct((Z.V - A.V) / gain * 100)],
        ['Anteil des Ertrags, den die Kosten bei B fressen', pct((Z.V - B.V) / gain * 100)]
      ]);
      bar('Unterschied nach ' + p.J + ' J.', eur(Math.abs(diff)));
      save();
    }
    $('fk').addEventListener('input', calc);
    $('fk').addEventListener('submit', e => e.preventDefault());
    calc();
  }

  /* ---------- Inflation ---------- */
  // Verbraucherpreisindex Deutschland, Jahresdurchschnitt, 2020 = 100 (Statistisches Bundesamt). VPI_HEUTE: letzter Monatswert
  const VPI = {1991:61.9,1992:65,1993:67.9,1994:69.7,1995:71,1996:72,1997:73.4,1998:74,1999:74.5,2000:75.5,2001:77,2002:78.1,2003:78.9,2004:80.2,2005:81.5,2006:82.8,2007:84.7,2008:86.9,2009:87.2,2010:88.1,2011:90,2012:91.7,2013:93.1,2014:94,2015:94.5,2016:95,2017:96.4,2018:98.1,2019:99.5,2020:100,2021:103.1,2022:110.2,2023:116.7,2024:119.3,2025:121.9};
  const VPI_HEUTE = { wert: 125.9, text: 'November 2026' };
  function initInflation() {
    const ids = ['i_betrag', 'i_jahre', 'i_inf', 'i_zins', 'i_jahr'];
    const seg = { blick: 'vor' };
    const save = remember('rechenlupe-inflation2', ids, seg);
    const e2 = v => new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v);
    const geld = v => v < 1000 && Math.abs(v - Math.round(v)) > 0.004 ? e2(v) : eur(v);
    function zurueck(B) {
      const j = VPI[$('i_jahr').value] ? $('i_jahr').value : '2000', q = VPI_HEUTE.wert / VPI[j], heute = B * q, rest = B / q;
      const n = VPI_HEUTE.text.slice(-4) - j;
      $('i_verdict').textContent = 'Was im Jahr ' + j + ' noch ' + geld(B) + ' gekostet hat, kostet heute im Schnitt';
      $('i_big').textContent = geld(heute);
      $('i_sub').textContent = 'Die Preise sind seitdem um ' + pct((q - 1) * 100) + ' gestiegen. Hast du ' + geld(B) + ' seit dem Jahr ' + j + ' ohne Zinsen liegen lassen, kaufst du damit heute nur noch so viel wie damals mit ' + geld(rest) + '.';
      $('i_bars').innerHTML = bild([['So viel hat es ' + j + ' gekostet', B, 'l', geld(B)], ['So viel kostet es heute', heute, 'e', geld(heute)]]);
      $('i_kv').innerHTML = kv([
        ['Durchschnittliche Inflation pro Jahr', pct((Math.pow(q, 1 / Math.max(1, n)) - 1) * 100)],
        ['Preisindex ' + j, String(VPI[j].toFixed(1)).replace('.', ',')],
        ['Preisindex ' + VPI_HEUTE.text, String(VPI_HEUTE.wert.toFixed(1)).replace('.', ',')],
        ['Kaufkraft, wenn das Geld nur herumlag', geld(rest)],
        ['Kaufkraftverlust ohne Zinsen', pct((1 - 1 / q) * 100)]
      ]);
      $('i_dm').hidden = +j > 2001;
      bar('Heute', geld(heute));
    }
    function calc() {
      const B = num('i_betrag'), rueck = seg.blick === 'rueck';
      $('i_vor').hidden = rueck; $('i_rueck').hidden = !rueck; $('i_dm').hidden = true;
      $('l_ibetrag').textContent = rueck ? 'Betrag damals' : 'Betrag heute';
      if (rueck) { zurueck(B); save(); return; }
      const J = Math.max(1, Math.min(80, Math.round(num('i_jahre')))), inf = num('i_inf') / 100, z = num('i_zins') / 100;
      const nominal = B * Math.pow(1 + z, J), real = nominal / Math.pow(1 + inf, J), need = B * Math.pow(1 + inf, J);
      const loss = B - real, tag = (B - B * (1 + z) / (1 + inf)) / 365;
      $('i_verdict').textContent = 'In ' + J + (J === 1 ? ' Jahr' : ' Jahren') + ' ist das Geld noch so viel wert';
      $('i_big').textContent = eur(real);
      $('i_sub').textContent = loss >= 0
        ? 'Du verlierst ' + eur(loss) + ' Kaufkraft, das sind ' + pct(loss / Math.max(1, B) * 100) + '.' + (tag >= 0.01 ? ' Im ersten Jahr sind das im Schnitt ' + e2(tag) + ' pro Tag.' : '')
        : 'Deine Zinsen schlagen die Inflation: Du gewinnst ' + eur(-loss) + ' an Kaufkraft.';
      $('i_bars').innerHTML = bild([['Heute', B, 'l'], ['In ' + J + (J === 1 ? ' Jahr' : ' Jahren'), real, 'e', '', B]]);
      $('i_kv').innerHTML = kv([
        ['Kontostand nach ' + J + (J === 1 ? ' Jahr' : ' Jahren'), eur(nominal)],
        ['Betrag, der nötig wäre, um die Kaufkraft zu halten', eur(need)],
        ['Preissteigerung insgesamt', pct((Math.pow(1 + inf, J) - 1) * 100)],
        ['Zins, der die Inflation genau ausgleicht (vor Steuern)', pct(inf * 100)]
      ]);
      bar('Wert in ' + J + ' J.', eur(real));
      save();
    }
    bindSeg(seg, calc);
    $('fi').addEventListener('input', calc);
    $('fi').addEventListener('change', calc);
    $('fi').addEventListener('submit', e => e.preventDefault());
    calc();
  }

  /* ---------- Goldrechner ---------- */
  // Durchschnittlicher Goldpreis in Euro je Gramm Feingold, gerundet, je Kalenderjahr
  const GOLD_JAHR = {2026:122.63,2025:97.55,2024:70.96,2023:57.77,2022:55.01,2021:48.93,2020:49.83,2019:40.03,2018:34.56,2017:35.85,2016:36.33,2015:33.6,2014:30.64,2013:34.21,2012:41.73,2011:36.36,2010:29.77,2009:22.44,2008:19.07,2007:16.3,2006:15.46,2005:11.54,2004:10.58,2003:10.32,2002:10.58,2001:9.74,2000:9.74};
  function initGold() {
    const ids = ['g_gew', 'g_anz', 'g_jahr', 'g_preis', 'g_abz'];
    const seg = { art: 'schmuck', fein: '585', bar: '10' };
    const save = remember('rechenlupe-gold3', ids, seg);
    const INFO = { '333': '8 Karat, 33,3 % Gold', '375': '9 Karat, 37,5 % Gold', '585': '14 Karat, 58,5 % Gold. Der häufigste Schmuck in Deutschland.', '750': '18 Karat, 75 % Gold', '916': '22 Karat, 91,6 % Gold', '999': 'Reines Gold' };
    const g2 = v => new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 }).format(v);
    const e2 = v => new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v);
    const p1 = v => new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 }).format(v) + ' %';
    // Beispieltabelle mit dem voreingestellten Richtwert füllen
    const ref = num('g_preis') && parseFloat(String($('g_preis').defaultValue).replace(',', '.'));
    if ($('g_bsp') && ref) {
      const rows = [[10, '10 g Barren'], [20, '20 g Barren'], [31.1035, '1 Unze (31,1 g)'], [100, '100 g Barren']];
      $('g_bsp').querySelector('tbody').innerHTML = rows.map(([g, t]) => '<tr><td>' + t + '</td>' + [2006, 2016, 2021].map(y => '<td>' + eur(g * GOLD_JAHR[y]) + '</td>').join('') + '<td><b>' + eur(g * ref) + '</b></td></tr>').join('');
    }
    function calc() {
      const bar = seg.art === 'barren';
      $('g_box_s').hidden = bar; $('g_box_b').hidden = !bar;
      const fein = bar ? 1 : (+seg.fein || 585) / 1000;
      const gew = bar ? (+seg.bar || 10) * Math.max(0, Math.round(num('g_anz'))) : Math.max(0, num('g_gew'));
      // Ab 1.000 € ist es sicher der Kurs je Feinunze, dann selbst umrechnen
      const roh = Math.max(0, num('g_preis')), unze = roh >= 1000, p = unze ? roh / 31.1034768 : roh;
      $('g_pinfo').textContent = unze ? 'Als Preis je Feinunze erkannt, das sind ' + e2(p) + ' je Gramm.' : '';
      const abz = Math.min(100, Math.max(0, num('g_abz'))) / 100;
      const fg = gew * fein, wert = fg * p, ank = wert * (1 - abz);
      if (!bar) $('g_finfo').textContent = seg.fein + ' = ' + (INFO[seg.fein] || '');
      $('g_big').textContent = eur(wert);
      $('g_sub').textContent = gew > 0 ? 'Das ist der Wert von ' + g2(fg) + ' g reinem Gold. Beim Verkauf bekommst du realistisch etwa ' + eur(ank) + '.' : (bar ? 'Trag die Anzahl ein.' : 'Trag das Gewicht ein.');
      const j = +$('g_jahr').value, alt = GOLD_JAHR[j];
      let t = [['Goldwert heute', wert, 'o'], ['Beim Händler etwa', ank, 'l']];
      if (alt && fg > 0) {
        const damals = fg * alt, n = Math.max(0.5, 2027.01 - (j + 0.5)), pa = (Math.pow(wert / damals, 1 / n) - 1) * 100, ch = (wert / damals - 1) * 100;
        t = [['Wert im Jahr ' + j, damals, 'l'], ['Wert heute', wert, 'o']];
        $('g_hist').textContent = (ch >= 0 ? 'Seit ' + j + ' ist der Goldwert um ' + p1(ch) + ' gestiegen, ' : 'Seit ' + j + ' ist der Goldwert um ' + p1(-ch) + ' gefallen, ') + 'im Schnitt ' + p1(pa) + ' pro Jahr. Damals kam beim Kauf noch der Aufschlag des Händlers dazu.';
      } else $('g_hist').textContent = '';
      $('g_tiles').innerHTML = bild(t);
      $('g_kv').innerHTML = kv([
        ['Reines Gold', g2(fg) + ' g'],
        ['Goldpreis je Gramm reines Gold', e2(p)],
        ['Wert je Gramm deines Stücks', e2(p * fein)],
        ['Beim Händler ca.', eur(ank)]
      ]);
      bar_('Goldwert', eur(wert));
      save();
    }
    const bar_ = bar;
    bindSeg(seg, calc);
    $('fg').addEventListener('input', calc);
    $('fg').addEventListener('change', calc);
    $('fg').addEventListener('submit', e => e.preventDefault());
    calc();
  }

  /* ---------- Baufinanzierung ---------- */
  function tilgungsplan(D, z, rate, sonder, maxJ) {
    const plan = []; let R = D;
    for (let y = 1; y <= maxJ && R > 0.005; y++) {
      const j = { y, zins: 0, tilg: 0, monate: 0 };
      for (let m = 0; m < 12 && R > 0.005; m++) {
        const zi = R * z / 12, pay = Math.min(rate, R + zi);
        R = R + zi - pay; j.zins += zi; j.tilg += pay - zi; j.monate++;
      }
      if (sonder > 0 && R > 0.005) { const x = Math.min(sonder, R); R -= x; j.tilg += x; }
      if (R <= 0.005) R = 0;
      j.rest = R; plan.push(j);
    }
    return plan;
  }
  function initBau() {
    const ids = ['b_preis', 'b_ek', 'b_zins', 'b_tilg', 'b_nk', 'b_bind', 'b_sonder'];
    const save = remember('rechenlupe-bau', ids, null);
    const sum = (a, k) => a.reduce((t, x) => t + x[k], 0);
    const dauer = p => { const mo = sum(p, 'monate'), j = Math.floor(mo / 12), r = mo % 12; return (j ? j + ' J.' : '') + (j && r ? ' ' : '') + (r ? r + ' Mon.' : ''); };
    function calc() {
      const v = id => Math.max(0, num(id));
      const preis = v('b_preis'), ek = v('b_ek'), z = v('b_zins') / 100, t = v('b_tilg') / 100, so = v('b_sonder');
      const nkP = v('b_nk') / 100, bind = Math.min(40, Math.max(1, Math.round(v('b_bind')) || 10));
      const nk = preis * nkP, D = Math.max(0, preis + nk - ek);
      const rate = D * (z + t) / 12;
      const plan = tilgungsplan(D, z, rate, so, 100), fertig = D > 0 && plan.length > 0 && plan[plan.length - 1].rest === 0;
      const B = plan.slice(0, bind), restB = B.length ? B[B.length - 1].rest : 0, zinsB = sum(B, 'zins');
      const jahre = fertig ? sum(plan, 'monate') / 12 : null, zinsGes = sum(plan, 'zins');
      $('b_big').textContent = D > 0 ? eur(rate) : '0 €';
      const ekq = preis > 0 ? ek / preis * 100 : 0;
      $('b_sub').textContent = D <= 0 ? 'Dein Eigenkapital deckt Kaufpreis und Nebenkosten komplett.'
        : t <= 0 && so <= 0 ? 'Ohne Tilgung zahlst du nur Zinsen und wirst nie schuldenfrei.'
        : ek < nk ? 'Achtung: Dein Eigenkapital deckt nicht einmal die Kaufnebenkosten. Viele Banken finanzieren das nur zu höheren Zinsen.'
        : 'Bei ' + eur(D) + ' Kredit. Schuldenfrei nach etwa ' + (jahre ? Math.ceil(jahre) : 'über 100') + ' Jahren, wenn der Zins gleich bleibt.';
      $('b_tiles').innerHTML = D <= 0 ? '' : stapel([['Zinsen für die Bank (erster Monat)', D * z / 12, 'g'], ['Tilgung, damit zahlst du ab', Math.max(0, rate - D * z / 12), 'e']], ['Deine Rate', rate]) + bild([['Schulden heute', D, 'd'], ['Schulden nach ' + bind + ' Jahren', restB, 'd']]);
      const rows = [
        ['Kaufnebenkosten', eur(nk)],
        ['Gesamtkosten Kauf', eur(preis + nk)],
        ['Eigenkapitalquote (vom Kaufpreis)', pct(Math.round(ekq * 10) / 10)],
        ['Zinsen in der Zinsbindung', eur(zinsB)],
        ['Getilgt in der Zinsbindung', eur(D - restB)],
        ['Zinsen bis schuldenfrei (gleicher Zins)', jahre ? eur(zinsGes) : 'nicht berechenbar'],
        ['Jahresrate', eur(rate * 12)]
      ];
      if (so > 0 && fertig) {
        const ohne = tilgungsplan(D, z, rate, 0, 100);
        if (ohne.length && ohne[ohne.length - 1].rest === 0) rows.push(['Durch Sondertilgung gesparte Zinsen', eur(sum(ohne, 'zins') - zinsGes)], ['Laufzeit mit / ohne Sondertilgung', dauer(plan) + ' / ' + dauer(ohne)]);
      }
      $('b_kv').innerHTML = kv(rows);
      const zeig = fertig ? plan : plan.slice(0, 50);
      $('b_plan').innerHTML = D <= 0 ? '' : '<thead><tr><th>Jahr</th><th>Zinsen</th><th>Tilgung</th><th>Restschuld</th></tr></thead><tbody>'
        + zeig.map(j => '<tr' + (j.y === bind ? ' class="on"' : '') + '><td>' + j.y + '</td><td class="num">' + eur(j.zins) + '</td><td class="num">' + eur(j.tilg) + '</td><td class="num"><b>' + eur(j.rest) + '</b></td></tr>').join('') + '</tbody>';
      $('b_planh').textContent = D <= 0 ? '' : (B.length === bind && restB > 0 ? 'Grün markiert ist Jahr ' + bind + ', das Ende deiner Zinsbindung. Danach rechnen wir mit dem gleichen Zins weiter, in Wirklichkeit gilt dann ein neuer.' : 'Der Kredit ist innerhalb der Zinsbindung abbezahlt.') + (fertig ? '' : ' Gezeigt werden die ersten 50 Jahre.');
      bar('Monatsrate', eur(rate));
      save();
    }
    $('fb').addEventListener('input', calc);
    $('fb').addEventListener('submit', e => e.preventDefault());
    calc();
  }


  /* ---------- Zinseszins ---------- */
  function initZins() {
    const ids = ['z_start', 'z_zins', 'z_jahre', 'z_rate'];
    const save = remember('rechenlupe-zins', ids, null);
    function sim(K, r, n, rate) {
      let V = K, C = K, simple = K;
      const gm = Math.pow(1 + r, 1 / 12) - 1;
      for (let y = 1; y <= n; y++) {
        for (let m = 0; m < 12; m++) { V += rate; C += rate; V *= 1 + gm; }
      }
      return { V, C };
    }
    function calc() {
      const K = Math.max(0, num('z_start')), r = Math.max(0, num('z_zins')) / 100, n = Math.max(1, Math.min(80, Math.round(num('z_jahre')))), rate = Math.max(0, num('z_rate'));
      const { V, C } = sim(K, r, n, rate);
      const zinsen = V - C;
      // einfache Verzinsung ohne Wiederanlage
      let einfach = K * r * n;
      for (let mth = 0; mth < n * 12; mth++) einfach += rate * r * (n * 12 - mth) / 12;
      const zz = Math.max(0, zinsen - einfach);
      const dbl = r > 0 ? Math.log(2) / Math.log(1 + r) : null;
      $('z_j').textContent = n;
      $('z_big').textContent = eur(V);
      $('z_sub').textContent = C > 0 ? 'Davon ' + eur(zinsen) + ' Zinsen, ' + eur(zz) + ' davon allein durch den Zinseszins.' : 'Trag ein Startkapital oder eine Sparrate ein.';
      $('z_tiles').innerHTML = stapel([['Selbst eingezahlt', C, 'd'], ['Zinsen', Math.max(0, zinsen - zz), 'l'], ['Zinsen auf Zinsen', zz, 'e']]);
      const MS = [5, 10, 15, 20, 25, 30].filter(y => y <= Math.max(n, 30));
      if (MS.indexOf(n) < 0) MS.push(n);
      MS.sort((a, b) => a - b);
      $('z_ms').innerHTML = '<thead><tr><th>Nach</th><th>Eingezahlt</th><th>Kapital</th></tr></thead><tbody>'
        + MS.map(y => { const q = sim(K, r, y, rate); return '<tr' + (y === n ? ' class="on"' : '') + '><td>' + y + ' Jahren</td><td class="num">' + eur(q.C) + '</td><td class="num"><b>' + eur(q.V) + '</b></td></tr>'; }).join('') + '</tbody>';
      $('z_kv').innerHTML = kv([['Eingezahlt', eur(C)], ['Zinsen bei einfacher Verzinsung', eur(einfach)], ['Zinsen auf Zinsen', eur(zz)], ['Zinsen gesamt', eur(zinsen)], ['Endkapital', eur(V)], ['Geld verdoppelt sich nach', dbl ? (Math.round(dbl * 10) / 10).toLocaleString('de-DE') + ' Jahren' : 'nie']]);
      bar('Endkapital', eur(V));
      save();
    }
    $('fz').addEventListener('input', calc);
    $('fz').addEventListener('submit', e => e.preventDefault());
    calc();
  }


  /* ---------- Rentenlücke ---------- */
  // Werte 2027: vorläufiges Durchschnittsentgelt, Beitragsbemessungsgrenze im Jahr, aktueller Rentenwert seit Juli 2026
  const RV27 = { de: 53452, bbg: 106200, rw: 42.52, jahr: 2027 };
  function rentenNetto(bruttoM, startJahr, kinder) {
    const kv = Math.min(bruttoM, BN27.kvBBG) * (0.073 + 0.0145), pv = Math.min(bruttoM, BN27.kvBBG) * (kinder ? 0.036 : 0.045);
    const anteil = Math.min(1, 0.84 + 0.005 * (startJahr - 2026));
    const steuer = tarif(Math.max(0, bruttoM * 12 * anteil - 102 - 36 - (kv + pv) * 12)) / 12;
    return { kvpv: kv + pv, steuer, netto: bruttoM - kv - pv - steuer };
  }
  function rentenSchaetzung(brutto, ab, alter, start, kinder) {
    const jahre = Math.max(0, start - ab), epJ = Math.min(brutto * 12, RV27.bbg) / RV27.de, ep = epJ * jahre;
    const zf = start < 67 ? 1 - 0.036 * Math.min(4, 67 - start) : 1 + 0.06 * (start - 67);
    const br = ep * RV27.rw * zf, n = rentenNetto(br, RV27.jahr + Math.max(0, start - alter), kinder);
    return { jahre, epJ, ep, zf, brutto: br, kvpv: n.kvpv, steuer: n.steuer, netto: n.netto };
  }
  function initRente() {
    const ids = ['r_brutto', 'r_ab', 'r_netto', 'r_rente', 'r_quote', 'r_alter', 'r_start', 'r_dauer', 'r_rend', 'r_rend2', 'r_inf', 'r_vorh'];
    const seg = { weg: 'schaetzen', kind: 'ja' };
    // ältere geteilte Links enthalten nur die selbst eingetragene Rente
    try { const q = new URLSearchParams(window.__rl || ''); if (q.has('r_rente') && !q.has('s_weg')) seg.weg = 'kenne'; } catch (e) { /* egal */ }
    const alt = seg.weg === 'kenne';
    const save = remember('rechenlupe-rente2', ids, seg);
    if (alt) seg.weg = 'kenne';
    const p1 = v => new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 }).format(v);
    function calc() {
      const v = id => Math.max(0, num(id));
      const est = seg.weg !== 'kenne';
      $('r_box_e').hidden = !est; $('r_box_k').hidden = est;
      const alter = Math.round(v('r_alter')), start = Math.round(v('r_start')) || 67, ende = Math.round(v('r_dauer')) || 90;
      const S0 = est ? rentenSchaetzung(v('r_brutto'), Math.round(v('r_ab')), alter, start, seg.kind === 'ja') : null;
      const netto = v('r_netto'), rente = est ? S0.netto : v('r_rente'), quote = v('r_quote') / 100;
      const r = v('r_rend') / 100, r2 = v('r_rend2') / 100, inf = v('r_inf') / 100;
      const n = Math.max(0, start - alter), D = Math.max(1, ende - start);
      const bedarf = netto * quote, L = Math.max(0, bedarf - rente);
      const Ln = L * Math.pow(1 + inf, n);
      const rr = (1 + r2) / (1 + inf) - 1;
      const K = Math.abs(rr) < 1e-9 ? Ln * 12 * D : Ln * 12 * (1 - Math.pow(1 + rr, -D)) / rr * (1 + rr);
      const vorh = v('r_vorh') * Math.pow(1 + r, n), offen = Math.max(0, K - vorh);
      const g = Math.pow(1 + r, 1 / 12) - 1, m = n * 12;
      const S = m <= 0 ? null : (g === 0 ? offen / m : offen / ((Math.pow(1 + g, m) - 1) / g * (1 + g)));
      $('r_big').textContent = eur(L) + (L > 0 ? ' im Monat' : '');
      $('r_sub').textContent = L <= 0 ? 'Deine voraussichtliche Rente deckt deinen Bedarf. Es entsteht keine Lücke.'
        : n <= 0 ? 'Du bist schon im Rentenalter oder darüber. Für eine Sparrate ist keine Zeit mehr, das nötige Kapital siehst du unten.'
        : offen <= 0 ? 'In heutigem Geld. Dein Erspartes reicht nach dieser Rechnung aus, um sie zu schließen.'
        : 'In heutigem Geld. Um sie zu schließen, solltest du ab jetzt etwa ' + eur(S) + ' im Monat sparen.';
      $('r_hint').textContent = !est ? '' : start < 63 ? 'Eine gesetzliche Altersrente gibt es in der Regel frühestens mit 63. Bis dahin müsstest du dich komplett selbst finanzieren, das ist hier nicht eingerechnet.'
        : start < 67 ? 'Rente vor 67: Wir ziehen ' + p1((1 - S0.zf) * 100) + ' % Abschlag ab. Mit 45 Versicherungsjahren geht es ab 65 ohne Abschlag.' : '';
      $('r_tiles').innerHTML = bild([['Das brauchst du im Monat', bedarf, 'l'], [est ? 'Das bekommst du etwa (netto)' : 'Das bekommst du', rente, 'e', '', bedarf]]);
      $('r_kv').innerHTML = kv((est ? [
        ['Entgeltpunkte pro Jahr', new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 }).format(S0.epJ)],
        ['Entgeltpunkte in ' + S0.jahre + ' Jahren', p1(S0.ep)],
        ['Bruttorente in heutigem Geld', eur(S0.brutto)],
        ['− Kranken- und Pflegeversicherung', eur(S0.kvpv)],
        ['− Steuern (grob, Alleinstehend)', eur(S0.steuer)],
        ['Nettorente in heutigem Geld', eur(S0.netto)]
      ] : []).concat([
        ['Lücke bei Rentenbeginn (in künftigem Geld)', eur(Ln) + ' / Monat'],
        ['Jahre bis zur Rente', n + ' Jahre'],
        ['Rentenbezug', D + ' Jahre'],
        ['Benötigtes Kapital zum Rentenbeginn', eur(K)]
      ], v('r_vorh') > 0 ? [['Davon aus deinem Ersparten', eur(Math.min(K, vorh))]] : [], [
        ['Selbst eingezahlt bei dieser Sparrate', S === null ? 'nicht berechenbar' : eur(S * m)]
      ]));
      bar(L > 0 ? 'Rentenlücke' : 'Keine Lücke', L > 0 ? eur(L) : '0 €');
      save();
    }
    bindSeg(seg, calc);
    $('fr').addEventListener('input', calc);
    $('fr').addEventListener('submit', e => e.preventDefault());
    calc();
  }

  /* ---------- Rentenbeginn ---------- */
  // Regelaltersgrenze in Monaten, § 235 SGB VI
  const regelalter = j => j >= 1964 ? 804 : 792 + Math.max(0, j - 1958) * 2;
  // Bester Weg bei Start mit A Monaten: Faktor durch Abschlag oder Zuschlag. a35 und a45: Alter, in dem die Jahre voll sind. null = kein Anspruch
  function rentenfaktor(A, R, a35, a45, sb) {
    if (A >= R) return 1 + 0.005 * (A - R);
    const w = [];
    if (A >= 756 && A >= a35) w.push(1 - 0.003 * (R - A));
    if (A >= R - 24 && A >= a45) w.push(1);
    if (sb && A >= R - 60 && A >= a35) w.push(1 - 0.003 * Math.max(0, R - 24 - A));
    return w.length ? Math.max(...w) : null;
  }
  function initBeginn() {
    const ids = ['e_tag', 'e_mon', 'e_jahr', 'e_vj', 'e_rente', 'e_ab'], seg = { sb: 'nein' };
    const MON = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
    const save = remember('rechenlupe-beginn', ids, seg);
    const p1 = v => new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 }).format(v) + ' %';
    const alt = A => { const j = Math.floor(A / 12), m = A % 12; return j + (m ? ' Jahren und ' + m + (m === 1 ? ' Monat' : ' Monaten') : ' Jahren'); };
    const kurz = A => A % 12 ? alt(A) : String(A / 12);
    function calc() {
      const d = +$('e_tag').value, geb = +$('e_jahr').value * 12 + +$('e_mon').value - 1, off = d === 1 ? 0 : 1;
      const jetzt = new Date(), N = jetzt.getFullYear() * 12 + jetzt.getMonth();
      const hatte = jetzt.getDate() >= d ? 0 : 1, heute = Math.max(0, N - geb - hatte), vjM = Math.max(0, num('e_vj')) * 12;
      const datum = A => { const i = geb + A + off; return MON[i % 12] + ' ' + Math.floor(i / 12); };
      const R = regelalter(+$('e_jahr').value), sb = seg.sb === 'ja', B = Math.max(0, num('e_rente'));
      const naechster = Math.max(0, N + 1 - geb - off); // frühestens nächsten Monat
      const a35 = heute + Math.max(0, 420 - vjM), a45 = heute + Math.max(0, 540 - vjM), a5 = heute + Math.max(0, 60 - vjM);
      const zuwenig = vjM < 60 && a5 > R, f = A => zuwenig ? (A >= a5 ? 1 : null) : rentenfaktor(A, R, a35, a45, sb);
      const T = Math.max(12, vjM + Math.max(0, R - heute));
      const rente = A => Math.max(0, B * (zuwenig ? 1 : 1 + (A - R) / T)) * (f(A) || 0);
      const reg = Math.max(R, a5, naechster);
      let frueh = null, frei = null;
      for (let A = naechster; A <= reg; A++) { const q = f(A); if (q === null) continue; if (frueh === null) frueh = A; if (q >= 1) { frei = A; break; } }
      if (frueh === null || frueh > reg) frueh = reg;
      if (frei === null) frei = reg;
      const s = $('e_ab'), wunsch0 = +s.dataset.w || +s.value, mx = zuwenig ? reg : Math.max(840, reg);
      s.min = frueh; s.max = mx; s.step = 1;
      const W = Math.min(mx, Math.max(frueh, wunsch0)); s.value = W;
      s.style.setProperty('--p', (mx > frueh ? (W - frueh) / (mx - frueh) * 100 : 0) + '%');
      $('e_wtext').textContent = 'Mit ' + alt(W) + ', ab ' + datum(W);
      const vorbei = naechster > R;
      $('e_big').textContent = datum(frei);
      $('e_sub').textContent = vorbei ? 'Du hast die Regelaltersgrenze schon erreicht. Du kannst die Rente jederzeit beantragen.'
        : zuwenig ? 'Bis zur Regelaltersgrenze kommst du nicht auf die nötigen 5 Versicherungsjahre. Lass dich bei der Rentenversicherung beraten.'
        : 'Dann bist du ' + alt(frei).replace('Jahren', 'Jahre').replace('Monaten', 'Monate') + ' alt' + (frei < R ? ' und hast ' + (sb && a45 > frei ? '35' : '45') + ' Versicherungsjahre voll, wenn du bis dahin ohne Lücke weiterarbeitest.' : '. Das ist deine Regelaltersgrenze.');
      const z = [];
      if (frueh < frei) z.push(['Frühestens mit ' + kurz(frueh) + ': ' + datum(frueh), rente(frueh), 'o']);
      if (frei < reg) z.push(['Ohne Abzug mit ' + kurz(frei) + ': ' + datum(frei), rente(frei), 'e']);
      z.push([(frei < reg ? 'Regulär' : 'Ohne Abzug') + ' mit ' + kurz(reg) + ': ' + datum(reg), rente(reg), 'd']);
      $('e_tiles').innerHTML = bild(z);
      const fw = f(W), rw = rente(W), rr = rente(reg), k = reg - W, holt = k > 0 && rr > rw ? reg + rw * k / (rr - rw) : 0;
      $('e_wunsch').innerHTML = '<b>Dein Wunsch: ' + datum(W) + '.</b> Du bekommst etwa <b class="num">' + eur(rw) + '</b> brutto im Monat, ' + (Math.abs(rw - rr) < 1 ? vorbei || zuwenig ? 'nach deinen Angaben.' : 'so viel wie beim regulären Start.' : eur(Math.abs(rr - rw)) + (rw < rr ? ' weniger' : ' mehr') + ' als beim regulären Start.')
        + (holt ? ' Dafür bekommst du ' + k + (k === 1 ? ' Monat' : ' Monate') + ' länger Rente. Wer bis zum regulären Start wartet, hat das ungefähr mit ' + Math.round(holt / 12) + ' Jahren aufgeholt.' : '');
      const hin = [];
      if (a35 > R && !vorbei) hin.push('Für einen früheren Start brauchst du mindestens 35 Versicherungsjahre. Die erreichst du bis zur Regelaltersgrenze nicht.');
      else if (a45 > R && !sb && !vorbei) hin.push('45 Versicherungsjahre erreichst du bis zur Regelaltersgrenze nicht. Früher gehen geht deshalb nur mit Abzug.');
      if (zuwenig) hin.length = 0;
      if (+$('e_jahr').value >= 1968) hin.push('Für deinen Jahrgang sind Änderungen geplant, aber noch nicht beschlossen. Wir rechnen mit dem Recht von heute.');
      $('e_hint').textContent = hin.join(' ');
      $('e_kv').innerHTML = kv([
        ['Regelaltersgrenze', alt(R).replace('Jahren', 'Jahre').replace('Monaten', 'Monate')],
        ['35 Versicherungsjahre voll', a35 <= heute ? 'schon erreicht' : 'mit ' + alt(a35)],
        ['45 Versicherungsjahre voll', a45 <= heute ? 'schon erreicht' : 'mit ' + alt(a45)],
        [fw < 1 ? 'Abschlag bei deinem Wunsch' : fw > 1 ? 'Zuschlag bei deinem Wunsch' : 'Abschlag bei deinem Wunsch', p1(Math.abs(1 - fw) * 100)],
        [W <= R ? 'Weniger durch fehlende Beiträge (geschätzt)' : 'Mehr durch weitere Beiträge (geschätzt)', eur(zuwenig ? 0 : Math.abs(B * (W - R) / T)) + ' / Monat'],
        ['Rente bei deinem Wunsch, brutto', eur(rw)],
        ['Rente beim regulären Start, brutto', eur(rr)]
      ]);
      bar('Ohne Abzug ab', datum(frei));
      save();
    }
    const s = $('e_ab'); s.min = 720; s.max = 840;
    s.dataset.w = s.value;
    s.addEventListener('input', () => { s.dataset.w = s.value; });
    bindSeg(seg, calc);
    $('fe').addEventListener('input', calc);
    $('fe').addEventListener('submit', e => e.preventDefault());
    calc();
  }

  /* ---------- Haushaltsrechner ---------- */
  function initHaushalt() {
    const ids = ['h_ein', 'h_miete', 'h_vertr', 'h_vers', 'h_mob', 'h_leb', 'h_frei', 'h_ein2', 'h_kredit', 'h_sonst'];
    const save = remember('rechenlupe-haushalt', ids, null);
    function calc() {
      const v = id => Math.max(0, num(id));
      const ein = v('h_ein') + v('h_ein2');
      const fix = v('h_miete') + v('h_vertr') + v('h_vers') + v('h_mob') + v('h_kredit');
      const leb = v('h_leb'), frei = v('h_frei') + v('h_sonst');
      const aus = fix + leb + frei, rest = ein - aus;
      const q = ein > 0 ? rest / ein * 100 : 0;
      $('h_verdict').textContent = rest >= 0 ? 'Am Monatsende bleiben übrig' : 'Am Monatsende fehlen';
      $('h_big').textContent = eur(Math.abs(rest));
      $('h_sub').textContent = ein <= 0 ? 'Trag dein Nettoeinkommen ein.'
        : rest < 0 ? 'Deine Ausgaben sind höher als deine Einnahmen. Schau zuerst bei Freizeit, Abos und Verträgen nach Einsparmöglichkeiten.'
        : q >= 20 ? 'Das sind ' + pct(q) + ' deines Einkommens. Sehr gut, damit erreichst du die Faustregel von 20 %.'
        : q >= 10 ? 'Das sind ' + pct(q) + ' deines Einkommens. Ein guter Wert, als Faustregel gelten 20 %.'
        : 'Das sind ' + pct(q) + ' deines Einkommens. Als Faustregel gelten 20 %, aber jeder gesparte Betrag zählt.';
      $('h_tiles').innerHTML = rest >= 0 ? stapel([['Feste Kosten', fix, 'd'], ['Lebensmittel', leb, 'g'], ['Freizeit und Sonstiges', frei, 'l'], ['Bleibt übrig', rest, 'e']]) : bild([['Einnahmen', ein, 'e', '', aus], ['Ausgaben', aus, 'd']]);
      const p = x => ein > 0 ? pct(x / ein * 100) : '0 %';
      $('h_kv').innerHTML = kv([
        ['Einnahmen gesamt', eur(ein)],
        ['Ausgaben gesamt', eur(aus)],
        [rest >= 0 ? 'Übrig im Jahr' : 'Fehlt im Jahr', eur(Math.abs(rest) * 12)],
        ['Grundbedarf (Ziel etwa 50 %)', p(fix + leb)],
        ['Wünsche und Freizeit (Ziel etwa 30 %)', p(frei)],
        ['Sparen (Ziel etwa 20 %)', p(Math.max(0, rest))],
        ['Anteil der Miete am Einkommen', p(v('h_miete'))]
      ]);
      bar(rest >= 0 ? 'Übrig im Monat' : 'Fehlt im Monat', eur(Math.abs(rest)));
      save();
    }
    $('fh').addEventListener('input', calc);
    $('fh').addEventListener('submit', e => e.preventDefault());
    calc();
  }

  /* ---------- Frühstart-Rente ---------- */
  function initFruehstart() {
    const ids = ['f_jahr', 'f_eltern', 'f_rend', 'f_rente'];
    const save = remember('rechenlupe-fruehstart', ids, null);
    function grow(stateM, parentM, g, rente) {
      let V = 0, C = 0;
      for (let m = 0; m < 144; m++) { V += stateM + parentM; C += parentM; V *= 1 + g; }
      const v18 = V;
      return { v18, vR: v18 * Math.pow(1 + g, 12 * Math.max(0, rente - 18)), C };
    }
    function calc() {
      const jahr = Math.round(num('f_jahr')), el = Math.max(0, num('f_eltern')), rente = Math.min(70, Math.max(65, Math.round(num('f_rente'))));
      const g = Math.pow(1 + num('f_rend') / 100, 1 / 12) - 1, staat = jahr >= 2020 ? 10 : 0;
      const mit = grow(staat, el, g, rente), nur = grow(staat, 0, g, rente);
      const w = [];
      if (jahr < 2020) w.push('Für Kinder, die vor 2020 geboren sind, zahlt der Staat nichts. Ein Altersvorsorgedepot für das Kind ist trotzdem möglich, dann nur mit euren eigenen Beiträgen.');
      $('f_warn').innerHTML = w.map(x => '<div>' + x + '</div>').join('');
      $('f_verdict').textContent = 'Mögliches Depot mit ' + rente + ' Jahren';
      $('f_big').textContent = eur(mit.vR);
      $('f_sub').textContent = 'Mit 18 Jahren sind es schon rund ' + eur(mit.v18) + '. Der Staat zahlt dafür insgesamt ' + eur(staat * 144) + (el ? ', ihr legt ' + eur(mit.C) + ' dazu.' : '.');
      const mx = Math.max(1, mit.vR, nur.vR);
      const row = (l, v, c) => '<div class="row"><span>' + l + '</span><div class="track"><i class="' + c + '" style="width:' + (v / mx * 100).toFixed(1) + '%"></i></div><span class="num">' + eur(v) + '</span></div>';
      $('f_bars').innerHTML = bild([['Eingezahlt bis 18', staat * 144 + mit.C, 'd'], ['Depot mit 18 Jahren', mit.v18, 'g'], ['Depot mit ' + rente + ' Jahren', mit.vR, 'e']]);
      $('f_kv').innerHTML = kv([
        ['Zahlung vom Staat insgesamt', eur(staat * 144)],
        ['Eure Zuzahlung insgesamt', eur(mit.C)],
        ['Depot mit 18 Jahren', eur(mit.v18)],
        ['Depot mit ' + rente + ' Jahren', eur(mit.vR)]
      ]);
      bar('Depot mit ' + rente, eur(mit.vR));
      save();
    }
    $('ff').addEventListener('input', calc);
    $('ff').addEventListener('submit', e => e.preventDefault());
    calc();
  }



  /* ---------- Regler zu ausgewählten Feldern ---------- */
  const SLIDERS = {
    p_start: [0, 100000, 500], p_rate: [25, 2000, 25], p_jahre: [1, 50, 1], p_rend: [0, 12, 0.5],
    b_zins: [0.5, 8, 0.1], k_zins: [0.5, 8, 0.1], k_tilg: [1, 6, 0.5], k_jahre: [5, 40, 1], k_miete: [300, 4000, 50], b_tilg: [1, 6, 0.5], b_bind: [5, 30, 1],
    a_beitrag: [10, 500, 5], a_rend: [0, 12, 0.5],
    s_schuld: [10000, 800000, 5000], s_rate: [100, 5000, 50], s_zins: [0.5, 8, 0.1], s_rend: [0, 12, 0.5], s_jahre: [1, 30, 1],
    i_jahre: [1, 50, 1], i_inf: [0, 10, 0.1],
    k_jahre: [1, 50, 1], k_rend: [0, 12, 0.5],
    f_rend: [0, 12, 0.5],
    z_zins: [0, 12, 0.25], z_jahre: [1, 60, 1],
    e_vj: [0, 50, 1],
    r_quote: [50, 100, 5], r_rend: [0, 10, 0.5]
  };
  function initSliders() {
    Object.keys(SLIDERS).forEach(id => {
      const inp = $(id);
      if (!inp) return;
      const [mn, mx, st] = SLIDERS[id];
      const r = document.createElement('input');
      r.type = 'range'; r.className = 'rng'; r.min = mn; r.max = mx; r.step = st;
      r.setAttribute('aria-label', (document.querySelector('label[for="' + id + '"]') || {}).textContent || id);
      r.tabIndex = -1;
      const box = inp.closest('.in');
      box.insertAdjacentElement('afterend', r);
      const fill = () => r.style.setProperty('--p', ((r.value - mn) / (mx - mn) * 100) + '%');
      const sync = () => { r.value = Math.min(mx, Math.max(mn, num(id))); fill(); };
      sync();
      inp.addEventListener('input', sync);
      r.addEventListener('input', fill);
      r.addEventListener('input', () => {
        const v = parseFloat(r.value);
        inp.value = v.toLocaleString('de-DE', { maximumFractionDigits: 2 });
        inp.dispatchEvent(new Event('input', { bubbles: true }));
      });
    });
  }


  /* ---------- Große Ergebniszahlen zählen kurz hoch ---------- */
  function initCount() {
    if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const parse = t => { const m = String(t).match(/^(-?)([\d.]+)(,\d+)?\s*(€|%|Jahre|Jahren)?$/); if (!m) return null; return { v: parseFloat((m[1] + m[2].replace(/\./g, '') + (m[3] || '').replace(',', '.'))), dec: m[3] ? m[3].length - 1 : 0, suf: m[4] || '' }; };
    document.querySelectorAll('.big.num, #mb_v').forEach(el => {
      let last = parse(el.textContent), busy = false, raf = 0;
      const mo = new MutationObserver(() => {
        if (busy) return;
        const to = parse(el.textContent);
        if (!to || !last || to.suf !== last.suf || Math.abs(to.v - last.v) < 1e-9) { last = to; return; }
        const from = last.v, t0 = performance.now(), D = 450, fin = el.textContent;
        last = to; cancelAnimationFrame(raf);
        const step = now => {
          const k = Math.min(1, (now - t0) / D), e = 1 - Math.pow(1 - k, 3), v = from + (to.v - from) * e;
          busy = true;
          el.textContent = k < 1 ? v.toLocaleString('de-DE', { minimumFractionDigits: to.dec, maximumFractionDigits: to.dec }) + (to.suf ? ' ' + to.suf : '') : fin;
          mo.takeRecords(); // eigene Zwischenwerte nicht als neues Ergebnis werten
          busy = false;
          if (k < 1) raf = requestAnimationFrame(step);
        };
        raf = requestAnimationFrame(step);
      });
      mo.observe(el, { childList: true, characterData: true, subtree: true });
    });
  }

  /* ---------- Ergebnis als Kassenbon (Bild entsteht nur im Browser) ---------- */
  function bonBild() {
    const t = q => { const e = document.querySelector(q); return e ? e.textContent.replace(/\u00ad/g, '').replace(/\s+/g, ' ').trim() : ''; };
    const zeilen = [];
    document.querySelectorAll('.form .f').forEach(f => {
      const i = f.querySelector('input:not([type=range]),select'), sg = f.querySelector('.seg'), o = !i && sg ? sg.querySelector('button[aria-pressed=true]') : null;
      const l = f.querySelector('label,.lbl') || (sg && $(sg.getAttribute('aria-labelledby') || ''));
      if (f.offsetParent === null || f.closest('details:not([open])') || !l || zeilen.length > 6) return;
      const u = f.querySelector('.in span');
      const v = i ? (i.tagName === 'SELECT' ? [...f.querySelectorAll('select')].map(q => q.options[q.selectedIndex].text).join(' ') : i.value + (u ? ' ' + u.textContent.trim() : '')) : o ? (o.dataset.kurz || o.firstChild.textContent).trim() : '';
      if (v.trim()) zeilen.push([l.textContent.trim(), v]);
    });
    const W = 1080, P = 110, c = document.createElement('canvas'), H = 800 + zeilen.length * 66;
    c.width = W; c.height = H;
    const x = c.getContext('2d'), F = 'ui-monospace,Menlo,Consolas,"Courier New",monospace';
    x.fillStyle = '#11553d'; x.fillRect(0, 0, W, H);
    x.fillStyle = '#fbf7ea'; x.beginPath(); x.moveTo(60, 70);
    for (let k = 0; k <= 32; k++) x.lineTo(60 + k * 30, 70 + (k % 2 ? 16 : 0));
    for (let k = 32; k >= 0; k--) x.lineTo(60 + k * 30, H - 70 - (k % 2 ? 16 : 0));
    x.fill();
    let y = 165;
    const txt = (s, X, g, al, b, max) => { let z = g; do { x.font = (b ? '700 ' : '400 ') + z + 'px ' + F; z -= 1; } while (z > 18 && x.measureText(s).width > max); x.textAlign = al; x.fillText(s, X, y); };
    const strich = () => { x.strokeStyle = '#8b877a'; x.lineWidth = 3; x.setLineDash([12, 10]); x.beginPath(); x.moveTo(P, y); x.lineTo(W - P, y); x.stroke(); x.setLineDash([]); };
    x.fillStyle = '#1d1d1b';
    txt(t('.head h1').toUpperCase(), W / 2, 52, 'center', 1, W - 2 * P); y += 52;
    txt(new Date().toLocaleDateString('de-DE'), W / 2, 30, 'center', 0, 500); y += 46; strich(); y += 66;
    zeilen.forEach(([a, b]) => { txt(b, W - P, 36, 'right', 1, 360); const bw = x.measureText(b).width; const mw = W - 2 * P - bw - 30; x.font = '400 30px ' + F; let z = a; while (z.length > 8 && x.measureText(z + '…').width > mw) z = z.slice(0, -1).trim(); txt(z === a ? a : z + '…', P, 36, 'left', 0, mw); y += 66; });
    y -= 20; strich(); y += 72;
    txt(t('.res .verdict').toUpperCase(), W / 2, 34, 'center', 1, W - 2 * P); y += 118;
    txt(t('.res .big'), W / 2, 112, 'center', 1, W - 2 * P); y += 62; strich(); y += 62;
    txt('Danke fürs Nachrechnen!', W / 2, 32, 'center', 0, W - 2 * P); y += 50;
    txt('rechenlupe.de', W / 2, 40, 'center', 1, W - 2 * P);
    return new Promise(ok => c.toBlob(ok, 'image/png'));
  }

  /* ---------- Ergebnis teilen ---------- */
  function initShare() {
    const res = document.querySelector('.res');
    if (!res || !SHARE.ids.length) return;
    const wrap = document.createElement('div');
    wrap.className = 'share';
    wrap.innerHTML = '<button type="button" class="share-btn">Ergebnis teilen</button><button type="button" class="share-btn bon-btn">Als Kassenbon</button><span class="share-msg" aria-live="polite"></span>';
    res.appendChild(wrap);
    const msg = wrap.querySelector('.share-msg');
    wrap.querySelector('.bon-btn').addEventListener('click', async () => {
      const b = await bonBild(), name = 'Kassenbon Rechenlupe.png', f = new File([b], name, { type: 'image/png' });
      try {
        if (matchMedia('(pointer:coarse)').matches && navigator.canShare && navigator.canShare({ files: [f] })) { await navigator.share({ files: [f] }); return; }
      } catch (e) { if (e && e.name === 'AbortError') return; }
      const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      msg.textContent = 'Bild gespeichert'; setTimeout(() => { msg.textContent = ''; }, 3000);
    });
    wrap.querySelector('button').addEventListener('click', async () => {
      const q = new URLSearchParams();
      SHARE.ids.forEach(i => { const el = $(i); if (el && el.value.trim() !== '') q.set(i, el.value.trim()); });
      if (SHARE.seg) Object.keys(SHARE.seg).forEach(k => q.set('s_' + k, SHARE.seg[k]));
      const url = location.origin + location.pathname + '#r=' + q.toString();
      const title = document.querySelector('h1') ? document.querySelector('h1').textContent : 'Rechenlupe';
      try {
        if (navigator.share) { await navigator.share({ title: title + ' | Rechenlupe', url }); return; }
        await navigator.clipboard.writeText(url);
        msg.textContent = 'Link kopiert';
      } catch (e) {
        if (e && e.name === 'AbortError') return;
        window.prompt('Link zum Kopieren:', url);
      }
      setTimeout(() => { msg.textContent = ''; }, 3000);
    });
  }


  /* ---------- Brutto-Netto ---------- */
  const BN27 = { rvBBG: 8850, kvBBG: 6375, vspRV: 101400, vspKV: 69750 };
  function tarif(x) { // §32a EStG 2026
    x = Math.floor(x);
    if (x <= 12348) return 0;
    if (x <= 17799) { const y = (x - 12348) / 10000; return Math.floor((914.51 * y + 1400) * y); }
    if (x <= 69878) { const z = (x - 17799) / 10000; return Math.floor((173.10 * z + 2397) * z + 1034.87); }
    if (x <= 277825) return Math.floor(0.42 * x - 11135.63);
    return Math.floor(0.45 * x - 19470.38);
  }
  function up56(zx) { const d = (tarif(zx * 1.25) - tarif(zx * 0.75)) * 2; return Math.max(d, Math.floor(zx * 0.14)); }
  function mst56(zzx) {
    const W1 = 14071, W2 = 34939, W3 = 222260;
    if (zzx > W2) {
      let st = up56(W2);
      if (zzx > W3) { st = Math.floor(st + (W3 - W2) * 0.42); return Math.floor(st + (zzx - W3) * 0.45); }
      return Math.floor(st + (zzx - W2) * 0.42);
    }
    let st = up56(zzx);
    if (zzx > W1) { const vergl = st; const hoch = Math.floor(up56(W1) + (zzx - W1) * 0.42); st = Math.min(hoch, vergl); }
    return st;
  }
  function est(zve, kl) {
    zve = Math.max(0, Math.floor(zve));
    if (kl === 3) return 2 * tarif(Math.floor(zve / 2));
    if (kl === 5 || kl === 6) return mst56(zve);
    return tarif(zve);
  }
  function brutto(p) {
    const c = BN27, B = p.brutto, kl = p.kl, kinder = p.kinder, zus = p.zus;
    // Kinderlosenzuschlag: 0,9 % ab 2027. Die Vorsorgepauschale der Lohnsteuer rechnet mit dem Programmablaufplan 2026 noch mit 0,6 %.
    const pvB = (p.sachsen ? 0.023 : 0.018) - (kinder >= 2 ? 0.0025 * Math.min(kinder - 1, 4) : 0), kl0 = kinder === 0 && p.ue23 !== false;
    const pvAN = pvB + (kl0 ? 0.009 : 0), pvLSt = pvB + (kl0 ? 0.006 : 0);
    if (B <= 633) return { lst: 0, soli: 0, kist: 0, rv: 0, av: 0, kv: 0, pv: 0, sv: 0, steuer: 0, netto: B, zve: 0, vsp: 0, mini: true };
    const midi = B < 2000 && !p.azubi, sb = midi ? 2000 / (2000 - 633) * (B - 633) : B;
    const rv = Math.min(sb, c.rvBBG) * 0.093, av = Math.min(sb, c.rvBBG) * 0.013;
    const kv = Math.min(sb, c.kvBBG) * (0.073 + zus / 200), pv = Math.min(sb, c.kvBBG) * pvAN;
    const J = B * 12;
    const vRV = Math.min(J, c.vspRV) * 0.093;
    const vKV = Math.min(J, c.vspKV) * (0.07 + zus / 200), vPV = Math.min(J, c.vspKV) * pvLSt;
    const vAV = kl === 6 ? 0 : Math.min(J, c.vspRV) * 0.013;
    let kpa = vKV + vPV; if (kpa < 1900) kpa = Math.min(1900, kpa + vAV);
    const vsp = Math.ceil(vRV + kpa);
    const fb = (kl === 6 ? 0 : 1230 + 36) + (kl === 2 ? 4260 : 0);
    const zve = Math.max(0, J - fb - vsp);
    const lstJ = est(zve, kl);
    const kfb = kl === 4 ? 4878 * kinder : (kl <= 3 ? 9756 * kinder : 0);
    const bmg = est(Math.max(0, zve - kfb), kl);
    const free = 20350 * (kl === 3 ? 2 : 1);
    const soliJ = bmg > free ? Math.min(bmg * 0.055, (bmg - free) * 0.119) : 0;
    const kistJ = bmg * (p.kist || 0);
    const lst = Math.floor(lstJ / 12 * 100) / 100, soli = Math.floor(soliJ / 12 * 100) / 100, kist = Math.floor(kistJ / 12 * 100) / 100;
    const sv = rv + av + kv + pv, steuer = lst + soli + kist;
    return { lst, soli, kist, rv, av, kv, pv, sv, steuer, netto: B - sv - steuer, zve, vsp, midi };
  }
  function initBN() {
    const ids = ['n_brutto', 'n_zus', 'n_alter', 'n_land'];
    const seg = { kl: '1', kinder: '0', kist: 'nein', zeit: 'm' };
    const save = remember('rechenlupe-bn2', ids, seg);
    const KH = { '1': 'Ledig, geschieden oder dauernd getrennt lebend.', '2': 'Alleinerziehend mit Kind im Haushalt.', '3': 'Verheiratet, Partner hat Klasse 5 oder kein Gehalt.', '4': 'Verheiratet, beide verdienen ähnlich viel.', '5': 'Verheiratet, Partner hat Klasse 3.', '6': 'Für einen Zweit- oder Nebenjob.' };
    function calc() {
      const raw = Math.max(0, num('n_brutto')), jahr = seg.zeit === 'j';
      const B = jahr ? raw / 12 : raw, kl = parseInt(seg.kl, 10) || 1, kinder = parseInt(seg.kinder, 10) || 0;
      const land = $('n_land').value, alter = num('n_alter') || 30;
      const zus = Math.max(0, Math.min(6, num('n_zus')));
      const kistSatz = seg.kist === 'ja' ? ((land === 'Bayern' || land === 'Baden-Württemberg') ? 0.08 : 0.09) : 0;
      const r = brutto({ brutto: B, kl, kinder, zus, kist: kistSatz, sachsen: land === 'Sachsen', ue23: alter >= 23 });
      const ab = B - r.netto, f = jahr ? 12 : 1;
      $('n_klh').textContent = KH[seg.kl] || '';
      $('n_verdict').textContent = jahr ? 'Dein Netto im Jahr' : 'Dein Netto im Monat';
      $('n_big').textContent = eur(r.netto * f);
      $('n_sub').textContent = B <= 0 ? 'Trag dein Bruttogehalt ein.'
        : r.mini ? 'Bis 633 € im Monat ist das ein Minijob: Brutto ist gleich Netto, wenn du dich von der Rentenversicherung befreien lässt. Die Steuer zahlt meist der Arbeitgeber pauschal.'
        : r.midi ? 'Midijob: Zwischen 633 und 2.000 € zahlst du weniger Sozialabgaben, das ist hier schon eingerechnet. Für Azubis gilt das nicht.'
        : alter >= 64 ? 'Ab 64 kann ein Altersentlastungsbetrag dazukommen, der hier nicht eingerechnet ist. Dein Netto ist dann etwas höher.'
        : 'Von ' + eur(B * f) + ' brutto bleiben dir ' + pct(Math.round(r.netto / B * 1000) / 10) + '.';
      if (B > 0) {
        const pc = v => Math.max(0, v / B * 100);
        $('n_stack').innerHTML = '<div class="stk"><i class="s-n" style="width:' + pc(r.netto) + '%"></i><i class="s-s" style="width:' + pc(r.steuer) + '%"></i><i class="s-v" style="width:' + pc(r.sv) + '%"></i></div>'
          + '<div class="stk-l"><span><b class="s-n"></b>Netto ' + pct(Math.round(pc(r.netto) * 10) / 10) + '</span><span><b class="s-s"></b>Steuern ' + pct(Math.round(pc(r.steuer) * 10) / 10) + '</span><span><b class="s-v"></b>Sozialabgaben ' + pct(Math.round(pc(r.sv) * 10) / 10) + '</span></div>';
      } else $('n_stack').innerHTML = '';
      const e2 = v => new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' }).format(v);
      const row = (l, v, c) => '<tr' + (c ? ' class="' + c + '"' : '') + '><td>' + l + '</td><td>' + e2(v) + '</td><td>' + e2(v * 12) + '</td></tr>';
      const neg = (l, v) => v > 0 ? row('− ' + l, v) : '';
      $('n_abr').innerHTML = '<thead><tr><th></th><th>Monat</th><th>Jahr</th></tr></thead><tbody>'
        + row('Bruttogehalt', B, 'a-b')
        + '<tr class="a-h"><td colspan="3">Steuern</td></tr>' + row('− Lohnsteuer', r.lst) + neg('Solidaritätszuschlag', r.soli) + neg('Kirchensteuer', r.kist)
        + '<tr class="a-h"><td colspan="3">Sozialabgaben</td></tr>' + row('− Rentenversicherung', r.rv) + row('− Arbeitslosenversicherung', r.av) + row('− Krankenversicherung', r.kv) + row('− Pflegeversicherung', r.pv)
        + row('Nettogehalt', r.netto, 'a-n') + '</tbody>';
      bar(jahr ? 'Netto im Jahr' : 'Netto im Monat', eur(r.netto * f));
      save();
    }
    bindSeg(seg, calc);
    $('fn').addEventListener('input', calc);
    $('fn').addEventListener('change', calc);
    $('fn').addEventListener('submit', e => e.preventDefault());
    calc();
  }

  function initKM() {
    const ids = ['k_preis', 'k_ek', 'k_zins', 'k_tilg', 'k_miete', 'k_jahre', 'k_nk', 'k_inst', 'k_wert', 'k_mst', 'k_rend'];
    const save = remember('rechenlupe-km', ids, null);
    function sim(o) {
      const P = o.preis, nk = P * o.nk / 100, kredit = Math.max(0, P + nk - o.ek);
      const iz = o.zins / 1200, rate = kredit * (o.zins + o.tilg) / 1200;
      const ia = Math.pow(1 + o.rend / 100, 1 / 12) - 1;
      let schuld = kredit, wert = P, miete = o.miete, depM = Math.max(0, o.ek), depK = 0;
      if (o.ek > P + nk) depK = o.ek - P - nk;
      let einM = depM, einK = depK, first = null;
      const rows = [{ j: 0, k: wert - schuld + depK, m: depM }];
      let frei = null, zinsen = 0;
      for (let m = 1; m <= o.jahre * 12; m++) {
        let r = 0;
        if (schuld > 0.005) { const z = schuld * iz; zinsen += z; r = Math.min(rate, schuld + z); schuld = schuld + z - r; if (schuld <= 0.005 && frei === null) frei = m; }
        const inst = P * Math.pow(1 + o.wert / 100, (m - 1) / 12) * o.inst / 1200, kostK = r + inst;
        if (m === 1) first = { rate: r, inst, miete, diff: kostK - miete };
        depM *= 1 + ia; depK *= 1 + ia;
        if (kostK > miete) { depM += kostK - miete; einM += kostK - miete; } else { depK += miete - kostK; einK += miete - kostK; }
        if (m % 12 === 0) {
          wert = P * Math.pow(1 + o.wert / 100, m / 12);
          rows.push({ j: m / 12, k: wert - Math.max(0, schuld) + depK, m: depM, schuld: Math.max(0, schuld) });
          miete *= 1 + o.mst / 100;
        }
      }
      return { rows, rate, kredit, frei, nk, zinsen, first, wert, schuld: Math.max(0, schuld), depK, depM, einK, einM };
    }
    function chart(rows) {
      const W = 560, H = 220, L = 66, R = 22, B = 24, top = Math.max(1, ...rows.map(r => Math.max(r.k, r.m)));
      const mag = Math.pow(10, Math.floor(Math.log10(top / 4))), st = [1, 2, 2.5, 5, 10].map(f => f * mag).find(f => f * 4 >= top), mx = st * 4;
      const x = j => L + (W - L - R) * j / rows[rows.length - 1].j, y = v => 8 + (H - B - 8) * (1 - Math.max(0, v) / mx);
      const line = key => rows.map((r, i) => (i ? 'L' : 'M') + x(r.j).toFixed(1) + ' ' + y(r[key]).toFixed(1)).join(' ');
      let g = '';
      for (let i = 0; i <= 4; i++) { const v = mx * i / 4; g += '<line x1="' + L + '" x2="' + W + '" y1="' + y(v) + '" y2="' + y(v) + '" class="gl"/><text x="' + (L - 6) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + (v >= 1e6 ? (v / 1e6).toFixed(1).replace('.', ',') + ' Mio.' : Math.round(v / 1000) + ' Tsd.') + '</text>'; }
      const last = rows[rows.length - 1].j, step = last > 20 ? 10 : 5;
      for (let j = 0; j <= last; j += step) g += '<text x="' + x(j) + '" y="' + (H - 6) + '" text-anchor="middle">' + (j ? j + ' J.' : 'Start') + '</text>';
      return '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Vermögen Kaufen und Mieten im Vergleich">' + g + '<path d="' + line('m') + '" class="lm"/><path d="' + line('k') + '" class="lk"/></svg><div class="stk-l"><span><b class="s-s"></b>Kaufen</span><span><b class="s-n"></b>Mieten und anlegen</span></div>';
    }
    function calc() {
      const o = { preis: Math.max(0, num('k_preis')), ek: Math.max(0, num('k_ek')), zins: Math.max(0, num('k_zins')), tilg: Math.max(0.5, num('k_tilg')), miete: Math.max(0, num('k_miete')), jahre: Math.round(Math.min(50, Math.max(1, num('k_jahre') || 30))), nk: Math.max(0, num('k_nk')), inst: Math.max(0, num('k_inst')), wert: num('k_wert'), mst: num('k_mst'), rend: num('k_rend') };
      const r = sim(o), end = r.rows[r.rows.length - 1], diff = end.k - end.m;
      const be = r.rows.find(x => x.j > 0 && x.k >= x.m);
      $('k_verdict').textContent = (diff >= 0 ? 'Kaufen' : 'Mieten') + ' liegt nach ' + o.jahre + ' Jahren vorn';
      $('k_big').textContent = '+' + eur(Math.abs(diff));
      const fak = o.miete > 0 ? o.preis / (o.miete * 12) : 0;
      $('k_sub').textContent = (diff >= 0 ? 'Als Käufer hast du am Ende mehr Vermögen' : 'Als Mieter, der die Differenz anlegt, hast du am Ende mehr Vermögen')
        + (be && diff >= 0 ? ', Kaufen liegt ab Jahr ' + be.j + ' vorn.' : '.') + ' Der Kaufpreis entspricht ' + fak.toFixed(1).replace('.', ',') + ' Jahreskaltmieten.';
      const f1 = r.first, row = (l, v, c) => '<div class="kb-r' + (c ? ' ' + c : '') + '"><span>' + l + '</span><b>' + v + '</b></div>';
      $('k_tiles').innerHTML = bild([['Vermögen als Käufer', Math.max(0, end.k), diff >= 0 ? 'e' : 'l', eur(end.k)], ['Vermögen als Mieter', Math.max(0, end.m), diff < 0 ? 'e' : 'l', eur(end.m)]]) + '<div class="kb-m">Im ersten Monat zahlt der Käufer ' + eur(f1.rate + f1.inst) + ' (Rate ' + eur(f1.rate) + ' plus Instandhaltung ' + eur(f1.inst) + '), der Mieter ' + eur(f1.miete) + ' Miete. '
        + (f1.diff > 0 ? 'Die Differenz von ' + eur(f1.diff) + ' legt der Mieter jeden Monat an.' : 'Die Differenz von ' + eur(-f1.diff) + ' legt der Käufer jeden Monat an.') + '</div>'
        + '<div class="kb"><div class="kb-c' + (diff >= 0 ? ' win' : '') + '"><p class="kb-h">Käufer nach ' + o.jahre + ' Jahren</p>'
        + row('Wert der Immobilie', eur(r.wert)) + row('minus Restschuld', r.schuld > 0.5 ? '− ' + eur(r.schuld) : '0 €')
        + (r.depK > 0.5 ? row('plus angelegte Ersparnis', '+ ' + eur(r.depK)) : '') + row('Vermögen', eur(end.k), 'sum') + '</div>'
        + '<div class="kb-c' + (diff < 0 ? ' win' : '') + '"><p class="kb-h">Mieter nach ' + o.jahre + ' Jahren</p>'
        + row('Eigenkapital angelegt', eur(Math.max(0, o.ek))) + row('plus monatliche Ersparnis', '+ ' + eur(Math.max(0, r.einM - Math.max(0, o.ek))))
        + row('plus Rendite darauf', '+ ' + eur(Math.max(0, r.depM - r.einM))) + row('Vermögen', eur(end.m), 'sum') + '<div class="kb-n" style="margin:4px 0 0">vor Steuern</div>' + '</div></div>'
        + '<p class="kb-n">Der Mieter besitzt keine Immobilie. Sein Vermögen entsteht, weil er das Eigenkapital nicht ins Haus steckt, sondern anlegt, und weil er jeden Monat weniger zahlt als der Käufer. Ohne dieses Anlegen hätte er am Ende nichts, dann gewinnt fast immer der Kauf.</p>';
      $('k_chart').innerHTML = chart(r.rows);
      let t = '<thead><tr><th>Nach</th><th>Käufer</th><th>Mieter</th></tr></thead><tbody>';
      r.rows.forEach(x => { if (x.j && (x.j % 5 === 0 || x.j === o.jahre)) t += '<tr' + (x.j === o.jahre ? ' class="on"' : '') + '><td>' + x.j + ' Jahren</td><td>' + eur(x.k) + '</td><td>' + eur(x.m) + '</td></tr>'; });
      $('k_tbl').innerHTML = t + '</tbody>';
      bar(diff >= 0 ? 'Kaufen liegt vorn' : 'Mieten liegt vorn', '+' + eur(Math.abs(diff)));
      save();
    }
    $('fkm').addEventListener('input', calc);
    $('fkm').addEventListener('submit', e => e.preventDefault());
    calc();
  }

  function initSearch() {
    const inp = $('sx'), box = $('sx_res'), data = window.__SX || [];
    const n = t => t.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss');
    const idx = data.map(d => ({ d, t: n(d.t), x: n(d.d) }));
    const esc = t => t.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    function run() {
      const q = n(inp.value.trim());
      if (q.length < 2) { box.hidden = true; box.innerHTML = ''; return; }
      const ws = q.split(/\s+/);
      const hits = idx.map(e => { let sc = 0; for (const w of ws) { const a = e.t.indexOf(w), b = e.x.indexOf(w); if (a < 0 && b < 0) return null; sc += a === 0 ? 6 : a > 0 ? 4 : 1; } if (e.d.k === 'Rechner') sc += 3; return { e, sc }; }).filter(Boolean).sort((a, b) => b.sc - a.sc).slice(0, 8);
      box.innerHTML = hits.length ? hits.map(h => '<a href="' + h.e.d.u + '"><span class="sx-k">' + h.e.d.k + '</span><b>' + esc(h.e.d.t) + '</b><span>' + esc(h.e.d.d) + '</span></a>').join('') : '<p class="sx-none">Nichts gefunden. Versuch es mit einem anderen Wort, z. B. „Rente“ oder „Zins“.</p>';
      box.hidden = false;
    }
    inp.addEventListener('input', run);
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') { const a = box.querySelector('a'); if (a) location.href = a.href; } if (e.key === 'Escape') { inp.value = ''; run(); } });
    document.addEventListener('click', e => { if (!e.target.closest('.sx')) box.hidden = true; });
    inp.addEventListener('focus', run);
  }

  // Grüne Füllung aller Schieberegler immer passend zum Wert
  function fillAll() {
    document.querySelectorAll('input[type=range]').forEach(r => {
      const mn = +r.min || 0, mx = +r.max || 100, v = +r.value;
      r.style.setProperty('--p', (mx > mn ? (v - mn) / (mx - mn) * 100 : 0) + '%');
    });
  }
  document.addEventListener('input', () => requestAnimationFrame(fillAll));
  document.addEventListener('change', () => requestAnimationFrame(fillAll));
  fillAll(); setTimeout(fillAll, 300);
  if ($('ff')) initFruehstart();
  if ($('fn')) initBN();
  if ($('fkm')) initKM();
  if ($('sx')) initSearch();
  if ($('fi')) initInflation();
  if ($('fg')) initGold();
  if ($('fh')) initHaushalt();
  if ($('fb')) initBau();
  if ($('fz')) initZins();
  if ($('fr')) initRente();
  if ($('fe')) initBeginn();
  const NOFMT = ['r_ab', 'f_jahr', 'n_alter', 'k_jahre'];
  const fmt = inp => { if (NOFMT.indexOf(inp.id) > -1) { inp.value = String(Math.round(num(inp.id)) || ''); return; } const v = num(inp.id); if (Number.isInteger(v) && Math.abs(v) >= 1000) inp.value = new Intl.NumberFormat('de-DE').format(v); };
  document.querySelectorAll('.in input').forEach(inp => { fmt(inp); inp.addEventListener('blur', () => fmt(inp)); });
  if ($('fk')) initKosten();
  if ($('fs')) initSondertilgung();
  if ($('fp')) initSparplan();
  if ($('fl')) initLv();
  if ($('fa')) initAvd();
  initSliders();
  initShare();
  initCount();
})();
