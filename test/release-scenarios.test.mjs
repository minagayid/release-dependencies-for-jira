import assert from 'node:assert/strict';
import test from 'node:test';
import { computeReadiness } from '../src/reliability.mjs';
import { loadOwners } from '../static/release-dependencies/src/owners.mjs';

const issue = (key, done = false, outsideRelease = false) => ({
  key, done, outsideRelease, assignee: { accountId: 'test-owner' },
});
const blocks = (from, to) => ({ from, to });

test('duplicate release entries count once, distinct targets remain visible', async () => {
  const graph = {
    nodes: [issue('A-1', true), issue('A-2'), issue('A-2'), issue('A-3')],
    edges: [blocks('A-2', 'A-1'), blocks('A-2', 'A-1'), blocks('A-2', 'A-3')],
  };
  const readiness = computeReadiness(graph, 'duplicates');
  assert.deepEqual([readiness.totalIssues, readiness.doneIssues, readiness.openBlockerCount,
    readiness.openBlockers.length, readiness.ready], [3, 1, 1, 2, false]);
  const owners = await loadOwners({ graph, readiness }, async ids => ({ graphAvailable: true, owners: ids }));
  assert.deepEqual(owners.owners, ['test-owner']);
});

test('Graph outage keeps Jira completion and the blocking row intact', async () => {
  const graph = {
    nodes: [issue('A-1', true), issue('B-1', false, true)],
    edges: [blocks('B-1', 'A-1')],
  };
  const readiness = computeReadiness(graph, 'outage');
  const report = { graph, readiness };
  const before = structuredClone(report);
  const result = await loadOwners(report, async () => { throw Error('offline'); });
  assert.equal(result.graphAvailable, false);
  assert.deepEqual(report, before);
  assert.deepEqual([readiness.totalIssues, readiness.doneIssues, readiness.openBlockerCount,
    readiness.crossProjectBlockerCount, readiness.openBlockers[0].blockerKey, readiness.ready],
    [1, 1, 1, 1, 'B-1', false]);
  const stalled = await loadOwners(report, () => new Promise(() => {}), 5);
  assert.equal(stalled.graphAvailable, false);
  assert.deepEqual(report, before);
});

test('an empty release is not ready and needs no owner query', async () => {
  const graph = { nodes: [], edges: [] };
  const readiness = computeReadiness(graph, 'empty');
  let calls = 0;
  const result = await loadOwners({ graph, readiness }, () => { calls++; });
  assert.deepEqual([readiness.totalIssues, readiness.doneIssues, readiness.openBlockerCount,
    readiness.ready, readiness.risk, result.reason, calls], [0, 0, 0, false, 'EMPTY', 'no-assignees', 0]);
});
