/* Turns src/_data/socials.json into the cards on /socials/. A link only needs
   its URL: name, icon and colour are worked out from the domain.

   Icons come from, in order:
     1. src/icons/<name>.svg      our own, and logos Simple Icons doesn't carry
     2. the simple-icons package  3,400+ brands
     3. the first letter of the name, so a card never ends up without one

   Nothing in here fails the build over a single link: a link that can't be
   used is left out with a warning, and the rest of the page is built. */

import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const OWN_ICONS = new URL("../src/icons/", import.meta.url);

/* The 14 Catppuccin accents, with the hue (OKLCH degrees) of the brands each
   one stands in for. Rosewater and flamingo are nearly grey, so they have none.
   The colours themselves are in socials.css. */
const ACCENTS = {
  rosewater: null,
  flamingo: null,
  pink: 350,
  mauve: 305,
  red: 22,
  maroon: 8,
  peach: 48,
  yellow: 95,
  green: 146,
  teal: 178,
  sky: 215,
  sapphire: 238,
  blue: 257,
  lavender: 278,
};

/* The order the page goes through them, one per day: neighbours are far
   apart, so tomorrow looks nothing like today */
export const FLAVORS = [
  "mauve", "peach", "teal", "pink", "blue", "yellow", "red",
  "green", "lavender", "flamingo", "sapphire", "maroon", "sky", "rosewater",
];

/* Black-and-white logos (GitHub, X, Threads) have no colour to match, so they
   take the first of these that is still free */
const FOR_MONOCHROME = [
  "green", "rosewater", "mauve", "teal", "yellow", "flamingo", "lavender",
  "peach", "sky", "pink", "maroon", "sapphire", "blue", "red",
];

/* Where the closest accent isn't the one people expect */
const FAVOURITES = { bluesky: "sky", instagram: "pink", tiktok: "teal" };

/* Domains that don't spell out the icon's name, with a name for the card where
   the icon's own would be wrong. Everything else needs no entry: spotify.com,
   name.substack.com, dev.to and itch.io all just work. */
const DOMAINS = {
  "bsky.app": "bluesky",
  "bsky.social": "bluesky",
  "twitter.com": "x",
  "t.co": "x",
  "youtu.be": "youtube",
  "music.youtube.com": "youtubemusic",
  "studio.youtube.com": "youtubestudio",
  "fb.com": "facebook",
  "fb.me": "facebook",
  "m.me": "messenger",
  "instagr.am": "instagram",
  "ig.me": "instagram",
  "lnkd.in": "linkedin",
  "redd.it": "reddit",
  "t.me": "telegram",
  "telegram.me": "telegram",
  "wa.me": "whatsapp",
  "chat.whatsapp.com": "whatsapp",
  "pin.it": "pinterest",
  "weibo.com": ["sinaweibo", "Weibo"],
  "ok.ru": "odnoklassniki",
  "xhslink.com": "xiaohongshu",
  "music.apple.com": "applemusic",
  "podcasts.apple.com": "applepodcasts",
  "apps.apple.com": "appstore",
  "testflight.apple.com": "appstore",
  "music.amazon.com": "amazonmusic",
  "amzn.to": "amazon",
  "spoti.fi": "spotify",
  "on.soundcloud.com": "soundcloud",
  "steamcommunity.com": "steam",
  "steampowered.com": "steam",
  "psnprofiles.com": ["playstation", "PSNProfiles"],
  "battle.net": "battledotnet",
  "calendar.google.com": "googlecalendar",
  "calendar.app.google": "googlecalendar",
  "scholar.google.com": "googlescholar",
  "maps.google.com": "googlemaps",
  "maps.app.goo.gl": "googlemaps",
  "play.google.com": "googleplay",
  "meet.google.com": "googlemeet",
  "g.dev": "google",
  "teams.microsoft.com": "microsoftteams",
  "outlook.office.com": "microsoftoutlook",
  "news.ycombinator.com": ["ycombinator", "Hacker News"],
  "hub.docker.com": "docker",
  "npmjs.com": "npm",
  "crates.io": ["rust", "crates.io"],
  "sr.ht": "sourcehut",
  "mlh.io": "majorleaguehacking",
  "cloudskillsboost.google": "googlecloud",
  "gitlab.io": "gitlab",
  "github.io": "github",
  "chatgpt.com": ["openai", "ChatGPT"],
  "gemini.google.com": "googlegemini",
  "linktr.ee": "linktree",
  "bit.ly": "bitly",
  "cash.app": "cashapp",
  "boxd.it": "letterboxd",
  "themoviedb.org": "themoviedatabase",
  "swarmapp.com": "swarm",
  "douyin.com": ["tiktok", "Douyin"],
  "fosstodon.org": "mastodon",
  "hachyderm.io": "mastodon",
  "infosec.exchange": "mastodon",
  "ioc.exchange": "mastodon",
  "defcon.social": "mastodon",
  "mas.to": "mastodon",
  "mstdn.social": "mastodon",
  "techhub.social": "mastodon",
  "lemmy.world": "lemmy",
  "pixelfed.social": "pixelfed",
  "joinpeertube.org": "peertube",
  "diasporafoundation.org": "diaspora",
  "warpcast.com": "farcaster",
  "hackthebox.eu": "hackthebox",
};

