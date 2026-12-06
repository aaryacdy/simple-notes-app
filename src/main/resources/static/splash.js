// Welcome splash: animated starfield + title. Click, tap or press Enter/Space to enter the Notes page.
(function () {
  const splash = document.getElementById("splash");
  if (!splash) return;

  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  document.body.classList.add("splash-open");

  // ---- greeting by time of day ----
  const hour = new Date().getHours();
  const greeting = hour < 5 ? "Burning the midnight oil" : hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  document.getElementById("sp-eyebrow").textContent = greeting + " ✦";

  // ---- split the title into animated letters ----
  const title = document.getElementById("sp-title");
  const text = title.dataset.text;
  title.setAttribute("aria-label", text);
  let n = 0;
  for (const word of text.split(" ")) {
    const w = document.createElement("span");
    w.className = "w";
    w.setAttribute("aria-hidden", "true");
    for (const ch of word) {
      const l = document.createElement("span");
      l.className = "l";
      l.style.setProperty("--i", n++);
      l.textContent = ch;
      w.appendChild(l);
    }
    title.appendChild(w);
  }

  // ---- neural network canvas: layered nodes, signals travelling along connections ----
  const canvas = splash.querySelector("canvas");
  const ctx = canvas.getContext("2d");
  let W = 0, H = 0, dpr = 1, raf = 0, last = 0, spawnClock = 0;
  let layers = [], edges = [], pulses = [], rain = [];
  const mouse = { x: -9999, y: -9999 };
  const GLYPHS = "01{}<>/=+*#λπΣ∑∂∇";
  const hueOf = (layer) => 190 + (layer / Math.max(1, layers.length - 1)) * 140; // cyan -> violet -> pink

  function build() {
    dpr = Math.min(devicePixelRatio || 1, 2);
    W = innerWidth; H = innerHeight;
    canvas.width = W * dpr; canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const L = W < 600 ? 5 : W < 1000 ? 6 : 8;
    const base = Math.max(5, Math.round(H / 105));
    layers = []; edges = []; pulses = [];
    for (let l = 0; l < L; l++) {
      const n = Math.max(3, Math.round(base * (0.55 + 0.45 * Math.sin(Math.PI * (l + 0.5) / L))));
      const nodes = [];
      for (let i = 0; i < n; i++) {
        const y = H * (0.08 + 0.84 * (n === 1 ? .5 : i / (n - 1))) + (Math.random() - .5) * 26;
        const x = W * (0.05 + 0.9 * l / (L - 1)) + (Math.random() - .5) * 26;
        nodes.push({ bx: x, by: y, x, y, ph: Math.random() * 6.28, energy: 0, layer: l, out: [] });
      }
      layers.push(nodes);
    }
    // connect every node to its 2-3 nearest neighbours in the next layer
    for (let l = 0; l < L - 1; l++) {
      for (const a of layers[l]) {
        const targets = [...layers[l + 1]].sort((p, q) => Math.abs(p.by - a.by) - Math.abs(q.by - a.by))
          .slice(0, 2 + (Math.random() < .5 ? 1 : 0));
        for (const b of targets) { const e = { a, b }; edges.push(e); a.out.push(e); }
      }
    }
    // faint falling code / data
    rain = Array.from({ length: Math.floor(W / 28) }, (_, i) => ({
      x: i * 28 + 8, y: Math.random() * H, v: .4 + Math.random() * .9,
      chars: Array.from({ length: 14 }, () => GLYPHS[(Math.random() * GLYPHS.length) | 0]),
    }));
  }

  /** A node "fires": it lights up and sends signals down its outgoing connections. */
  function fire(node, chance = .75) {
    node.energy = 1;
    for (const e of node.out) {
      if (Math.random() < chance && pulses.length < 450) pulses.push({ e, t: 0, v: .012 + Math.random() * .012 });
    }
  }

  /** Click: the whole network lights up layer by layer, like a model waking up. */
  function cascade() {
    layers.forEach((nodes, l) => setTimeout(() => nodes.forEach((n) => fire(n, 1)), l * 70));
  }

  function frame(time) {
    const dt = Math.min(50, time - last || 16); last = time;
    ctx.clearRect(0, 0, W, H);

    // code rain
    ctx.font = "13px ui-monospace, Menlo, monospace";
    for (const c of rain) {
      c.y += c.v;
      if (c.y - c.chars.length * 16 > H) { c.y = 0; c.chars[(Math.random() * c.chars.length) | 0] = GLYPHS[(Math.random() * GLYPHS.length) | 0]; }
      for (let k = 0; k < c.chars.length; k++) {
        ctx.fillStyle = `hsla(200,90%,70%,${(1 - k / c.chars.length) * .09})`;
        ctx.fillText(c.chars[k], c.x, c.y - k * 16);
      }
    }

    // idle thinking: random signals enter the network
    spawnClock += dt;
    if (spawnClock > 140) {
      spawnClock = 0;
      const l = Math.random() < .7 ? 0 : (Math.random() * (layers.length - 1)) | 0;
      fire(layers[l][(Math.random() * layers[l].length) | 0]);
    }

    // node drift + pointer interaction
    for (const nodes of layers) for (const n of nodes) {
      n.x = n.bx + Math.sin(time / 1500 + n.ph) * 7;
      n.y = n.by + Math.cos(time / 1900 + n.ph) * 7;
      const d = Math.hypot(mouse.x - n.x, mouse.y - n.y);
      if (d < 150) { n.energy = Math.max(n.energy, 1 - d / 150); if (Math.random() < .04) fire(n, .9); }
      n.energy *= .94;
    }

    // connections
    ctx.lineWidth = 1;
    for (const { a, b } of edges) {
      const glow = Math.max(a.energy, b.energy);
      ctx.strokeStyle = `hsla(${hueOf(a.layer)},90%,70%,${.07 + glow * .35})`;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }

    // signals travelling along connections
    ctx.shadowBlur = 12;
    for (let i = pulses.length - 1; i >= 0; i--) {
      const p = pulses[i], { a, b } = p.e;
      p.t += p.v;
      if (p.t >= 1) { pulses.splice(i, 1); fire(b, .62); continue; }
      const t0 = Math.max(0, p.t - .18), hue = hueOf(a.layer);
      const x = a.x + (b.x - a.x) * p.t, y = a.y + (b.y - a.y) * p.t;
      const g = ctx.createLinearGradient(a.x + (b.x - a.x) * t0, a.y + (b.y - a.y) * t0, x, y);
      g.addColorStop(0, `hsla(${hue},100%,75%,0)`); g.addColorStop(1, `hsla(${hue},100%,85%,.95)`);
      ctx.strokeStyle = g; ctx.lineWidth = 2; ctx.shadowColor = `hsl(${hue},100%,70%)`;
      ctx.beginPath(); ctx.moveTo(a.x + (b.x - a.x) * t0, a.y + (b.y - a.y) * t0); ctx.lineTo(x, y); ctx.stroke();
    }

    // neurons
    for (const nodes of layers) for (const n of nodes) {
      const hue = hueOf(n.layer);
      ctx.shadowColor = `hsl(${hue},100%,65%)`; ctx.shadowBlur = 6 + n.energy * 22;
      ctx.fillStyle = `hsla(${hue},95%,${62 + n.energy * 28}%,${.55 + n.energy * .45})`;
      ctx.beginPath(); ctx.arc(n.x, n.y, 2.6 + n.energy * 4.5, 0, Math.PI * 2); ctx.fill();
    }
    ctx.shadowBlur = 0;
    raf = requestAnimationFrame(frame);
  }

  build();
  addEventListener("resize", build);
  if (reduce) { frame(0); cancelAnimationFrame(raf); } else raf = requestAnimationFrame(frame);

  // ---- "AI core" status line that types itself ----
  const term = document.getElementById("sp-term-text");
  const lines = ["initialising neural engine…", "loading 4,096 ideas into memory…", "connecting the dots…", "ready. waiting for you."];
  if (reduce) term.textContent = lines[lines.length - 1];
  else (async function type() {
    for (let i = 0; document.body.contains(splash); i = (i + 1) % lines.length) {
      for (const ch of lines[i]) { term.textContent += ch; await new Promise((r) => setTimeout(r, 38)); }
      await new Promise((r) => setTimeout(r, i === lines.length - 1 ? 3500 : 900));
      while (term.textContent) { term.textContent = term.textContent.slice(0, -2); await new Promise((r) => setTimeout(r, 12)); }
    }
  })();

  // ---- parallax: orbs and title drift with the pointer ----
  splash.addEventListener("pointermove", (e) => {
    mouse.x = e.clientX; mouse.y = e.clientY;
    if (reduce) return;
    splash.style.setProperty("--px", ((e.clientX / W - .5) * 40) + "px");
    splash.style.setProperty("--py", ((e.clientY / H - .5) * 40) + "px");
  });
  splash.addEventListener("pointerleave", () => { mouse.x = mouse.y = -9999; });

  // ---- enter: shockwave, star burst, then the iris closes onto the click point ----
  let entering = false;
  function enter(x, y) {
    if (entering) return;
    entering = true;
    splash.classList.add("leaving");
    cascade();

    if (!reduce) {
      for (const cls of ["r1", "r2", "r3"]) {
        const ring = document.createElement("span");
        ring.className = "sp-ring " + cls;
        ring.style.left = x + "px"; ring.style.top = y + "px";
        splash.appendChild(ring);
      }
    }

    const finish = () => {
      cancelAnimationFrame(raf);
      splash.remove();
      document.body.classList.remove("splash-open");
      document.body.classList.add("entering");
      setTimeout(() => document.body.classList.remove("entering"), 1400);
      const first = document.getElementById("title");
      if (first) first.focus({ preventScroll: true });
    };

    if (reduce) { splash.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200 }).onfinish = finish; return; }
    splash.animate(
      [{ clipPath: `circle(150% at ${x}px ${y}px)` }, { clipPath: `circle(0% at ${x}px ${y}px)` }],
      { duration: 950, delay: 450, easing: "cubic-bezier(.7,0,.2,1)", fill: "forwards" }
    ).onfinish = finish;
  }

  splash.addEventListener("click", (e) => enter(e.clientX || W / 2, e.clientY || H / 2));
  addEventListener("keydown", (e) => {
    if (document.body.contains(splash) && (e.key === "Enter" || e.key === " " || e.key === "Escape")) {
      e.preventDefault();
      enter(W / 2, H / 2);
    }
  });
})();
