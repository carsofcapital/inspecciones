// Genera el PDF final sobre la plantilla: escribe los datos en su sitio, marca las casillas,
// coloca croquis y firma, añade las páginas de fotos y numera las páginas.
// Funciona en el navegador (window.PDFLib) y en Node (para pruebas), sin acceso a la red.
(function (root) {
  'use strict';

  const WINANSI_EXTRA = new Set([0x20AC, 0x201A, 0x0192, 0x201E, 0x2026, 0x2020, 0x2021, 0x02C6, 0x2030, 0x0160,
    0x2039, 0x0152, 0x017D, 0x2018, 0x2019, 0x201C, 0x201D, 0x2022, 0x2013, 0x2014, 0x02DC, 0x2122, 0x0161,
    0x203A, 0x0153, 0x017E, 0x0178]);
  const REPL = { '\u2300': 'Ø', '\u2212': '-', '\u2248': '~', '\u2265': '>=', '\u2264': '<=', '\u2010': '-', '\u2011': '-',
    '\u00A0': ' ', '\u2009': ' ', '\u202F': ' ', '\t': ' ', '\u2192': '->', '\u2190': '<-', '\u00B4': "'" };

  // Las fuentes estándar del PDF solo admiten el juego WinAnsi: se sustituye lo que no cabe.
  function limpiar(s) {
    s = String(s ?? '').normalize('NFC');
    let out = '';
    for (const ch of s) {
      if (REPL[ch] !== undefined) { out += REPL[ch]; continue; }
      const c = ch.codePointAt(0);
      if (ch === '\n') out += ch;
      else if ((c >= 0x20 && c <= 0x7E) || (c >= 0xA1 && c <= 0xFF) || WINANSI_EXTRA.has(c)) out += ch;
      else if (c < 0x20) out += ' ';
      else out += '?';
    }
    return out;
  }

  function fmtFecha(v) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v || '');
    return m ? `${m[3]}/${m[2]}/${m[1]}` : (v || '');
  }

  function valorTexto(f, v) {
    if (v === undefined || v === null) return '';
    if (f.t === 'date') return fmtFecha(v);
    if (f.t === 'upper') return String(v).toUpperCase().trim();
    return String(v).trim();
  }

  function partirLineas(texto, font, size, maxW) {
    const out = [];
    for (const par of texto.split('\n')) {
      const words = par.split(/ +/);
      let line = '';
      for (let w of words) {
        while (font.widthOfTextAtSize(w, size) > maxW && w.length > 1) { // palabra más larga que la línea
          let i = w.length - 1;
          while (i > 1 && font.widthOfTextAtSize(w.slice(0, i), size) > maxW) i--;
          if (line) { out.push(line); line = ''; }
          out.push(w.slice(0, i));
          w = w.slice(i);
        }
        const cand = line ? line + ' ' + w : w;
        if (font.widthOfTextAtSize(cand, size) <= maxW) line = cand;
        else { out.push(line); line = w; }
      }
      out.push(line);
    }
    while (out.length && out[out.length - 1] === '') out.pop();
    return out;
  }

  async function generarPdf(rec, deps, opts) {
    const L = (opts && opts.PDFLib) || root.PDFLib;
    const S = (opts && opts.SCHEMA) || root.SCHEMA;
    const b64 = (opts && opts.plantillaB64) || root.PLANTILLA_B64;
    const { PDFDocument, StandardFonts, rgb, LineCapStyle } = L;

    const bytes = typeof atob === 'function'
      ? Uint8Array.from(atob(b64), c => c.charCodeAt(0))
      : Uint8Array.from(Buffer.from(b64, 'base64'));
    const doc = await PDFDocument.load(bytes);
    const helv = await doc.embedFont(StandardFonts.Helvetica);
    const bold = await doc.embedFont(StandardFonts.HelveticaBold);
    const pages = doc.getPages();
    const [PW, PH] = S.page;
    const M = 36, CW = PW - 2 * M;
    const INK = rgb(0.04, 0.13, 0.27);
    const NAVY = rgb(0x2F / 255, 0x4A / 255, 0x6B / 255);
    const LBL = rgb(0x45 / 255, 0x56 / 255, 0x6A / 255);
    const FOOT = rgb(0x8A / 255, 0x97 / 255, 0xA6 / 255);
    const BOX = rgb(0x87 / 255, 0x96 / 255, 0xA8 / 255);
    const WHITE = rgb(1, 1, 1);
    const v = rec.v || {};

    // ---------------------------------------------------------------- campos
    for (const [name, f] of Object.entries(S.fields)) {
      const page = pages[f.pg];
      if (f.t === 'check') {
        if (!v[name]) continue;
        const [x0, y0] = f.box;
        const pts = [[x0 + 2.0, y0 + 5.3], [x0 + 4.3, y0 + 2.6], [x0 + 8.5, y0 + 8.4]];
        for (let i = 1; i < pts.length; i++) {
          page.drawLine({ start: { x: pts[i - 1][0], y: pts[i - 1][1] }, end: { x: pts[i][0], y: pts[i][1] },
            thickness: 1.5, color: INK, lineCap: LineCapStyle.Round });
        }
        continue;
      }
      if (f.t === 'multi') continue;
      const txt = limpiar(valorTexto(f, v[name])).replace(/\n/g, ' ');
      if (!txt) continue;
      const [x0, y0, x1, y1] = f.r;
      const h = y1 - y0, maxW = x1 - x0 - 5;
      let size = h >= 15 ? 10 : 9;
      while (size > 6 && helv.widthOfTextAtSize(txt, size) > maxW) size -= 0.25;
      let s = txt;
      if (helv.widthOfTextAtSize(s, size) > maxW) {
        while (s.length > 1 && helv.widthOfTextAtSize(s + '…', size) > maxW) s = s.slice(0, -1);
        s += '…';
      }
      page.drawText(s, { x: x0 + 2.5, y: y0 + (h - size * 0.72) / 2, size, font: helv, color: INK });
    }

    // ---------------------------------------------------------------- observaciones
    const obsF = S.fields.observaciones;
    const obs = limpiar(valorTexto(obsF, v.observaciones));
    const resto = [];
    let obsSize = 10;
    if (obs) {
      const [x0, y0, x1, y1] = obsF.r;
      const maxW = x1 - x0 - 10, maxH = y1 - y0 - 10;
      let lines;
      for (obsSize of [10, 9.5, 9, 8.5]) {
        lines = partirLineas(obs, helv, obsSize, maxW);
        if (lines.length * obsSize * 1.28 <= maxH) break;
      }
      const lead = obsSize * 1.28;
      let cap = Math.floor(maxH / lead);
      if (lines.length > cap) cap -= 1; // deja sitio para el aviso de continuación
      lines.slice(0, cap).forEach((ln, i) => {
        pages[obsF.pg].drawText(ln, { x: x0 + 5, y: y1 - 5 - obsSize - i * lead + 1.5, size: obsSize, font: helv, color: INK });
      });
      if (lines.length > cap) {
        resto.push(...lines.slice(cap));
        pages[obsF.pg].drawText('(continúa en la página siguiente)', {
          x: x1 - 5 - helv.widthOfTextAtSize('(continúa en la página siguiente)', 8), y: y0 + 3, size: 8, font: helv, color: LBL });
      }
    }

    // ---------------------------------------------------------------- croquis y firma
    async function embed(img) {
      return img.type === 'jpg' ? doc.embedJpg(img.bytes) : doc.embedPng(img.bytes);
    }
    function contain(iw, ih, bw, bh) {
      const k = Math.min(bw / iw, bh / ih);
      return [iw * k, ih * k];
    }
    if (deps && deps.croquis) {
      const im = await embed(deps.croquis);
      const [x0, y0, x1, y1] = S.croquis.r;
      const [w, h] = contain(im.width, im.height, x1 - x0 - 3, y1 - y0 - 3);
      pages[S.croquis.pg].drawImage(im, { x: x0 + (x1 - x0 - w) / 2, y: y0 + (y1 - y0 - h) / 2, width: w, height: h });
    }
    if (deps && deps.firma) {
      const im = await embed(deps.firma);
      const [x0, y0, x1, y1] = S.firma.r;
      const [w, h] = contain(im.width, im.height, (x1 - x0) * 0.6, y1 - y0 - 6);
      pages[S.firma.pg].drawImage(im, { x: x0 + 10, y: y0 + (y1 - y0 - h) / 2, width: w, height: h });
    }

    // ---------------------------------------------------------------- páginas añadidas
    function cabecera(page, titulo, sub) {
      page.drawRectangle({ x: M - 4, y: PH - 52, width: CW + 8, height: 20, color: NAVY });
      page.drawText(titulo, { x: M + 3, y: PH - 46, size: 11, font: bold, color: WHITE });
      if (sub) page.drawText(sub, { x: M, y: PH - 66, size: 8.5, font: helv, color: LBL });
    }
    const exp = limpiar(valorTexto(S.fields.expediente, v.expediente));
    const dir = limpiar(valorTexto(S.fields.direccion, v.direccion));
    const fins = fmtFecha(v.fecha_inspeccion || v.fecha || '');
    let sub = [exp && 'Expediente: ' + exp, dir && 'Dirección: ' + dir, fins && 'Fecha: ' + fins].filter(Boolean).join('  ·  ');
    while (sub && helv.widthOfTextAtSize(sub, 8.5) > CW) sub = sub.slice(0, -2) + '…';

    let insertAt = obsF.pg + 1;
    if (resto.length) {
      const lead = obsSize * 1.28;
      let i = 0;
      while (i < resto.length) {
        const p = doc.insertPage(insertAt++, [PW, PH]);
        cabecera(p, 'OBSERVACIONES (continuación)', sub);
        let y = PH - 90;
        while (i < resto.length && y > 50) {
          p.drawText(resto[i++], { x: M + 4, y, size: obsSize, font: helv, color: INK });
          y -= lead;
        }
      }
    }

    const fotos = (deps && deps.fotos) || [];
    if (fotos.length) {
      const top = PH - 84, bottom = 40, gap = 16;
      const slotH = (top - bottom - gap) / 2;
      for (let i = 0; i < fotos.length; i += 2) {
        const p = doc.addPage([PW, PH]);
        cabecera(p, 'REPORTAJE FOTOGRÁFICO', sub);
        for (let j = 0; j < 2 && i + j < fotos.length; j++) {
          const fo = fotos[i + j];
          const im = await doc.embedJpg(fo.bytes);
          const slotTop = top - j * (slotH + gap);
          const capH = 26;
          const [w, h] = contain(im.width, im.height, CW, slotH - capH);
          const x = M + (CW - w) / 2, y = slotTop - (slotH - capH) + (slotH - capH - h) / 2;
          p.drawImage(im, { x, y, width: w, height: h });
          p.drawRectangle({ x, y, width: w, height: h, borderColor: BOX, borderWidth: 0.6 });
          const titulo = `Foto ${i + j + 1}`;
          const nota = limpiar(fo.nota || '').replace(/\n/g, ' ').trim();
          const yc = slotTop - slotH + capH - 12;
          p.drawText(titulo, { x: M, y: yc, size: 9.5, font: bold, color: INK });
          if (nota) {
            const x2 = M + bold.widthOfTextAtSize(titulo, 9.5) + 8;
            const ls = partirLineas(nota, helv, 9.5, M + CW - x2);
            ls.slice(0, 2).forEach((ln, k) => p.drawText(k === 1 && ls.length > 2 ? ln.slice(0, -1) + '…' : ln,
              { x: x2, y: yc - k * 11.5, size: 9.5, font: helv, color: INK }));
          }
        }
      }
    }

    // ---------------------------------------------------------------- pie con numeración real
    const all = doc.getPages();
    const N = all.length;
    all.forEach((p, i) => {
      const [cx0, cy0, cx1, cy1] = S.footer.cover;
      p.drawRectangle({ x: cx0, y: cy0, width: cx1 - cx0, height: cy1 - cy0, color: WHITE });
      const t = `Servicio de Alcantarillado de Acosol S.A. · Inspección${exp ? ' ' + exp : ''} · Pág. ${i + 1} de ${N}`;
      p.drawText(t, { x: (PW - helv.widthOfTextAtSize(t, 7.5)) / 2, y: S.footer.y, size: 7.5, font: helv, color: FOOT });
    });

    doc.setTitle('Inspección de alcantarillado' + (exp ? ' ' + exp : ''));
    if (v.operario) doc.setAuthor(limpiar(v.operario));
    doc.setSubject('Inspección unifamiliares o edificios');
    doc.setCreator('App Inspecciones de alcantarillado');
    doc.setProducer('pdf-lib');
    doc.setCreationDate(new Date());
    doc.setModificationDate(new Date());
    return doc.save();
  }

  root.generarPdf = generarPdf;
  root.limpiarWinAnsi = limpiar;
  root.fmtFecha = fmtFecha;
})(typeof window !== 'undefined' ? window : globalThis);
