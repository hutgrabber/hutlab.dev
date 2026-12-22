/* The disco on /socials/. Two small pixel canvases that CSS scales up: the
   mirror ball, and the light it throws around the room. Every mirror on the
   ball has a direction; that one number decides both how the mirror looks and
   where its reflection lands, so the ball and the room always agree.
   No dependencies. The links work without any of this. */
(function () {
  var ball = document.getElementById("ball");
  var ballCanvas = document.getElementById("ball-canvas");
  var roomCanvas = document.getElementById("lights");
  if (!ball || !ballCanvas.getContext || !roomCanvas.getContext) return;

  var root = document.documentElement;
  var bctx = ballCanvas.getContext("2d");
  var rctx = roomCanvas.getContext("2d");
  var darkQuery = window.matchMedia("(prefers-color-scheme: dark)");
  var stillQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

  var W = ballCanvas.width;
  var H = ballCanvas.height;
  var R = 30;                 // ball radius, in ball pixels
  var CX = W / 2;
  var CY = 46;
  var BANDS = 13;             // rows of mirrors, top to bottom
  var AROUND = 28;            // mirrors in a full turn
  var TURN = 56;              // seconds per turn
  var FRAME = 1000 / 24;
  var CELL = 4;               // CSS pixels per room pixel

  /* repeatable randomness, so the ball is the same ball on every visit */
  var seed = 7;
  function rnd() {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  }
  function dir(x, y, z) {
    var l = Math.sqrt(x * x + y * y + z * z);
    return [x / l, y / l, z / l];
  }

  /* --- mirrors: a direction each, nudged off true like hand-glued glass --- */
  var mirrors = [];
  for (var b = 0; b < BANDS; b++) {
    for (var a = 0; a < AROUND; a++) {
      mirrors.push({
        lat: ((b + 0.5) / BANDS - 0.5) * Math.PI + (rnd() - 0.5) * 0.08,
        lon: ((a + 0.5) / AROUND) * Math.PI * 2 + (rnd() - 0.5) * 0.08,
        size: rnd(),
        gel: Math.floor(rnd() * 8)
      });
    }
  }

  /* --- which mirror row and angle each ball pixel sits on --- */
  var pixels = [];
  for (var y = -R; y < R; y++) {
    for (var x = -R; x < R; x++) {
      var nx = (x + 0.5) / R;
      var ny = (y + 0.5) / R;
      var rr = nx * nx + ny * ny;
      if (rr > 1) continue;
      var band = ((Math.asin(ny) / Math.PI + 0.5) * BANDS);
      pixels.push({
        at: ((CY + y) * W + CX + x) * 4,
        band: Math.min(BANDS - 1, Math.floor(band)),
        seam: Math.floor(band) !== Math.floor((Math.asin(Math.max(-1, (y - 0.5) / R)) / Math.PI + 0.5) * BANDS),
        lon: Math.atan2(nx, Math.sqrt(1 - rr)),
        rim: rr > 0.86
      });
    }
  }

  /* --- lamps the ball can see in the room around it --- */
  var lamps = [
    { d: dir(-0.55, -0.7, 0.75), gel: -1, r: 0.86 },
    { d: dir(0.5, -0.45, 0.8), gel: 0, r: 0.93 },
    { d: dir(-0.75, 0.1, 0.6), gel: 4, r: 0.93 },
    { d: dir(0.85, 0.3, 0.4), gel: 6, r: 0.92 },
    { d: dir(0.1, 0.75, 0.65), gel: 2, r: 0.95 },
    { d: dir(-0.35, 0.6, 0.3), gel: 3, r: 0.94 },
    { d: dir(0.1, -0.2, 1), gel: 5, r: 0.965 },
    { d: dir(0.9, -0.5, -0.2), gel: 1, r: 0.92 },
    { d: dir(-0.9, -0.35, -0.2), gel: 0, r: 0.93 }
  ];

  var palette;
  function rgb(hex) {
    var n = parseInt(hex.trim().slice(1), 16);
    return [n >> 16, (n >> 8) & 255, n & 255];
  }
  function mix(p, q, t) {
    return [0, 1, 2].map(function (i) { return Math.round(p[i] + (q[i] - p[i]) * t); });
  }
  function readPalette() {
    var css = getComputedStyle(root);
    var dark = darkQuery.matches;
    var gels = [1, 2, 3, 4, 5, 6, 7].map(function (n) {
      return rgb(css.getPropertyValue("--gel-" + n));
    });
    palette = {
      dark: dark,
      gels: gels,
      silver: (dark
        ? ["#1d1533", "#372b57", "#5b4d82", "#8b7eb2", "#c3bae0", "#f3efff"]
        : ["#5f5480", "#7f74a3", "#a49ac4", "#c6bfde", "#e4dff2", "#ffffff"]).map(rgb),
      seam: rgb(dark ? "#120c22" : "#4a3f6b"),
      cord: dark ? "#5b4d82" : "#7f74a3",
      css: gels.map(function (g) { return "rgb(" + g.join(",") + ")"; })
    };
  }

  /* --- the ball --- */
  var glints = [];
  function shade(m, turn) {
    var lon = m.lon + turn;
    var c = Math.cos(m.lat);
    var n = [c * Math.sin(lon), Math.sin(m.lat), c * Math.cos(lon)];
    m.n = n;
    if (n[2] < -0.1) return;

    // what this mirror reflects toward the viewer
    var r = [2 * n[2] * n[0], 2 * n[2] * n[1], 2 * n[2] * n[2] - 1];
    var level = 1.9 - r[1] * 1.5 - r[0] * 0.5 + (m.size - 0.5) * 1.5;
    var tint = null;
    var hot = 0;
    for (var i = 0; i < lamps.length; i++) {
      var l = lamps[i];
      var k = (r[0] * l.d[0] + r[1] * l.d[1] + r[2] * l.d[2] - l.r) / (1 - l.r);
      if (k > hot) { hot = k; tint = l; }
    }
    m.hot = hot;
    if (hot > 0) level = tint.gel < 0 ? 4 + hot * 2 : level;
    level = Math.max(0, Math.min(5, Math.round(level)));
    m.color = palette.silver[level];
    if (hot > 0 && tint.gel >= 0) {
      m.color = hot > 0.62
        ? mix(palette.gels[tint.gel], [255, 255, 255], 0.55)
        : palette.gels[tint.gel];
    }
  }

  function star(x, y, size, color) {
    bctx.fillStyle = color;
    bctx.fillRect(x - size, y, size * 2 + 1, 1);
    bctx.fillRect(x, y - size, 1, size * 2 + 1);
    if (size > 2) bctx.fillRect(x - 1, y - 1, 3, 3);
  }

  function drawBall(turn) {
    var image = bctx.createImageData(W, H);
    var data = image.data;
    var step = (Math.PI * 2) / AROUND;
    var i;
    for (i = 0; i < mirrors.length; i++) shade(mirrors[i], turn);

    for (i = 0; i < pixels.length; i++) {
      var p = pixels[i];
      var at = (p.lon - turn) / step;
      var col = Math.floor(at);
      var color;
      // the seam between two mirrors is the first pixel of each
      var edge = p.seam || at - col < 0.16;
      var m = mirrors[p.band * AROUND + (((col % AROUND) + AROUND) % AROUND)];
      color = edge ? palette.seam : m.color || palette.silver[0];
      if (p.rim && !edge) color = mix(color, palette.seam, 0.35);
      data[p.at] = color[0];
      data[p.at + 1] = color[1];
      data[p.at + 2] = color[2];
      data[p.at + 3] = 255;
    }
    bctx.putImageData(image, 0, 0);

    // cord and cap
    bctx.fillStyle = palette.cord;
    bctx.fillRect(CX - 1, 0, 2, CY - R - 3);
    bctx.fillRect(CX - 4, CY - R - 3, 8, 3);

    // the brightest mirrors flare
    glints.length = 0;
    for (i = 0; i < mirrors.length; i++) {
      if (mirrors[i].n[2] > 0.1 && mirrors[i].hot > 0.7) glints.push(mirrors[i]);
    }
    glints.sort(function (p, q) { return q.hot - p.hot; });
    for (i = 0; i < Math.min(5, glints.length); i++) {
      var g = glints[i];
      star(
        Math.round(CX + g.n[0] * R),
        Math.round(CY + g.n[1] * R),
        Math.round((g.hot - 0.7) * 22) + 1,
        palette.dark ? "#ffffff" : "#fffdf2"
      );
    }
  }

  /* --- the room --- */
  var room = { w: 0, h: 0, x: 0, y: 0, depth: 0 };
  function measure() {
    var w = roomCanvas.clientWidth;
    var h = roomCanvas.clientHeight;
    room.w = roomCanvas.width = Math.ceil(w / CELL);
    room.h = roomCanvas.height = Math.ceil(h / CELL);
    var box = ballCanvas.getBoundingClientRect();
    room.x = (box.left + box.width / 2) / CELL;
    room.y = (box.top + window.scrollY + (box.height * CY) / H) / CELL;
    room.depth = (Math.max(w, h) * 0.42) / CELL;
  }

  // spotlights aimed at the ball from the front, each with its own gel
  var spots = [
    { d: dir(-0.75, 0.3, 1), gel: 0 },
    { d: dir(0.8, 0.15, 1), gel: 4 },
    { d: dir(0.1, 0.7, 1), gel: 6 },
    { d: dir(-0.1, -0.35, 1), gel: 2 }
  ];

  function drawRoom(turn) {
    rctx.clearRect(0, 0, room.w, room.h);
    rctx.globalCompositeOperation = palette.dark ? "lighter" : "source-over";
    var unit = Math.max(1.3, Math.min(4, room.depth / 48));
    for (var s = 0; s < spots.length; s++) {
      var l = spots[s].d;
      rctx.fillStyle = palette.css[spots[s].gel];
      for (var i = 0; i < mirrors.length; i++) {
        // each spotlight only catches some of the mirrors, or it's confetti
        var m = mirrors[i];
        if (m.gel % 4 !== s && m.gel - 3 !== s) continue;
        var facing = m.n[0] * l[0] + m.n[1] * l[1] + m.n[2] * l[2];
        if (facing < 0.05) continue;

        // bounce the spotlight off the mirror onto the wall behind the ball
        var dx = 2 * facing * m.n[0] - l[0];
        var dy = 2 * facing * m.n[1] - l[1];
        var dz = 2 * facing * m.n[2] - l[2];
        if (dz > -0.1) continue;
        var far = -1 / dz;
        var ox = dx * far * room.depth;
        var oy = dy * far * room.depth;
        var x = room.x + ox;
        var y = room.y + oy;
        // light landing at an angle smears away from the ball
        var long = unit * (0.8 + m.size * 0.5) * Math.min(4.5, far);
        var wide = unit * (0.8 + m.size * 0.5) * Math.min(1.8, Math.sqrt(far));
        if (x < -long || y < -long || x > room.w + long || y > room.h + long) continue;

        var dist = Math.sqrt(ox * ox + oy * oy) || 1;
        var ex = ox / dist;
        var ey = oy / dist;
        var alpha = (palette.dark ? 0.62 : 0.68) * Math.min(1, 1.9 / far) * (0.5 + m.size * 0.5);
        // shimmer: slow, in steps, each light on its own beat
        alpha *= 0.7 + 0.3 * Math.round(Math.sin(turn * (24 + i % 9) + i) * 2) / 2;
        rctx.globalAlpha = alpha * 0.22;
        streak(x, y, ex, ey, long + 2, wide + 2);
        rctx.globalAlpha = alpha;
        streak(x, y, ex, ey, long, wide);
      }
    }
    rctx.globalAlpha = 1;
  }
  function streak(x, y, ex, ey, long, wide) {
    rctx.beginPath();
    rctx.moveTo(x + ex * long - ey * wide, y + ey * long + ex * wide);
    rctx.lineTo(x + ex * long + ey * wide, y + ey * long - ex * wide);
    rctx.lineTo(x - ex * long + ey * wide, y - ey * long - ex * wide);
    rctx.lineTo(x - ex * long - ey * wide, y - ey * long + ex * wide);
    rctx.fill();
  }

  /* --- running it --- */
  var turn = 0.4;
  var last = 0;
  var moving = !stillQuery.matches;
  var request = 0;

  function draw() {
    drawBall(turn);
    drawRoom(turn);
  }
  function tick(now) {
    request = requestAnimationFrame(tick);
    var passed = now - last;
    if (passed < FRAME - 2) return;
    last = now;
    turn = (turn + (Math.min(passed, 100) / 1000 / TURN) * Math.PI * 2) % (Math.PI * 2);
    draw();
  }
  function setMoving(on) {
    moving = on;
    cancelAnimationFrame(request);
    root.classList.toggle("still", !on);
    root.classList.toggle("moving", on);
    ball.setAttribute("aria-pressed", String(on));
    if (on) request = requestAnimationFrame(tick);
  }

  ball.addEventListener("click", function () { setMoving(!moving); });
  stillQuery.addEventListener("change", function () { setMoving(!stillQuery.matches); });
  darkQuery.addEventListener("change", function () { readPalette(); draw(); });
  new ResizeObserver(function () { measure(); draw(); }).observe(roomCanvas);

  readPalette();
  measure();
  draw();
  setMoving(moving);
})();
