// Lienzo de dibujo para el croquis y la firma. Guarda los trazos como vectores (coordenadas lógicas),
// así se pueden deshacer, borrar uno a uno y volver a pintar a cualquier resolución para el PDF.
(function () {
  'use strict';

  function distSeg(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay;
    const l2 = dx * dx + dy * dy;
    let t = l2 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
    t = Math.max(0, Math.min(1, t));
    const x = ax + t * dx, y = ay + t * dy;
    return Math.hypot(px - x, py - y);
  }

  function arrowHead(ctx, a, b, w, k) {
    const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const len = Math.max(16, w * 4.5);
    for (const s of [-1, 1]) {
      const t = ang + Math.PI + s * 0.45;
      ctx.beginPath();
      ctx.moveTo(b[0] * k, b[1] * k);
      ctx.lineTo((b[0] + Math.cos(t) * len) * k, (b[1] + Math.sin(t) * len) * k);
      ctx.stroke();
    }
  }

  function drawStroke(ctx, s, k) {
    ctx.strokeStyle = s.c;
    ctx.fillStyle = s.c;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (s.t === 'pen') {
      const p = s.p;
      if (!p.length) return;
      if (p.length === 1) {
        ctx.beginPath();
        ctx.arc(p[0][0] * k, p[0][1] * k, Math.max(0.5, s.w * k * (0.2 + 0.6 * p[0][2])), 0, Math.PI * 2);
        ctx.fill();
        return;
      }
      const varies = p.some(q => Math.abs(q[2] - p[0][2]) > 0.02);
      if (!varies) {
        ctx.lineWidth = s.w * k * (0.4 + 1.2 * p[0][2]);
        ctx.beginPath();
        ctx.moveTo(p[0][0] * k, p[0][1] * k);
        for (let i = 1; i < p.length - 1; i++) {
          const mx = (p[i][0] + p[i + 1][0]) / 2, my = (p[i][1] + p[i + 1][1]) / 2;
          ctx.quadraticCurveTo(p[i][0] * k, p[i][1] * k, mx * k, my * k);
        }
        const l = p[p.length - 1];
        ctx.lineTo(l[0] * k, l[1] * k);
        ctx.stroke();
      } else {
        for (let i = 1; i < p.length; i++) {
          ctx.lineWidth = s.w * k * (0.4 + 1.2 * (p[i - 1][2] + p[i][2]) / 2);
          ctx.beginPath();
          ctx.moveTo(p[i - 1][0] * k, p[i - 1][1] * k);
          ctx.lineTo(p[i][0] * k, p[i][1] * k);
          ctx.stroke();
        }
      }
    } else if (s.t === 'line' || s.t === 'arrow') {
      ctx.lineWidth = s.w * k;
      ctx.beginPath();
      ctx.moveTo(s.a[0] * k, s.a[1] * k);
      ctx.lineTo(s.b[0] * k, s.b[1] * k);
      ctx.stroke();
      if (s.t === 'arrow') arrowHead(ctx, s.a, s.b, s.w, k);
    } else if (s.t === 'text') {
      ctx.font = `600 ${s.s * k}px system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif`;
      ctx.textBaseline = 'middle';
      ctx.lineWidth = Math.max(2, s.s * k * 0.18);
      ctx.strokeStyle = 'rgba(255,255,255,.9)';
      ctx.strokeText(s.txt, s.x * k, s.y * k);
      ctx.fillText(s.txt, s.x * k, s.y * k);
    }
  }

  // Pinta fondo + trazos en un contexto. k = píxeles por unidad lógica.
  function paint(ctx, o) {
    const { W, H, k, strokes, image, white } = o;
    ctx.clearRect(0, 0, W * k, H * k);
    if (white) {
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, W * k, H * k);
    }
    if (image) {
      const iw = image.width, ih = image.height;
      const sc = Math.min(W / iw, H / ih);
      const dw = iw * sc, dh = ih * sc;
      ctx.save();
      ctx.globalAlpha = 0.75;
      ctx.drawImage(image, (W - dw) / 2 * k, (H - dh) / 2 * k, dw * k, dh * k);
      ctx.restore();
    }
    for (const s of strokes) drawStroke(ctx, s, k);
  }

  // Devuelve un canvas con el dibujo a pxW píxeles de ancho (para el PDF).
  function render(o) {
    const c = document.createElement('canvas');
    const k = o.pxW / o.W;
    c.width = Math.round(o.W * k);
    c.height = Math.round(o.H * k);
    paint(c.getContext('2d'), { ...o, k });
    return c;
  }

  class Pad {
    constructor(o) {
      this.o = o;
      this.W = o.W;
      this.H = o.H;
      this.tool = 'pen';
      this.color = o.color || '#1F2D3D';
      this.width = o.width || 4;
      this.textSize = o.textSize || 30;
      this.penOnly = false;
      this.image = null;
      this.undoS = [];
      this.redoS = [];
      this.box = o.box;
      this.canvas = document.createElement('canvas');
      this.box.appendChild(this.canvas);
      this.ctx = this.canvas.getContext('2d');
      this.active = null;
      const c = this.canvas;
      c.addEventListener('pointerdown', e => this.down(e));
      c.addEventListener('pointermove', e => this.move(e));
      c.addEventListener('pointerup', e => this.up(e));
      c.addEventListener('pointercancel', e => this.up(e));
      c.addEventListener('contextmenu', e => e.preventDefault());
      this.ro = new ResizeObserver(() => this.resize());
      this.ro.observe(this.box);
    }

    get strokes() { return this.o.get(); }
    set strokes(v) { this.o.set(v); }

    destroy() { this.ro.disconnect(); }

    resize() {
      const w = this.canvas.clientWidth;
      if (!w) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      this.k = (w * dpr) / this.W;
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(this.H * this.k);
      this.canvas.style.height = (w * this.H / this.W) + 'px';
      this.redraw();
    }

    redraw() {
      if (!this.k) return;
      paint(this.ctx, { W: this.W, H: this.H, k: this.k, strokes: this.strokes, image: this.image, white: true });
    }

    setPenOnly(v) {
      this.penOnly = v;
      this.box.classList.toggle('lapiz', v);
    }

    pt(e) {
      const r = this.canvas.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width * this.W;
      const y = (e.clientY - r.top) / r.height * this.H;
      const pr = e.pointerType === 'pen' ? Math.max(0.05, Math.min(1, e.pressure || 0.5)) : 0.5;
      return [Math.max(0, Math.min(this.W, x)), Math.max(0, Math.min(this.H, y)), +pr.toFixed(2)];
    }

    snapshot() { return JSON.stringify(this.strokes); }

    commit(before) {
      this.undoS.push(before);
      if (this.undoS.length > 60) this.undoS.shift();
      this.redoS = [];
      this.o.change && this.o.change();
    }

    down(e) {
      if (e.pointerType === 'touch' && this.penOnly) return;
      if (e.button > 0) return;
      if (e.pointerType === 'pen' && !this.penSeen) {
        this.penSeen = true;
        this.o.onPen && this.o.onPen();
      }
      e.preventDefault();
      try { this.canvas.setPointerCapture(e.pointerId); } catch (_) { /* sin captura */ }
      const p = this.pt(e);
      const before = this.snapshot();
      if (this.tool === 'text') {
        this.o.askText && this.o.askText().then(txt => {
          txt = (txt || '').trim();
          if (!txt) return;
          this.strokes = this.strokes.concat([{ t: 'text', c: this.color, s: this.textSize, x: p[0], y: p[1], txt }]);
          this.commit(before);
          this.redraw();
        });
        return;
      }
      this.active = { id: e.pointerId, before, changed: false };
      if (this.tool === 'erase') {
        this.eraseAt(p);
        return;
      }
      let s;
      if (this.tool === 'pen') s = { t: 'pen', c: this.color, w: this.width, p: [p] };
      else s = { t: this.tool, c: this.color, w: this.width, a: [p[0], p[1]], b: [p[0], p[1]] };
      this.strokes = this.strokes.concat([s]);
      this.active.s = s;
      this.active.changed = this.tool === 'pen';
      this.redraw();
    }

    move(e) {
      const a = this.active;
      if (!a || a.id !== e.pointerId) return;
      e.preventDefault();
      if (this.tool === 'erase') {
        this.eraseAt(this.pt(e));
        return;
      }
      const s = a.s;
      if (s.t === 'pen') {
        const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
        for (const ev of (evs.length ? evs : [e])) {
          const p = this.pt(ev);
          const l = s.p[s.p.length - 1];
          if (Math.hypot(p[0] - l[0], p[1] - l[1]) < 0.8) continue;
          s.p.push(p);
          const ctx = this.ctx, k = this.k;
          ctx.strokeStyle = s.c;
          ctx.lineCap = 'round';
          ctx.lineWidth = s.w * k * (0.4 + 1.2 * (l[2] + p[2]) / 2);
          ctx.beginPath();
          ctx.moveTo(l[0] * k, l[1] * k);
          ctx.lineTo(p[0] * k, p[1] * k);
          ctx.stroke();
        }
      } else {
        const p = this.pt(e);
        s.b = [p[0], p[1]];
        a.changed = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]) > 4;
        this.redraw();
      }
    }

    up(e) {
      const a = this.active;
      if (!a || a.id !== e.pointerId) return;
      this.active = null;
      if (a.s && a.s.t !== 'pen' && !a.changed) {
        this.strokes = this.strokes.filter(x => x !== a.s);
      }
      if (a.changed) this.commit(a.before);
      this.redraw();
    }

    eraseAt(p) {
      const tol = this.W * 0.014;
      const keep = this.strokes.filter(s => {
        const t = tol + (s.w || 0) / 2;
        if (s.t === 'pen') {
          if (s.p.length === 1) return Math.hypot(p[0] - s.p[0][0], p[1] - s.p[0][1]) > t;
          for (let i = 1; i < s.p.length; i++) {
            if (distSeg(p[0], p[1], s.p[i - 1][0], s.p[i - 1][1], s.p[i][0], s.p[i][1]) <= t) return false;
          }
          return true;
        }
        if (s.t === 'line' || s.t === 'arrow') return distSeg(p[0], p[1], s.a[0], s.a[1], s.b[0], s.b[1]) > t;
        if (s.t === 'text') {
          const w = s.txt.length * s.s * 0.6;
          return !(p[0] >= s.x - tol && p[0] <= s.x + w + tol && Math.abs(p[1] - s.y) <= s.s * 0.6 + tol);
        }
        return true;
      });
      if (keep.length !== this.strokes.length) {
        this.strokes = keep;
        this.active.changed = true;
        this.redraw();
      }
    }

    undo() {
      if (!this.undoS.length) return;
      this.redoS.push(this.snapshot());
      this.strokes = JSON.parse(this.undoS.pop());
      this.o.change && this.o.change();
      this.redraw();
    }

    redo() {
      if (!this.redoS.length) return;
      this.undoS.push(this.snapshot());
      this.strokes = JSON.parse(this.redoS.pop());
      this.o.change && this.o.change();
      this.redraw();
    }

    clear() {
      if (!this.strokes.length) return;
      const before = this.snapshot();
      this.strokes = [];
      this.commit(before);
      this.redraw();
    }
  }

  window.Pad = Pad;
  window.PadRender = render;
})();
