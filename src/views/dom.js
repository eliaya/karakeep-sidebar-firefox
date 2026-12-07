// DOM building without innerHTML: server data only ever lands in text nodes and vetted attributes.

import { t, uiLanguage } from '../core/i18n.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * h('a', { class: 'x', href, onclick: fn }, 'text', child). Strings become text nodes; null/false are skipped.
 * Callers must vet URL attributes (see core/url.js) before passing them.
 */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value == null || value === false) continue;
    if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else el.setAttribute(key, value === true ? '' : value);
  }
  el.append(...children.flat().filter((c) => c != null && c !== false));
  return el;
}

/**
 * Fills a page's static text from the message catalog: data-i18n="key" sets the text, and
 * data-i18n-attr="placeholder:key;aria-label:key" sets attributes. Also sets <html lang>. Call once, before rendering.
 * data-i18n replaces all children, so put it only on elements that hold nothing but text.
 */
export function localize(root = document) {
  for (const el of root.querySelectorAll('[data-i18n]')) el.textContent = t(el.getAttribute('data-i18n'));
  for (const el of root.querySelectorAll('[data-i18n-attr]')) {
    for (const pair of el.getAttribute('data-i18n-attr').split(';')) {
      const [attr, key] = pair.split(':');
      el.setAttribute(attr.trim(), t(key.trim()));
    }
  }
  if (root.documentElement) root.documentElement.lang = uiLanguage();
}

/** A 16 px icon from the page's SVG sprite (#i-name). */
export function icon(name) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(SVG_NS, 'use');
  use.setAttribute('href', `#i-${name}`);
  svg.append(use);
  return svg;
}

/** An <img> that swaps itself for `fallback()` when it fails to load (offline, blocked, 404). */
export function image(src, className, fallback) {
  if (!src) return fallback();
  const img = h('img', { class: className, src, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' });
  img.addEventListener('error', () => img.replaceWith(fallback()), { once: true });
  return img;
}

export const emit = (target, type, detail) => target.dispatchEvent(new CustomEvent(type, { detail }));
