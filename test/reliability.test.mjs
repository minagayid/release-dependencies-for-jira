import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAssignmentQuery, collectSearchPages, computeReadiness, decodeGraphContext } from '../src/reliability.mjs';

const ids = ['owner-test'];
const response = (body, status = 200) => new Response(JSON.stringify(body), { status });
const graphCases = [
  ['explicit empty connection', () => response({ data: { owner0: { edges: [] } } }), { graphAvailable: true, owners: [{ accountId: 'owner-test', visibleItems: [] }] }],
  ['GraphQL error', () => response({ errors: [{ message: 'not shown to viewer' }] }), 'graphql-error'],
  ['partial GraphQL error', () => response({ errors: [{}], data: { owner0: { edges: [] } } }), 'graphql-error'],
  ['HTTP forbidden', () => response({}, 403), 'http-error'],
  ['missing data', () => response({}), 'invalid-result'],
  ['invalid data container', () => response({ data: [] }), 'invalid-result'],
  ['invalid JSON', () => new Response('invalid'), 'request-failed'],
  ['request throws', () => { throw new Error('not shown to viewer'); }, 'request-failed'],
];
for (const [label, request, expected] of graphCases) test(label, async () => {
  assert.deepEqual(await decodeGraphContext(request, ids),
    typeof expected === 'string' ? { graphAvailable: false, reason: expected, owners: [] } : expected);
});
test('skip Graph request without assignees', async () => {
  let requests = 0;
  assert.equal((await decodeGraphContext(() => { requests++; }, [])).reason, 'no-assignees');
  assert.equal(requests, 0);
});
test('official assignment field, typed ARI variables, bounded breadth', () => {
  const input = buildAssignmentQuery(['712020:sample', '712020:sample', 'bad/id', ...Array.from({length: 15}, (_, i) => 'jira-' + i)]);
  assert.equal(input.ids.length, 10);
  assert.equal(input.variables.user0, 'ari:cloud:identity::user/712020:sample');
  assert.match(input.query, /owner0: atlassianUserAssignedJiraWorkItems\(userId: \$user0, first: 5\)/);
  assert.match(input.query, /\.\.\. on JiraWorkItem/);
  assert.doesNotMatch(input.query, /712020:sample|bad\/id|owner10:/);
});
test('cursor pagination, first request has no offset, duplicate rows collapsed', async () => {
  const seen = [];
  const result = await collectSearchPages((b) => {
    seen.push(b);
    return b.nextPageToken
      ? { issues: [{ key: 'A-1' }, { key: 'A-2' }], isLast: true }
      : { issues: [{ key: 'A-1' }], isLast: false, nextPageToken: 'page2' };
  }, { jql: 'project = A', fields: ['status'] });
  assert.deepEqual(result.map((issue) => issue.key), ['A-1', 'A-2']);
  assert.deepEqual(seen.map((b) => [b.startAt, b.nextPageToken]), [[undefined, undefined], [undefined, 'page2']]);
});
test('explicit incomplete page and looping cursor fail instead of fabricating readiness', async () => {
  await assert.rejects(collectSearchPages(() => ({ issues: [], isLast: false }), {}), /incomplete/);
  await assert.rejects(collectSearchPages(() => ({ issues: [], nextPageToken: 'loop' }), {}), /could not complete/);
});
test('empty final Jira page is supported and malformed page is not', async () => {
  assert.deepEqual(await collectSearchPages(() => ({ issues: [], isLast: true }), {}), []);
  await assert.rejects(collectSearchPages(() => ({ issues: [{}] }), {}), /invalid/);
});
const node = (key, outsideRelease = false, done = false) => ({ key, outsideRelease, done });
test('same project outside the release is not cross-project but keeps high risk', () => {
  const r = computeReadiness({ nodes: [node('A-1'), node('A-2', true)], edges: [{ from:'A-2', to:'A-1' }] }, 'v');
  assert.deepEqual([r.crossProjectBlockerCount, r.outsideReleaseBlockerCount, r.risk], [0, 1, 'HIGH']);
});
test('distinct open blockers counted once, each blocked issue still listed', () => {
  const r = computeReadiness({ nodes: [node('A-1'), node('A-2'), node('B-1', true), node('C-1', true, true)], edges: [
    { from:'B-1', to:'A-1' }, { from:'B-1', to:'A-2' }, { from:'C-1', to:'A-1' },
  ] }, 'v');
  assert.deepEqual([r.openBlockerCount, r.crossProjectBlockerCount, r.openBlockers.length], [1, 1, 2]);
});
test('completed dependencies do not hide unfinished release work', () => {
  const doneDependency = node('B-1', true, true);
  const edges = [{ from:'B-1', to:'A-1' }];
  assert.equal(computeReadiness({ nodes: [node('A-1'), doneDependency], edges }, 'v').ready, false);
  assert.equal(computeReadiness({ nodes: [node('A-1', false, true), doneDependency], edges }, 'v').ready, true);
  assert.equal(computeReadiness({ nodes: [], edges: [] }, 'v').ready, false);
});

test('missing or null assignment relation is not a zero count', async () => {
  for (const value of [undefined, null, { edges: [{ node: {} }] }]) {
    const r = await decodeGraphContext(() => response({ data: { owner0: value } }), ids);
    assert.deepEqual(r, { graphAvailable: false, reason: 'no-visible-relations', owners: [] });
  }
});
test('known assignment retains exact key, does not confuse missing second owner with empty', async () => {
  const edges = [{ node: { key:'JUDGE-7', summary:'ignored fixture text', status: { name:'Open' } } }];
  const r = await decodeGraphContext(() => response({ data: { owner0: { edges } } }), ['owner-test','owner-2']);
  assert.deepEqual(r.owners, [
    { accountId:'owner-test', visibleItems:[{ key:'JUDGE-7', status:'Open' }] },
    { accountId:'owner-2', visibleItems:null },
  ]);
});

test('demo moves from 33% and high risk to ready only after the real prerequisites are done', () => {
  const release = ['RT-1', 'RT-2', 'RT-3'];
  const edges = [{ from:'KAN-1', to:'RT-1' }, { from:'RT-1', to:'RT-2' }, { from:'RT-2', to:'RT-3' }];
  const report = (done) => computeReadiness({ nodes: [
    ...release.map((key) => node(key, false, done.includes(key))),
    node('KAN-1', true, done.includes('KAN-1')),
  ], edges }, 'demo');
  const initial = report(['RT-3']);
  assert.deepEqual([Math.round(initial.doneShare * 100), initial.crossProjectBlockerCount, initial.openBlockerCount, initial.ready], [33, 1, 3, false]);
  const releasedInternally = report(release);
  assert.deepEqual([releasedInternally.doneShare, releasedInternally.risk, releasedInternally.ready], [1, 'HIGH', false]);
  const allDone = report([...release, 'KAN-1']);
  assert.deepEqual([allDone.doneShare, allDone.openBlockerCount, allDone.risk, allDone.ready], [1, 0, 'LOW', true]);
});
