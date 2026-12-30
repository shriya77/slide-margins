import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { PDFDocument } from 'pdf-lib';
import { inAppBrowser } from '../src/inapp.js';
import { makeSample, SAMPLE_NAME } from '../src/sample.js';
import { onRequestGet, onRequestPost } from '../functions/api/made.js';

const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';

test('spots in-app browsers and leaves normal ones alone', () => {
  assert.equal(inAppBrowser(`${IOS} Mobile/15E148 Instagram 350.0.0.0 (iPhone15,2; iOS 18_0)`), 'Instagram');
  assert.equal(inAppBrowser(`${IOS} Mobile/15E148 musical_ly_36.0 BytedanceWebview/d8a21c6`), 'TikTok');
  assert.equal(inAppBrowser(`${IOS} Mobile/15E148 [FBAN/FBIOS;FBAV/480.0]`), 'Facebook');
  assert.equal(inAppBrowser(`${IOS} Version/18.0 Mobile/15E148 Safari/604.1`), null);
  assert.equal(inAppBrowser('Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile Safari/537.36'), null);
});

test('the sample lecture is a readable PDF', async () => {
  const file = await makeSample();
  assert.equal(file.name, SAMPLE_NAME);
  assert.equal((await PDFDocument.load(await file.arrayBuffer())).getPageCount(), 4);
});

// Just enough of Cloudflare D1, backed by real SQLite.
function fakeD1() {
  const db = new DatabaseSync(':memory:');
  return { prepare: (sql) => ({ run: async () => db.prepare(sql).run(), first: async () => db.prepare(sql).get() ?? null }) };
}
const URL_ = 'https://slide-margins.pages.dev/api/made';
const post = (env, origin = 'https://slide-margins.pages.dev') =>
  onRequestPost({ env, request: new Request(URL_, { method: 'POST', headers: origin ? { Origin: origin } : {} }) });
const people = async (env) => (await (await onRequestGet({ env })).json()).people;

test('counter starts at zero and adds one per request', async () => {
  const env = { DB: fakeD1() };
  assert.equal(await people(env), 0);
  assert.equal((await post(env)).status, 200);
  await Promise.all([post(env), post(env)]);
  assert.equal(await people(env), 3);
});

test('counter ignores other sites and fails quietly when not set up', async () => {
  const env = { DB: fakeD1() };
  assert.equal((await post(env, 'https://example.com')).status, 403);
  assert.equal((await post(env, null)).status, 403);
  assert.equal(await people(env), 0);
  assert.equal((await post({})).status, 503);
});
