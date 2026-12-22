/* /socials/: the picked link (hover, focus or arrow keys) shows as a big
   pixel icon next to the list, and its address at the prompt. The icons are
   read from the SVGs already in the list. The links work without this. */
(function () {
  var stage = document.querySelector(".stage");
  var canvas = stage.querySelector("canvas");
  var ctx = canvas.getContext("2d");
  var title = document.querySelector(".socials h1");
  var links = Array.prototype.slice.call(document.querySelectorAll(".link"));
  var address = document.querySelector(".open-url");
  var still = matchMedia("(prefers-reduced-motion: reduce)");
  var light = matchMedia("(prefers-color-scheme: light)");
  if (!ctx || !links.length) return;

  var FADE = 260;       // ms for one icon to dissolve into the next
  var BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(function (n) {
    return (n + 0.5) / 16;
  });

  /* each icon as 16x16 on/off pixels */
  var icons = links.map(function (link) {
    var c = document.createElement("canvas");
    c.width = c.height = 16;
    var g = c.getContext("2d", { willReadFrequently: true });
    g.fill(new Path2D(link.querySelector("path").getAttribute("d")));
    var data = g.getImageData(0, 0, 16, 16).data;
    var on = [];
    for (var i = 0; i < 256; i++) on.push(data[i * 4 + 3] > 127);
    return on;
  });

  /* --- colours, from the site's own tokens --- */
  var back, face, shadow;
  function readColours() {
    var css = getComputedStyle(document.documentElement);
    function token(name) {
      var n = parseInt(css.getPropertyValue(name).trim().slice(1), 16);
      return [n >> 16, (n >> 8) & 255, n & 255];
    }
    function mix(a, b, t) {
      return a.map(function (v, i) { return v + (b[i] - v) * t; });
    }
    function pack(c) {
      return (255 << 24) | (Math.round(c[2]) << 16) | (Math.round(c[1]) << 8) | Math.round(c[0]);
    }
    var surface = token("--surface");
    var accent = token("--accent");
    var strong = token("--accent-strong");
    var dark = !light.matches;
    back = [
      surface,
      mix(surface, accent, dark ? 0.09 : 0.08),
      mix(surface, accent, dark ? 0.19 : 0.17),
      mix(surface, accent, dark ? 0.3 : 0.27)
    ].map(pack);
    face = (dark
      ? [mix(strong, [255, 255, 255], 0.6), strong, accent, mix(accent, surface, 0.32)]
      : [mix(accent, [255, 255, 255], 0.38), accent, mix(accent, strong, 0.6), strong]
    ).map(pack);
    shadow = pack(dark ? token("--bg") : mix(surface, strong, 0.42));
  }

  /* --- the picture: icon, hard shadow and a glow, all dithered --- */
  var cols = 0, rows = 0, image, pixels, from, to, noise;
  var picked = 0;

  function paint(on) {
    var overlaid = title.offsetTop + title.offsetHeight > stage.offsetTop &&
      title.offsetLeft >= stage.offsetLeft - 1 && title.offsetTop >= stage.offsetTop;
    var size = Math.max(1, Math.floor(Math.min(rows * 0.74, cols * (overlaid ? 0.4 : 0.6)) / 16));
    var left = overlaid ? Math.round(cols - size * 16 - cols * 0.07) : Math.round((cols - size * 16) / 2);
    var top = Math.round((rows - size * 16) / 2);
    var cx = left + size * 8;
    var cy = top + size * 8;
    var reach = size * 21;
    var drop = Math.ceil(size / 2);
    var out = new Uint32Array(cols * rows);

    function hit(x, y) {
      var ix = Math.floor((x - left) / size);
      var iy = Math.floor((y - top) / size);
      return ix >= 0 && iy >= 0 && ix < 16 && iy < 16 && on[iy * 16 + ix];
    }
    function pick(ramp, level, x, y) {
      var n = Math.floor(level + BAYER[(y & 3) * 4 + (x & 3)]);
      return ramp[Math.max(0, Math.min(ramp.length - 1, n))];
    }
    for (var y = 0; y < rows; y++) {
      for (var x = 0; x < cols; x++) {
        var colour;
        if (hit(x, y)) {
          colour = pick(face, ((x - left) * 0.7 + (y - top) * 1.3) / (size * 32) * 3.4 - 0.4, x, y);
        } else if (hit(x - drop, y - drop)) {
          colour = shadow;
        } else {
          var d = Math.sqrt((x - cx) * (x - cx) + (y - cy) * (y - cy)) / reach;
          colour = pick(back, 3.2 * (1 - d) - 0.1, x, y);
        }
        out[y * cols + x] = colour;
      }
    }
    return out;
  }

  function show(buffer) {
    pixels.set(buffer);
    ctx.putImageData(image, 0, 0);
  }

  var request = 0;
  function change() {
    cancelAnimationFrame(request);
    to = paint(icons[picked]);
    if (still.matches) return show(to);
    from = new Uint32Array(pixels);
    var start = performance.now();
    (function step(now) {
      var t = Math.max(0, now - start) / FADE;
      for (var i = 0; i < to.length; i++) pixels[i] = t >= noise[i] ? to[i] : from[i];
      ctx.putImageData(image, 0, 0);
      if (t < 1) request = requestAnimationFrame(step);
    })(start);
  }

  function resize() {
    cancelAnimationFrame(request);
    var cell = stage.clientWidth > 520 ? 4 : stage.clientHeight < 260 ? 2 : 3;
    cols = canvas.width = Math.ceil(stage.clientWidth / cell);
    rows = canvas.height = Math.ceil(stage.clientHeight / cell);
    canvas.style.width = cols * cell + "px";
    canvas.style.height = rows * cell + "px";
    image = ctx.createImageData(cols, rows);
    pixels = new Uint32Array(image.data.buffer);
    noise = new Float32Array(cols * rows);
    for (var i = 0; i < noise.length; i++) noise[i] = Math.random();
    show(paint(icons[picked]));
  }

  /* --- picking --- */
  function pickLink(n) {
    if (n === picked) return;
    links[picked].classList.remove("is-on");
    picked = n;
    links[n].classList.add("is-on");
    address.textContent = links[n].href.replace(/^(https?:\/\/(www\.)?|mailto:)/, "").replace(/\/$/, "");
    change();
  }

  links.forEach(function (link, n) {
    link.addEventListener("pointerenter", function () { stopIntro(); pickLink(n); });
    link.addEventListener("focus", function () { stopIntro(); pickLink(n); });
  });
  document.addEventListener("keydown", function (e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    var by = { ArrowDown: 1, j: 1, ArrowUp: -1, k: -1 }[e.key];
    if (!by) return;
    e.preventDefault();
    var here = links.indexOf(document.activeElement);
    links[here < 0 ? picked : (here + by + links.length) % links.length].focus();
  });

  /* --- on arrival the selection runs down the list once and returns --- */
  var intro = 0;
  function stopIntro() { clearTimeout(intro); }
  function runIntro(n) {
    intro = setTimeout(function () {
      pickLink(n % links.length);
      if (n < links.length) runIntro(n + 1);
    }, n === 1 ? 500 : 150);
  }

  readColours();
  resize();
  new ResizeObserver(resize).observe(stage);
  light.addEventListener("change", function () { readColours(); show(paint(icons[picked])); });
  if (!still.matches) runIntro(1);
})();
