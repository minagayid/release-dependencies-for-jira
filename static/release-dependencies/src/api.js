import { invoke } from '@forge/bridge';

export const api = {
  getProjects: () => invoke('getProjects'),
  getVersions: (projectKey) => invoke('getVersions', { projectKey }),
  getReleaseReadiness: (projectKey, versionId) =>
    invoke('getReleaseReadiness', { projectKey, versionId }),
  getIssueDependencies: (issueKey) => invoke('getIssueDependencies', { issueKey }),
  getGraphContext: (accountIds) => invoke('getGraphContext', { accountIds }),
  getSavedSelection: () => invoke('getSavedSelection'),
  saveSelection: (projectKey, versionId) => invoke('saveSelection', { projectKey, versionId }),
  seedSampleData: (projectKey) => invoke('seedSampleData', { projectKey }),
};
