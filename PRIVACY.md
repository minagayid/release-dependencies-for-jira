# Privacy Policy — Release Dependencies for Jira

_Last updated: 4 December 2026_

Release Dependencies for Jira is a Forge app by Mina Gayid that shows what is
holding a Jira release back, including blockers that live in other projects.

## What the app accesses

The app reads, through the viewing user's own Jira permissions and only while
they use it:

- Jira projects, versions, issues, issue links, and statuses — to compute
  release readiness and draw the dependency graph.
- Assignee display names and Atlassian account IDs of the people who own open
  blockers — only to show who owns a blocker, and only if the Teamwork Graph
  is available on the site. If it is not available, the app shows Jira data
  only.

The app never sends this data to any third party, and it is never sold,
shared, or used for advertising or tracking.

## What the app stores

The app stores only the last project and version the user viewed (a project
key and a version ID) in Atlassian Forge storage, so it can restore that view
next time. It stores no personal data: no names, no email addresses, no
account IDs, no issue content.

The optional "Load a sample release" action creates a real version and real
sample issues in the project the user picks, only when the user clicks it.
Nothing is created automatically.

## Contact

Questions about this policy: minagayid@gmail.com
