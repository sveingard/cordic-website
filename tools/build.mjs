#!/usr/bin/env node
/*
 * Builds the static site in public/ from the design-canvas files in source/canvas/.
 *
 *   npm run build              staging build (noindex everywhere, form says it isn't connected)
 *   STAGING=0 npm run build    production build
 *   SITE_URL=https://www.cordic.com npm run build   absolute URLs for share previews
 *   PREVIEW_PASSWORD=... npm run build   adds a password page in front of the whole site (public/_worker.js)
 *
 * Each page joins its canvas parts in order, rewrites the links between parts,
 * swaps canvas uploads (/_blob/<id>) for files in public/assets/img, pre-renders
 * everything to plain HTML, and ships the small amount of JavaScript needed for
 * the interactive parts (see src/dc-lite.js).
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import { parseHTML } from 'linkedom';

const require = createRequire(import.meta.url);
const DC = require('../src/dc-lite.js');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'source', 'canvas');
const OUT = path.join(ROOT, 'public');
const STAGING = process.env.STAGING !== '0';
const SITE_URL = (process.env.SITE_URL || '').replace(/\/$/, '');

/* ---------- configuration ---------- */

const WHY_IDS = ['miles', 'superyes', 'multifleet', 'drivers', 'pricing', 'paid', 'schools', 'pace', 'corner'];

const PAGES = [
  {
    key: 'home',
    out: 'index.html',
    path: '/',
    title: 'Cordic: taxi dispatch with Miles AI',
    description: 'Powerful. Beautiful. Superhuman. Cordic Dispatch with Miles, your AI wingman, and a team of agents that spot trouble early, sort it fast, then run it for you.',
    parts: ['Superhuman-first-v8', 'Superhuman-first-v8b', 'Superhuman-first-v8c'],
    merge: true, // one root, so each held section stays in place while the next sheet slides over it
    // Layout fixes: tag elements with a class that src/site.css adjusts (mostly at phone widths).
    mobileFixes: {
      'Superhuman-first-v8': [['#top h1 > span:last-child', 'm-hero-word']],
      'Superhuman-first-v8c': [['footer p > span[style*="background: #07E994"]', 'signoff-highlight']],
      'Superhuman-first-v8b': [
        ['#dispatch div[style*="grid-template-columns: repeat(4, minmax(0, 1fr))"]', 'm-kpis'],
        ['#dispatch div[style*="border: 1px solid #222; border-radius: 10px; overflow: hidden; font-size: 13px"]', 'm-jobs'],
        ['#together div[style*="flex: 1 1 420px"]', 'm-shrink'],
        ['#together div[style*="font-size: clamp(64px, 8vw, 112px)"]', 'm-bignum'],
      ],
    },
  },
  {
    key: 'why',
    out: 'why-cordic.html', // served at /why-cordic
    path: '/why-cordic',
    title: 'Why Cordic: nine reasons fleets run better on Cordic',
    description: 'In two minutes, see where Cordic makes fleets more money, gives them time back and keeps them ahead of trouble.',
    parts: ['Why-cordic-1', 'Why-cordic-2', 'Why-cordic-3'],
    merge: true, // one root, so the sticky chip bar sticks for the whole page
    dropRepeated: ['nav[aria-label="Reasons to choose Cordic"]'], // each later part repeats part 1's chip bar
    bodyClass: 'has-sticky-bar',
    mobileFixes: {
      'Why-cordic-3': [
        ['#recap a[style*="grid-template-columns: 48px"]', 'm-recap-row'],
        ['footer p > span[style*="background: #07E994"]', 'signoff-highlight'],
      ],
    },
    patches: {
      // On one page every chip links to an anchor, and the scroll-spy watches all eight sections.
      'Why-cordic-1': [
        ['c.file === here', 'true'],
        [/const ids = \[[^\]]*\];/, `const ids = ${JSON.stringify(WHY_IDS)};`],
      ],
    },
  },
  {
    key: 'talk',
    out: 'talk-to-miles.html', // served at /talk-to-miles
    path: '/talk-to-miles',
    title: 'Talk to Miles (coming soon) | Cordic',
    description: 'Soon you can try a Miles agent yourself: book a car, check an ETA or chase a lost item, in your own words.',
    parts: ['Talk-to-Miles'],
    mobileFixes: {
      'Talk-to-Miles': [['footer p > span[style*="background: #07E994"]', 'signoff-highlight']],
    },
  },
  {
    key: 'agents',
    out: 'agents-and-skills.html', // served at /agents-and-skills
    path: '/agents-and-skills',
    title: 'Miles agents and skills | Cordic',
    description: 'Miles and his AI agents act in your dispatch and talk to passengers and drivers for you. Switch on the skills you want, and choose how far each one goes.',
    parts: ['Miles-agents'],
    mobileFixes: {
      'Miles-agents': [['footer p > span[style*="background: #07E994"]', 'signoff-highlight']],
    },
  },
];

