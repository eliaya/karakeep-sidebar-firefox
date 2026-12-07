// The message catalogs and their uses: same keys in every locale, every key used in code exists, no wording left in code.
import './helpers.js'; // installs the browser.i18n double (zh_TW)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { t } from '../src/core/i18n.js';
import { localize } from '../src/views/dom.js';

const ROOT = new URL('../', import.meta.url).pathname;
const read = (path) => readFileSync(join(ROOT, path), 'utf8');
const catalog = (locale) => JSON.parse(read(`_locales/${locale}/messages.json`));
const LOCALES = readdirSync(join(ROOT, '_locales')); // every shipped locale, so a new folder is checked too
const en = catalog('en');

/** Every file under src/ and pages/ (the shipped code), with its text. */
const shipped = ['src', 'pages'].flatMap((dir) => readdirSync(join(ROOT, dir), { recursive: true })
  .filter((file) => /\.(js|html|css)$/.test(file))
  .map((file) => ({ file: `${dir}/${file}`, text: read(`${dir}/${file}`) })));

const matches = (files, pattern) => files.flatMap(({ text }) => [...text.matchAll(pattern)].map((m) => m));

/** Keys used by t('key'), data-i18n="key", data-i18n-attr="attr:key;attr:key" and __MSG_key__ in the manifest. */
function usedKeys() {
  const js = shipped.filter(({ file }) => file.endsWith('.js'));
  const html = shipped.filter(({ file }) => file.endsWith('.html'));
  const keys = new Set();
  for (const m of matches(js, /\bt\(\s*'([A-Za-z0-9_@]+)'/g)) keys.add(m[1]);
  for (const m of matches(html, /data-i18n="([^"]+)"/g)) keys.add(m[1]);
  for (const m of matches(html, /data-i18n-attr="([^"]+)"/g)) {
    for (const pair of m[1].split(';')) keys.add(pair.split(':')[1].trim());
  }
  for (const m of read('manifest.json').matchAll(/__MSG_([A-Za-z0-9_@]+)__/g)) keys.add(m[1]);
  return keys;
}

test('locales: the same keys in every locale, each with a message and a translator description', () => {
  const keys = Object.keys(en).sort();
  for (const locale of LOCALES) {
    const messages = catalog(locale);
    assert.deepEqual(Object.keys(messages).sort(), keys, locale);
    for (const [key, { message, description }] of Object.entries(messages)) {
      assert.ok(message?.trim(), `${locale}.${key} has no message`);
      assert.ok(description?.trim(), `${locale}.${key} has no description`);
    }
  }
  // Firefox lower-cases message names, so two keys that differ only in case would overwrite each other.
  assert.equal(new Set(keys.map((k) => k.toLowerCase())).size, keys.length);
  assert.equal(JSON.parse(read('manifest.json')).default_locale, 'en');
});

test('locales: placeholders are the same in every locale, and "$" is used for nothing else', () => {
  const placeholders = (message) => [...new Set(message.match(/\$[1-9]\d*/g) ?? [])].sort();
  for (const [key, { message }] of Object.entries(en)) {
    for (const locale of LOCALES) {
      const text = catalog(locale)[key].message;
      assert.deepEqual(placeholders(text), placeholders(message), `${locale}.${key}`);
      // A stray "$name$" or "$$" would be rewritten by Firefox, so only "$1".."$9" are allowed.
      assert.ok(!text.replace(/\$[1-9]\d*/g, '').includes('$'), `${locale}.${key} has a "$" that is not a substitution`);
    }
  }
});

test('code and pages use only keys that exist, and every key is used', () => {
  const used = usedKeys();
  for (const key of used) assert.ok(key in en, `missing from the catalogs: ${key}`);
  for (const key of Object.keys(en)) assert.ok(used.has(key), `never used: ${key}`);
});

test('no Chinese wording is left in src/ or pages/, comments included', () => {
  const cjk = /[一-鿿　-〿＀-￯]/; // ideographs, CJK punctuation, full-width forms
  assert.ok(shipped.length > 10);
  assert.deepEqual(shipped.filter(({ text }) => cjk.test(text)).map(({ file }) => file), []);
});

test('t substitutes values and returns the key itself for a missing message', () => {
  assert.equal(t('sidebarPending', '2'), '2 筆待同步');
  assert.equal(t('logSummary', ['5', '3']), '共 5 筆，顯示最新的 3 筆。');
  assert.equal(t('noSuchMessage'), 'noSuchMessage');
});

test('localize fills text and attributes from data-i18n and data-i18n-attr, and sets the page language', () => {
  const element = (attributes) => ({
    textContent: '',
    attributes,
    getAttribute: (name) => attributes[name],
    setAttribute(name, value) {
      attributes[name] = value;
    },
  });
  const label = element({ 'data-i18n': 'commonRetry' });
  const button = element({ 'data-i18n-attr': 'title:sidebarMore; aria-label:sidebarBack' });
  const root = {
    documentElement: {},
    querySelectorAll: (selector) => ({ '[data-i18n]': [label], '[data-i18n-attr]': [button] })[selector],
  };
  localize(root);
  assert.equal(label.textContent, '重試');
  assert.equal(button.attributes.title, '更多');
  assert.equal(button.attributes['aria-label'], '返回');
  assert.equal(root.documentElement.lang, 'zh-TW');
});
