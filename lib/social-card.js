/* Draws the picture that iMessage, WhatsApp, Threads and the like show when
   somebody shares /socials/. It is made on every build from the same links as
   the page, so it never needs updating by hand.

   Everything in it is a shape, the text too: the machine that builds the site
   doesn't have the site's fonts. */

import { createHash } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { dirname } from "node:path";
import sharp from "sharp";

const WIDTH = 1200;
const HEIGHT = 630;
const PAGE = "#11111b";
const SURFACE = "#1e1e2e";
const LINE = "#45475a";
const TEXT = "#cdd6f4";
const METAL = "#7f849c";
const INK = "#11111b";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

// VT323 in hundredths of its size; every character is 40 wide
const GLYPHS = JSON.parse(read("./vt323-glyphs.json"));

// the 14 accents, as { mauve: { pastel, deep }, ... }
const accents = () =>
  Object.fromEntries(
    [...read("../src/assets/css/socials.css").matchAll(
      /\[data-accent="(\w+)"\]\s*\{ --pastel: (#\w{6}); --deep: (#\w{6}); \}/g
    )].map(([, name, pastel, deep]) => [name, { pastel, deep }])
  );

const DITHER =
  "M0 0h1v1h-1zM4 0h1v1h-1zM0 2h1v1h-1zM2 2h1v1h-1zM6 2h1v1h-1zM0 4h1v1h-1zM2 4h1v1h-1zM4 4h1v1h-1zM6 4h1v1h-1z" +
  "M1 5h1v1h-1zM3 5h1v1h-1zM5 5h1v1h-1zM7 5h1v1h-1zM0 6h1v1h-1zM2 6h1v1h-1zM4 6h1v1h-1zM6 6h1v1h-1z" +
  "M1 7h1v1h-1zM3 7h1v1h-1zM5 7h1v1h-1zM7 7h1v1h-1zM0 8h8v1h-8zM0 9h2v1h-2zM3 9h3v1h-3zM7 9h1v1h-1z";
const INVADER = {
  ink: "M3 0H6V1H9V3H11V1H14V0H17V2H18V4H20V10H19V11H18V13H15V14H17V17H14V15H11V13H9V15H6V17H3V14H5V13H2V11H1V10H0V4H2V2H3z",
  skin: "M4 1H5V2H4zM15 1H16V2H15zM7 2H8V4H12V2H13V4H14V5H15V6H16V9H18V10H16V12H14V14H12V12H8V14H6V12H4V10H2V9H4V6H5V5H6V4H7zM3 3H5V4H4V5H3zM15 3H17V5H16V4H15zM1 5H2V9H1zM18 5H19V9H18zM6 7V10H8V7zM12 7V10H14V7zM4 15H5V16H4zM15 15H16V16H15z",
};

const n = (value) => Number(value.toFixed(2));

function text(string, x, y, size, fill) {
  const glyphs = [...string].map((c, i) => GLYPHS[c] && `<path transform="translate(${i * 40})" d="${GLYPHS[c]}"/>`);
  return `<g fill="${fill}" transform="translate(${n(x)} ${n(y)}) scale(${n(size / 100)})">${glyphs.join("")}</g>`;
}

/* A pastel square with the dither rising from its bottom edge, like the page's
   icons */
function tile(id, x, y, width, height, radius, cell, { pastel, deep }, inside) {
  const columns = Math.ceil(width / cell / 8);
  const dither = Array.from({ length: columns }, (_, i) => `<path transform="translate(${i * 8})" d="${DITHER}"/>`);
  return (
    `<g transform="translate(${n(x)} ${n(y)})">` +
    `<clipPath id="${id}"><rect width="${n(width)}" height="${n(height)}" rx="${n(radius)}"/></clipPath>` +
    `<g clip-path="url(#${id})"><rect width="${n(width)}" height="${n(height)}" fill="${pastel}"/>` +
    `<g fill="${deep}" opacity="0.4" shape-rendering="crispEdges" ` +
    `transform="translate(0 ${n(height - 10 * cell)}) scale(${n(cell)})">${dither.join("")}</g></g>` +
    `${inside}</g>`
  );
}

/* The page's background: soft clouds of colour, dithered into cells, and fewer
   of them around the icons and the address */
function background(palette, [left, top, right, bottom]) {
  const CELL = 12;
  const hex = (colour) => [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16));
  const mix = (colour, share) =>
    "#" + hex(PAGE).map((v, i) => Math.round(v + (hex(colour)[i] - v) * share).toString(16).padStart(2, "0")).join("");
  const bayer = (x, y) => {
    let v = 0;
    for (let bit = 0; bit < 3; bit++) v = (v << 2) | ((((x ^ y) >> bit) & 1) << 1) | ((y >> bit) & 1);
    return (v + 0.5) / 64;
  };
  const clouds = [
    [0, 0, "peach"], [1.02, -0.04, "teal"], [1, 1.02, "pink"], [0, 1, "blue"], [0.5, 1.2, "yellow"],
  ].map(([x, y, accent]) => ({ x: x * WIDTH, y: y * HEIGHT, tones: [0.2, 0.36, 0.6].map((s) => mix(palette[accent].deep, s)) }));

  const cells = {};
  for (let j = 0; j * CELL < HEIGHT; j++) {
    for (let i = 0; i * CELL < WIDTH; i++) {
      const near = clouds.map(({ x, y }) => Math.exp(-((Math.hypot(i * CELL - x, j * CELL - y) / 290) ** 2)));
      const x = i * CELL, y = j * CELL;
      const away = Math.min(1, Math.hypot(Math.max(left - x, 0, x - right), Math.max(top - y, 0, y - bottom)) / 130);
      const over = near.reduce((a, b) => a + b) * (0.1 + 0.9 * away) - 0.12 - bayer(i & 7, j & 7);
      if (over <= 0) continue;
      const { tones } = clouds[near.indexOf(Math.max(...near))];
      const tone = tones[over > 0.45 ? 2 : over > 0.2 ? 1 : 0];
      cells[tone] = (cells[tone] || "") + `M${i * CELL} ${j * CELL}h${CELL - 2}v${CELL - 2}h-${CELL - 2}z`;
    }
  }
  return Object.entries(cells).map(([fill, d]) => `<path fill="${fill}" d="${d}"/>`).join("");
}

function badge(handle, palette, accent) {
  const width = 340, height = 432, pad = 22, inner = width - 2 * pad;
  const size = Math.min(74, inner / (handle.length * 0.4));
  const stripe = width / 14;
  return (
    `<path d="M212 -20L268 112" stroke="${accent.deep}" stroke-width="30"/>` +
    `<path d="M336 -20L272 112" stroke="${accent.pastel}" stroke-width="30"/>` +
    `<g transform="translate(270 122) rotate(-3)"><g transform="translate(${-width / 2} 22)">` +
    `<clipPath id="badge"><rect width="${width}" height="${height}" rx="26"/></clipPath>` +
    `<g clip-path="url(#badge)"><rect width="${width}" height="${height}" fill="${SURFACE}"/>` +
    Object.values(palette).map(({ pastel }, i) =>
      `<rect x="${n(i * stripe)}" y="${height - 12}" width="${n(stripe + 0.5)}" height="12" fill="${pastel}"/>`).join("") +
    `</g><rect x="1" y="1" width="${width - 2}" height="${height - 2}" rx="25" fill="none" stroke="${LINE}" stroke-width="2"/>` +
    `<rect x="${width / 2 - 34}" y="12" width="68" height="14" rx="7" fill="${PAGE}"/>` +
    tile("photo", pad, 42, inner, 280, 16, 10, accent,
      `<g transform="translate(${n((inner - 240) / 2)} 38) scale(12)" shape-rendering="crispEdges">` +
      `<path fill="${INK}" d="${INVADER.ink}"/><path fill="#8867b5" d="${INVADER.skin}"/></g>`) +
    text(handle, (width - handle.length * 0.4 * size) / 2, 388, size, TEXT) +
    `</g><rect x="-22" y="-20" width="44" height="20" rx="4" fill="${METAL}"/>` +
    `<path d="M-6 0h12v8h-12z" fill="${METAL}"/>` +
    `<rect x="-11" y="8" width="22" height="36" rx="11" fill="none" stroke="${METAL}" stroke-width="6"/></g>`
  );
}

/* As many columns as make the tiles largest, with the last row centred */
function icons(links, palette, left, top, width, height) {
  const GAP = 0.18;
  const span = (count) => count + (count - 1) * GAP;
  let best = { size: 0 };
  for (let columns = 1; columns <= links.length; columns++) {
    const rows = Math.ceil(links.length / columns);
    const size = Math.min(width / span(columns), height / span(rows), 150);
    if (size > best.size) best = { size, columns, rows };
  }
  const { size, columns, rows } = best;
  const step = size * (1 + GAP);
  return {
    height: rows ? span(rows) * size : 0,
    svg: links.map(({ accent, icon, letter }, i) => {
      const row = Math.floor(i / columns);
      const across = Math.min(columns, links.length - row * columns);
      const x = left + (width - span(across) * size) / 2 + (i % columns) * step;
      const glyph = GLYPHS[letter.normalize("NFD")[0]] ? letter.normalize("NFD")[0] : "?";
      const inside = icon
        ? `<svg x="${n(size * 0.24)}" y="${n(size * 0.24)}" width="${n(size * 0.52)}" height="${n(size * 0.52)}" ` +
          `viewBox="${icon.viewBox}" fill="${INK}">${icon.body}</svg>`
        : text(glyph, size * 0.34, size * 0.72, size * 0.8, INK);
      return tile(`icon${i}`, x, top + row * step, size, size, size * 0.28, size / 16, palette[accent], inside);
    }).join(""),
  };
}

function draw(links, site) {
  const palette = accents();
  const left = 516, width = 604;
  const address = [site.domain, "/socials"];
  const size = Math.min(84, width / (address.join("").length * 0.4));
  const block = icons(links, palette, left, 0, width, 300);
  const space = block.height ? 54 : 0;
  const top = (HEIGHT - block.height - space - size * 0.64) / 2;
  const base = top + block.height + space + size * 0.64;
  const start = left + (width - address.join("").length * 0.4 * size) / 2;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">` +
    `<rect width="${WIDTH}" height="${HEIGHT}" fill="${PAGE}"/>` +
    background(palette, [left, top, left + width, base]) +
    `<g transform="translate(0 ${n(top)})">${block.svg}</g>` +
    text(address[0], start, base, size, TEXT) +
    text(address[1], start + address[0].length * 0.4 * size, base, size, palette.yellow.pastel) +
    `${badge(site.author.handle, palette, palette.yellow)}</svg>`
  );
}

/* -> the picture's URL. It gets a new ?v= whenever it changes, because apps
   keep the pictures they have seen. */
export async function socialCard(links, site) {
  const url = "/assets/images/socials-card.png";
  try {
    const png = await sharp(Buffer.from(draw(links, site))).png({ palette: true, dither: 0 }).toBuffer();
    const file = `./_site${url}`;
    mkdirSync(dirname(file), { recursive: true });
    await sharp(png).toFile(file);
    return `${url}?v=${createHash("sha256").update(png).digest("hex").slice(0, 8)}`;
  } catch (error) {
    const prefix = process.env.GITHUB_ACTIONS ? "::warning title=socials::" : "[socials] ";
    console.warn(`${prefix}no picture for shared links, using the site's own: ${error.message}`);
    return "/assets/images/og-card.png";
  }
}
