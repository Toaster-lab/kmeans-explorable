// Drawing and controls only. The maths is in kmeans.py, run by Pyodide.
"use strict";

// Keeper colours, readable with colour blindness.
const COLORS = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"];
const SEAL_GREY = "#a8a29e";
const MAX_SEALS = 400;
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

let pyCall = null;
const py = (op, data) => JSON.parse(pyCall(op, JSON.stringify(data)));

// ---------- beaches (random seal positions) ----------

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (v) => Math.min(96, Math.max(4, v));

function blob(random, cx, cy, n, sx, sy = sx) {
  return Array.from({ length: n }, () => {
    const r = Math.sqrt(-2 * Math.log(1 - random()));
    const a = 2 * Math.PI * random();
    return [clamp(cx + sx * r * Math.cos(a)), clamp(cy + sy * r * Math.sin(a))];
  });
}

function randomBeach(seed, groups) {
  const random = rng(seed);
  const centers = [];
  for (let tries = 0; centers.length < groups && tries < 500; tries++) {
    const c = [15 + 70 * random(), 15 + 70 * random()];
    if (centers.every((o) => Math.hypot(o[0] - c[0], o[1] - c[1]) > 34)) centers.push(c);
  }
  return centers.flatMap(([x, y]) => blob(random, x, y, Math.round(96 / centers.length), 5.5));
}

// ---------- one canvas with seals and keepers ----------

const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2);
const colorOf = (label) => (label >= 0 ? COLORS[label] : SEAL_GREY);

function mix(a, b, t) {
  const parse = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const A = parse(a), B = parse(b);
  return "#" + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, "0")).join("");
}

class Beach {
  constructor(root, { onAdd, draggable = false, onDrag } = {}) {
    this.root = root;
    this.canvas = root.querySelector("canvas");
    this.ctx = this.canvas.getContext("2d");
    this.X = [];
    this.C = [];
    this.labels = [];
    this.anim = null; // only changes what is drawn, the data is already final
    this.token = 0;
    this.drag = -1;

    const spot = (e) => {
      const r = this.canvas.getBoundingClientRect();
      return [((e.clientX - r.left) / r.width) * 100, ((e.clientY - r.top) / r.height) * 100];
    };
    const keeperAt = ([x, y]) => this.C.findIndex((c) => Math.hypot(c[0] - x, c[1] - y) < 4);

    this.canvas.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      const p = spot(e);
      if (draggable && keeperAt(p) >= 0) {
        this.cancel();
        this.drag = keeperAt(p);
        this.canvas.setPointerCapture(e.pointerId);
      }
    });
    this.canvas.addEventListener("pointermove", (e) => {
      if (this.drag >= 0) {
        this.C[this.drag] = spot(e).map(clamp);
        onDrag?.();
        this.draw();
      } else if (draggable) {
        this.canvas.style.cursor = keeperAt(spot(e)) >= 0 ? "grab" : "crosshair";
      }
    });
    let dragged = false;
    const release = () => { dragged = this.drag >= 0; this.drag = -1; };
    this.canvas.addEventListener("pointerup", release);
    this.canvas.addEventListener("pointercancel", release);
    // "click" (not pointerdown) so that scrolling on a touch screen adds nothing
    this.canvas.addEventListener("click", (e) => {
      if (dragged) { dragged = false; return; }
      if (this.X.length >= MAX_SEALS) return;
      this.cancel();
      this.X.push(spot(e).map(clamp));
      this.labels.push(-1);
      onAdd?.();
      this.draw();
    });

    new ResizeObserver(() => this.draw()).observe(this.canvas);
  }

  setSeals(X) {
    this.cancel();
    this.X = X.map((p) => p.slice());
    this.C = [];
    this.clearLabels();
  }

  clearLabels() {
    this.labels = this.X.map(() => -1);
    this.draw();
  }

  cancel() {
    this.token++;
    this.anim = null;
  }

  // Resolves to false if something else interrupted the animation.
  animate(anim, ms) {
    this.anim = { ...anim, t: 0 };
    const token = this.token;
    const duration = reducedMotion ? 1 : ms;
    return new Promise((resolve) => {
      let start = null;
      const frame = (now) => {
        if (token !== this.token) return resolve(false);
        start ??= now;
        const t = Math.min(1, (now - start) / duration);
        this.anim = t < 1 ? { ...anim, t } : null;
        this.draw();
        if (t < 1) requestAnimationFrame(frame);
        else resolve(true);
      };
      requestAnimationFrame(frame);
    });
  }

  waddle(labels) {
    const from = this.labels;
    this.labels = labels;
    if (labels.every((l, i) => l === from[i])) { this.draw(); return Promise.resolve(true); }
    return this.animate({ type: "waddle", from }, 900);
  }

  walk(C) {
    const from = this.C;
    this.C = C;
    return this.animate({ type: "walk", from }, 800);
  }

  keeperSpot(j) {
    const to = this.C[j];
    if (this.anim?.type !== "walk") return to;
    const from = this.anim.from[j], t = ease(this.anim.t);
    return [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t];
  }

  draw() {
    const size = this.canvas.clientWidth;
    if (!size) return;
    const dpr = window.devicePixelRatio || 1;
    if (this.canvas.width !== Math.round(size * dpr)) {
      this.canvas.width = this.canvas.height = Math.round(size * dpr);
    }
    const ctx = this.ctx;
    const unit = size / 100;
    const scale = size / 540;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);

    const keepers = this.C.map((_, j) => this.keeperSpot(j));
    const anim = this.anim;
    const seals = this.X.map((p, i) => {
      const label = this.labels[i];
      const changed = anim?.type === "waddle" && anim.from[i] !== label;
      const t = changed ? anim.t : 1;
      const color = changed ? mix(colorOf(anim.from[i]), colorOf(label), ease(t)) : colorOf(label);
      const tilt = ((i * 37) % 11 - 5) / 25;
      return { p, tilt, t, color, keeper: keepers[label], label };
    });

    ctx.lineWidth = 1;
    for (const s of seals) {
      if (!s.keeper) continue;
      const reach = ease(s.t);
      ctx.strokeStyle = COLORS[s.label] + "55";
      ctx.beginPath();
      ctx.moveTo(s.p[0] * unit, s.p[1] * unit);
      ctx.lineTo((s.p[0] + (s.keeper[0] - s.p[0]) * reach) * unit, (s.p[1] + (s.keeper[1] - s.p[1]) * reach) * unit);
      ctx.stroke();
    }
    for (const s of seals) drawSeal(ctx, s.p[0] * unit, s.p[1] * unit, scale, s.color, s.tilt);

    keepers.forEach(([x, y], j) => drawKeeper(ctx, x * unit, y * unit, scale, COLORS[j]));
  }
}