const brands = new Map();
try {
  for (const brand of require("simple-icons/icons.json")) brands.set(brand.slug, brand);
} catch {
  warn("the simple-icons package is missing, run npm install. Links fall back to letters.");
}

function warn(message) {
  // the second form shows up on the run's page on GitHub, not just in its log
  const prefix = process.env.GITHUB_ACTIONS ? "::warning title=socials::" : "[socials] ";
  console.warn(prefix + message);
}

/* "Hack The Box" -> hackthebox, "Last.fm" -> lastdotfm */
function slugify(name) {
  return String(name)
    .toLowerCase()
    .normalize("NFD")
    .replace(/\+/g, "plus")
    .replace(/\./g, "dot")
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]/g, "");
}

const isIcon = (slug) =>
  Boolean(slug) && (brands.has(slug) || existsSync(new URL(`${slug}.svg`, OWN_ICONS)));

/* The part of a hostname somebody registered: music.apple.com -> apple.com */
function registered(host) {
  const parts = host.split(".");
  const secondLevel = /^(co|com|org|net|ac|gov|edu)$/;
  const keep = parts.length > 2 && secondLevel.test(parts.at(-2)) && parts.at(-1).length === 2 ? 3 : 2;
  return parts.slice(-keep).join(".");
}

/* -> [icon, name], either may be missing */
function lookUp(url, name) {
  if (url.protocol === "mailto:") return ["email"];
  if (url.protocol === "tel:" || url.protocol === "sms:") return ["phone"];

  const host = url.hostname.replace(/^www\./, "");
  for (let h = host; h.includes("."); h = h.slice(h.indexOf(".") + 1)) {
    if (Object.hasOwn(DOMAINS, h)) return [DOMAINS[h]].flat();
  }
  const domain = registered(host);
  const label = domain.split(".")[0];
  return [[slugify(domain), slugify(label), slugify(name || "")].find(isIcon)];
}

/* -> { title, colour, viewBox, body } */
function loadIcon(slug) {
  const own = new URL(`${slug}.svg`, OWN_ICONS);
  const file = existsSync(own) ? own : require.resolve(`simple-icons/icons/${slug}.svg`);
  const svg = readFileSync(file, "utf8");
  const [, attributes, inner] = svg.match(/<svg([^>]*)>([\s\S]*)<\/svg>/);
  return {
    title: brands.get(slug)?.title || inner.match(/<title>([^<]*)<\/title>/)?.[1],
    colour: existsSync(own) ? attributes.match(/fill="#(\w{6})"/)?.[1] : brands.get(slug)?.hex,
    viewBox: attributes.match(/viewBox="([^"]+)"/)?.[1] || "0 0 24 24",
    // one flat shape: the card decides the colour
    body: inner
      .replace(/<title>[\s\S]*?<\/title>/, "")
      .replace(/\s(?:fill|style|class)="(?!none")[^"]*"/g, "")
      .trim(),
  };
}

