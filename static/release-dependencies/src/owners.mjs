// The Jira report is rendered first. This optional query never mutates it.
export async function loadOwners({ graph, readiness }, lookup, timeoutMs = 8000) {
  const accounts = new Map(graph.nodes.map(node => [node.key, node.assignee?.accountId]));
  const ids = [...new Set(readiness.openBlockers.map(b => accounts.get(b.blockerKey)).filter(Boolean))];
  const unavailable = { graphAvailable: false, owners: [] };
  if (!ids.length) return { ...unavailable, reason: 'no-assignees' };
  let timer;
  try {
    const context = await Promise.race([
      lookup(ids),
      new Promise(resolve => { timer = setTimeout(() => resolve(unavailable), timeoutMs); }),
    ]);
    return context?.graphAvailable && !Array.isArray(context.owners) ? unavailable : context ?? unavailable;
  } catch {
    return unavailable;
  } finally {
    clearTimeout(timer);
  }
}
