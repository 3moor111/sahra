const test = require('node:test');
const assert = require('node:assert');
const { decide, siteOf } = require('../popup-policy.js');

const now = 1_000_000;
const click = (href) => ({ at: now - 200, href });

test('siteOf keeps the registrable part', () => {
  assert.strictEqual(siteOf('www.netflix.com'), 'netflix.com');
  assert.strictEqual(siteOf('a.b.example.co.uk'), 'example.co.uk');
});

test('same-site links stay in the view; a sized same-site window after a click is a pop-up', () => {
  assert.strictEqual(decide({ url: 'https://www.site.com/b', from: 'https://site.com/a', disposition: 'foreground-tab', now }), 'same');
  assert.strictEqual(decide({ url: 'https://pay.site.com/', from: 'https://site.com/a', features: 'width=500,height=600', gesture: click(), now }), 'window');
});

test('sign-in windows open as real pop-ups', () => {
  assert.strictEqual(decide({ url: 'https://accounts.google.com/o/oauth2', from: 'https://shahid.mbc.net/', features: 'width=500,height=600', now }), 'window');
});

test('ads and pages opening windows on their own are dropped', () => {
  assert.strictEqual(decide({ url: 'https://go.popads.net/x', from: 'https://film.site/', gesture: click(), now }), 'deny');
  assert.strictEqual(decide({ url: 'https://other.com/', from: 'https://film.site/', now }), 'deny');
  assert.strictEqual(decide({ url: 'about:blank', from: 'https://film.site/', gesture: click(), now }), 'deny');
  assert.strictEqual(decide({ url: 'https://other.com/', from: 'https://film.site/', gesture: { at: now - 5000 }, now }), 'deny');
});

test('a link the person clicked opens, a click-anywhere tab does not', () => {
  assert.strictEqual(decide({ url: 'https://other.com/page', from: 'https://film.site/', disposition: 'foreground-tab', gesture: click('https://other.com/page'), now }), 'window');
  assert.strictEqual(decide({ url: 'https://shady.net/', from: 'https://film.site/', disposition: 'foreground-tab', gesture: click(), now }), 'deny');
  assert.strictEqual(decide({ url: 'https://login.other.com/', from: 'https://film.site/', features: 'width=480,height=640', gesture: click(), now }), 'window');
});
