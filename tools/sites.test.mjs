import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSites, isBlocked } from '../sites.js';

test('reads addresses the way people type or paste them', () => {
  assert.deepEqual(parseSites(' https://www.Instagram.com/explore/?x=1\nreddit.com/r/birds, x.com\n\nm.facebook.com:443 '),
    ['instagram.com', 'reddit.com', 'x.com', 'm.facebook.com']);
  assert.deepEqual(parseSites(' \n , '), []);
});

test('blocks a site and its subdomains, not lookalikes', () => {
  const sites = parseSites('x.com\ninstagram');
  for (const url of ['https://x.com/', 'http://mobile.x.com/a', 'https://www.instagram.com/']) assert.ok(isBlocked(url, sites), url);
  for (const url of ['https://www.netflix.com/', 'https://x.com.example.org/', 'https://example.com/?u=x.com', 'chrome://settings/', 'about:blank']) assert.ok(!isBlocked(url, sites), url);
  assert.ok(!isBlocked('https://x.com/', []));
});
