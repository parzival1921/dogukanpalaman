/*
 * Sesler. Kayıt dosyası yok: hepsi Web Audio ile üretilir. Topun sesi
 * simülasyondaki gerçek çarpmalardan ve hızdan gelir.
 */
(function (root) {
  'use strict';

  function create() {
    let ctx = null, out = null, noise = null, roll = null, on = true, voice = false;
    const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

    /* iPad sesi ancak bir dokunuşla açar */
    function unlock() {
      if (!ctx) {
        const AC = root.AudioContext || root.webkitAudioContext;
        if (!AC) return;
        try { ctx = new AC({ latencyHint: 'interactive' }); } catch (_) { return; }
        const squash = ctx.createDynamicsCompressor();
        squash.threshold.value = -14; squash.ratio.value = 5; squash.attack.value = 0.002; squash.release.value = 0.12;
        out = ctx.createGain();
        out.gain.value = on ? 0.9 : 0;
        out.connect(squash); squash.connect(ctx.destination);
        noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
        const d = noise.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      if (ctx.state !== 'running') ctx.resume().catch(() => {});
    }
    const live = () => on && ctx && ctx.state === 'running';

    function pan(node, x) {
      if (!ctx.createStereoPanner || !x) { node.connect(out); return; }
      const p = ctx.createStereoPanner();
      p.pan.value = clamp(x, -1, 1) * 0.6;
      node.connect(p); p.connect(out);
    }
    /* Sönen bir ton demeti: [frekans, genlik, sönüm süresi] */
    function ring(partials, vol, x, at) {
      const t = (at || ctx.currentTime) + 0.001;
      const bus = ctx.createGain();
      bus.gain.value = vol;
      pan(bus, x);
      for (const [f, a, d] of partials) {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.frequency.value = f;
        g.gain.setValueAtTime(a, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + d);
        o.connect(g); g.connect(bus);
        o.start(t); o.stop(t + d + 0.02);
      }
    }
    function puff(freq, q, vol, d, x, at, type) {
      const t = (at || ctx.currentTime) + 0.001;
      const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      s.buffer = noise;
      f.type = type || 'bandpass'; f.frequency.value = freq; f.Q.value = q;
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      s.connect(f); f.connect(g);
      pan(g, x);
      s.start(t, Math.random() * 1.5, d + 0.05);
    }

    function clack(vol, x, at) {
      const k = 0.92 + Math.random() * 0.16;
      ring([[2350 * k, 0.5, 0.035], [3720 * k, 0.34, 0.024], [5900 * k, 0.16, 0.014]], vol, x, at);
      puff(4200, 0.8, vol * 0.5, 0.012, x, at);
    }

    function makeRoll() {
      const s = ctx.createBufferSource(), band = ctx.createBiquadFilter(), low = ctx.createBiquadFilter();
      const gb = ctx.createGain(), gl = ctx.createGain(), g = ctx.createGain();
      const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      s.buffer = noise; s.loop = true;
      band.type = 'bandpass'; band.Q.value = 1.6; band.frequency.value = 1200;
      low.type = 'lowpass'; low.frequency.value = 260;
      gb.gain.value = 0.55; gl.gain.value = 0.9; g.gain.value = 0;
      s.connect(band); band.connect(gb); gb.connect(g);
      s.connect(low); low.connect(gl); gl.connect(g);
      if (p) { g.connect(p); p.connect(out); } else g.connect(out);
      s.start();
      return { s, band, g, p };
    }

    const api = {
      unlock,
      get on() { return on; },
      set on(v) {
        on = !!v;
        if (out) out.gain.setTargetAtTime(on ? 0.9 : 0, ctx.currentTime, 0.02);
        if (!on && root.speechSynthesis) root.speechSynthesis.cancel();
      },
      set voice(v) { voice = !!v; },
      get voice() { return voice; },

      roll(start) {
        if (start) { if (live() && !roll) roll = makeRoll(); return; }
        if (!roll) return;
        const r = roll; roll = null;
        r.g.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
        r.s.stop(ctx.currentTime + 0.4);
      },
      rolling(speed, x, contact) {
        if (!roll) return;
        const t = ctx.currentTime, k = clamp(speed / 12, 0, 1);
        roll.g.gain.setTargetAtTime(contact * Math.pow(k, 1.3) * 0.85, t, 0.03);
        roll.band.frequency.setTargetAtTime(420 + k * 1900, t, 0.05);
        if (roll.p) roll.p.pan.setTargetAtTime(clamp(x, -1, 1) * 0.55, t, 0.03);
      },
      hit(kind, v, x) {
        if (!live()) return;
        const a = clamp(v / 1.3, 0.08, 1), k = 0.94 + Math.random() * 0.12;
        if (kind === 'fret') {
          ring([[3150 * k, 0.5, 0.05], [4870 * k, 0.35, 0.035], [7300 * k, 0.15, 0.02]], a * 0.5, x);
          puff(5200, 0.9, a * 0.4, 0.01, x);
        } else if (kind === 'deflector') {
          ring([[1720 * k, 0.5, 0.11], [2790 * k, 0.4, 0.08], [4510 * k, 0.22, 0.05]], a * 0.6, x);
          puff(3000, 0.8, a * 0.4, 0.014, x);
        } else {
          ring([[410 * k, 0.6, 0.06], [890 * k, 0.4, 0.035]], a * 0.7, x);
          puff(1500, 0.7, a * 0.35, 0.018, x);
        }
      },
      chip(p, vol) {
        if (!live()) return;
        const x = p === 0 ? -0.5 : p === 1 ? 0.5 : 0, t = ctx.currentTime;
        clack(0.46 * (vol || 1), x, t);
        clack(0.27 * (vol || 1), x, t + 0.026 + Math.random() * 0.012);
      },
      sweep(n) {
        if (!live()) return;
        const t = ctx.currentTime;
        puff(900, 0.6, 0.1, 0.42, 0, t);
        for (let i = 0; i < Math.min(12, 3 + n); i++) clack(0.1 + Math.random() * 0.1, Math.random() - 0.5, t + 0.05 + i * 0.035 + Math.random() * 0.02);
      },
      dolly() {
        if (!live()) return;
        ring([[1980, 0.5, 0.35], [3320, 0.3, 0.26], [5410, 0.16, 0.16]], 0.22, 0);
        puff(700, 0.8, 0.2, 0.03, 0);
      },
      /* level 1-3: kazancın büyüklüğü */
      win(level) {
        if (!live()) return;
        const notes = [[784, 988, 1175], [784, 988, 1175, 1568], [784, 988, 1175, 1568, 1976, 2349]][clamp(level, 1, 3) - 1];
        const t = ctx.currentTime;
        notes.forEach((f, i) => ring([[f, 0.5, 0.7], [f * 2, 0.16, 0.45], [f * 3.01, 0.07, 0.25]], 0.36, (i % 2 ? 0.3 : -0.3), t + i * 0.095));
      },
      tap() { if (live()) puff(2600, 1.2, 0.12, 0.012, 0); },
      no() { if (live()) ring([[196, 0.6, 0.14], [147, 0.5, 0.18]], 0.3, 0); },

      canSpeak: () => !!(root.speechSynthesis && root.SpeechSynthesisUtterance),
      speak(text) {
        if (!voice || !on || !api.canSpeak()) return;
        try {
          const s = root.speechSynthesis, u = new root.SpeechSynthesisUtterance(text);
          const v = s.getVoices().filter((a) => /^tr/i.test(a.lang));
          if (v.length) u.voice = v.find((a) => /enhanced|premium|gelişmiş/i.test(a.name)) || v[0];
          u.lang = 'tr-TR'; u.rate = 0.95;
          s.cancel(); s.speak(u);
        } catch (_) { /* ses yoksa yazı yeter */ }
      },
    };
    return api;
  }

  root.Rulet.sound = { create };
})(window);