function drawSeal(ctx, x, y, scale, color, tilt) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(Math.max(scale, 0.7), Math.max(scale, 0.7));
  ctx.rotate(tilt);
  const grey = color === SEAL_GREY;
  ctx.fillStyle = grey ? "#d6d3d1" : mix(color, "#d6d3d1", 0.35);
  ctx.strokeStyle = grey ? "#78716c" : mix(color, "#44403c", 0.25);
  ctx.lineWidth = 1;
  const shape = (draw) => { ctx.beginPath(); draw(); ctx.fill(); ctx.stroke(); };
  shape(() => ctx.ellipse(-10.5, 4.5, 3.6, 1.8, -0.5, 0, 2 * Math.PI)); // hind flipper
  // one smooth outline: round head held up, fat belly, thin rear end
  shape(() => {
    ctx.moveTo(-10, 4);
    ctx.bezierCurveTo(-6, -1, -1, -2, 2, -5);
    ctx.bezierCurveTo(4, -10, 11, -9, 11, -4);
    ctx.bezierCurveTo(13, -3, 12, 0, 9.5, 0);
    ctx.bezierCurveTo(9, 6, 2, 7, -10, 4);
  });
  shape(() => ctx.ellipse(3, 5.5, 4, 1.7, 0.45, 0, 2 * Math.PI)); // front flipper
  ctx.fillStyle = "#292524";
  ctx.beginPath();
  ctx.arc(8, -4.8, 1, 0, 2 * Math.PI); // eye
  ctx.arc(11.4, -2.6, 1.1, 0, 2 * Math.PI); // nose
  ctx.fill();
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.moveTo(10.5, -1.6); ctx.lineTo(14, -1.2); // whiskers
  ctx.moveTo(10.3, -0.9); ctx.lineTo(13, 0.8);
  ctx.stroke();
  ctx.restore();
}

function drawKeeper(ctx, x, y, scale, color) {
  ctx.fillStyle = color;
  ctx.strokeStyle = "#292524";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x, y, 10 * Math.max(scale, 0.7), 0, 2 * Math.PI);
  ctx.fill();
  ctx.stroke();
}

// ---------- the demos ----------

