// Self-check for Unified Workspace & Sync helpers. Run: node src/workspaceSync.check.ts
import {
  countEnabledScopes,
  DEFAULT_SYNC_SCOPES,
  filterByWorkspace,
  filterDependentSelection,
  filterResourcesByWorkspace,
  hasEmbeddedUrlCredentials,
  normalizeSyncScopes,
  parseInviteConfigJson,
  PERSONAL_WORKSPACE_ID,
  resolveEffectiveLocalAuth,
} from "./utils/workspaceSync.ts";
import type {
  IdentityItem,
  PendingSyncChange,
  ResourcesStoreData,
  SshKeyItem,
  WorkspaceLocalBinding,
} from "./types.ts";

function check(cond: boolean, why: string): void {
  if (!cond) throw new Error(`FAIL: ${why}`);
}

const identities: IdentityItem[] = [
  { id: "id:ops", name: "Prod Ops", remark: "", userName: "ops", createdDate: 0 },
  { id: "id:dup1", name: "Dup Name", remark: "", userName: "a", createdDate: 0 },
  { id: "id:dup2", name: "dup name", remark: "", userName: "b", createdDate: 0 },
];

const keys: SshKeyItem[] = [
  {
    id: "key:bastion",
    name: "Bastion ED25519",
    remark: "",
    keyType: "ed25519",
    publicKey: "ssh-ed25519 AAAA",
    privateKeyPath: "/tmp/bastion",
    fingerprint: "SHA256:abc",
    createdDate: 0,
  },
];

// 1. 3-level Local Binding Cascade
const binding: WorkspaceLocalBinding = {
  defaultAuth: {
    user: "default-user",
    authMethod: "passwordOrKey",
    proxyProfileId: "proxy:default",
  },
  folders: {
    Prod: { user: "prod-user", proxyProfileId: "proxy:prod" },
    "Prod/API": { user: "api-user", sshKeyId: "key:api" },
    "Prod/API/EU": { user: "eu-user" },
  },
  hosts: {
    "custom:h1": { user: "host-user" },
  },
  hostPrefs: {},
  portForwardPrefs: {},
};

const fullCascade = resolveEffectiveLocalAuth(
  binding,
  " Prod / API / EU/ ",
  "custom:h1",
  identities,
  keys,
);
check(fullCascade.resolved.user === "host-user", "Host override must win user");
check(fullCascade.sources.user === "host", "User source should be host");
check(
  fullCascade.resolved.sshKeyId === "key:api",
  "Intermediate folder must provide sshKeyId",
);
check(fullCascade.sources.sshKeyId === "folder", "sshKeyId source should be folder");
check(
  fullCascade.resolved.proxyProfileId === "proxy:prod",
  "Shallow folder must override workspace default proxy",
);
check(
  fullCascade.resolved.authMethod === "passwordOrKey",
  "Workspace default must provide authMethod",
);
check(
  fullCascade.sources.authMethod === "workspace",
  "authMethod source should be workspace",
);

// Suggested identity auto-match
const suggestedId = resolveEffectiveLocalAuth(
  null,
  "Other",
  "custom:h2",
  identities,
  keys,
  "prod ops",
);
check(suggestedId.resolved.identityId === "id:ops", "Unique suggested identity matches");
check(suggestedId.sources.identityId === "suggested", "Source marked suggested");
check(suggestedId.resolved.authMethod === "identity", "Sets authMethod=identity");

const suggestedKey = resolveEffectiveLocalAuth(
  null,
  "Other",
  "custom:h3",
  identities,
  keys,
  "BASTION ed25519",
);
check(suggestedKey.resolved.sshKeyId === "key:bastion", "Unique suggested key matches");

const ambiguous = resolveEffectiveLocalAuth(
  null,
  "Other",
  "custom:h4",
  identities,
  keys,
  "dup name",
);
check(!ambiguous.resolved.identityId && !ambiguous.resolved.sshKeyId, "Ambiguous suggestion must not match");

// 2. Embedded URL credential detection
check(hasEmbeddedUrlCredentials("https://ghp_secret@github.com/org/repo.git"), "Detect token in HTTPS URL");
check(hasEmbeddedUrlCredentials("https://user:pass@gitlab.com/org/repo.git"), "Detect user:pass in HTTPS URL");
check(hasEmbeddedUrlCredentials("http://u:p@example.com/repo.git"), "Detect user:pass in HTTP URL");
check(hasEmbeddedUrlCredentials("ssh://user:pass@example.com/repo.git"), "Detect password in SSH URL");
check(!hasEmbeddedUrlCredentials("https://github.com/org/repo.git"), "Allow clean HTTPS URL");
check(!hasEmbeddedUrlCredentials("git@github.com:org/repo.git"), "Allow SCP-style SSH URL");
check(!hasEmbeddedUrlCredentials("ssh://git@gitlab.com/org/repo.git"), "Allow standard ssh://git@ URL");

// 3. Invite config validation
const validInvite = parseInviteConfigJson(
  JSON.stringify({
    type: "ssh-box/workspace-invite",
    version: 1,
    name: "Team Prod",
    transport: "git",
    repoUrl: "https://github.com/org/infra.git",
    branch: "main",
    subdir: " workspaces / prod/ ",
  }),
);
check(validInvite.ok, "Valid invite config should pass");
if (validInvite.ok) {
  check(validInvite.invite.subdir === "workspaces/prod", "Subdir should be normalized");
}

