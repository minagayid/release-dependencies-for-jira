import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { view } from '@forge/bridge';
import { api } from './api.js';
import { layoutGraph, edgePath, NODE_WIDTH, NODE_HEIGHT } from './layout.js';

const RISK_LABEL = { HIGH: 'Blocked — at risk', MEDIUM: 'Blocked', LOW: 'On track' };

function RiskBadge({ risk }) {
  return <span className={`risk risk-${risk.toLowerCase()}`}>{RISK_LABEL[risk]}</span>;
}

function DependencyGraph({ graph }) {
  const { positions, width, height } = useMemo(
    () => layoutGraph(graph.nodes, graph.edges),
    [graph],
  );
  if (graph.nodes.length === 0) return <p>No issues in this release yet.</p>;
  return (
    <svg
      className="graph"
      width={width}
      height={height}
      role="img"
      aria-label="Dependency graph: blockers on the left, blocked work on the right"
    >
      <defs>
        <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M 0 0 L 10 5 L 0 10 z" fill="#626f86" />
        </marker>
      </defs>
      {graph.edges.map((e) => {
        const from = positions.get(e.from);
        const to = positions.get(e.to);
        if (!from || !to) return null;
        return <path key={`${e.from}->${e.to}`} d={edgePath(from, to)} className="edge" markerEnd="url(#arrow)" />;
      })}
      {graph.nodes.map((n) => {
        const pos = positions.get(n.key);
        if (!pos) return null;
        const blocked = graph.edges.some((e) => e.to === n.key);
        return (
          <g key={n.key} transform={`translate(${pos.x}, ${pos.y})`}>
            <rect
              width={NODE_WIDTH}
              height={NODE_HEIGHT}
              rx="8"
              className={`node ${n.done ? 'node-done' : blocked ? 'node-blocked' : 'node-open'} ${n.outsideRelease ? 'node-outside' : ''}`}
            />
            <text x="10" y="20" className="node-key">{n.key}</text>
            <text x="10" y="38" className="node-summary">
              {(n.summary || 'Outside this release').slice(0, 26)}
            </text>
            <text x="10" y="50" className="node-status">
              {n.outsideRelease ? 'Outside release · ' : ''}{n.status || 'unknown'}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export default function App() {
  const [context, setContext] = useState(null);
  const [projects, setProjects] = useState([]);
  const [versions, setVersions] = useState([]);
  const [projectKey, setProjectKey] = useState('');
  const [versionId, setVersionId] = useState('');
  const [data, setData] = useState(null);
  const [graphContext, setGraphContext] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [seeding, setSeeding] = useState(false);
  const readinessRequest = useRef(0);

  useEffect(() => {
    view.getContext().then(setContext).catch(() => setContext({}));
  }, []);

  const loadReadiness = useCallback(async (pKey, vId) => {
    const request = ++readinessRequest.current;
    setLoading(true);
    setError(null);
    setGraphContext(null);
    try {
      const result = await api.getReleaseReadiness(pKey, vId);
      if (request !== readinessRequest.current) return;
      setData(result);
      void api.saveSelection(pKey, vId).catch(() => {});
      const ownerIds = [
        ...new Set(
          result.readiness.openBlockers
            .map((b) => result.graph.nodes.find((n) => n.key === b.blockerKey)?.assignee?.accountId)
            .filter(Boolean),
        ),
      ];
      if (ownerIds.length > 0) {
        setGraphContext({ pending: true });
        void api.getGraphContext(ownerIds)
          .then((owners) => {
            if (request === readinessRequest.current) setGraphContext(owners);
          })
          .catch(() => {
            if (request === readinessRequest.current) setGraphContext({ graphAvailable: false });
          });
      } else {
        setGraphContext({ graphAvailable: false, reason: 'no-assignees' });
      }
    } catch (err) {
      if (request === readinessRequest.current) {
        setError(err.message || String(err));
        setData(null);
      }
    } finally {
      if (request === readinessRequest.current) setLoading(false);
    }
  }, []);

  // Initial load: projects, then restore the last selection.
  useEffect(() => {
    (async () => {
      try {
        const [projList, saved] = await Promise.all([api.getProjects(), api.getSavedSelection()]);
        setProjects(projList);
        const first = saved?.projectKey || projList[0]?.key;
        if (!first) {
          setLoading(false);
          return;
        }
        setProjectKey(first);
        const vers = await api.getVersions(first);
        setVersions(vers);
        // The saved version may have been deleted since last time; fall
        // back to the first open version instead of 404ing on it.
        let vId = saved?.versionId;
        if (vId && !vers.some((v) => String(v.id) === String(vId))) vId = undefined;
        vId = vId || vers.find((v) => !v.released && !v.archived)?.id || vers[0]?.id;
        if (vId) {
          setVersionId(vId);
          await loadReadiness(first, vId);
        } else {
          setLoading(false);
        }
      } catch (err) {
        setError(err.message || String(err));
        setLoading(false);
      }
    })();
  }, [loadReadiness]);

  const onProjectChange = async (key) => {
    const request = ++readinessRequest.current;
    setProjectKey(key);
    setData(null);
    setVersions([]);
    setVersionId('');
    setError(null);
    setLoading(true);
    try {
      const vers = await api.getVersions(key);
      if (request !== readinessRequest.current) return;
      setVersions(vers);
      const vId = vers.find((v) => !v.released && !v.archived)?.id || vers[0]?.id;
      if (vId) {
        setVersionId(vId);
        await loadReadiness(key, vId);
      }
    } catch (err) {
      if (request === readinessRequest.current) setError(err.message || String(err));
    } finally {
      if (request === readinessRequest.current) setLoading(false);
    }
  };

  const onSeed = async () => {
    if (!projectKey) return;
    setSeeding(true);
    try {
      const seeded = await api.seedSampleData(projectKey);
      const vers = await api.getVersions(projectKey);
      setVersions(vers);
      setVersionId(seeded.versionId);
      await loadReadiness(projectKey, seeded.versionId);
    } catch (err) {
      setError(err.message || String(err));
    } finally {
      setSeeding(false);
    }
  };

  // Issue-panel context: show the single-issue dependency view.
  const issueKey = context?.extension?.issue?.key;
  const [issueDeps, setIssueDeps] = useState(null);
  const [issueLoading, setIssueLoading] = useState(false);

  useEffect(() => {
    if (!issueKey) return;
    setIssueLoading(true);
    setError(null);
    api.getIssueDependencies(issueKey)
      .then(setIssueDeps)
      .catch((err) => setError(err.message || String(err)))
      .finally(() => setIssueLoading(false));
  }, [issueKey]);

  if (issueKey) {
    const issue = issueDeps?.issue;
    return (
      <div className="app">
        <header>
          <h1>Release Dependencies</h1>
          <p>What {issueKey} blocks, and what blocks it.</p>
        </header>
        {error && <div className="error" role="alert">{error}</div>}
        {issueLoading && <p>Loading issue dependencies…</p>}
        {issueDeps && issue && (
          <>
            <section className="summary">
              <div className="stat">
                <span className="stat-value">{issue.key}</span>
                <span className="stat-label">{issue.summary || ''}</span>
              </div>
              <div className="stat">
                <span className="stat-value">{issue.status || 'unknown'}</span>
                <span className="stat-label">status</span>
              </div>
            </section>
            <section>
              <h2>Blocked by</h2>
              {issueDeps.blockedBy.length === 0 ? (
                <p>Nothing blocks this issue.</p>
              ) : (
                <table>
                  <thead>
                    <tr><th>Blocker</th><th>Summary</th><th>Status</th></tr>
                  </thead>
                  <tbody>
                    {issueDeps.blockers.map((b) => (
                      <tr key={b.key}>
                        <td>{b.key}</td>
                        <td>{b.summary || '—'}</td>
                        <td>{b.status || 'unknown'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
            <section>
              <h2>Blocks</h2>
              {issueDeps.blocks.length === 0 ? (
                <p>This issue does not block anything.</p>
              ) : (
                <ul>
                  {issueDeps.blocks.map((k) => <li key={k}>{k}</li>)}
                </ul>
              )}
            </section>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="app">
      <header>
        <h1>Release Dependencies</h1>
        <p>See what is holding a release back — including blockers that live in other projects.</p>
      </header>

      {error && <div className="error" role="alert">{error}</div>}

      <div className="controls">
        <label>
          Project
          <select value={projectKey} onChange={(e) => onProjectChange(e.target.value)}>
            {projects.map((p) => (
              <option key={p.key} value={p.key}>{p.name} ({p.key})</option>
            ))}
          </select>
        </label>
        <label>
          Release (version)
          <select
            value={versionId}
            onChange={(e) => {
              setVersionId(e.target.value);
              loadReadiness(projectKey, e.target.value);
            }}
          >
            {versions.map((v) => (
              <option key={v.id} value={v.id}>{v.name}{v.released ? ' (released)' : ''}</option>
            ))}
          </select>
        </label>
        {versions.length === 0 && projectKey && (
          <button onClick={onSeed} disabled={seeding}>
            {seeding ? 'Creating sample release…' : 'Load a sample release'}
          </button>
        )}
      </div>

      {loading && <p>Loading release data…</p>}

      {!loading && data && (
        <>
          <section className="summary">
            <div className="stat">
              <span className="stat-value">{Math.round(data.readiness.doneShare * 100)}%</span>
              <span className="stat-label">done ({data.readiness.doneIssues}/{data.readiness.totalIssues})</span>
            </div>
            <div className="stat">
              <span className="stat-value">{data.readiness.openBlockerCount}</span>
              <span className="stat-label">open blockers</span>
            </div>
            <div className="stat">
              <span className="stat-value">{data.readiness.crossProjectBlockerCount}</span>
              <span className="stat-label">cross-project blockers</span>
            </div>
            <div className="stat">
              <span className="stat-value">{data.readiness.outsideReleaseBlockerCount}</span>
              <span className="stat-label">out-of-release blockers</span>
            </div>
            <RiskBadge risk={data.readiness.risk} />
          </section>

          <section>
            <h2>Dependency graph</h2>
            <p className="hint">Read left to right: a blocker on the left holds back the work on its right. Grey nodes live outside this release.</p>
            <div className="graph-scroll">
              <DependencyGraph graph={data.graph} />
            </div>
          </section>

          <section>
            <h2>Open blockers</h2>
            {data.readiness.openBlockers.length === 0 ? (
              <p>No open blockers. Nothing outside this release is holding it back.</p>
            ) : (
              <table>
                <thead>
                  <tr><th>Blocker</th><th>Blocks</th><th>Status</th><th>Where</th></tr>
                </thead>
                <tbody>
                  {data.readiness.openBlockers.map((b) => (
                    <tr key={`${b.blockerKey}->${b.blockedKey}`}>
                      <td>{b.blockerKey}</td>
                      <td>{b.blockedKey}</td>
                      <td>{b.blockerStatus}</td>
                      <td>{b.crossProject ? `Cross-project (${b.blockerProject})` : b.outsideRelease ? 'Same project, outside release' : 'Same project, in release'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          <section>
            <h2>Who owns the blockers</h2>
            {data.readiness.openBlockerCount === 0 ? (
              <p className="hint">There are no open release blockers to look up.</p>
            ) : graphContext?.reason === 'no-assignees' ? (
              <p className="hint">No assignee is visible in Jira for these blockers. No Teamwork Graph lookup was needed.</p>
            ) : graphContext?.pending ? (
              <p className="hint">Checking Teamwork Graph owner context…</p>
            ) : graphContext?.graphAvailable ? (
              <ul>
                {graphContext.owners.map((o) => (
                  <li key={o.accountId}>
                    {data.graph.nodes.find((node) => node.assignee?.accountId === o.accountId)?.assignee?.displayName || 'Jira assignee'}{!Array.isArray(o.visibleItems)
                      ? ' — assignment context unavailable'
                      : o.visibleItems.length === 0
                        ? ' — no visible assignments returned'
                        : ` — ${o.visibleItems.map((item) => item.key).join(', ')} (sample of up to 5 assigned items)`}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="hint">
                Teamwork Graph owner context is not available for this release.
                {' '}The Jira release view above is unaffected.
              </p>
            )}
          </section>
        </>
      )}

      {!loading && !data && !error && projects.length === 0 && (
        <p>No Jira projects found on this site. Ask a site admin to create a project, then reopen this page.</p>
      )}
    </div>
  );
}