const $ = (root, sel) => root.querySelector(sel);
const format = (v) => (v == null ? "-" : Math.round(v).toLocaleString("en-GB"));
const steps = (v) => `${Math.round(v)} ${Math.round(v) === 1 ? "step" : "steps"}`;
const showScore = (root, score) => {
  $(root, ".waddle").textContent = score ? steps(score.waddle) : "-";
  $(root, ".inertia").textContent = format(score?.inertia);
};
const demoRoot = (id) => document.getElementById("demo-" + id);
const onClick = (root, act, fn) => $(root, `[data-act="${act}"]`).addEventListener("click", fn);

let seed = 7;
const nextSeed = () => ++seed;

// Full k-means with step and run. Used by the main demo, the bad start and the rows.
class Runner {
  constructor(root, k) {
    this.root = root;
    this.k = k;
    this.beach = new Beach(root, {
      onAdd: () => { this.done = false; this.busy = false; this.say(""); this.show(); },
    });
    this.restart();
  }

  restart() {
    this.beach.cancel();
    this.iteration = 0;
    this.done = false;
    this.busy = false;
    this.score = null;
    this.say("");
  }

  say(text) {
    $(this.root, ".message").textContent = text;
  }

  show() {
    const it = $(this.root, ".iteration");
    if (it) it.textContent = this.iteration;
    if ($(this.root, ".inertia")) showScore(this.root, this.score);
  }

  // Put keepers on the beach. `make` returns their positions.
  place(make) {
    this.restart();
    this.beach.C = make();
    this.beach.clearLabels();
    this.show();
  }

  init(start) {
    this.start = start ?? this.start ?? nextSeed();
    this.place(() => py("init", { X: this.beach.X, k: this.k, seed: this.start }));
  }

  // One round. Resolves to true if there is more to do.
  async step() {
    const beach = this.beach;
    if (this.done || this.busy) return false;
    const data = { X: beach.X, C: beach.C };
    const labels = py("assign", data);
    const next = py("step", data);
    const score = py("score", { X: beach.X, C: next, labels });
    const switched = labels.filter((l, i) => l !== beach.labels[i]).length;
    const moved = Math.max(...next.map((c, j) => Math.hypot(c[0] - beach.C[j][0], c[1] - beach.C[j][1])));
    const token = beach.token;
    this.busy = true;
    if (!(await beach.waddle(labels)) || !(await beach.walk(next))) {
      if (token === beach.token) this.busy = false;
      return false;
    }
    this.busy = false;
    this.iteration++;
    this.score = score;
    this.done = switched === 0 && moved < 0.01;
    this.say(this.done ? `No seal switched keeper. Done. ${this.counts()}` : `${switched} seals picked a new keeper.`);
    this.show();
    return !this.done;
  }

  counts() {
    const n = this.beach.C.map((_, j) => this.beach.labels.filter((l) => l === j).length);
    const far = py("waddles", { X: this.beach.X, C: this.beach.C, labels: this.beach.labels }).map(Math.round);
    return `Seals per keeper: ${n.join(", ")}. Average waddle: ${far.join(", ")} steps.`;
  }

  async run() {
    if (this.busy || this.done) return;
    const token = this.beach.token;
    for (let i = 0; i < 50; i++) {
      if (!(await this.step()) || token !== this.beach.token) return;
    }
    this.say("Stopped after 50 rounds. The keepers are still moving.");
  }
}

function introDemo() {
  const beach = new Beach(demoRoot("intro"));
  beach.setSeals(randomBeach(11, 4));
}

function keepersDemo() {
  const root = demoRoot("keepers");
  const beach = new Beach(root);
  beach.setSeals(randomBeach(5, 3));
  const slider = $(root, ".k");
  let start = 3;
  const place = () => {
    $(root, ".k-out").textContent = slider.value;
    beach.C = py("init", { X: beach.X, k: +slider.value, seed: start });
    beach.draw();
  };
  slider.addEventListener("input", place);
  onClick(root, "shuffle", () => { start = nextSeed(); place(); });
  place();
}

function assignDemo() {
  const root = demoRoot("assign");
  let on = false; // have the seals waddled yet?
  const refresh = () => {
    if (!on) return;
    beach.labels = py("assign", { X: beach.X, C: beach.C });
  };
  const beach = new Beach(root, { draggable: true, onDrag: refresh, onAdd: refresh });
  beach.setSeals(randomBeach(21, 3));
  const place = (start) => {
    beach.cancel();
    on = false;
    beach.C = py("init", { X: beach.X, k: 3, seed: start });
    beach.clearLabels();
  };
  onClick(root, "waddle", async () => {
    beach.cancel();
    beach.labels = beach.X.map(() => -1);
    on = true;
    const labels = py("assign", { X: beach.X, C: beach.C });
    await beach.waddle(labels);
  });
  onClick(root, "shuffle", () => place(nextSeed()));
  place(1);
}

