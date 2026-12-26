import assert from 'node:assert/strict';
import test from 'node:test';
import { boardSearchUrl, documents, evidenceFor, parseSelection, search } from '../src/search.ts';

test('handbook hits include a direct, page-linked sick leave passage', () => {
  const evidence = evidenceFor('How do I request sick leave?');
  const hit = evidence.find(passage => /requesting\/reporting sick leave/i.test(passage.text));
  assert.ok(hit);
  assert.equal(hit.doc, 'handbook');
  assert.match(hit.url, /^https:\/\/www\.actx\.edu\/.*\.pdf#page=\d+$/);
});

test('document filters and empty queries preserve source coverage', () => {
  const results = search('quorum', 'bylaws');
  assert.ok(results.length);
  assert.ok(results.every(item => item.passage.doc === 'bylaws'));
  assert.deepEqual(evidenceFor('absolutelyfrummzzy'), []);
  assert.deepEqual(search('   '), []);
  const board = documents.find(doc => doc.id === 'board');
  assert.equal(board?.url, 'https://pol.tasb.org/PolicyOnline?key=1003');
  if (!board.indexed) assert.deepEqual(search('faculty', 'board'), []);
});

test('unsupported model output cannot produce citations', () => {
  assert.deepEqual(parseSelection('1, 3', 4), [0, 2]);
  assert.deepEqual(parseSelection('2,2', 2), [1]);
  assert.deepEqual(parseSelection('0', 4), []);
  assert.deepEqual(parseSelection('1,4', 2), []);
  assert.deepEqual(parseSelection('1. The Board says…', 4), []);
});

test('the live Board search link encodes faculty search terms', () => {
  const url = new URL(boardSearchUrl('  Faculty & Senate  '));
  assert.equal(url.origin, 'https://pol.tasb.org');
  assert.equal(url.searchParams.get('key'), '1003');
  assert.equal(url.searchParams.get('query'), 'Faculty & Senate');
});

test('faculty evaluation questions prioritize the official performance review section', () => {
  const evidence = evidenceFor('What is the faculty evaluation process?');
  assert.ok(evidence.length);
  assert.equal(evidence[0].doc, 'academic');
  assert.match(evidence[0].text, /^Faculty Performance Review\b/);
  assert.ok(evidence.every(passage => /faculty (?:performance (?:review|evaluation)|evaluations?)|evaluate faculty/i.test(passage.text)));
});

test('the Senate election question retrieves the representation rules', () => {
  const evidence = evidenceFor('How are senators elected?');
  assert.ok(evidence.some(passage => passage.doc === 'constitution' &&
    passage.locator === 'II. Members of the Faculty Senate'));
});