/* sRGB hex -> OKLCH chroma, and hue in degrees */
function oklch(hex) {
  const [r, g, b] = hex.replace("#", "").match(/../g).map((c) => {
    const v = parseInt(c, 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return {
    chroma: Math.hypot(A, B),
    hue: ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360,
  };
}

/* The accents that suit a brand, best first */
function accentsFor(slug, colour) {
  const brand = colour && oklch(colour);
  if (!brand || brand.chroma < 0.04) {
    return [FAVOURITES[slug], ...FOR_MONOCHROME].filter(Boolean);
  }
  const distance = (accent) => {
    const turn = Math.abs(brand.hue - ACCENTS[accent]);
    return Math.min(turn, 360 - turn);
  };
  const closest = Object.keys(ACCENTS)
    .filter((accent) => ACCENTS[accent] !== null)
    .sort((a, b) => distance(a) - distance(b))
    .slice(0, 5);
  return [FAVOURITES[slug], ...closest].filter(Boolean);
}

/* Reads socials.json, forgiving what usually goes wrong in a quick edit: a
   missing comma between two lines, one too many at the end, curly quotes from
   a phone keyboard. Anything worse stops the build, which leaves the live
   page as it was. */
export function parseSocials(text) {
  try {
    return JSON.parse(text);
  } catch (error) {
    const repaired = text
      .replace(/[\u201c\u201d\u201e\u201f\u2033]/g, '"')
      .replace(/^\s*(?:\/\/|#).*$/gm, "")
      .replace(/(["}])(\s*\n\s*)(?=["{])/g, "$1,$2")
      .replace(/,(\s*[\]}])/g, "$1");
    try {
      const entries = JSON.parse(repaired);
      warn(`socials.json has a typo (${error.message}). It was read anyway, but do fix it.`);
      return entries;
    } catch {
      throw new Error(`src/_data/socials.json isn't valid JSON: ${error.message}`);
    }
  }
}

/* An entry is a URL, or an object with "url" and any of "name", "icon" and
   "color" to override what is worked out from it. */
export function resolveSocials(entries) {
  if (!Array.isArray(entries)) {
    warn("socials.json should be a list: [ ... ]. No links are shown.");
    return [];
  }

  const uses = {};
  const links = [];

  entries.forEach((entry, i) => {
    const { url: address, name: givenName, icon: givenIcon, color } =
      typeof entry === "string" ? { url: entry } : entry || {};
    const where = `link ${i + 1} (${givenName || address || "empty"})`;

    let url;
    try {
      const text = String(address ?? "").trim();
      url = new URL(/^[a-z][a-z+.-]*:/i.test(text) ? text : `https://${text}`);
      if (!/^(https?|mailto|tel|sms):$/.test(url.protocol)) throw new Error();
      if (/^http/.test(url.protocol) && !url.hostname.includes(".")) throw new Error();
    } catch {
      warn(`${where} was left out: "${address}" is not a web address.`);
      return;
    }

    let slug = givenIcon && slugify(givenIcon);
    if (slug && !isIcon(slug)) {
      warn(`${where}: there is no icon called "${givenIcon}". Names are on https://simpleicons.org`);
      slug = undefined;
    }
    const [found, usualName] = lookUp(url, givenName);
    slug ||= found;
    // DOMAINS may name a brand that a newer simple-icons has dropped
    const icon = isIcon(slug) ? loadIcon(slug) : null;

    const host = url.hostname.replace(/^www\./, "");
    const label = registered(host).split(".")[0] || "link";
    const name = givenName || usualName || icon?.title || label[0].toUpperCase() + label.slice(1);
    if (!icon) {
      warn(`${where}: no icon for ${host}, showing a letter. To give it one, add src/icons/${label}.svg`);
    }

    // the best-suited accent that the fewest links use so far, so the page
    // stays colourful and existing links keep their colour when one is added
    let accent = color && String(color).toLowerCase();
    if (accent && !Object.hasOwn(ACCENTS, accent)) {
      warn(`${where}: "${color}" is not a Catppuccin accent. Use ${Object.keys(ACCENTS).join(", ")}.`);
      accent = undefined;
    }
    if (!accent) {
      const suited = accentsFor(slug, icon?.colour);
      const least = Math.min(...suited.map((a) => uses[a] || 0));
      accent = suited.find((a) => (uses[a] || 0) === least);
    }
    uses[accent] = (uses[accent] || 0) + 1;

    links.push({ name, url: url.href, accent, icon, letter: [...name][0].toUpperCase() });
  });

  return links;
}

/* How many columns make the tidiest block of cards: the last row as full as
   possible, and a shape that suits a wide window, a phone, or a phone on its
   side */
export function socialsColumns(count) {
  const tidiest = (shape) => {
    let best = { columns: 1, score: Infinity };
    for (let columns = 1; columns <= Math.min(count, 6); columns++) {
      const rows = Math.ceil(count / columns);
      const gap = (columns * rows - count) / columns;
      const score = gap + Math.abs(Math.log(columns / rows / shape));
      if (score < best.score) best = { columns, score };
    }
    return best.columns;
  };
  return {
    wide: tidiest(1.6),
    phone: count === 4 ? 2 : Math.min(Math.max(count, 1), 3),
    sideways: tidiest(2.6),
  };
}