check(!parseInviteConfigJson("not json").ok, "Invalid JSON rejected");
check(
  !parseInviteConfigJson(
    JSON.stringify({
      type: "ssh-box/workspace-invite",
      version: 1,
      name: "Bad",
      transport: "git",
      repoUrl: "https://token@github.com/org/repo.git",
      branch: "main",
      subdir: "",
    }),
  ).ok,
  "Invite with embedded credential rejected",
);
check(
  !parseInviteConfigJson(
    JSON.stringify({
      type: "ssh-box/workspace-invite",
      version: 1,
      name: "Bad",
      transport: "git",
      repoUrl: "https://github.com/org/repo.git",
      branch: "main",
      subdir: "../escape",
    }),
  ).ok,
  "Invite with path traversal rejected",
);

// 4. Workspace filtering keeps Personal Global collections intact
const items = [
  { id: "1" },
  { id: "2", workspaceId: PERSONAL_WORKSPACE_ID },
  { id: "3", workspaceId: "team-a" },
];
check(filterByWorkspace(items, PERSONAL_WORKSPACE_ID).length === 2, "Missing workspaceId defaults to personal");
check(filterByWorkspace(items, "team-a").map((x) => x.id).join(",") === "3", "Team filter keeps matching items");

const store: ResourcesStoreData = {
  groups: [{ id: "g1", name: "P", remark: "", createdDate: 0 }, { id: "g2", name: "T", remark: "", createdDate: 0, workspaceId: "team-a" }],
  tags: [{ id: "t1", name: "a", color: "#fff", createdDate: 0 }],
  identities,
  sshKeys: keys,
  proxyProfiles: [{ id: "px1", name: "S", remark: "", proxyType: "socks5", host: "127.0.0.1", port: 1080, authenticationMethod: "none", username: "", createdDate: 0 }],
  portForwardingRules: [],
  snippetPackages: [],
  snippets: [{ id: "s1", name: "df", remark: "", code: "df -h", createdDate: 0 }],
  snippetHistory: [{ id: "h1", snippetId: "s1", snippetName: "df", machineId: "m1", machineName: "m", executionDate: 1, status: "finished", result: "ok" }],
  savedWorkspaces: [{ id: "l1", name: "Layout", remark: "", tabs: [], activeTabIndex: 0, createdDate: 0 }],
  topologies: [{ id: "tp1", name: "Topo", description: "", nodes: [], groups: [], edges: [], showAutoRoutes: true, createdDate: 0, updatedDate: 0 }],
};
const teamStore = filterResourcesByWorkspace(store, "team-a");
check(teamStore.groups.length === 1 && teamStore.groups[0].id === "g2", "Groups filtered");
check(teamStore.tags.length === 0, "Tags filtered");
check(teamStore.snippets.length === 0, "Snippets filtered");
check(teamStore.savedWorkspaces.length === 0, "Terminal layouts filtered");
check((teamStore.topologies ?? []).length === 0, "Topologies filtered");
check(teamStore.identities.length === 3, "Identities stay global");
check(teamStore.sshKeys.length === 1, "SSH keys stay global");
check(teamStore.proxyProfiles.length === 1, "Proxy profiles stay global");
check(teamStore.snippetHistory.length === 1, "Snippet history stays global");

// 5. Sync scopes normalization & dependent selection
const normDefault = normalizeSyncScopes(undefined);
check(countEnabledScopes(normDefault) === 6, "All 6 scopes enabled by default");
const normNoMachines = normalizeSyncScopes({ ...DEFAULT_SYNC_SCOPES, machines: false, notes: true });
check(!normNoMachines.notes, "Disabling machines forces notes off");
check(countEnabledScopes(normNoMachines) === 4, "4 scopes remain enabled");

const sampleChanges: PendingSyncChange[] = [
  { id: "machine:m1", scope: "machines", entityKind: "machine", entityId: "m1", entityName: "web-1", action: "added", detail: "10.0.0.1:22" },
  { id: "note:m1", scope: "notes", entityKind: "note", entityId: "m1", entityName: "web-1", action: "added", detail: "12 chars" },
  { id: "topology:t1", scope: "topologies", entityKind: "topology", entityId: "t1", entityName: "Main", action: "modified", detail: "2 nodes, 1 edges" },
];
const uncheckedMachine = filterDependentSelection(
  sampleChanges,
  new Set(["machine:m1", "note:m1", "topology:t1"]),
  "machine:m1",
  false,
);
check(!uncheckedMachine.has("machine:m1") && !uncheckedMachine.has("note:m1") && uncheckedMachine.has("topology:t1"), "Unchecking added machine also unchecks its added note");
const recheckedNote = filterDependentSelection(
  sampleChanges,
  new Set(["topology:t1"]),
  "note:m1",
  true,
);
check(recheckedNote.has("note:m1") && recheckedNote.has("machine:m1"), "Checking added note also checks its added machine");

console.log("workspaceSync.check.ts: all checks passed");