function updateDemo() {
  const root = demoRoot("update");
  const score = () => {
    showScore(root, py("score", { X: beach.X, C: beach.C, labels: beach.labels }));
  };
  const beach = new Beach(root, {
    onAdd: () => {
      const nearest = py("assign", { X: beach.X, C: beach.C });
      beach.labels = beach.labels.map((l, i) => (l >= 0 ? l : nearest[i]));
      score();
    },
  });
  beach.setSeals(randomBeach(33, 3));
  const place = (start) => {
    beach.cancel();
    // the seals keep the group they pick here, then the keepers wander off
    const picks = py("init", { X: beach.X, k: 3, seed: start });
    beach.labels = py("assign", { X: beach.X, C: picks });
    const random = rng(start);
    beach.C = picks.map(() => [10 + 80 * random(), 10 + 80 * random()]);
    beach.draw();
    score();
  };
  onClick(root, "walk", async () => {
    beach.cancel();
    if (await beach.walk(py("update", { X: beach.X, C: beach.C, labels: beach.labels }))) score();
  });
  onClick(root, "shuffle", () => place(nextSeed()));
  place(2);
}

function fullDemo() {
  const root = demoRoot("full");
  const runner = new Runner(root, 4);
  let beachSeed = 42;
  runner.beach.setSeals(randomBeach(beachSeed, 4));
  runner.init(1);

  $(root, ".k").addEventListener("input", (e) => {
    runner.k = +e.target.value;
    $(root, ".k-out").textContent = runner.k;
    runner.init();
  });
  onClick(root, "step", () => runner.step());
  onClick(root, "run", () => runner.run());
  onClick(root, "reset", () => runner.init());
  onClick(root, "beach", () => {
    beachSeed = nextSeed() * 97;
    runner.beach.setSeals(randomBeach(beachSeed, 3 + (beachSeed % 3)));
    runner.init(nextSeed());
  });
}

function badStartDemo() {
  const root = demoRoot("bad");
  const runner = new Runner(root, 3);
  const random = rng(8);
  // one small group on the left, two big ones on the right
  runner.beach.setSeals([
    ...blob(random, 17, 50, 14, 4),
    ...blob(random, 77, 23, 38, 6),
    ...blob(random, 77, 77, 38, 6),
  ]);
  let tries = 0;
  const bad = () => {
    runner.place(() => [[15, 46], [19, 54], [62, 50]]);
    runner.say("Two keepers are standing almost on top of each other.");
  };
  const plus = async () => {
    runner.place(() => py("init", { X: runner.beach.X, k: 3, seed: ++tries }));
    // show the keepers arriving one at a time
    const all = runner.beach.C, token = runner.beach.token;
    runner.busy = true;
    for (let n = 1; n <= all.length; n++) {
      runner.beach.C = all.slice(0, n);
      runner.beach.draw();
      await new Promise((r) => setTimeout(r, reducedMotion ? 0 : 450));
      if (token !== runner.beach.token) { runner.beach.C = all; runner.beach.draw(); return; }
    }
    runner.busy = false;
    runner.say("The keepers started spread out.");
  };
  onClick(root, "bad", bad);
  onClick(root, "plus", plus);
  onClick(root, "step", () => runner.step());
  onClick(root, "run", () => runner.run());
  bad();
}

function limitsDemo() {
  const root = demoRoot("limits");
  const runner = new Runner(root, 2);
  const random = rng(3);
  const row = (y) => Array.from({ length: 40 }, (_, i) => [6 + i * 2.25, y + (random() - 0.5) * 5]);
  const rows = [...row(38), ...row(62)];
  const reset = () => {
    runner.beach.setSeals(rows);
    runner.place(() => [[30, 50], [62, 48]]);
  };
  onClick(root, "run", () => runner.run());
  onClick(root, "reset", reset);
  reset();
}

