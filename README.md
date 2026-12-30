# Release Dependencies for Jira

[Explore dependencies](#what-it-does) · [Set up Forge](#setup-free-tier-only) · [Try the judge walkthrough](#judge-smoke-test)

A Forge app for **Codegeist 2026** (category: **Apps for Software Teams**;
bonus prize entered: **Best apps with Teamwork Graph integration**).

Release managers in Jira can see *when* a release ships, but not *what is
holding it back*. This app answers that question: pick a project and a
release (version) and it shows a dependency graph built from real Jira
`Blocks` / `is blocked by` issue links, a computed readiness score, and —
most importantly — the blockers that live **outside** the release, in other
projects, owned by other teams. Those are the ones that silently kill
release dates, because they never appear on the release board.

![Release Dependencies quick reference showing how to trace an external blocker](docs/previews/quick-reference.jpg)

*Quick reference · Save [the interactive guide](docs/previews/guide.html) and open it locally to copy the example. Follow the setup steps below first.*

## Trace a blocker across releases

```mermaid
flowchart LR
    A["Example release"] --> B["Issue links"] --> C["Internal work"]
    B --> D["External blocker"]
    style A fill:#16324f,stroke:#16324f,color:#fff
    style C fill:#d1fae5,stroke:#0f766e,color:#134e4a
```

In a test project, assign issue A to a release. Link issue B outside that release so B blocks A. Open the release graph and check that B appears as an external dependency. Reverse the link if the direction is wrong in the test fixture.

## What it does

- **Release readiness** — % of in-release issues Done, open blocker count,
  separate cross-project and out-of-release blocker counts, and a risk
  rating (LOW / MEDIUM / HIGH). An unresolved external blocker keeps HIGH
  risk even if it is in the same Jira project.
- **Dependency graph** — an SVG graph of issues and their `Blocks` links,
  laid out left-to-right (blocker → blocked). Nodes outside the release
  are shown dashed, so cross-project dependencies are visible, not hidden.
- **Open blockers table** — every unresolved blocker, what it blocks, its
  status, and whether it is cross-project.
- **Who owns the blockers** — via the Teamwork Graph API (Preview), the
  people context around open blockers. If the graph is unavailable on a
  site, the panel says so and the rest of the app is unaffected.
- **Issue panel** — on any Jira issue, a panel showing what it blocks and
  what blocks it.
- **Sample release** — on an empty site, one click creates a real version
  with real linked issues, so the app can be evaluated on real data.
  Never automatic, always labelled.

## Tech

- **Forge**, Custom UI (React + Vite). Custom UI was chosen over UI Kit
  because the dependency graph needs free-form SVG rendering that UI Kit
  cannot express.
- Backend: Forge resolver functions in `src/index.js`, all Jira reads via
  `api.asUser()` (the app only sees what the viewer can see).
- Jira REST: `GET /rest/api/3/project`, versions, `POST /rest/api/3/search/jql`
  (`fixVersion`, `issuelinks`, `status`, `assignee`), issue links.
- Teamwork Graph API (Preview) via `requestTeamworkGraph`, best-effort
  with a Jira-only fallback. Granular scopes `read:graph:issue:jira`,
  `read:graph:page:confluence`, `read:graph:user:atlassian`.
- Forge storage (`storage:app`) only remembers the last selected
  project/version. No data leaves Atlassian Cloud; no third-party APIs.

## Setup (free tier only)

Prerequisites: Node.js 22+, a free
[Atlassian Cloud Developer License](https://developer.atlassian.com/cloud/)
(which gives you a free Jira Cloud dev site), and the Forge CLI
(`npm install -g @forge/cli`).

```bash
npm ci --ignore-scripts --no-audit --no-fund
npm test
npm run build           # builds static/release-dependencies into build/
```

The checks above run locally. Stop here for a code review. To try the app on
your own development site, use a separate Forge registration and confirm
the app ID and target site before deploying. Keep the submission's registration
unchanged.

```bash
forge deploy            # deploys to the development environment
forge install           # pick your dev site; needs site admin
forge tunnel            # optional: live-reload during development
```

The Graph resolver uses Atlassian's [curated assignment query](https://developer.atlassian.com/platform/teamwork-graph/curated-queries/) with Jira assignee ARIs. Local tests validate the request and response contract. Verify a real assigned issue and organizational permissions in Jira before claiming live support.

## Install link for judges

1. `forge deploy -e production`
2. Developer console → the app → **Distribution** → Edit → choose
   **Sharing** (not "Sharing within organization" — judges are outside
   your organization), fill in the app details, save.
3. Select **Jira**, copy the installation link, and paste it into the
   Devpost submission with the setup steps below.
4. **Before submitting, install from that link on a second, fresh
   Atlassian site** and verify the app works there. Do not submit a link
   that has only ever been installed via the CLI.
5. Do **not** add a `licensing` entry to `manifest.yml` and do not submit
   the app for Marketplace listing — either disables the installation link.

Notes for judges installing the app:

- You need **site admin** on the Jira site to install.
- The app asks for Jira read scopes plus Teamwork Graph read scopes.
  Installing an app with graph scopes requires **organization-admin**
  permissions. If your test org cannot grant that, the app still works:
  see "Teamwork Graph fallback" below — but please try with graph
  scopes first, as that is the submitted configuration.
- After installing, open any Jira project → **Release Dependencies**
  in the project sidebar. Pick a project and a version. If the site has
  no versions yet, use **Load a sample release** to create a real sample
  version with linked issues.
- No configuration, API keys, or external services are needed.

## Teamwork Graph fallback

If the Teamwork Graph API is unavailable (for example, the installing
org cannot grant graph scopes), the "Who owns the blockers" panel shows
a short notice and everything else works unchanged. The fallback build
requires reviewing the distribution configuration and retesting on a separate site
before a scope change or changing a bonus-prize claim.

## Judge smoke test

1. Open the exact YouTube demo while signed out, play several seconds, and
   verify the duration and visibility. The Devpost rules require a publicly
   visible video.
2. Use the exact submitted installation link on a separate approved Jira
   test organization. Have an authorized admin verify the installation and
   open the project page as a normal Jira user. Record the production build
   version tested and the date. Do not use a production organization.
3. The built-in sample creates issues in one project. For the cross-project
   case, use two disposable projects with a Blocks link from a separate
   project to an unfinished issue in the selected release. A same-project
   blocker outside the release should count only as out-of-release; a
   different project should count as cross-project. Mark it Done and recheck.
4. Verify one visible, assigned test issue via the documented Teamwork Graph
   schema, then repeat when Graph context is unavailable. The Jira release
   result must remain visible in both cases. Local fixtures do not prove
   Graph permissions, schema, or judge installation.

Run offline regression tests with `npm test` and
build the frontend with `npm run build`. Never put Forge CLI API tokens
in the resolver, repository, or submission materials.

## Repo layout

```
manifest.yml                  Forge modules, resources, scopes
src/index.js                  Resolver: Jira REST + graph + storage + seed
static/release-dependencies/  Custom UI (React + Vite)
  src/App.jsx                 Project page: pickers, readiness, graph, tables
  src/layout.js               Deterministic layered DAG layout (no library)
  src/api.js                  invoke() wrappers
  src/styles.css
```

## License

MIT. Built by Mina Gayid for Codegeist 2026. Not affiliated with
Atlassian; Jira and Forge are trademarks of Atlassian.
