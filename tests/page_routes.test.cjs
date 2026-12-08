'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..', 'wwwroot');
const pages = ['monitor', 'sonication', 'scope', 'bode', 'finder', 'matching', 'calibration', 'all'];
const shell = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

test('each sidebar menu links to its own HTML document', () => {
  for (const page of pages.filter((name) => name !== 'scope' && name !== 'sonication')) {
    assert.match(shell, new RegExp(`<a href="${page}\\.html"[^>]*data-view-target="${page}"`));
    const document = fs.readFileSync(path.join(root, `${page}.html`), 'utf8');
    assert.match(document, /<!DOCTYPE html>/i);
    assert.match(document, new RegExp(`<html[^>]*data-page="${page}"`));
    assert.match(document, /js\/page-entry\.js/);
  }
});

test('waveform and sonication belong to Monitor and legacy entries redirect to it', () => {
  assert.doesNotMatch(shell, /data-view-target="scope"/);
  assert.doesNotMatch(shell, /data-view-target="sonication"/);
  const scope = fs.readFileSync(path.join(root, 'views', 'scope.html'), 'utf8');
  assert.match(scope, /id="scopePanel" data-view="monitor"/);
  const sonication = fs.readFileSync(path.join(root, 'views', 'sonication.html'), 'utf8');
  assert.match(sonication, /id="sonicationPanel" data-view="monitor"/);
  const entry = fs.readFileSync(path.join(root, 'js', 'page-entry.js'), 'utf8');
  assert.match(entry, /window\.location\.replace\('monitor\.html#scopePanel'\)/);
  assert.match(entry, /window\.location\.replace\('monitor\.html#sonicationPanel'\)/);
});

test('shared bootstrap loads all supporting views before the app scripts', () => {
  const entry = fs.readFileSync(path.join(root, 'js', 'page-entry.js'), 'utf8');
  for (const page of pages.filter((name) => name !== 'all')) {
    assert.ok(entry.includes(`views/${page}.html`));
  }
  assert.ok(entry.indexOf('await Promise.all(viewFiles.map') < entry.indexOf('for (const src of scripts)'));
  assert.match(shell, /id="appLayout"/);
});