function elbowDemo() {
  const root = demoRoot("elbow");
  const svg = document.getElementById("elbow-chart");
  const table = document.getElementById("elbow-table");
  let results = [], chosen = 4, timer = null;
  const beach = new Beach(root, { onAdd: () => { clearTimeout(timer); timer = setTimeout(compute, 400); } });

  const el = (name, attrs, parent = svg) => {
    const node = document.createElementNS("http://www.w3.org/2000/svg", name);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    parent.appendChild(node);
    return node;
  };

  function select(k) {
    chosen = k;
    const r = results[k - 1];
    beach.cancel();
    beach.C = r.C;
    // seals added since the last calculation have no label yet
    beach.labels = beach.X.map((_, i) => r.labels[i] ?? -1);
    beach.draw();
    $(root, ".k-out").textContent = k;
    showScore(root, r);
    svg.querySelectorAll(".point").forEach((g, i) => g.classList.toggle("selected", i === k - 1));
  }

  function chart() {
    svg.replaceChildren();
    const max = results[0].inertia;
    const step = 10 ** Math.floor(Math.log10(max));
    const tick = max / step > 4 ? step * 2 : max / step > 2 ? step : step / 2;
    const top = Math.ceil(max / tick) * tick;
    const x = (k) => 70 + (k - 1) * 54;
    const y = (v) => 235 - (v / top) * 210;
    const text = (content, attrs, parent) => (el("text", { class: "axis-text", ...attrs }, parent).textContent = content);
    for (let v = 0; v <= top; v += tick) {
      el("line", { class: "grid", x1: 56, x2: 466, y1: y(v), y2: y(v) });
      text(format(v), { x: 50, y: y(v) + 4, "text-anchor": "end" });
    }
    text("number of keepers (k)", { x: 259, y: 274, "text-anchor": "middle" });
    el("polyline", { class: "line", points: results.map((r, i) => `${x(i + 1)},${y(r.inertia)}`).join(" ") });
    results.forEach((r, i) => {
      const k = i + 1;
      text(k, { x: x(k), y: 254, "text-anchor": "middle" });
      const g = el("g", { class: "point", tabindex: 0, role: "button", "aria-label": `${k} keepers, inertia ${format(r.inertia)}` });
      el("circle", { class: "hit", cx: x(k), cy: y(r.inertia), r: 18 }, g);
      el("circle", { class: "dot", cx: x(k), cy: y(r.inertia), r: 6 }, g);
      el("text", { class: "tip", x: x(k) + 8, y: y(r.inertia) - 10, "text-anchor": k > 6 ? "end" : "start" }, g).textContent = format(r.inertia);
      g.addEventListener("click", () => select(k));
      g.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); select(k); }
      });
    });
    table.innerHTML = "<tr><th>k</th><th>Inertia</th></tr>" +
      results.map((r, i) => `<tr><td>${i + 1}</td><td>${format(r.inertia)}</td></tr>`).join("");
  }

  function compute() {
    results = py("elbow", { X: beach.X });
    chart();
    select(chosen);
  }

  let beachSeed = 11;
  beach.setSeals(randomBeach(beachSeed, 4));
  onClick(root, "beach", () => {
    beachSeed = nextSeed() * 131;
    beach.setSeals(randomBeach(beachSeed, 3 + (beachSeed % 3)));
    compute();
  });
  compute();
}

// ---------- page ----------

function codeBlock() {
  const code = document.querySelector(".original code");
  const button = document.querySelector(".copy");
  window.hljs?.highlightElement(code); // stays plain text if the CDN is unreachable
  button.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(code.textContent);
      button.textContent = "Copied";
    } catch {
      button.textContent = "Copy failed";
    }
    setTimeout(() => (button.textContent = "Copy"), 1500);
  });
}

function markActiveParagraph() {
  const observer = new IntersectionObserver(
    (entries) => entries.forEach((e) => e.target.classList.toggle("active", e.isIntersecting)),
    { rootMargin: "-45% 0px -45% 0px" },
  );
  document.querySelectorAll(".split:not(.hero) .text > p").forEach((p) => observer.observe(p));
}

async function main() {
  const status = document.getElementById("status");
  const buttons = document.querySelectorAll("button:not(.copy), input");
  buttons.forEach((b) => (b.disabled = true));
  markActiveParagraph();
  codeBlock();
  introDemo(); // needs no Python, so the beach shows right away

  try {
    const [pyodide, source] = await Promise.all([
      loadPyodide().then(async (p) => { await p.loadPackage(["numpy", "scikit-learn"]); return p; }),
      fetch("kmeans.py").then((r) => {
        if (!r.ok) throw new Error("could not read kmeans.py");
        return r.text();
      }),
    ]);
    pyodide.runPython(source);
    pyCall = pyodide.globals.get("call");

    buttons.forEach((b) => (b.disabled = false));
    keepersDemo();
    assignDemo();
    updateDemo();
    fullDemo();
    badStartDemo();
    elbowDemo();
    limitsDemo();
    status.hidden = true;
  } catch (e) {
    console.error(e);
    status.classList.add("failed");
    status.textContent = location.protocol === "file:"
      ? "Python cannot start from a file on disk. Run a local server, for example: python -m http.server"
      : "Python could not be loaded. Check your internet connection and reload the page.";
  }
}

main();
