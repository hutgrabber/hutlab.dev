/* The moving parts of /socials/: the background, the badge on its strap, the
   effects on the cards and today's invader. The links work without any of it,
   and with "reduce motion" on, everything holds still. */

(() => {
  "use strict";

  const root = document.documentElement;
  const $ = (selector) => document.querySelector(selector);
  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const { flavors, got, day, grabbed } = window.socials;

  /* ---- background ----
     Every cell is one canvas pixel. A few soft clouds of colour drift around,
     and an ordered dither decides per cell whether it is on, and in which of
     the overlapping colours. */

  const field = (() => {
    const box = $(".field");
    const canvas = box.firstElementChild;
    const ctx = canvas.getContext("2d", { alpha: false });

    // 8x8 Bayer matrix, 0 to 1
    const BAYER = Float32Array.from({ length: 64 }, (_, n) => {
      const y = n >> 3, x = (n & 7) ^ y;
      let v = 0;
      for (let bit = 0; bit < 3; bit++) {
        v = (v << 2) | (((x >> bit) & 1) << 1) | ((y >> bit) & 1);
      }
      return (v + 0.5) / 64;
    });

    // centre and size as a share of the page, and how fast they drift
    const clouds = [
      { x: 0.0, y: 0.0, size: 0.24, speed: 0.11 },
      { x: 1.02, y: -0.04, size: 0.22, speed: 0.09 },
      { x: 1.0, y: 1.02, size: 0.26, speed: 0.07 },
      { x: -0.02, y: 1.0, size: 0.24, speed: 0.1 },
      { x: 0.52, y: 1.16, size: 0.2, speed: 0.08 },
    ];

    let cell, cols, rows, span, image, pixels, noise, quiet, across, down;
    const weight = new Float32Array(clouds.length);
    let page, tones = {}, cloudTones = [];
    let frame = 0, last = 0;
    const RING = 900; // how long one lasts
    const rings = [];
    const glow = { x: 0, y: 0, level: 0, goal: 0, accent: null };

    const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    const pack = ([r, g, b]) => (255 << 24) | (b << 16) | (g << 8) | r;
    const mix = (from, to, share) => from.map((v, i) => Math.round(v + (to[i] - v) * share));

    function readColours() {
      const style = getComputedStyle(root);
      const shares = style.getPropertyValue("--tones").trim().split(/\s+/).map(Number);
      const base = rgb(style.getPropertyValue("--page").trim());
      page = pack(base);
      tones = {};
      for (const swatch of document.querySelectorAll(".strip [data-accent]")) {
        const accent = rgb(getComputedStyle(swatch).getPropertyValue("--deep").trim());
        tones[swatch.dataset.accent] = shares.map((share) => pack(mix(base, accent, share)));
      }
      const first = flavors.indexOf(root.dataset.accent);
      cloudTones = clouds.map((_, i) => tones[flavors[(first + i) % flavors.length]]);
    }

    function resize() {
      const { clientWidth: width, clientHeight: height } = box;
      cell = clamp(Math.round(Math.sqrt(width * height) / 190), 5, 10);
      cols = Math.ceil(width / cell);
      rows = Math.ceil(height / cell);
      span = Math.max(cols, rows);
      canvas.width = cols;
      canvas.height = rows;
      canvas.style.width = `${cols * cell}px`;
      canvas.style.height = `${rows * cell}px`;
      box.style.setProperty("--cell", `${cell}px`);
      image = ctx.createImageData(cols, rows);
      pixels = new Uint32Array(image.data.buffer);
      noise = Float32Array.from(pixels, Math.random);
      across = new Float32Array(cols * clouds.length);
      down = new Float32Array(rows * clouds.length);
      quiet = new Float32Array(cols * rows);

      // fewer cells light up around the badge and the cards
      const boxes = [$(".badge"), $(".cards")].map((el) => {
        let left = 0, top = 0;
        for (let node = el; node; node = node.offsetParent) {
          left += node.offsetLeft;
          top += node.offsetTop;
        }
        return [left, top, left + el.offsetWidth, top + el.offsetHeight].map((v) => v / cell);
      });
      const reach = 200 / cell;
      for (let j = 0, at = 0; j < rows; j++) {
        for (let i = 0; i < cols; i++, at++) {
          let near = Infinity;
          for (const [left, top, right, bottom] of boxes) {
            near = Math.min(near, Math.hypot(Math.max(left - i, 0, i - right), Math.max(top - j, 0, j - bottom)));
          }
          const t = clamp(near / reach, 0, 1);
          quiet[at] = 0.55 + 0.45 * t * t * (3 - 2 * t);
        }
      }
    }

    function paint(time) {
      const t = time / 1000;
      const count = clouds.length;
      clouds.forEach((cloud, k) => {
        const x = (cloud.x + 0.07 * Math.sin(t * cloud.speed * 2 + k * 2)) * cols;
        const y = (cloud.y + 0.07 * Math.cos(t * cloud.speed * 1.6 + k * 3)) * rows;
        const size = cloud.size * span;
        for (let i = 0; i < cols; i++) across[i * count + k] = Math.exp(-(((i - x) / size) ** 2));
        for (let j = 0; j < rows; j++) down[j * count + k] = Math.exp(-(((j - y) / size) ** 2));
      });

      // a few cells change their mind every frame, which makes it flicker
      for (let n = noise.length * 0.012; n > 0; n--) {
        noise[(Math.random() * noise.length) | 0] = Math.random();
      }

      for (let j = 0, at = 0; j < rows; j++) {
        for (let i = 0; i < cols; i++, at++) {
          let sum = 0, weights = 0;
          for (let k = 0; k < count; k++) {
            const w = across[i * count + k] * down[j * count + k];
            sum += w;
            weights += (weight[k] = w * w * w);
          }
          const over = (sum - 0.12) * quiet[at] + (noise[at] - 0.5) * 0.16 - BAYER[((j & 7) << 3) | (i & 7)];
          if (over <= 0) {
            pixels[at] = page;
            continue;
          }
          let pick = BAYER[(((j + 3) & 7) << 3) | ((i + 5) & 7)] * weights;
          let k = 0;
          while (k < count - 1 && (pick -= weight[k]) > 0) k++;
          pixels[at] = cloudTones[k][over > 0.45 ? 2 : over > 0.2 ? 1 : 0];
        }
      }

      glow.level += (glow.goal - glow.level) * 0.18;
      if (glow.level > 0.02) {
        spot(glow.x, glow.y, 0, 130 / cell, tones[glow.accent] || cloudTones[0], (near) => near * near * glow.level);
      }
      for (let n = rings.length - 1; n >= 0; n--) {
        const ring = rings[n];
        const age = Math.max(0, time - ring.born) / RING;
        if (age >= 1) {
          rings.splice(n, 1);
          continue;
        }
        const radius = (1 - (1 - age) ** 2) * ring.size;
        spot(ring.x, ring.y, radius, 46 / cell, tones[ring.accent], (near) => near * (1 - age) * 1.3);
      }
      ctx.putImageData(image, 0, 0);
    }

    /* Lights the cells around a circle; `strength` gets 1 on it, 0 a width away */
    function spot(x, y, radius, width, colours, strength) {
      const far = radius + width;
      const right = Math.min(cols - 1, Math.ceil(x + far));
      const bottom = Math.min(rows - 1, Math.ceil(y + far));
      for (let j = Math.max(0, Math.floor(y - far)); j <= bottom; j++) {
        for (let i = Math.max(0, Math.floor(x - far)); i <= right; i++) {
          const near = 1 - Math.abs(Math.hypot(i - x, j - y) - radius) / width;
          if (near <= 0) continue;
          const over = strength(near) - BAYER[((j & 7) << 3) | (i & 7)];
          if (over > 0) pixels[j * cols + i] = colours[over > 0.35 ? 2 : 1];
        }
      }
    }

    function loop(time) {
      frame = requestAnimationFrame(loop);
      // about 13 frames a second is plenty until something is going on
      const busy = rings.length || glow.goal || glow.level > 0.02;
      if (time - last < (busy ? 22 : 75)) return;
      last = time;
      paint(time);
    }

    function start() {
      cancelAnimationFrame(frame);
      if (reduced.matches) paint(4000);
      else if (!document.hidden) frame = requestAnimationFrame(loop);
    }

    function refresh() {
      readColours();
      resize();
      start();
    }

    refresh();
    new ResizeObserver(() => {
      if (Math.ceil(box.clientWidth / cell) !== cols || Math.ceil(box.clientHeight / cell) !== rows) refresh();
    }).observe(box);
    document.fonts.ready.then(refresh);
    new MutationObserver(refresh).observe(root, { attributeFilter: ["data-theme"] });
    reduced.addEventListener("change", start);
    document.addEventListener("visibilitychange", start);

    return {
      ring(x, y, accent, size = 420) {
        if (reduced.matches) return;
        rings.push({ x: x / cell, y: y / cell, size: size / cell, accent, born: performance.now() });
      },
      glow(x, y, accent) {
        Object.assign(glow, { x: x / cell, y: y / cell, accent, goal: 0.9 });
      },
      dim() {
        glow.goal = 0;
      },
    };
  })();

  /* ---- the badge ----
     A weight on a springy strap. Everything is measured from the pivot, where
     the strap meets the hook, in its resting place: that is (0, 0). */

  const lanyard = (() => {
    const box = $(".lanyard");
    const badge = $(".badge");
    const turner = $(".turner");
    const [front, back] = badge.querySelectorAll(".face");
    const straps = box.querySelectorAll(".strap path");
    const STEP = 1 / 240;
    const GRAVITY = 4200;
    const STIFFNESS = 1000;
    const HOOK = 0.25; // weight of the hook, the badge's is 1
    const SAG = ((1 + HOOK) * GRAVITY) / STIFFNESS;

    const pivot = { x: 0, y: 0, px: 0, py: 0 };
    const body = { x: 0, y: 0, px: 0, py: 0 }; // the badge's centre of mass
    const middle = { x: 0, y: 0, vx: 0, vy: 0 }; // of the strap, which lags behind
    const lean = { x: 0, y: 0, toX: 0, toY: 0 }; // towards the pointer
    const spin = { angle: 0, speed: 0, to: 0 }; // front or back
    let home, length, reach, spread;
    let grip = null, frame = 0, last = 0, owed = 0, settled = 0;

    function measure() {
      const above = parseFloat(getComputedStyle(badge).fontSize) * 1.4;
      home = { x: badge.offsetLeft + badge.offsetWidth / 2, y: badge.offsetTop - above };
      length = home.y + 24;
      reach = above + badge.offsetHeight * 0.5;
      spread = clamp(length * 0.16, 9, 30);
      // a finger can pull it down too, unless that has to scroll the page
      badge.style.touchAction = root.scrollHeight > root.clientHeight ? "" : "none";
    }

    function place(x, y, angle = 0) {
      Object.assign(pivot, { x, y, px: x, py: y });
      const bx = x - Math.sin(angle) * reach, by = y + Math.cos(angle) * reach;
      Object.assign(body, { x: bx, y: by, px: bx, py: by });
      Object.assign(middle, { x: x / 2, y: (y - length) / 2, vx: 0, vy: 0 });
    }

    function step() {
      const keep = grip ? 0.82 : Math.exp(-2.2 * STEP);
      for (const point of [pivot, body]) {
        const x = point.x + (point.x - point.px) * keep;
        const y = point.y + (point.y - point.py) * keep + GRAVITY * STEP * STEP;
        Object.assign(point, { x, y, px: point.x, py: point.y });
      }

      // the strap pulls back when it is stretched, and never pushes
      const dx = pivot.x, dy = pivot.y + length;
      const distance = Math.hypot(dx, dy) || 1;
      const stretch = distance - (length - SAG);
      if (stretch > 0) {
        const leaving = ((pivot.x - pivot.px) * dx + (pivot.y - pivot.py) * dy) / distance / STEP;
        const pull = (Math.max(0, STIFFNESS * stretch + 20 * leaving) * STEP * STEP) / HOOK / distance;
        pivot.x -= dx * pull;
        pivot.y -= dy * pull;
      }

      if (grip) {
        const ax = (body.x - pivot.x) / reach, ay = (body.y - pivot.y) / reach;
        const ex = grip.x - (pivot.x + ax * grip.along + ay * grip.side);
        const ey = grip.y - (pivot.y + ay * grip.along - ax * grip.side);
        const share = clamp(grip.along / reach, 0, 1);
        pivot.x += ex * 0.3 * (1 - share);
        pivot.y += ey * 0.3 * (1 - share);
        body.x += ex * 0.3 * share;
        body.y += ey * 0.3 * share;
      }

      // the badge itself is rigid
      const bx = body.x - pivot.x, by = body.y - pivot.y;
      const fix = 1 - reach / (Math.hypot(bx, by) || 1);
      const share = 1 / (1 + HOOK);
      pivot.x += bx * fix * share;
      pivot.y += by * fix * share;
      body.x -= bx * fix * (1 - share);
      body.y -= by * fix * (1 - share);

      middle.vx += ((pivot.x / 2 - middle.x) * 420 - middle.vx * 13) * STEP;
      middle.vy += (((pivot.y - length) / 2 - middle.y) * 420 - middle.vy * 13) * STEP;
      middle.x += middle.vx * STEP;
      middle.y += middle.vy * STEP;

      spin.speed += ((spin.to - spin.angle) * 130 - spin.speed * 17) * STEP;
      spin.angle += spin.speed * STEP;
      lean.x += (lean.toX - lean.x) * 0.035;
      lean.y += (lean.toY - lean.y) * 0.035;
    }

    function draw() {
      const angle = Math.atan2(pivot.x - body.x, body.y - pivot.y);
      const twist = clamp((pivot.x - pivot.px) / STEP / 45, -24, 24);
      badge.style.transform =
        `translate(${pivot.x.toFixed(2)}px, ${pivot.y.toFixed(2)}px) rotate(${angle.toFixed(4)}rad)`;
      // one flat card: past the edge the other side is shown, mirrored back.
      // (Two faces with backface-visibility go missing in Safari's engine.)
      const over = spin.angle + lean.y + twist;
      const facing = Math.cos((over * Math.PI) / 180) > 0;
      if (facing === front.hidden) swap(facing ? back : front, facing ? front : back);
      turner.style.transform =
        `perspective(900px) rotateX(${lean.x.toFixed(2)}deg) rotateY(${over.toFixed(2)}deg)` +
        (facing ? "" : " scaleX(-1)");

      // each strap is a curve through the lagging middle, bowed out by its slack
      const chord = Math.hypot(pivot.x, pivot.y + length);
      const bow = Math.min(110, Math.sqrt(Math.max(0, length - SAG - chord) * chord * 1.5));
      const cx = home.x + 2 * middle.x - pivot.x / 2;
      const cy = home.y + 2 * middle.y - (pivot.y - length) / 2;
      straps.forEach((strap, i) => {
        const side = i ? 1 : -1;
        strap.setAttribute(
          "d",
          `M${home.x + side * spread} ${home.y - length}` +
            `Q${(cx + side * (spread / 2 + bow)).toFixed(1)} ${(cy + bow * 0.3).toFixed(1)} ` +
            `${(home.x + pivot.x).toFixed(1)} ${(home.y + pivot.y).toFixed(1)}`
        );
      });
    }

    function swap(from, to) {
      const focused = from.contains(document.activeElement);
      from.hidden = true;
      to.hidden = false;
      if (focused) to.querySelector(".turn").focus({ preventScroll: true });
    }

    function rest() {
      place(0, 0);
      spin.angle = spin.to;
      spin.speed = 0;
      Object.assign(lean, { x: lean.toX, y: lean.toY });
      draw();
      // text is sharpest without any transform
      badge.style.transform = "";
      if (!lean.x && !lean.y) turner.style.transform = "";
    }

    function loop(time) {
      frame = requestAnimationFrame(loop);
      owed += clamp((time - last) / 1000, 0, 1 / 20);
      last = time;
      for (; owed >= STEP; owed -= STEP) step();
      draw();

      const speed = Math.hypot(pivot.x - pivot.px, pivot.y - pivot.py, body.x - body.px, body.y - body.py) / STEP;
      const still =
        !grip && speed < 3 && Math.hypot(pivot.x, pivot.y, body.x) < 0.6 &&
        Math.abs(spin.to - spin.angle) < 0.1 && Math.abs(spin.speed) < 1 &&
        Math.hypot(lean.toX - lean.x, lean.toY - lean.y) < 0.05;
      settled = still ? settled + 1 : 0;
      if (settled > 10) {
        cancelAnimationFrame(frame);
        frame = 0;
        rest();
      }
    }

    function wake() {
      if (reduced.matches) return rest();
      if (frame || document.hidden) return;
      last = performance.now();
      owed = settled = 0;
      frame = requestAnimationFrame(loop);
    }

    function turn(over = !spin.to) {
      spin.to = over ? 180 : 0;
      wake();
    }

    /* Drag to swing, click or tap to turn it over */
    let press = null; // the last one, a click still needs it after the release
    const local = (event) => {
      const at = box.getBoundingClientRect();
      return { x: event.clientX - at.left - home.x, y: event.clientY - at.top - home.y };
    };
    function hold(event) {
      const point = local(event);
      // past its length the strap gives a little, then stops
      const free = length + grip.along;
      const far = Math.hypot(point.x, point.y + length);
      const share = far > free ? (free + 70 * (1 - Math.exp((free - far) / 160))) / far : 1;
      grip.x = point.x * share;
      grip.y = (point.y + length) * share - length;
    }
    badge.addEventListener("pointerdown", (event) => {
      if (event.button || !event.isPrimary) return;
      press = { id: event.pointerId, x: event.clientX, y: event.clientY, down: true, moved: false };
    });
    addEventListener("pointermove", (event) => {
      if (!press?.down || event.pointerId !== press.id || reduced.matches) return;
      if (!grip && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 6) {
        press.moved = true;
        const point = local(event);
        const ax = (body.x - pivot.x) / reach, ay = (body.y - pivot.y) / reach;
        const gx = point.x - pivot.x, gy = point.y - pivot.y;
        grip = { along: gx * ax + gy * ay, side: gx * ay - gy * ax, x: point.x, y: point.y };
        badge.setPointerCapture(press.id);
        badge.classList.add("is-held");
        wake();
      }
      if (grip) hold(event);
    });
    function release() {
      if (press) press.down = false;
      grip = null;
      badge.classList.remove("is-held");
    }
    addEventListener("pointerup", release);
    addEventListener("pointercancel", release);
    badge.addEventListener("dragstart", (event) => event.preventDefault());
    badge.addEventListener("click", (event) => {
      if (press?.moved && event.detail) event.preventDefault();
      else if (!event.target.closest("a")) turn();
    });

    // lean towards the mouse
    badge.addEventListener("pointermove", (event) => {
      if (event.pointerType !== "mouse" || grip || reduced.matches) return;
      const point = local(event);
      const across = clamp((point.x - pivot.x) / badge.offsetWidth, -0.5, 0.5);
      const down = clamp((point.y - pivot.y - reach) / badge.offsetHeight, -0.5, 0.5);
      lean.toX = down * -9;
      lean.toY = across * 16;
      wake();
    });
    badge.addEventListener("pointerleave", () => {
      lean.toX = lean.toY = 0;
      wake();
    });

    measure();
    if (reduced.matches) rest();
    else {
      place(length * 0.35, -length - badge.offsetHeight * 0.4, -0.5);
      draw();
      wake();
    }
    root.classList.add("is-hung");
    addEventListener("resize", () => {
      const before = [home.x, home.y, reach].join();
      measure();
      if ([home.x, home.y, reach].join() !== before) rest();
    });
    document.addEventListener("visibilitychange", wake);
    reduced.addEventListener("change", rest);

    return {
      turn,
      push(x, y) {
        body.px -= x * STEP;
        body.py -= y * STEP;
        wake();
      },
    };
  })();

  /* ---- cards ---- */

  const list = $(".cards");
  const cards = [...list.querySelectorAll(".card")];
  const accentOf = (card) => card.dataset.accent;

  // Mouse: the card tilts, and the edges of the ones around it light up
  let mouse = null, pending = 0;
  function follow() {
    pending = 0;
    for (const card of cards) {
      const box = card.parentNode.getBoundingClientRect();
      const x = mouse.x - box.left, y = mouse.y - box.top;
      const near = x > -160 && y > -160 && x < box.width + 160 && y < box.height + 160;
      if (near) {
        card.style.setProperty("--x", `${x.toFixed(1)}px`);
        card.style.setProperty("--y", `${y.toFixed(1)}px`);
      } else {
        card.style.removeProperty("--x");
        card.style.removeProperty("--y");
      }
      card.style.transform =
        card === mouse.card && !reduced.matches
          ? `perspective(600px) rotateX(${((0.5 - y / box.height) * 16).toFixed(2)}deg) ` +
            `rotateY(${((x / box.width - 0.5) * 16).toFixed(2)}deg) scale(1.04)`
          : "";
    }
    if (mouse.card) field.glow(mouse.x, mouse.y, accentOf(mouse.card));
    else field.dim();
  }
  addEventListener("pointermove", (event) => {
    if (event.pointerType !== "mouse") return;
    mouse = { x: event.clientX, y: event.clientY, card: event.target.closest?.(".card") };
    pending ||= requestAnimationFrame(follow);
  });
  root.addEventListener("pointerleave", () => {
    if (!mouse) return;
    mouse = { x: -1e4, y: -1e4, card: null };
    pending ||= requestAnimationFrame(follow);
  });

  // Touch: only a real tap opens a link. Not a swipe that starts on a card,
  // not a finger that wanders off and comes back, not a tap to stop scrolling.
  let touch = null, scrolled = 0;
  const lift = () => {
    if (!touch) return;
    clearTimeout(touch.timer);
    touch.card?.classList.remove("is-pressed");
  };
  addEventListener("scroll", () => (scrolled = performance.now()), { passive: true });
  list.addEventListener("pointerdown", (event) => {
    lift();
    const card = event.target.closest(".card");
    touch = event.pointerType === "mouse" ? null : {
      card,
      x: event.clientX,
      y: event.clientY,
      page: scrollY,
      stray: !event.isPrimary || performance.now() - scrolled < 120,
    };
    // wait a moment, so cards don't flash when they are swiped over
    if (touch && !touch.stray) touch.timer = setTimeout(() => card?.classList.add("is-pressed"), 80);
  });
  addEventListener("pointermove", (event) => {
    if (!touch || event.pointerType === "mouse") return;
    if (Math.hypot(event.clientX - touch.x, event.clientY - touch.y) > 8) {
      touch.stray = true;
      lift();
    }
  });
  addEventListener("pointercancel", () => {
    if (touch) touch.stray = true;
    lift();
  });
  addEventListener("pointerup", lift);
  list.addEventListener("click", (event) => {
    const card = event.target.closest(".card");
    if (!card) return;
    if (event.detail && touch && (touch.stray || Math.abs(scrollY - touch.page) > 2)) {
      event.preventDefault();
      return;
    }
    const box = card.getBoundingClientRect();
    const byKey = !event.detail;
    field.ring(
      byKey ? box.left + box.width / 2 : event.clientX,
      byKey ? box.top + box.height / 2 : event.clientY,
      accentOf(card)
    );
  });
  addEventListener("pageshow", lift);

  // Anywhere else a tap just makes a splash
  let splashes = 0;
  $("main").addEventListener("click", (event) => {
    if (event.target.closest("a, button, .badge")) return;
    field.ring(event.clientX, event.clientY, flavors[splashes++ % flavors.length], 300);
  });

  /* ---- today's invader ----
     One a day, in one of the 14 accents, paces along the top of the cards
     until it is grabbed. The back of the badge has room for all of them;
     only this browser remembers which ones are there. */

  (() => {
    const invader = $(".invader");
    const legs = invader.querySelector("use");
    const today = root.dataset.accent;
    const PIXEL = 2; // one step
    let x = 0, way = 1, steps = 0, timer = 0, left = 0, right = 0, gaps = [];

    function count() {
      const [total, note] = $(".tally").children;
      total.textContent = `${got.length} of ${flavors.length}`;
      note.textContent =
        got.length >= flavors.length ? "that's all of them"
        : invader.hidden ? "next one tomorrow"
        : "one a day. today's is still loose";
      for (const spot of document.querySelectorAll(".strip i, .album svg")) {
        spot.classList.toggle("is-grabbed", got.includes(spot.dataset.accent));
      }
      root.classList.toggle("is-complete", got.length >= flavors.length);
    }

    // from the first card in the top row to the last one
    function survey() {
      const items = cards.map((card) => card.parentNode);
      const row = items.filter((item) => item.offsetTop === items[0].offsetTop);
      const last = row.at(-1);
      left = row[0].offsetLeft + 10;
      right = last.offsetLeft + last.offsetWidth - invader.offsetWidth - 10;
      gaps = row.slice(1).map((item) => item.offsetLeft - parseFloat(getComputedStyle(list).columnGap) / 2);
    }

    function stand() {
      x = clamp(x, left, right);
      const middle = x + invader.offsetWidth / 2;
      const hop = gaps.some((gap) => Math.abs(gap - middle) < 13) ? 3 * PIXEL : 0;
      invader.style.transform = `translate(${x}px, ${-hop}px)`;
    }

    function walk() {
      if (document.hidden) return;
      if (steps-- > 0) {
        x += way * PIXEL;
        if (x <= left || x >= right) way = -way;
        stand();
        legs.setAttribute("href", steps % 2 ? "#invader-step" : "#invader");
        timer = setTimeout(walk, 130);
      } else {
        // a break, then on, or back the way it came
        steps = 2 * Math.round(8 + Math.random() * 22);
        if (Math.random() < 0.4) way = -way;
        timer = setTimeout(walk, 900 + Math.random() * 2600);
      }
    }

    function grab() {
      if (got.includes(today)) return;
      clearTimeout(timer);
      got.push(today);
      try {
        localStorage.setItem("socials", JSON.stringify({ got, day }));
      } catch {
        // private browsing: it stays until the page is closed
      }
      const start = invader.getBoundingClientRect();
      const end = $(".turner").getBoundingClientRect();
      const dx = end.left + end.width / 2 - (start.left + start.width / 2);
      const dy = end.top + end.height / 2 - (start.top + start.height / 2);
      field.ring(start.left + start.width / 2, start.top + start.height / 2, today, 300);

      const arrive = () => {
        const focused = document.activeElement === invader;
        invader.hidden = true;
        count();
        lanyard.turn(true);
        if (focused) $(".front .turn").focus({ preventScroll: true }); // and with it to the back
        lanyard.push(dx < -50 ? -520 : 260, -160);
        field.ring(end.left + end.width / 2, end.top + end.height / 2, today, 560);
        setTimeout(() => lanyard.turn(false), 5000);
      };
      if (reduced.matches || !invader.animate) return arrive();
      const at = (share, lift) => `translate(${x + dx * share}px, ${dy * share - lift}px)`;
      invader.style.zIndex = 2;
      invader.animate(
        [
          { transform: at(0, 0), easing: "ease-out" },
          { transform: at(0, 26), offset: 0.22, easing: "ease-in-out" },
          { transform: at(0.5, 90), offset: 0.62, easing: "ease-in" },
          { transform: `${at(1, 0)} scale(0.6)` },
        ],
        { duration: 750, fill: "forwards" }
      ).onfinish = arrive;
    }

    // everybody blinks, the one on the badge too
    function blink() {
      root.classList.add("is-blinking");
      setTimeout(() => root.classList.remove("is-blinking"), 130);
      setTimeout(blink, 2500 + Math.random() * 5000);
    }

    if (!grabbed && got.length < flavors.length && cards.length) {
      invader.hidden = false;
      survey();
      x = left + Math.random() * (right - left) * 0.6;
      stand();
      if (!reduced.matches) timer = setTimeout(walk, 1500);
      invader.addEventListener("click", grab);
      new ResizeObserver(() => {
        survey();
        stand();
      }).observe(list);
      document.addEventListener("visibilitychange", () => {
        clearTimeout(timer);
        if (!reduced.matches && !got.includes(today)) walk();
      });
    }
    count();
    if (!reduced.matches) setTimeout(blink, 3000);
  })();
})();
