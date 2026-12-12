export async function collectSearchPages(requestPage, { jql, fields, maxResults = 100 }) {
  const issues = new Map();
  const tokens = new Set();
  let nextPageToken;
  do {
    const page = await requestPage({ jql, fields, maxResults, ...(nextPageToken ? { nextPageToken } : {}) });
    if (!Array.isArray(page?.issues) || page.issues.some((issue) => !issue?.key)) {
      throw new Error('Jira returned an invalid issue-search page.');
    }
    for (const issue of page.issues) issues.set(issue.key, issue);
    if (page.isLast === true) break;
    const token = page.nextPageToken;
    if (typeof token !== 'string' || !token) {
      if (page.isLast === false) throw new Error('Jira returned an incomplete issue-search page.');
      break;
    }
    if (tokens.has(token) || tokens.size >= 100) throw new Error('Jira search could not complete pagination.');
    tokens.add(token);
    nextPageToken = token;
  } while (nextPageToken);
  return [...issues.values()];
}

const ASSIGNED_FIELD = 'atlassianUserAssignedJiraWorkItems';

export function buildAssignmentQuery(rawIds) {
  const ids = [...new Set((Array.isArray(rawIds) ? rawIds : [])
    .filter((id) => typeof id === 'string' && /^[A-Za-z0-9:_-]{1,128}$/.test(id)))].slice(0, 10);
  if (!ids.length) return null;
  const names = ids.map((_, index) => `$user${index}: ID!`);
  const variables = Object.fromEntries(ids.map((id, i) => [`user${i}`, `ari:cloud:identity::user/${id}`]));
  const fields = ids.map((_, i) =>
    `owner${i}: ${ASSIGNED_FIELD}(userId: $user${i}, first: 5) {
      edges { node { ... on JiraWorkItem { key status { name } } } }
    }`);
  return { ids, variables, query: `query releaseBlockerAssignments(${names.join(', ')}) { ${fields.join(' ')} }` };
}

export async function decodeGraphContext(request, ids) {
  const unavailable = (reason) => ({ graphAvailable: false, reason, owners: [] });
  if (!ids?.length) return unavailable('no-assignees');
  try {
    const response = await request();
    if (!response || typeof response.json !== 'function') return unavailable('invalid-response');
    if (!response.ok) return unavailable('http-error');
    const payload = await response.json();
    if (payload?.errors?.length) return unavailable('graphql-error');
    if (!payload?.data || typeof payload.data !== 'object' || Array.isArray(payload.data)) {
      return unavailable('invalid-result');
    }
    const owners = ids.map((accountId, i) => {
      const edges = payload.data[`owner${i}`]?.edges;
      const visibleItems = Array.isArray(edges) && edges.every(
        (edge) => typeof edge?.node?.key === 'string' && edge.node.key.trim(),
      ) ? edges.map(({ node }) => ({ key: node.key, status: node.status?.name || null })) : null;
      return { accountId, visibleItems };
    });
    if (!owners.some(({ visibleItems }) => Array.isArray(visibleItems))) return unavailable('no-visible-relations');
    return { graphAvailable: true, owners };
  } catch {
    return unavailable('request-failed');
  }
}

export function computeReadiness(graph, versionId) {
  const byKey = new Map(graph.nodes.map((node) => [node.key, node]));
  const inRelease = [...byKey.values()].filter((node) => !node.outsideRelease);
  const doneCount = inRelease.filter((node) => node.done).length;
  const openBlockers = [];
  const links = new Set();
  for (const edge of graph.edges) {
    const blocker = byKey.get(edge.from);
    const blocked = byKey.get(edge.to);
    if (!blocker || blocker.done || !blocked || blocked.outsideRelease) continue;
    const link = JSON.stringify([edge.from, edge.to]);
    if (links.has(link)) continue;
    links.add(link);
    const blockerProject = blocker.projectKey || edge.from.split('-')[0];
    openBlockers.push({
      blockerKey: edge.from, blockedKey: edge.to,
      blockerStatus: blocker.status || 'unknown', blockerProject,
      crossProject: blockerProject !== (blocked.projectKey || edge.to.split('-')[0]),
      outsideRelease: Boolean(blocker.outsideRelease),
    });
  }
  const count = (predicate) => new Set(openBlockers.filter(predicate).map((b) => b.blockerKey)).size;
  const crossProjectBlockerCount = count((b) => b.crossProject);
  const outsideReleaseBlockerCount = count((b) => b.outsideRelease);
  const risk = !inRelease.length ? 'EMPTY' : crossProjectBlockerCount || outsideReleaseBlockerCount ? 'HIGH' : openBlockers.length ? 'MEDIUM' : 'LOW';
  return {
    versionId, totalIssues: inRelease.length, doneIssues: doneCount,
    doneShare: inRelease.length ? doneCount / inRelease.length : 0,
    openBlockers, openBlockerCount: count(() => true),
    crossProjectBlockerCount, outsideReleaseBlockerCount, risk,
    ready: risk === 'LOW' && inRelease.length > 0 && doneCount === inRelease.length,
  };
}