/* Where a link to another canvas file goes on the site. */
function linkTarget(a, file) {
  const text = a.textContent.replace(/\s+/g, ' ').trim();
  switch (file) {
    case 'Superhuman-first-v8': return text === 'Miles AI' ? '/agents-and-skills' : '/';
    case 'Superhuman-first-v8b': return text === 'Apps' ? '/#apps' : '/#dispatch';
    case 'Superhuman-first-v8c': return '/#demo';
    case 'Talk-to-Miles': return '/talk-to-miles';
    case 'Miles-agents': return '/agents-and-skills';
    case 'Why-cordic-1':
    case 'Why-cordic-2':
    case 'Why-cordic-3': {
      const num = [...a.querySelectorAll('span')].map((s) => s.textContent.trim()).find((t) => /^0[1-9]$/.test(t));
      if (num && /^0[1-9]$/.test(num)) return '/why-cordic#' + WHY_IDS[Number(num) - 1];
      const hash = (a.getAttribute('href') || '').split('#')[1];
      if (hash && WHY_IDS.includes(hash)) return '/why-cordic#' + hash;
      if (/book a demo/i.test(text)) return '/why-cordic#demo';
      return '/why-cordic';
    }
  }
  throw new Error(`No site link for canvas file "${file}" (link text: "${text}"). Add it to linkTarget().`);
}

const LOGO_IMG = '<img src="/assets/img/cordic-logo-white.png" alt="Cordic" width="116" height="20" style="display: block; height: 20px; width: auto">';

const FIELD_NAMES = {
  'Your name': 'name', 'Fleet name': 'fleet', 'Mobile': 'mobile',
  'Cars on your fleet': 'fleet_size', 'Current system': 'current_system', 'Contract renews': 'contract_renews',
};
const REQUIRED = new Set(['name', 'fleet', 'mobile']);

/* ---------- helpers ---------- */

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fail = (msg) => { throw new Error(msg); };

function loadAssets() {
  const map = new Map();
  for (const line of fs.readFileSync(path.join(ROOT, 'source', 'assets.tsv'), 'utf8').split('\n')) {
    if (!line.trim()) continue;
    const [id, , name] = line.split('\t');
    map.set(id, name);
  }
  return map;
}
const ASSETS = loadAssets();

function hasAncestor(el, pred) {
  for (let p = el.parentElement; p; p = p.parentElement) if (pred(p)) return true;
  return false;
}
function outermostSvg(el) {
  let svg = null;
  for (let p = el; p; p = p.parentElement) if (p.localName === 'svg') svg = p;
  return svg;
}

/* ---------- one canvas part ---------- */

