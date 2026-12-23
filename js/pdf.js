/* PDFs for the four LAP forms. Layout follows the Excel masters and the
   filled performance, vibration and earthing exports: landscape record plus
   a head-calculation page for performance; portrait for the other three.
   Spelling on the paper forms is corrected (Signature, Alignment, arrangement,
   pump set, Drive end). */
(function () {
  'use strict';
  const COMPANY = 'Ipoh Hydrotech Engineering Sdn Bhd';
  const ADDR = 'No. 18, Hala Rapat Baru 20, Kawasan Perindustrian Ringan Kinta Jaya, 31350 Ipoh, Perak Darul Ridzuan';
  const TEL = 'Tel: 05-3127188, 3134468    Fax: 05-3126875    Website: www.hydro-tech.com.my';

  function calc() { return globalThis.IHTCalc; }

  function pdf() {
    const lib = globalThis.jspdf;
    if (!lib || !lib.jsPDF) throw new Error('jsPDF is not loaded');
    return lib.jsPDF;
  }

  function nfix(n, d) {
    if (n === null || n === undefined || Number.isNaN(n)) return '';
    return Number(n).toFixed(d);
  }
  function pct(n) {
    if (n === null || n === undefined || Number.isNaN(n)) return '';
    return (n * 100).toFixed(1) + '%';
  }
  function effText(v) {
    const f = calc().asFraction(v);
    if (f === null) return '';
    const p = f * 100;
    return (Math.abs(p - Math.round(p)) < 0.05 ? String(Math.round(p)) : p.toFixed(1)) + '%';
  }
  function txt(v) { return v === null || v === undefined ? '' : String(v); }
  function dmy(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(txt(iso));
    return m ? m[3] + '/' + m[2] + '/' + m[1] : txt(iso);
  }

  function newDoc(orient) {
    return new (pdf())({ orientation: orient, unit: 'mm', format: 'a4', compress: true });
  }

function footer(doc) {
  const w = doc.internal.pageSize.getWidth();
  const h = doc.internal.pageSize.getHeight();
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(40);
  doc.text(ADDR, w / 2, h - 8, { align: 'center' });
  doc.text(TEL, w / 2, h - 4.6, { align: 'center' });
}

function ensure(doc, y, need) {
  const h = doc.internal.pageSize.getHeight();
  if (y + need <= h - 14) return y;
  footer(doc);
  doc.addPage();
  return 16;
}

  function wordmark(doc, x, y) {
    doc.setFillColor(176, 30, 36);
    doc.rect(x, y, 52, 9, 'F');
    doc.setTextColor(255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text('Ipoh Hydrotech', x + 2, y + 4);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6);
    doc.text('Engineering Sdn Bhd', x + 2, y + 7.4);
    doc.setTextColor(20);
  }

  function box(doc, x, y, w, h, text, opt) {
    opt = opt || {};
    doc.setDrawColor(60);
    doc.setLineWidth(0.15);
    if (opt.fill) {
      doc.setFillColor(opt.fill[0], opt.fill[1], opt.fill[2]);
      doc.rect(x, y, w, h, 'FD');
    } else doc.rect(x, y, w, h);
    if (Array.isArray(opt.color)) doc.setTextColor(opt.color[0], opt.color[1], opt.color[2]);
    else doc.setTextColor(opt.color == null ? 20 : opt.color);
    doc.setFont('helvetica', opt.bold ? 'bold' : 'normal');
    doc.setFontSize(opt.size || 6.5);
    const raw = txt(text);
    const lines = doc.splitTextToSize(raw.replace(/≤/g, '<'), Math.max(1, w - 1.2));
    const lh = (opt.size || 6.5) * 0.38;
    const block = lines.length * lh;
    const ty = y + Math.max(2.4, (h - block) / 2 + lh);
    if (raw.indexOf('≤') >= 0 && lines.length === 1) {
      const label = raw.replace('≤', '<');
      doc.text(label, x + 0.6, ty);
      const cw = doc.getTextWidth('<');
      if (Array.isArray(opt.color)) doc.setDrawColor(opt.color[0], opt.color[1], opt.color[2]);
      else doc.setDrawColor(opt.color == null ? 20 : opt.color);
      doc.setLineWidth(0.25);
      doc.line(x + 0.6, ty + 0.55, x + 0.6 + cw, ty + 0.55);
    } else {
      doc.text(lines, x + 0.6, ty);
    }
  }

  function labelValue(doc, x, y, label, value, labelW, totalW) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(20);
    doc.text(label, x, y);
    doc.setFont('helvetica', 'normal');
    doc.text(':  ' + txt(value), x + labelW, y);
    if (totalW) { /* keeps the call sites explicit about the column width */ }
  }

  function sigBlock(doc, x, y, w, title, sig) {
    sig = sig || {};
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(20);
    doc.text(title, x, y);
    const rows = [
      ['Name', sig.name],
      ['Company', sig.company],
      ['Signature', ''],
      ['Date', dmy(sig.date)]
    ];
    let yy = y + 2;
    rows.forEach(function (r, i) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.text(r[0], x, yy + 5);
      doc.text(':', x + 22, yy + 5);
      if (i === 2 && sig.image) {
        try { doc.addImage(sig.image, 'PNG', x + 26, yy + 0.6, 36, 10); }
        catch (e) { doc.text(txt(r[1]), x + 26, yy + 5); }
      } else if (i !== 2) {
        const lines = doc.splitTextToSize(txt(r[1]), w - 28);
        doc.text(lines[0] || '', x + 26, yy + 5);
      }
      doc.setDrawColor(160);
      doc.line(x + 26, yy + 6.2, x + w - 2, yy + 6.2);
      yy += i === 2 ? 12 : 6.2;
    });
    return yy;
  }

  function pumpSketch(doc, x, y) {
    doc.setDrawColor(40);
    doc.setLineWidth(0.3);
    doc.line(x, y + 8, x + 16, y + 8);
    doc.circle(x + 24, y + 8, 8);
    doc.line(x + 32, y + 8, x + 48, y + 8);
    doc.setFontSize(6);
    doc.setFont('helvetica', 'normal');
    doc.text('Suction', x, y + 4);
    doc.text('Pump', x + 20, y + 3);
    doc.text('Discharge', x + 34, y + 4);
    doc.setFontSize(5.5);
    doc.text('P1, V1, H1', x, y + 18);
    doc.text('P2, V2, H2', x + 32, y + 18);
  }

  function pumpNoOf(set, rec) {
    const no = (rec && rec.pumpNo) || (set && set.pumpNo) || '';
    const q = parseInt(set && set.qty, 10);
    if (q > 1 && no) return String(no) + ' of ' + q;
    return no;
  }

  function specOf(set, rec) {
    set = set || {};
    const p = set.pump || {};
    const m = set.motor || {};
    const inv = set.inverter || {};
    return {
      suctionDia: set.suctionDia,
      dischargeDia: set.dischargeDia,
      motorPf: m.pf,
      motorEff: m.eff,
      inverterEff: inv.eff,
      pumpNo: pumpNoOf(set, rec),
      make: p.make,
      model: p.model,
      capacity: p.capacity,
      head: p.head,
      motorMake: m.make,
      motorModel: m.model,
      kW: m.kW,
      maxAmp: m.maxAmp,
      hz: inv.hz
    };
  }

  function findSet(ctx, id) {
    return (ctx.pumpSets || []).find(function (s) { return s.id === id; }) || null;
  }

  function perfDoc(rec, ctx) {
    const doc = newDoc('l');
    const set = specOf(findSet(ctx, rec.pumpSetId), rec);
    const C = calc();
    const points = (rec.points || []).slice(0, 5);
    while (points.length < 5) points.push({ n: points.length + 1, dh: '0' });
    const rows = points.map(function (pt) { return { pt: pt, r: C.calcPoint(pt, C.resolvePerformanceSpec(set)) }; });
    const built = C.performanceTable(points, set, null);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text('CHECKLIST FOR TESTING AND COMMISSIONING', 10, 10);
    doc.setFontSize(9);
    doc.text('PUMP PERFORMANCE TEST RECORD', 168, 10);

    doc.setFontSize(8);
    doc.setFont('helvetica', 'bold');
    doc.text('PROJECT', 10, 18);
    doc.text('LOCATION', 10, 23);
    doc.text('PUMP NO.', 10, 28);
    doc.setFont('helvetica', 'normal');
    doc.text(':  ' + txt(rec.projectTitle), 32, 18);
    doc.text(':  ' + txt(rec.location), 32, 23);
    doc.text(':  ' + txt(set.pumpNo), 32, 28);
    doc.setFont('helvetica', 'bold');
    doc.text('Date', 240, 18);
    doc.setFont('helvetica', 'normal');
    doc.text(':  ' + dmy(rec.date), 252, 18);

    const meta = [
      ['Pump make', set.make, 'Model', set.model, 'Capacity', txt(set.capacity) && txt(set.capacity) + ' m3/h', 'Head', txt(set.head) && txt(set.head) + ' m', 'Inverter Hz', txt(set.hz), 'Inverter eff.', effText(set.inverterEff)],
      ['Motor make', set.motorMake, 'Model', set.motorModel, 'Power', txt(set.kW) && txt(set.kW) + ' kW', 'Max amp', txt(set.maxAmp) && txt(set.maxAmp) + ' A', 'Motor P.F.', txt(set.motorPf), 'Motor eff.', effText(set.motorEff)]
    ];
    let y = 33;
    meta.forEach(function (line) {
      let x = 10;
      for (let i = 0; i < line.length; i += 2) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7);
        doc.text(line[i], x, y);
        doc.setFont('helvetica', 'normal');
        doc.text(': ' + txt(line[i + 1]), x + 20, y);
        x += i === 0 || i === 2 ? 48 : 42;
      }
      y += 5;
    });

    const widths = [8, 12, 12, 13, 13, 13, 13, 13, 14, 14, 16, 16, 12, 12, 16, 16, 15, 15];
    const grey = [232, 232, 232];
    const headFill = [220, 226, 234];
    let x = 8;
    y += 1;
    built.columns.forEach(function (col, i) {
      box(doc, x, y, widths[i], 8, col.label, { fill: headFill, bold: true, size: 5.5 });
      x += widths[i];
    });
    y += 8;
    built.rows.forEach(function (row) {
      x = 8;
      row.cells.forEach(function (cell, i) {
        const col = built.columns[i];
        box(doc, x, y, widths[i], 6.4, cell.pdf, { fill: col.meas ? grey : null, size: 6.5 });
        x += widths[i];
      });
      y += 6.4;
    });

    doc.setFillColor(232, 232, 232);
    doc.rect(8, y + 2, 4, 3, 'F');
    doc.setFontSize(7);
    doc.setTextColor(20);
    doc.text('Value measured at site. Pressures are metres of head. Calculated columns update from the sheet formulas, with g = 9.81.', 14, y + 4.4);

    y += 9;
    const sig = rec.signatures || {};
    sigBlock(doc, 8, y, 88, 'Carried out by (Contractor):', sig.contractor);
    let right = sigBlock(doc, 100, y, 88, 'Witnessed by (QP):', sig.witness);
    sigBlock(doc, 100, right + 2, 88, 'Acknowledged by (LAP):', sig.lap);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text('Formula:', 196, y + 2);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    const formulas = [
      'Water power (kW) = head (m) x flow (m3/h) x 9.81 / 3600',
      'Input power (kW) = V x A x 1.732 x power factor x inverter eff / 1000',
      'Overall efficiency = water power / input power',
      'Pump efficiency = overall efficiency / motor efficiency',
      'Velocity head (m) = (V2^2 - V1^2) / (2 x 9.81)'
    ];
    formulas.forEach(function (line, i) { doc.text(line, 196, y + 7 + i * 4); });
    pumpSketch(doc, 196, y + 30);
    doc.setFontSize(6);
    const eq = doc.splitTextToSize('H = (P2 - P1) + (H2 - H1) + (V2^2 - V1^2) / (2g), with pressures already in metres and g = 9.81.', 88);
    doc.text(eq, 196, y + 52);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text('Remarks:', 8, 178);
    doc.setFont('helvetica', 'normal');
    const remarks = doc.splitTextToSize(txt(rec.remarks) || '—', 170);
    doc.text(remarks.slice(0, 3), 28, 178);
    footer(doc);

    doc.addPage();
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text('Head Calculation', 10, 14);
    doc.setFontSize(9);
    doc.setFont('helvetica', 'normal');
    doc.text('Pump no. ' + txt(set.pumpNo) + '    ' + txt(rec.projectTitle), 70, 14);
    doc.setFont('helvetica', 'bold');
    doc.text('Suction dia.', 10, 24);
    doc.text('Discharge dia.', 10, 30);
    doc.setFont('helvetica', 'normal');
    doc.text(':  ' + txt(set.suctionDia) + ' mm', 42, 24);
    doc.text(':  ' + txt(set.dischargeDia) + ' mm', 42, 30);

    const h2 = ['No.', 'Flow Q (m3/h)', 'P1 (m)', 'P2 (m)', 'P2-P1 (m)', 'P2-P1 (m)', 'A1 (m2)', 'V1 (m/s)', 'A2 (m2)', 'V2 (m/s)', 'Velocity head (m)'];
    const w2 = [12, 28, 22, 22, 24, 24, 24, 24, 24, 24, 32];
    y = 36;
    x = 10;
    h2.forEach(function (h, i) {
      box(doc, x, y, w2[i], 10, h, { fill: headFill, bold: true, size: 6.5 });
      x += w2[i];
    });
    y += 10;
    rows.forEach(function (row) {
      const r = row.r;
      const vals = [
        txt(row.pt.n), nfix(C.num(row.pt.flowAvg), 1), nfix(C.num(row.pt.p1), 1), nfix(C.num(row.pt.p2), 1),
        nfix(r.dp, 2), nfix(r.dp, 2), nfix(r.a1, 4), nfix(r.v1, 2), nfix(r.a2, 4), nfix(r.v2, 2), nfix(r.vh, 2)
      ];
      x = 10;
      vals.forEach(function (v, i) {
        box(doc, x, y, w2[i], 7, v, { size: 7.5 });
        x += w2[i];
      });
      y += 7;
    });
    doc.setFontSize(7.5);
    doc.setTextColor(40);
    doc.text('The two P2-P1 columns are both discharge minus suction, as on the original head-calculation sheet. Velocity head uses g = 9.81.', 10, y + 8);
    pumpSketch(doc, 10, y + 16);
    const rawSet = findSet(ctx, rec.pumpSetId) || {};
    appendTargets(doc, rec, rawSet, y + 42);
    footer(doc);
    curveChartPage(doc, rec, rawSet, rows);
    manufacturerCurvePage(doc, ctx);
    return doc;
  }

  function alignDoc(rec, ctx) {
    const doc = newDoc('p');
    const set = specOf(findSet(ctx, rec.pumpSetId), rec);
    const C = calc();
    wordmark(doc, 12, 8);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(20);
    doc.text('PUMP ALIGNMENT CHECK', 70, 14);
    let y = 24;
    [
      ['PROJECT', rec.projectTitle],
      ['CONSULTANT', rec.consultant],
      ['DATE', dmy(rec.date)],
      ['PUMP NO.', set.pumpNo],
      ['PUMP MODEL', set.model],
      ['RATED POWER P2', txt(set.kW) && txt(set.kW) + ' kW']
    ].forEach(function (pair) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.text(pair[0], 12, y);
      doc.setFont('helvetica', 'normal');
      doc.text(':  ' + txt(pair[1]), 48, y);
      y += 5.5;
    });

    function table(title, data, x) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.text(title, x, y);
      const yy = y + 2;
      box(doc, x, yy, 22, 7, 'Point', { fill: [220, 226, 234], bold: true });
      box(doc, x + 22, yy, 28, 7, 'Top (mm)', { fill: [220, 226, 234], bold: true });
      box(doc, x + 50, yy, 28, 7, 'Side (mm)', { fill: [220, 226, 234], bold: true });
      'ABCD'.split('').forEach(function (pt, i) {
        const cell = (data && data[pt]) || {};
        const topOver = C.overAlign(cell.top);
        const sideOver = C.overAlign(cell.side);
        const rowY = yy + 7 + i * 7;
        box(doc, x, rowY, 22, 7, pt, { bold: true });
        box(doc, x + 22, rowY, 28, 7, txt(cell.top), { color: topOver ? [176, 30, 36] : 20 });
        box(doc, x + 50, rowY, 28, 7, txt(cell.side), { color: sideOver ? [176, 30, 36] : 20 });
      });
    }
    y += 3;
    const top = y;
    table('PARALLEL ALIGNMENT (mm)', rec.parallel, 12);
    y = top;
    table('ANGULAR ALIGNMENT (mm)', rec.angular, 112);
    y = top + 48;
    doc.setFontSize(8);
    doc.setTextColor(20);
    doc.setFont('helvetica', 'bold');
    doc.text('Tolerance permissible 0.25 mm (parallel and angular). A reading past 0.25 mm is shown in red.', 12, y);

    y += 8;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text('PROCEDURE', 12, y);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    const steps = [
      'Parallel: dial gauge arrangement as shown in the sketch. Rotate the pump coupling 360 degrees and record four points, A B C D.',
      'Angular: dial gauge arrangement as shown. Insert the pin and bush into the coupling, bring the pump and motor together, and record four points.',
      'The two readings at each point are Top and Side, in millimetres.'
    ];
    let sy = y + 5;
    steps.forEach(function (s) {
      const lines = doc.splitTextToSize(s, 110);
      doc.text(lines, 12, sy);
      sy += lines.length * 4 + 1.5;
    });
    doc.setDrawColor(40);
    doc.setLineWidth(0.3);
    doc.circle(160, y + 18, 11);
    doc.setFontSize(8);
    doc.text('A', 158.2, y + 4);
    doc.text('B', 174, y + 19);
    doc.text('C', 158.2, y + 33);
    doc.text('D', 142, y + 19);
    doc.setFontSize(7);
    doc.text('Coupling, viewed on end', 138, y + 38);

    y = ensure(doc, Math.max(sy, y + 44) + 4, 96);
    const sig = rec.signatures || {};
    const a = sigBlock(doc, 12, y, 90, 'Carried out by (Contractor):', sig.contractor);
    const b = sigBlock(doc, 112, y, 86, 'Witnessed by (QP):', sig.witness);
    sigBlock(doc, 112, b + 8, 86, 'Acknowledged by (LAP):', sig.lap);
    footer(doc);
    return doc;
  }

  function vibDoc(rec, ctx) {
    const doc = newDoc('p');
    const C = calc();
    wordmark(doc, 12, 8);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(20);
    doc.text('VIBRATION, BEARING TEMPERATURE AND NOISE', 68, 14);
    doc.setFontSize(9);
    doc.setFont('helvetica', 'bold');
    doc.text('PROJECT', 12, 24);
    doc.text('CONSULTANT', 12, 29);
    doc.text('DATE', 140, 24);
    doc.setFont('helvetica', 'normal');
    doc.text(':  ' + txt(rec.projectTitle), 40, 24);
    doc.text(':  ' + txt(rec.consultant), 40, 29);
    doc.text(':  ' + dmy(rec.date), 155, 24);

    let y = 34;
    const pumps = rec.pumps || [];
    const cols = [10, 46, 16, 16, 16, 22, 28];
    const heads = ['No.', 'Part', 'X', 'Y', 'Z', 'Bearing temp.', 'Noise (dB)'];
    pumps.forEach(function (pump) {
      const set = specOf(findSet(ctx, pump.pumpSetId), pump);
      if (y > 230) { footer(doc); doc.addPage(); y = 16; }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(20);
      doc.text('PUMP NO. :  ' + txt(set.pumpNo) + (set.model ? '    ' + set.model : ''), 12, y);
      y += 2;
      let x = 12;
      heads.forEach(function (h, i) {
        box(doc, x, y, cols[i], 8, h, { fill: [220, 226, 234], bold: true, size: 6 });
        x += cols[i];
      });
      y += 8;
      C.VIB_PARTS.forEach(function (part, i) {
        const cell = (pump.parts && pump.parts[i]) || {};
        const hot = part.temp && C.overTemp(cell.temp);
        const vals = [
          String(i + 1),
          part.label,
          txt(cell.x),
          txt(cell.y),
          txt(cell.z),
          part.temp ? txt(cell.temp) : '—',
          i === 0 ? txt(pump.noise) : (i === 2 ? txt(pump.noise) : '—')
        ];
        x = 12;
        vals.forEach(function (v, c) {
          box(doc, x, y, cols[c], 6.2, v, { size: 7, color: c === 5 && hot ? [176, 30, 36] : 20 });
          x += cols[c];
        });
        y += 6.2;
      });
      y += 4;
    });
    doc.setFontSize(7.5);
    doc.setTextColor(40);
    doc.text('Bearing temperature limit: below 70 deg C. Vibration and noise have no pass/fail limit on this form. Noise is one reading per pump, 1 m from the pump set.', 12, y + 2);
    y = ensure(doc, y + 8, 96);
    const sig = rec.signatures || {};
    sigBlock(doc, 12, y, 90, 'Carried out by (Contractor):', sig.contractor);
    const b = sigBlock(doc, 112, y, 86, 'Witnessed by (QP):', sig.witness);
    sigBlock(doc, 112, b + 8, 86, 'Acknowledged by (LAP):', sig.lap);
    footer(doc);
    return doc;
  }

  function earthDoc(rec, ctx) {
    const doc = newDoc('p');
    wordmark(doc, 12, 8);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(20);
    doc.text('EARTHING TEST REPORT', 70, 14);
    doc.setFontSize(9);
    doc.text('PROJECT', 12, 24);
    doc.text('CONSULTANT', 12, 29);
    doc.text('DATE', 140, 24);
    doc.setFont('helvetica', 'normal');
    doc.text(':  ' + txt(rec.projectTitle), 42, 24);
    doc.text(':  ' + txt(rec.consultant), 42, 29);
    doc.text(':  ' + dmy(rec.date), 155, 24);

    const C = calc();
    const cols = [12, 52, 32, 42, 36];
    const heads = ['Item', 'Location', 'Position', 'Reading (ohm)', 'Limit'];
    const red = [190, 40, 55];
    function headRow(y) {
      let x = 14;
      heads.forEach(function (h, i) {
        box(doc, x, y, cols[i], 7, h, { fill: [220, 226, 234], bold: true, size: 8 });
        x += cols[i];
      });
      return y + 7;
    }
    let y = headRow(34);
    const rows = rec.rows && rec.rows.length ? rec.rows : [];
    rows.forEach(function (row, i) {
      if (y > 250) {
        footer(doc);
        doc.addPage();
        wordmark(doc, 12, 8);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(10);
        doc.text('EARTHING TEST REPORT (continued)', 70, 14);
        y = headRow(20);
      }
      const over = C.overEarthOhm(row.location, row.ohm);
      const reading = txt(row.ohm) + (over ? '  Over limit' : '');
      const vals = [String(i + 1), txt(row.location), txt(row.position), reading, C.earthOhmLimitText(row.location)];
      let x = 14;
      vals.forEach(function (v, c) {
        box(doc, x, y, cols[c], 6.4, v, { size: 8, color: over && (c === 3 || c === 4) ? red : 20 });
        x += cols[c];
      });
      y += 6.4;
    });
    y += 6;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text('Remarks:', 14, y);
    doc.setFont('helvetica', 'normal');
    const lines = doc.splitTextToSize(txt(rec.remarks) || '—', 160);
    doc.text(lines.slice(0, 4), 36, y);
    y = ensure(doc, y + Math.max(8, lines.slice(0, 4).length * 4 + 4), 100);
    const sig = rec.signatures || {};
    const a = sigBlock(doc, 14, y, 90, 'Carried out by:', sig.contractor);
    const b = sigBlock(doc, 112, y, 86, 'Verified by (M&E Consultant):', sig.witness);
    sigBlock(doc, 112, b + 8, 86, 'Acknowledged by (Lembaga Air Perak):', sig.lap);
    footer(doc);
    return doc;
  }

  function earthDrawingPages(doc, ctx) {
    const drawings = (ctx && ctx.earthDrawings) || [];
    drawings.forEach(function (d) {
      if (!d) return;
      try {
        doc.addPage();
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(14);
        doc.setTextColor(20);
        const caption = txt(d.caption) || 'Site plan';
        doc.text(caption, 14, 16);
        const pins = (d.pins || []).filter(Boolean);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        doc.text(pins.length ? ('Marked: ' + pins.join(', ')) : 'No earth points marked on this drawing.', 14, 22);
        const pageW = doc.internal.pageSize.getWidth();
        const pageH = doc.internal.pageSize.getHeight();
        const maxW = pageW - 28;
        const maxH = pageH - 48;
        let w = maxW, h = maxH;
        if (d.dataUrl) {
          try {
            const props = doc.getImageProperties(d.dataUrl);
            if (props && props.width && props.height) {
              const ratio = props.width / props.height;
              h = w / ratio;
              if (h > maxH) { h = maxH; w = h * ratio; }
            }
          } catch (e) { /* use the full frame if the size cannot be read */ }
          const x = 14 + (maxW - w) / 2;
          doc.addImage(d.dataUrl, 'JPEG', x, 26, w, h, undefined, 'FAST');
        } else {
          doc.setFontSize(10);
          doc.text('This drawing is not on this phone.', 14, 36);
        }
        footer(doc);
      } catch (e) { /* skip a drawing page that will not embed */ }
    });
  }

  function targetRows(rec, rawSet) {
    const C = calc();
    const pts = rec.points || [];
    const used = pts.filter(function (p) { return p && p.targetFlow !== '' && p.targetFlow != null; });
    if (used.length) {
      return used.map(function (p) {
        return { percent: p.targetPercent, flow: p.targetFlow, head: p.expectedHead, eff: p.expectedEff };
      });
    }
    const curve = (rawSet && rawSet.curve) || {};
    const pump = (rawSet && rawSet.pump) || {};
    let rated = C.num(rec.ratedFlow);
    if (rated === null) rated = C.num(curve.ratedFlow);
    if (rated === null) rated = C.num(pump.capacity);
    const recs = C.recommendFlows({
      ratedFlow: rated,
      percents: rec.flowPercents,
      points: curve.points,
      minFlow: curve.minFlow,
      maxFlow: curve.maxFlow
    });
    return recs.flows || [];
  }

  function appendTargets(doc, rec, rawSet, y) {
    const rows = targetRows(rec, rawSet).filter(function (r) { return r.flow !== '' && r.flow != null; });
    if (!rows.length) return;
    const heads = ['%', 'Target flow', 'Expected head', 'Expected eff.'];
    const widths = [18, 40, 40, 40];
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(20);
    doc.text('Recommended test points', 10, y);
    y += 2;
    let x = 10;
    heads.forEach(function (h, i) {
      box(doc, x, y, widths[i], 7, h, { fill: [220, 226, 234], bold: true, size: 7 });
      x += widths[i];
    });
    y += 7;
    rows.forEach(function (r) {
      const vals = [
        r.percent != null && r.percent !== '' ? txt(r.percent) : '',
        txt(r.flow),
        r.head != null && r.head !== '' ? txt(r.head) : '',
        r.eff != null && r.eff !== '' ? txt(r.eff) : ''
      ];
      x = 10;
      vals.forEach(function (v, i) {
        box(doc, x, y, widths[i], 6.2, v, { size: 8 });
        x += widths[i];
      });
      y += 6.2;
    });
  }

  function curveChartPage(doc, rec, rawSet, calcRows) {
    const C = calc();
    const curve = rawSet && rawSet.curve;
    const pts = C.curvePoints(curve && curve.points);
    if (pts.length < 2) return;
    const measured = (calcRows || []).map(function (row) {
      const q = C.num(row.pt.flowAvg);
      if (q === null || row.r.head === null) return null;
      return { flow: q, head: row.r.head };
    }).filter(Boolean);
    doc.addPage();
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(20);
    doc.text('Pump curve', 14, 16);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    const sub = [
      curve.pumpModel || '',
      curve.ratedFlow != null && curve.ratedFlow !== '' ? ('rated ' + curve.ratedFlow + ' m3/h') : '',
      curve.ratedHead != null && curve.ratedHead !== '' ? ('at ' + curve.ratedHead + ' m') : '',
      curve.notes || ''
    ].filter(Boolean).join('  ·  ');
    const subLines = doc.splitTextToSize(sub || 'Q-H from the saved curve', 260);
    doc.text(subLines.slice(0, 2), 14, 22);

    const targets = targetRows(rec, rawSet).map(function (r, i) {
      const q = C.num(r.flow);
      const hv = C.num(r.head);
      if (q === null || hv === null) return null;
      return { n: i + 1, flow: q, head: hv, percent: C.num(r.percent) };
    }).filter(Boolean);
    let dutyAt = -1;
    let dutyBest = Infinity;
    targets.forEach(function (t, i) {
      if (t.percent === null) return;
      const d = Math.abs(t.percent - 100);
      if (d < dutyBest) { dutyBest = d; dutyAt = i; }
    });
    if (dutyBest > 2) dutyAt = -1;
    const plot = { x: 28, y: 36, w: doc.internal.pageSize.getWidth() - 50, h: 112 };
    const qs = pts.map(function (p) { return p.flow; })
      .concat(measured.map(function (m) { return m.flow; }))
      .concat(targets.map(function (t) { return t.flow; }));
    const hs = pts.map(function (p) { return p.head; })
      .concat(measured.map(function (m) { return m.head; }))
      .concat(targets.map(function (t) { return t.head; }));
    let minQ = Math.min.apply(null, qs);
    let maxQ = Math.max.apply(null, qs);
    let minH = Math.min.apply(null, hs.concat([0]));
    let maxH = Math.max.apply(null, hs);
    if (maxQ - minQ < 1e-6) maxQ = minQ + 1;
    if (maxH - minH < 1e-6) maxH = minH + 1;
    const padQ = (maxQ - minQ) * 0.06;
    const padH = (maxH - minH) * 0.08;
    minQ -= padQ;
    maxQ += padQ;
    minH = Math.max(0, minH - padH);
    maxH += padH;
    const X = function (q) { return plot.x + (q - minQ) / (maxQ - minQ) * plot.w; };
    const Y = function (h) { return plot.y + plot.h - (h - minH) / (maxH - minH) * plot.h; };

    function niceTicks(min, max) {
      const span = max - min;
      if (!(span > 0)) return [min];
      const raw = span / 4;
      const pow = Math.pow(10, Math.floor(Math.log10(raw)));
      const n = raw / pow;
      const step = (n > 5 ? 10 : n > 2 ? 5 : n > 1 ? 2 : 1) * pow;
      const ticks = [];
      let v = Math.ceil((min - step * 1e-6) / step) * step;
      if (v < min - span * 0.02) v += step;
      for (let i = 0; i < 8 && v <= max + span * 0.001; i++, v += step) {
        if (v >= min - span * 0.02) ticks.push(Math.round(v * 1000) / 1000);
      }
      return ticks;
    }
    function tickLabel(v) {
      if (Math.abs(v) >= 100 || Math.abs(v - Math.round(v)) < 0.05) return String(Math.round(v));
      return (Math.round(v * 10) / 10).toFixed(1);
    }
    const xTicks = niceTicks(minQ, maxQ);
    const yTicks = niceTicks(minH, maxH);
    doc.setDrawColor(226);
    doc.setLineWidth(0.15);
    xTicks.forEach(function (v) {
      const x = X(v);
      doc.line(x, plot.y, x, plot.y + plot.h);
    });
    yTicks.forEach(function (v) {
      const y = Y(v);
      doc.line(plot.x, y, plot.x + plot.w, y);
    });
    doc.setDrawColor(160);
    doc.setLineWidth(0.25);
    doc.rect(plot.x, plot.y, plot.w, plot.h);
    doc.setDrawColor(90);
    doc.setLineWidth(0.2);
    xTicks.forEach(function (v) {
      const x = X(v);
      doc.line(x, plot.y + plot.h, x, plot.y + plot.h + 1.1);
    });
    yTicks.forEach(function (v) {
      const y = Y(v);
      doc.line(plot.x - 1.1, y, plot.x, y);
    });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(70);
    xTicks.forEach(function (v) { doc.text(tickLabel(v), X(v), plot.y + plot.h + 4.2, { align: 'center' }); });
    yTicks.forEach(function (v) { doc.text(tickLabel(v), plot.x - 1.8, Y(v) + 0.9, { align: 'right' }); });
    doc.setDrawColor(20, 90, 160);
    doc.setLineWidth(0.7);
    for (let i = 1; i < pts.length; i++) {
      doc.line(X(pts[i - 1].flow), Y(pts[i - 1].head), X(pts[i].flow), Y(pts[i].head));
    }
    doc.setFillColor(176, 30, 36);
    measured.forEach(function (m) { doc.circle(X(m.flow), Y(m.head), 1.4, 'F'); });
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    const markX = targets.map(function (t) { return X(t.flow); });
    targets.forEach(function (t, i) {
      const x = X(t.flow);
      const y = Y(t.head);
      const duty = i === dutyAt;
      doc.setFillColor(duty ? 176 : 20, duty ? 30 : 90, duty ? 36 : 160);
      doc.circle(x, y, duty ? 1.7 : 1.35, 'F');
      if (duty) {
        doc.setDrawColor(176, 30, 36);
        doc.setLineWidth(0.45);
        doc.circle(x, y, 2.6, 'S');
      }
      const flowText = tickLabel(t.flow);
      let nearest = Infinity;
      markX.forEach(function (ox, j) { if (j !== i) nearest = Math.min(nearest, Math.abs(ox - x)); });
      const withFlow = t.n + '  ' + flowText;
      const showFlow = nearest >= withFlow.length * 1.45 + 1.5;
      const label = showFlow ? withFlow : String(t.n);
      doc.setTextColor(duty ? 176 : 20, duty ? 30 : 70, duty ? 36 : 120);
      let ly = y - 3.4;
      if (ly < plot.y + 2.5) ly = y + 4.2;
      const half = label.length * 0.75;
      let lx = x;
      let align = 'center';
      if (x + half > plot.x + plot.w - 1) { lx = x - 1.6; align = 'right'; }
      else if (x - half < plot.x + 1) { lx = x + 1.6; align = 'left'; }
      doc.text(label, lx, ly, { align: align });
    });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(20);
    doc.text('Flow (m3/h)', plot.x + plot.w / 2, plot.y + plot.h + 9, { align: 'center' });
    doc.text('Head (m)', plot.x, plot.y - 3);
    doc.setTextColor(20, 90, 160);
    doc.text('Curve', plot.x, plot.y + plot.h + 14.5);
    doc.setTextColor(20, 70, 120);
    doc.text(targets.length ? 'Targets 1-5. Ring marks the rated flow.' : '', plot.x + 22, plot.y + plot.h + 14.5);
    doc.setTextColor(176, 30, 36);
    doc.text(measured.length ? 'Measured points' : 'Measured points appear once flow and head are filled in', plot.x, plot.y + plot.h + 19.5);
    footer(doc);
  }

  function manufacturerCurvePage(doc, ctx) {
    const image = ctx && ctx.manufacturerCurve;
    if (!image) return;
    try {
      doc.addPage();
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(14);
      doc.setTextColor(20);
      doc.text('Test points on manufacturer curve', 14, 16);
      const pageW = doc.internal.pageSize.getWidth();
      const pageH = doc.internal.pageSize.getHeight();
      const maxW = pageW - 28;
      const maxH = pageH - 40;
      let w = maxW, h = maxH;
      try {
        const props = doc.getImageProperties(image);
        if (props && props.width && props.height) {
          const ratio = props.width / props.height;
          h = w / ratio;
          if (h > maxH) { h = maxH; w = h * ratio; }
        }
      } catch (e) { /* use the full frame if the size cannot be read */ }
      doc.addImage(image, 'JPEG', 14, 22, w, h, undefined, 'FAST');
      footer(doc);
    } catch (e) { /* skip the page if the marked image will not embed */ }
  }

  function whenTaken(t) {
    const d = new Date(t);
    if (!t || isNaN(d.getTime())) return '';
    try {
      return new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Kuala_Lumpur',
        day: '2-digit', month: 'short', year: 'numeric',
        hour: '2-digit', minute: '2-digit'
      }).format(d);
    } catch (e) {
      return d.toISOString();
    }
  }

  function liveBox(doc, x, y, w, h, text, opt) {
    box(doc, x, y, w, h, text, opt);
  }

  function appendLiveResults(doc, rec) {
    const C = calc();
    const margin = 12;
    const amber = [180, 110, 20];
    doc.addPage();
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(20);
    doc.text('Results', margin, 16);
    let y = 24;

    function ensureY(need) {
      const pageH = doc.internal.pageSize.getHeight();
      if (y + need <= pageH - 16) return;
      footer(doc);
      doc.addPage();
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(14);
      doc.setTextColor(20);
      doc.text('Results (continued)', margin, 16);
      y = 24;
    }

    if (rec.type === 'vib') {
      C.vibrationTable(rec).forEach(function (pump) {
        ensureY(28);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(11);
        doc.setTextColor(20);
        doc.text('Pump ' + pump.pump, margin, y);
        y += 3;
        const cols = [52, 22, 22, 22, 22, 28];
        const heads = ['Position', 'X', 'Y', 'Z', 'Max', 'Temp'];
        let x = margin;
        heads.forEach(function (h, i) {
          liveBox(doc, x, y, cols[i], 7, h, { fill: [220, 226, 234], bold: true, size: 7 });
          x += cols[i];
        });
        y += 7;
        pump.rows.forEach(function (row) {
          ensureY(8);
          const vals = [row.label, row.x, row.y, row.z, row.max, row.hasTemp ? row.temp : ''];
          x = margin;
          vals.forEach(function (v, i) {
            liveBox(doc, x, y, cols[i], 6.4, v, { size: 7, color: i === 5 && row.hot ? amber : 20 });
            x += cols[i];
          });
          y += 6.4;
        });
        y += 5;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        doc.setTextColor(20);
        doc.text('Noise ' + (pump.noise ? pump.noise + ' dB' : ''), margin, y);
        y += 8;
      });
    } else if (rec.type === 'align') {
      const table = C.alignmentTable(rec);
      ['parallel', 'angular'].forEach(function (name) {
        const block = table[name];
        ensureY(40);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(11);
        doc.setTextColor(20);
        doc.text(block.title, margin, y);
        y += 3;
        const cols = [28, 36, 36];
        let x = margin;
        ['Point', 'Top (mm)', 'Side (mm)'].forEach(function (h, i) {
          liveBox(doc, x, y, cols[i], 7, h, { fill: [220, 226, 234], bold: true, size: 7 });
          x += cols[i];
        });
        y += 7;
        block.rows.forEach(function (row) {
          x = margin;
          liveBox(doc, x, y, cols[0], 6.4, row.pt, { size: 7, bold: true });
          liveBox(doc, x + cols[0], y, cols[1], 6.4, row.top, { size: 7, color: row.topPeak ? amber : 20, fill: row.topPeak ? [255, 236, 210] : null });
          liveBox(doc, x + cols[0] + cols[1], y, cols[2], 6.4, row.side, { size: 7, color: row.sidePeak ? amber : 20, fill: row.sidePeak ? [255, 236, 210] : null });
          y += 6.4;
        });
        y += 5;
        if (block.largest) {
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(9);
          doc.setTextColor(20);
          doc.text('Largest offset ' + block.largest.text + ' mm at ' + block.largest.pt + ' ' + (block.largest.side === 'top' ? 'Top' : 'Side') + '.', margin, y);
          y += 8;
        } else {
          y += 4;
        }
      });
    } else if (rec.type === 'earth') {
      const table = C.earthingTable(rec);
      const red = [190, 40, 55];
      const cols = [12, 50, 32, 42, 38];
      let x = margin;
      ['No.', 'Location', 'Position', 'Ohm', 'Limit'].forEach(function (h, i) {
        liveBox(doc, x, y, cols[i], 7, h, { fill: [220, 226, 234], bold: true, size: 7 });
        x += cols[i];
      });
      y += 7;
      table.rows.forEach(function (row) {
        ensureY(8);
        x = margin;
        const ohmText = row.ohm + (row.over ? ' Over limit' : '');
        liveBox(doc, x, y, cols[0], 6.4, String(row.n), { size: 7 });
        liveBox(doc, x + cols[0], y, cols[1], 6.4, row.location, { size: 7 });
        liveBox(doc, x + cols[0] + cols[1], y, cols[2], 6.4, row.position, { size: 7 });
        liveBox(doc, x + cols[0] + cols[1] + cols[2], y, cols[3], 6.4, ohmText, {
          size: 7,
          color: row.over ? red : (row.peak ? amber : 20),
          fill: row.over ? [255, 228, 230] : (row.peak ? [255, 236, 210] : null)
        });
        liveBox(doc, x + cols[0] + cols[1] + cols[2] + cols[3], y, cols[4], 6.4, row.limitText, {
          size: 7,
          color: row.over ? red : 20
        });
        y += 6.4;
      });
      if (table.highest != null) {
        y += 6;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        doc.setTextColor(20);
        doc.text('Highest reading ' + table.highest + ' ohm.', margin, y);
      }
    }
    footer(doc);
  }

  function appendPointMedia(doc, groups) {
    const list = (groups || []).filter(function (g) { return g && g.items && g.items.length; });
    if (!list.length) return;
    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();
    const cols = pageW > 250 ? 3 : 2;
    const margin = 12;
    const gap = 4;
    const colW = (pageW - margin * 2 - gap * (cols - 1)) / cols;
    const imgH = cols === 3 ? 46 : 62;
    const cellH = imgH + 14;
    let opened = false;
    function newPage(continued) {
      if (opened) footer(doc);
      doc.addPage();
      opened = true;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(14);
      doc.setTextColor(20);
      doc.text(continued ? 'Test point photos (continued)' : 'Test point photos', margin, 16);
      return 22;
    }
    let y = newPage(false);
    list.forEach(function (group) {
      const photos = [];
      const videos = [];
      (group.items || []).forEach(function (m) {
        if (!m) return;
        if (String(m.type || '').indexOf('video/') === 0) videos.push(m);
        else if (m.dataUrl && String(m.type || '').indexOf('image/') === 0) photos.push(m);
      });
      if (!photos.length && !videos.length) return;
      if (y + 10 > pageH - 16) y = newPage(true);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(20);
      const heading = txt(group.label) || ('Point ' + txt(group.n));
      doc.text(heading, margin, y);
      y += 6;
      let col = 0;
      photos.forEach(function (ph) {
        if (col === 0 && y + cellH > pageH - 16) y = newPage(true);
        const x = margin + col * (colW + gap);
        try { doc.addImage(ph.dataUrl, 'JPEG', x, y, colW, imgH); }
        catch (e) { /* a bad image still leaves its label */ }
        doc.setDrawColor(180);
        doc.setLineWidth(0.15);
        doc.rect(x, y, colW, imgH);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        doc.setTextColor(20);
        doc.text(heading, x, y + imgH + 4);
        col += 1;
        if (col === cols) { col = 0; y += cellH; }
      });
      if (col !== 0) y += cellH;
      if (videos.length) {
        if (y + 6 > pageH - 16) y = newPage(true);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        doc.setTextColor(20);
        videos.forEach(function (v) {
          const name = txt(v.name) || txt(v.caption) || 'Video';
          const line = heading + ': ' + name;
          const lines = doc.splitTextToSize(line, pageW - margin * 2);
          if (y + lines.length * 4 > pageH - 16) y = newPage(true);
          doc.text(lines, margin, y);
          y += lines.length * 4 + 1.5;
        });
        y += 4;
      } else {
        y += 4;
      }
    });
    footer(doc);
  }

  function appendMedia(doc, items) {
    const photos = [];
    const videos = [];
    (items || []).forEach(function (m) {
      if (!m || m.kind === 'curve') return;
      if (String(m.type || '').indexOf('video/') === 0) videos.push(m);
      else if (m.dataUrl && String(m.type || '').indexOf('image/') === 0) photos.push(m);
    });
    if (!photos.length && !videos.length) return;
    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();
    const cols = pageW > 250 ? 3 : 2;
    const margin = 12;
    const gap = 4;
    const colW = (pageW - margin * 2 - gap * (cols - 1)) / cols;
    const imgH = cols === 3 ? 46 : 62;
    const cellH = imgH + 14;
    let opened = false;
    function newPage(continued) {
      if (opened) footer(doc);
      doc.addPage();
      opened = true;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(14);
      doc.setTextColor(20);
      doc.text(continued ? 'Photos (continued)' : 'Photos', margin, 16);
      return 22;
    }
    let y = newPage(false);
    let col = 0;
    photos.forEach(function (ph) {
      if (col === 0 && y + cellH > pageH - 16) y = newPage(true);
      const x = margin + col * (colW + gap);
      try { doc.addImage(ph.dataUrl, 'JPEG', x, y, colW, imgH); }
      catch (e) { /* a bad image still leaves its caption */ }
      doc.setDrawColor(180);
      doc.setLineWidth(0.15);
      doc.rect(x, y, colW, imgH);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(20);
      const cap = doc.splitTextToSize(txt(ph.caption) || 'Photo', colW - 1);
      doc.text(cap.slice(0, 2), x, y + imgH + 4);
      col += 1;
      if (col === cols) { col = 0; y += cellH; }
    });
    if (col !== 0) y += cellH;
    if (videos.length) {
      if (y > pageH - 28) y = newPage(true);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(20);
      doc.text('Videos (not printed)', margin, y);
      y += 5;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      videos.forEach(function (v) {
        const line = (txt(v.caption) || 'Video') + (whenTaken(v.takenAt) ? ' — ' + whenTaken(v.takenAt) : '');
        const lines = doc.splitTextToSize(line, pageW - margin * 2);
        if (y + lines.length * 4 > pageH - 14) y = newPage(true);
        doc.text(lines, margin, y);
        y += lines.length * 4 + 1.5;
      });
    }
    footer(doc);
  }

  function build(rec, ctx) {
    ctx = ctx || {};
    let doc;
    if (rec.type === 'perf') doc = perfDoc(rec, ctx);
    else if (rec.type === 'align') doc = alignDoc(rec, ctx);
    else if (rec.type === 'vib') doc = vibDoc(rec, ctx);
    else if (rec.type === 'earth') doc = earthDoc(rec, ctx);
    else throw new Error('Unknown test type');
    if (rec.type !== 'perf') appendLiveResults(doc, rec);
    appendPointMedia(doc, ctx.pointMedia || []);
    if (rec.type === 'earth') earthDrawingPages(doc, ctx);
    appendMedia(doc, ctx.media || []);
    return doc;
  }

  globalThis.IHTPDF = {
    build: build,
    COMPANY: COMPANY,
    ADDR: ADDR,
    TEL: TEL
  };
})();