function loadPart(page, file, idx, isLast) {
  let html = fs.readFileSync(path.join(SRC, file + '.dc.html'), 'utf8');
  for (const [id, name] of ASSETS) html = html.split('/_blob/' + id).join('/assets/img/' + name);
  const leftover = html.match(/\/_blob\/[A-Za-z0-9_-]+/);
  if (leftover) fail(`${file}: ${leftover[0]} is not in source/assets.tsv`);

  const { document } = parseHTML(html);
  const xdc = document.querySelector('x-dc') || fail(`${file}: no <x-dc>`);
  const helmet = xdc.querySelector('helmet');
  const styles = helmet ? [...helmet.querySelectorAll('style')].map((s) => s.textContent.trim()) : [];
  if (helmet) helmet.remove();
  const roots = [...xdc.children];
  if (roots.length !== 1) fail(`${file}: expected one root element in <x-dc>, found ${roots.length}`);
  const root = roots[0];

  let script = document.querySelector('script[data-dc-script]')?.textContent || '';
  for (const [from, to] of page.patches?.[file] || []) {
    const before = script;
    script = script.replace(from, to);
    if (script === before) fail(`${file}: patch target not found: ${from}`);
  }

  // Links between canvas files become site links.
  for (const a of root.querySelectorAll('a[href]')) {
    const href = a.getAttribute('href');
    const m = /^([A-Za-z0-9_.-]+)\.dc\.html(#.*)?$/.exec(href);
    if (!m) continue;
    let to = linkTarget(a, m[1]);
    if (m[2]) to = to.split('#')[0] + m[2];
    // Same page: keep it an in-page jump.
    const [p, frag] = to.split('#');
    if (p === page.path || (page.path === '/' && p === '')) to = '#' + (frag || 'top');
    a.setAttribute('href', to);
  }

  for (const [sel, cls] of page.mobileFixes?.[file] || []) {
    const els = root.querySelectorAll(sel);
    if (!els.length) fail(`${file}: mobile fix selector matched nothing: ${sel}`);
    for (const el of els) el.classList.add(cls);
  }

  // The typed "CORDIC" in the page header becomes the real wordmark.
  for (const a of root.querySelectorAll('header a')) {
    if (a.textContent.trim() !== 'CORDIC') continue;
    a.innerHTML = LOGO_IMG;
    a.setAttribute('aria-label', 'Cordic home');
    const style = a.getAttribute('style') || '';
    a.setAttribute('style', style.replace(/;?\s*$/, '') + '; display: inline-flex; align-items: center; padding: 4px 0');
  }

  // The local bar on Why Cordic gets the real wordmark as well.
  for (const el of root.querySelectorAll('a.lb-logo')) {
    el.innerHTML = '<img src="/assets/img/cordic-logo-white.png" alt="Cordic" width="93" height="16" style="display: block; height: 16px; width: auto">';
  }
  // A typed "CORDIC" mark inside page content (class cd-mark) becomes the wordmark.
  for (const el of root.querySelectorAll('.cd-mark')) {
    el.outerHTML = '<img src="/assets/img/cordic-logo-white.png" alt="Cordic" width="105" height="18" style="display: inline-block; height: 18px; width: auto; vertical-align: middle">';
  }
  // The typed "CORDIC" in the footer becomes the real wordmark too.
  for (const el of root.querySelectorAll('footer strong')) {
    if (el.textContent.trim() !== 'CORDIC') continue;
    el.outerHTML = '<img src="/assets/img/cordic-logo-white.png" alt="Cordic" width="93" height="16" style="display: inline-block; height: 16px; width: auto; vertical-align: -2px; margin-right: 6px">';
  }

  // Repeated blocks and the end-of-artboard spacer.
  if (idx > 0) for (const sel of page.dropRepeated || []) for (const el of root.querySelectorAll(sel)) el.remove();
  const last = root.lastElementChild;
  if (!isLast && last && last.localName === 'div' && !last.childNodes.length && /height/.test(last.getAttribute('style') || '')) last.remove();

  // Images: lazy-load everything below the first screen.
  for (const img of root.querySelectorAll('img')) {
    img.setAttribute('decoding', 'async');
    const aboveFold = idx === 0 && hasAncestor(img, (p) => p.localName === 'section' && p.getAttribute('id') === 'top');
    if (!aboveFold) img.setAttribute('loading', 'lazy');
  }

  // Demo forms: named fields, required basics, a real submit button and a thank-you message.
  for (const form of root.querySelectorAll('form[aria-label="Book a demo"]')) {
    form.setAttribute('data-lead-form', '');
    form.setAttribute('method', 'post');
    for (const label of form.querySelectorAll('label')) {
      const ctl = label.querySelector('input, select');
      if (!ctl) continue;
      const text = [...label.childNodes].filter((n) => n.nodeType === 3).map((n) => n.nodeValue).join(' ').replace(/\s+/g, ' ').trim();
      if (ctl.getAttribute('type') === 'checkbox') {
        ctl.setAttribute('name', 'interests');
        ctl.setAttribute('value', text);
      } else {
        const name = FIELD_NAMES[text] || text.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
        ctl.setAttribute('name', name);
        if (REQUIRED.has(name)) ctl.setAttribute('required', '');
      }
    }
    const button = form.querySelector('button');
    if (button) button.setAttribute('type', 'submit');
    const status = document.createElement('div');
    status.setAttribute('class', 'lead-status');
    status.setAttribute('data-lead-status', '');
    status.setAttribute('role', 'status');
    status.setAttribute('tabindex', '-1');
    status.setAttribute('hidden', '');
    status.innerHTML = '<strong>Thanks. We’ll be in touch.</strong>We’ll call you to set up your demo.' +
      (STAGING ? '<small>This is a preview: the form isn’t connected, so nothing was sent.</small>' : '');
    form.after(status);
  }

  // Interactive islands: the smallest elements that hold every {{hole}}, sc-for and sc-if.
  const isSc = (el) => /^sc-/.test(el.localName);
  const host = (el) => { while (el && isSc(el)) el = el.parentElement; return el; };
  const candidates = new Set();
  const walker = (node) => {
    for (const child of node.childNodes) {
      if (child.nodeType === 3 && child.nodeValue.includes('{{')) candidates.add(host(node));
      if (child.nodeType !== 1) continue;
      if (isSc(child)) candidates.add(host(node));
      else if ([...child.attributes].some((a) => a.value.includes('{{'))) candidates.add(child);
      walker(child);
    }
  };
  walker(root);
  const lifted = new Set([...candidates].filter(Boolean).map((el) => outermostSvg(el) || el));
  const islands = [...lifted].filter((el) => !hasAncestor(el, (p) => lifted.has(p)));
  // document order
  const order = [...root.querySelectorAll('*')];
  islands.sort((a, b) => order.indexOf(a) - order.indexOf(b));
  const id = `${page.key}${idx}`;
  const templates = islands.map((el, k) => {
    el.setAttribute('data-dc-island', `${id}:${k}`);
    return `<template data-dc-tpl="${id}:${k}">${el.outerHTML}</template>`;
  });

  // Pre-render with the component's starting state.
  let vals = {};
  if (script.trim()) {
    const Component = new Function('DCLogic', script + '\nreturn Component;')(DC.DCLogic);
    vals = new Component({}).renderVals();
  }
  const out = [];
  DC.render(root, vals, out, { doc: document, live: false });
  const rendered = out[0].outerHTML;
  if (/\{\{/.test(rendered)) fail(`${file}: unrendered {{hole}} left in output`);

  return { file, id, styles, rendered, templates, script: islands.length ? script : '' };
}

/* ---------- pages ---------- */

function pageCss(parts) {
  const seen = new Set();
  let bodyRule = '';
  const blocks = [];
  for (const p of parts) for (const css of p.styles) {
    const m = /body\{[^}]*\}/.exec(css);
    if (m && !bodyRule) bodyRule = m[0];
    const rest = css.replace(/body\{[^}]*\}\s*/, '').trim();
    if (rest && !seen.has(rest)) { seen.add(rest); blocks.push(rest); }
  }
  return [bodyRule, ...blocks].filter(Boolean).join('\n');
}

function head({ title, description, path: pagePath }, css) {
  const url = SITE_URL ? SITE_URL + pagePath : '';
  const img = (SITE_URL || '') + '/assets/img/dispatch-dashboard.jpg';
  return `<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
${STAGING ? '<meta name="robots" content="noindex, nofollow">\n' : ''}${url ? `<link rel="canonical" href="${esc(url)}">\n` : ''}<meta name="theme-color" content="#000000">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="preload" href="/assets/fonts/plus-jakarta-sans-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/assets/css/site.css">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Cordic">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
${url ? `<meta property="og:url" content="${esc(url)}">\n` : ''}<meta property="og:image" content="${esc(img)}">
<meta name="twitter:card" content="summary_large_image">
${css ? `<style>\n${css}\n</style>\n` : ''}</head>`;
}

function buildPage(page) {
  const parts = page.parts.map((f, i) => loadPart(page, f, i, i === page.parts.length - 1));
  let body;
  if (page.merge) {
    const [first, ...rest] = parts;
    if (!first.rendered.endsWith('</div>')) fail(`${page.key}: first part's root is not a <div>`);
    const inner = rest.map((p) => {
      const m = /^<div\b[^>]*>([\s\S]*)<\/div>$/.exec(p.rendered) || fail(`${p.file}: root is not a <div>`);
      return m[1];
    });
    body = first.rendered.slice(0, -'</div>'.length) + inner.join('\n') + '</div>';
  } else {
    body = parts.map((p) => p.rendered).join('\n');
  }
  const templates = parts.flatMap((p) => p.templates.filter((t) => body.includes(`data-dc-island="${/data-dc-tpl="([^"]+)"/.exec(t)[1]}"`)));
  const live = parts.filter((p) => p.script && templates.some((t) => t.includes(`data-dc-tpl="${p.id}:`)));
  if (live.some((p) => /<\/script/i.test(p.script))) {
    fail(`${page.key}: component script contains a closing script tag`);
  }
  const scripts = [
    live.length ? '<script src="/assets/js/dc-lite.js" defer></script>' : '',
    body.includes('data-lead-form') ? '<script src="/assets/js/forms.js" defer></script>' : '',
    body.includes('class="ocs"') ? `<script>
(function () {
  var box = document.querySelector('.ocs');
  if (!box) return;
  if (!('IntersectionObserver' in window)) { box.classList.add('ocs-in'); return; }
  var io = new IntersectionObserver(function (es) {
    es.forEach(function (e) { if (e.isIntersecting) { box.classList.add('ocs-in'); io.disconnect(); } });
  }, { threshold: 0.2 });
  io.observe(box);
})();
</script>` : '',
    body.includes('data-pin=') ? `<script>
(function () {
  var pins = [].slice.call(document.querySelectorAll('[data-pin]'));
  if (!pins.length || !window.CSS || !CSS.supports('overflow', 'clip')) return;
  var root = document.documentElement, ticking = false;
  // Where each section holds: if it fits on screen, with its headline a comfortable distance below the top
  // (below any sticky bar); if it is taller than the screen, once its last row is three-quarters of the way down.
  function measure() {
    var vh = window.innerHeight;
    var bar = document.querySelector('nav[aria-label="Reasons to choose Cordic"]');
    var hd = document.querySelector('header.site-hd');
    var breathe = (window.__hdC || (hd ? hd.offsetHeight : 0)) + (bar ? bar.offsetHeight : 0) + Math.min(112, Math.max(64, vh * 0.1));
    pins.forEach(function (el) {
      var k = el.getAttribute('data-pin'), h = el.offsetHeight;
      var cs = getComputedStyle(el), contentBottom = h - (parseFloat(cs.paddingBottom) || 0);
      var head = el.querySelector('h1, h2'), headTop = head ? head.getBoundingClientRect().top - el.getBoundingClientRect().top : null;
      var top = (headTop !== null && breathe - headTop + contentBottom <= vh - 48) ? breathe - headTop : vh * 0.75 - contentBottom;
      root.style.setProperty('--pin-' + k + '-h', h + 'px');
      root.style.setProperty('--pin-' + k + '-top', Math.round(top) + 'px');
    });
  }
  function dim() {
    ticking = false;
    var vh = window.innerHeight;
    pins.forEach(function (el) {
      var sheet = el.nextElementSibling;
      while (sheet && sheet.offsetHeight === 0) sheet = sheet.nextElementSibling;
      if (!sheet) return;
      var top = sheet.getBoundingClientRect().top;
      var p = Math.max(0, Math.min(1, (vh - top) / vh));
      var max = parseFloat(el.getAttribute('data-dim') || '0.55');
      root.style.setProperty('--pin-' + el.getAttribute('data-pin') + '-d', (p * max).toFixed(3));
    });
  }
  function onScroll() { if (!ticking) { ticking = true; requestAnimationFrame(dim); } }
  // In-page links: measure the target with nothing held, so a link back up lands on the right section.
  function naturalTop(el) {
    root.classList.add('pin-off');
    var y = 0, n = el;
    while (n) { y += n.offsetTop; n = n.offsetParent; }
    root.classList.remove('pin-off');
    return y;
  }
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href^="#"]');
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
    var id = a.getAttribute('href').slice(1), t = id && document.getElementById(id);
    if (!t) return;
    e.preventDefault();
    var m = parseFloat(getComputedStyle(t).scrollMarginTop) || 0;
    var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: naturalTop(t) - m, behavior: still ? 'auto' : 'smooth' });
    if (history.replaceState) history.replaceState(null, '', '#' + id);
  });
  measure(); dim();
  // Sections grow as their images load: measure again whenever one changes size.
  if ('ResizeObserver' in window) { var ro = new ResizeObserver(function () { measure(); onScroll(); }); pins.forEach(function (el) { ro.observe(el); }); }
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', function () { measure(); onScroll(); });
  window.addEventListener('load', function () { measure(); onScroll(); });
})();
</script>` : '',
    body.includes('class="pm"') ? `<script>
(function () {
  // Persistent top bar: the header is fixed, and a spacer keeps its place in the page.
  // Once scrolled it gets a solid background and a shorter height; on phones it hides while
  // scrolling down and comes back on the way up.
  var h = document.querySelector('header');
  if (h) {
    var root = document.documentElement, H = 0, C = 0, S = 0, lastY = window.scrollY;
    var phone = window.matchMedia('(max-width: 720px)');
    var slot = document.createElement('div');
    slot.className = 'hd-slot'; slot.setAttribute('aria-hidden', 'true');
    h.parentNode.insertBefore(slot, h.nextSibling);
    var now = function () {
      var x = (h.classList.contains('hd-hide') || h.classList.contains('hd-away')) ? 0 : (h.classList.contains('hd-solid') ? C : H);
      root.style.setProperty('--hd-now', x + 'px');
    };
    var size = function () {
      if (h.classList.contains('menu-open')) return;
      var had = h.classList.contains('hd-solid');
      h.classList.add('hd-measure');
      h.classList.remove('hd-solid'); H = h.offsetHeight;
      h.classList.add('hd-solid'); C = h.offsetHeight;
      h.classList.toggle('hd-solid', had);
      void h.offsetHeight; h.classList.remove('hd-measure');
      slot.style.height = H + 'px';
      root.style.setProperty('--hd-h', H + 'px');
      root.style.setProperty('--hd-c', C + 'px');
      var strap = document.querySelector('.demo-strap');
      S = strap ? strap.offsetHeight : 0;
      root.style.setProperty('--strap-h', S + 'px');
      window.__hdC = (document.querySelector('nav[aria-label="Reasons to choose Cordic"]') ? 0 : C) + S;
      now();
    };
    // Why Cordic: once the strip of reasons reaches the top bar, it takes over as the only bar.
    var lb = document.querySelector('nav[aria-label="Reasons to choose Cordic"]'), mark = null;
    if (lb) {
      mark = document.createElement('div'); mark.setAttribute('aria-hidden', 'true');
      lb.parentNode.insertBefore(mark, lb);
      var chips = null;
      var centre = function () {
        chips = document.querySelector('nav[aria-label="Reasons to choose Cordic"] .chips');
        var cur = chips && chips.querySelector('[aria-current="true"]');
        if (!cur || chips.scrollWidth <= chips.clientWidth + 2) return;
        var left = chips.scrollLeft + (cur.getBoundingClientRect().left - chips.getBoundingClientRect().left) - (chips.clientWidth - cur.offsetWidth) / 2;
        chips.scrollTo({ left: Math.max(0, left), behavior: 'smooth' });
      };
      var lastCur = null;
      setInterval(function () {
        var cur = document.querySelector('nav[aria-label="Reasons to choose Cordic"] .chips [aria-current="true"]');
        var key = cur ? cur.getAttribute('href') : null;
        if (key !== lastCur) { lastCur = key; centre(); }
      }, 250);
    }
    var away = function () {
      if (!mark || h.classList.contains('menu-open')) return false;
      return mark.getBoundingClientRect().top <= (C || h.offsetHeight) + S;
    };
    var onScroll = function () {
      var y = window.scrollY;
      h.classList.toggle('hd-solid', y > 8);
      var off = away();
      if (off && !h.classList.contains('hd-away')) {
        document.querySelectorAll('.pm.open').forEach(function (m) { m.classList.remove('open'); var bt = m.querySelector('.pm-b'); if (bt) bt.setAttribute('aria-expanded', 'false'); });
      }
      h.classList.toggle('hd-away', off);
      root.classList.toggle('lb-on', off);
      if (off) {
        h.classList.remove('hd-hide');
      } else if (phone.matches && !h.classList.contains('menu-open')) {
        if (y > lastY + 6 && y > 160) h.classList.add('hd-hide');
        else if (y < lastY - 6 || y <= 160) h.classList.remove('hd-hide');
      } else {
        h.classList.remove('hd-hide');
      }
      lastY = y;
      now();
    };
    size();
    h.classList.add('site-hd');
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', function () { size(); onScroll(); });
    window.addEventListener('load', size);
    h.addEventListener('focusin', function () { if (h.classList.contains('hd-hide') || h.classList.contains('hd-away')) { h.classList.remove('hd-hide'); h.classList.remove('hd-away'); now(); } });
  }
})();
</script>
<script>
(function () {
  document.documentElement.classList.add('js');
  var wide = window.matchMedia('(min-width: 721px) and (hover: hover)');
  document.querySelectorAll('.pm').forEach(function (m) {
    var b = m.querySelector('.pm-b'), t;
    function set(o) { clearTimeout(t); if (o) document.querySelectorAll('.pm.open').forEach(function (x) { if (x !== m) { x.classList.remove('open'); x.querySelector('.pm-b').setAttribute('aria-expanded', 'false'); } }); m.classList.toggle('open', o); b.setAttribute('aria-expanded', o ? 'true' : 'false'); }
    b.addEventListener('click', function () { set(!m.classList.contains('open')); });
    m.addEventListener('mouseenter', function () { if (wide.matches) { clearTimeout(t); t = setTimeout(function () { set(true); }, 60); } });
    m.addEventListener('mouseleave', function () { if (wide.matches) { clearTimeout(t); t = setTimeout(function () { set(false); }, 180); } });
    m.addEventListener('focusout', function (e) { if (wide.matches && !m.contains(e.relatedTarget)) set(false); });
    document.addEventListener('click', function (e) { if (wide.matches && !m.contains(e.target)) set(false); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && m.classList.contains('open')) { set(false); b.focus(); } });
    m.querySelectorAll('a').forEach(function (a) { a.addEventListener('click', function () { set(false); }); });
  });
})();
</script>` : '',
    body.includes('class="bg"') ? `<script>
document.querySelectorAll('header .bg').forEach(function (b) {
  var h = b.closest('header');
  function set(o) { h.classList.toggle('menu-open', o); b.setAttribute('aria-expanded', o ? 'true' : 'false'); b.setAttribute('aria-label', o ? 'Close menu' : 'Open menu'); }
  set(false);
  b.addEventListener('click', function () { set(!h.classList.contains('menu-open')); });
  h.querySelectorAll('.nv a').forEach(function (a) { a.addEventListener('click', function () { set(false); }); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') set(false); });
});
</script>` : '',
    live.length ? `<script>\ndocument.addEventListener('DOMContentLoaded', function () {\n${live.map((p) =>
      `DCLite.mount(${JSON.stringify(p.id)}, function (DCLogic) {\n${p.script.trim()}\nreturn Component;\n});`).join('\n')}\n});\n</script>` : '',
  ].filter(Boolean).join('\n');

  const html = `<!doctype html>
<html lang="en-GB">
${head(page, pageCss(parts))}
<body${page.bodyClass ? ` class="${page.bodyClass}"` : ''}>
${body}
${templates.join('\n')}
${scripts}
</body>
</html>
`;
  fs.writeFileSync(path.join(OUT, page.out), html);
  return { page: page.out, bytes: html.length, islands: templates.length, components: live.map((p) => p.id) };
}

function build404() {
  const page = { title: 'Page not found | Cordic', description: 'This page doesn’t exist.', path: '/404' };
  const html = `<!doctype html>
<html lang="en-GB">
${head(page, 'body{margin:0;background:#000}\na{color:inherit}a:hover{color:#07E994}')}
<body>
<main style="min-height: 100vh; box-sizing: border-box; display: flex; flex-direction: column; justify-content: center; max-width: 1240px; margin: 0 auto; padding: 40px clamp(20px, 4vw, 40px); color: #fff">
  <a href="/" aria-label="Cordic home" style="display: inline-flex; align-self: flex-start; padding: 4px 0">${LOGO_IMG}</a>
  <h1 style="margin: 48px 0 0; font-size: clamp(56px, 9vw, 128px); line-height: 0.92; font-weight: 800; letter-spacing: -0.05em">Page not <span style="color: #07E994">found.</span></h1>
  <p style="margin: 24px 0 0; font-size: clamp(18px, 1.6vw, 21px); color: #BDBDBD">The page you’re looking for has moved or never existed.</p>
  <p style="margin: 36px 0 0"><a href="/" style="display: inline-block; background: #07E994; color: #000; text-decoration: none; font-weight: 800; font-size: 17px; padding: 17px 28px; border-radius: 999px">Back to the homepage</a></p>
</main>
</body>
</html>
`;
  fs.writeFileSync(path.join(OUT, '404.html'), html);
}

function buildStatic() {
  fs.mkdirSync(path.join(OUT, 'assets', 'js'), { recursive: true });
  fs.mkdirSync(path.join(OUT, 'assets', 'css'), { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'src', 'dc-lite.js'), path.join(OUT, 'assets', 'js', 'dc-lite.js'));
  fs.copyFileSync(path.join(ROOT, 'src', 'forms.js'), path.join(OUT, 'assets', 'js', 'forms.js'));
  fs.copyFileSync(path.join(ROOT, 'src', 'site.css'), path.join(OUT, 'assets', 'css', 'site.css'));
  fs.writeFileSync(path.join(OUT, 'favicon.svg'),
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#07E994"/>' +
    '<path d="M43 22.5a14 14 0 1 0 0 19" fill="none" stroke="#000" stroke-width="8" stroke-linecap="round"/></svg>\n');
  fs.writeFileSync(path.join(OUT, 'robots.txt'), STAGING ? 'User-agent: *\nDisallow: /\n' : 'User-agent: *\nAllow: /\n');
  fs.writeFileSync(path.join(OUT, '_headers'), [
    '/*',
    ...(STAGING ? ['  X-Robots-Tag: noindex, nofollow'] : []),
    '  X-Content-Type-Options: nosniff',
    '  Referrer-Policy: strict-origin-when-cross-origin',
    '  Permissions-Policy: camera=(), microphone=(), geolocation=()',
    '  X-Frame-Options: SAMEORIGIN',
    '/assets/fonts/*',
    '  Cache-Control: public, max-age=31536000, immutable',
    '/assets/img/*',
    '  Cache-Control: public, max-age=604800',
    '',
  ].join('\n'));
}

function buildGate() {
  const out = path.join(OUT, '_worker.js');
  const pw = process.env.PREVIEW_PASSWORD;
  if (!pw) { fs.rmSync(out, { force: true }); return false; }
  const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');
  const session = sha(pw + ':' + crypto.randomBytes(16).toString('hex'));
  const src = fs.readFileSync(path.join(ROOT, 'src', 'preview-gate.js'), 'utf8')
    .replace('__PASSWORD_SHA256__', sha(pw)).replace('__SESSION_TOKEN__', session);
  fs.writeFileSync(out, src);
  return true;
}

buildStatic();
const gated = buildGate();
const results = PAGES.map(buildPage);
build404();
console.log(`Built ${STAGING ? 'STAGING' : 'PRODUCTION'} site in public/${gated ? ' (password protected)' : ''}`);
for (const r of results) console.log(`  ${r.page}  ${(r.bytes / 1024).toFixed(0)} KB  islands: ${r.islands}  live components: ${r.components.join(', ') || 'none'}`);
