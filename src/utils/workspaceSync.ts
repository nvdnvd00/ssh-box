import type {
  IdentityItem,
  LocalAuthBinding,
  PendingSyncChange,
  ResourcesStoreData,
  SshKeyItem,
  SyncScopeConfig,
  WorkspaceInviteConfig,
  WorkspaceLocalBinding,
} from "../types";

export const DEFAULT_SYNC_SCOPES: SyncScopeConfig = {
  machines: true,
  notes: true,
  topologies: true,
  snippets: true,
  portForwards: true,
  layouts: true,
};

export function normalizeSyncScopes(
  scopes?: Partial<SyncScopeConfig> | null,
): SyncScopeConfig {
  const machines = scopes?.machines ?? true;
  return {
    machines,
    notes: machines && (scopes?.notes ?? true),
    topologies: scopes?.topologies ?? true,
    snippets: scopes?.snippets ?? true,
    portForwards: scopes?.portForwards ?? true,
    layouts: scopes?.layouts ?? true,
  };
}

export function countEnabledScopes(scopes: SyncScopeConfig): number {
  const eff = normalizeSyncScopes(scopes);
  return (
    Number(eff.machines) +
    Number(eff.notes) +
    Number(eff.topologies) +
    Number(eff.snippets) +
    Number(eff.portForwards) +
    Number(eff.layouts)
  );
}

export function filterDependentSelection(
  changes: PendingSyncChange[],
  selectedIds: Set<string>,
  toggledId: string,
  checked: boolean,
): Set<string> {
  const next = new Set(selectedIds);
  if (checked) {
    next.add(toggledId);
    // If checking an added note whose machine is also newly added, check that machine too
    if (toggledId.startsWith("note:")) {
      const entityId = toggledId.slice("note:".length);
      const noteChange = changes.find((c) => c.id === toggledId);
      const machineChange = changes.find(
        (c) => c.id === `machine:${entityId}` && c.action === "added",
      );
      if (noteChange?.action === "added" && machineChange) {
        next.add(machineChange.id);
      }
    }
  } else {
    next.delete(toggledId);
    // If unchecking a newly added machine, also uncheck its paired added note
    if (toggledId.startsWith("machine:")) {
      const entityId = toggledId.slice("machine:".length);
      const machineChange = changes.find((c) => c.id === toggledId);
      const noteChange = changes.find(
        (c) => c.id === `note:${entityId}` && c.action === "added",
      );
      if (machineChange?.action === "added" && noteChange) {
        next.delete(noteChange.id);
      }
    }
  }
  return next;
}

export const PERSONAL_WORKSPACE_ID = "personal";
const SSH_CONFIG_GROUP = "~/.ssh/config";

export type LocalAuthSource =
  | "host"
  | "folder"
  | "workspace"
  | "suggested"
  | "none";

export interface EffectiveLocalAuthResult {
  resolved: LocalAuthBinding;
  sources: Record<keyof LocalAuthBinding, LocalAuthSource>;
}

const AUTH_FIELDS: (keyof LocalAuthBinding)[] = [
  "user",
  "authMethod",
  "identityId",
  "sshKeyId",
  "identityFile",
  "identityAgent",
  "proxyProfileId",
];

export function normalizeWorkspaceFolderPath(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed === SSH_CONFIG_GROUP) {
    return SSH_CONFIG_GROUP;
  }
  return trimmed
    .split("/")
    .map((seg) => seg.trim())
    .filter((seg) => seg.length > 0)
    .join("/");
}

function cleanOpt(value?: string | null): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function folderAncestorsShallowToDeep(folderPath: string): string[] {
  const norm = normalizeWorkspaceFolderPath(folderPath);
  if (!norm) return [];
  if (norm === SSH_CONFIG_GROUP) return [norm];
  const segments = norm.split("/");
  const out: string[] = [];
  let built = "";
  for (const seg of segments) {
    built = built ? `${built}/${seg}` : seg;
    out.push(built);
  }
  return out;
}

export function resolveEffectiveLocalAuth(
  binding: WorkspaceLocalBinding | null | undefined,
  folderPath: string,
  hostId: string,
  globalIdentities: IdentityItem[],
  globalKeys: SshKeyItem[],
  suggestedIdentityName?: string | null,
): EffectiveLocalAuthResult {
  const resolved: LocalAuthBinding = {};
  const sources: Record<keyof LocalAuthBinding, LocalAuthSource> = {
    user: "none",
    authMethod: "none",
    identityId: "none",
    sshKeyId: "none",
    identityFile: "none",
    identityAgent: "none",
    proxyProfileId: "none",
  };

  const apply = (layer: LocalAuthBinding | undefined, source: LocalAuthSource) => {
    if (!layer) return;
    for (const field of AUTH_FIELDS) {
      const val = cleanOpt(layer[field]);
      if (val !== undefined) {
        resolved[field] = val;
        sources[field] = source;
      }
    }
  };

  if (binding) {
    apply(binding.defaultAuth, "workspace");
    for (const ancestor of folderAncestorsShallowToDeep(folderPath)) {
      apply(binding.folders[ancestor], "folder");
    }
    if (hostId) {
      apply(binding.hosts[hostId], "host");
    }
  }

  // Unique case-insensitive auto-match when neither identityId nor sshKeyId is set
  const suggested = cleanOpt(suggestedIdentityName);
  if (suggested && !resolved.identityId && !resolved.sshKeyId) {
    const targetLc = suggested.toLowerCase();
    const matchedIds = globalIdentities.filter(
      (item) => item.name.trim().toLowerCase() === targetLc,
    );
    const matchedKeys = globalKeys.filter(
      (item) => item.name.trim().toLowerCase() === targetLc,
    );
    if (matchedIds.length + matchedKeys.length === 1) {
      if (matchedIds.length === 1) {
        resolved.identityId = matchedIds[0].id;
        sources.identityId = "suggested";
        if (!resolved.authMethod) {
          resolved.authMethod = "identity";
          sources.authMethod = "suggested";
        }
      } else {
        resolved.sshKeyId = matchedKeys[0].id;
        sources.sshKeyId = "suggested";
      }
    }
  }

  return { resolved, sources };
}

export function hasEmbeddedUrlCredentials(url: string): boolean {
  const trimmed = url.trim();
  const schemeIdx = trimmed.indexOf("://");
  if (schemeIdx < 0) {
    return false;
  }
  const scheme = trimmed.slice(0, schemeIdx).toLowerCase();
  const rest = trimmed.slice(schemeIdx + 3);
  const authorityEnd = rest.search(/[/?#]/);
  const authority = authorityEnd >= 0 ? rest.slice(0, authorityEnd) : rest;
  const atIdx = authority.lastIndexOf("@");
  if (atIdx < 0) {
    return false;
  }
  const userinfo = authority.slice(0, atIdx);
  if (scheme === "http" || scheme === "https") {
    return true;
  }
  if (scheme === "ssh") {
    return userinfo.includes(":");
  }
  return false;
}

function isSafeRelativeSubdir(raw: string): boolean {
  if (!raw) return true;
  if (/[\u0000-\u001f\u007f]/.test(raw)) return false;
  if (raw.startsWith("/") || raw.includes("\\") || raw.includes(":")) {
    return false;
  }
  for (const part of raw.split("/")) {
    const seg = part.trim();
    if (seg === "." || seg === "..") {
      return false;
    }
  }
  return true;
}

export function parseInviteConfigJson(
  raw: string,
): { ok: true; invite: WorkspaceInviteConfig } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, error: "Invalid JSON invite config." };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, error: "Invite config must be a JSON object." };
  }
  const obj = parsed as Record<string, unknown>;
  if (obj.type !== "ssh-box/workspace-invite") {
    return { ok: false, error: "Unsupported invite config type." };
  }
  if (obj.version !== 1) {
    return { ok: false, error: "Unsupported invite config version." };
  }
  if (obj.transport !== "git") {
    return { ok: false, error: "Only git invite configs are supported." };
  }
  const name = typeof obj.name === "string" ? obj.name.trim() : "";
  if (!name) {
    return { ok: false, error: "Invite config is missing workspace name." };
  }
  const repoUrl = typeof obj.repoUrl === "string" ? obj.repoUrl.trim() : "";
  if (!repoUrl || repoUrl.startsWith("-") || /\s/.test(repoUrl)) {
    return { ok: false, error: "Invite config has an invalid repository URL." };
  }
  if (hasEmbeddedUrlCredentials(repoUrl)) {
    return {
      ok: false,
      error: "Invite config repository URL must not contain embedded credentials.",
    };
  }
  const branch =
    typeof obj.branch === "string" && obj.branch.trim().length > 0
      ? obj.branch.trim()
      : "main";
  const rawSubdir = typeof obj.subdir === "string" ? obj.subdir.trim() : "";
  if (!isSafeRelativeSubdir(rawSubdir)) {
    return { ok: false, error: "Invite config contains an unsafe subfolder path." };
  }
  const subdir = rawSubdir
    .split("/")
    .map((s) => s.trim())
    .filter((s) => s.length > 0)
    .join("/");

  return {
    ok: true,
    invite: {
      type: "ssh-box/workspace-invite",
      version: 1,
      name,
      transport: "git",
      repoUrl,
      branch,
      subdir,
    },
  };
}

export function filterByWorkspace<T extends { workspaceId?: string }>(
  items: T[],
  workspaceId: string,
): T[] {
  const target = workspaceId.trim() || PERSONAL_WORKSPACE_ID;
  return items.filter((item) => {
    const itemWs = item.workspaceId?.trim() || PERSONAL_WORKSPACE_ID;
    return itemWs === target;
  });
}

export function filterResourcesByWorkspace(
  store: ResourcesStoreData,
  workspaceId: string,
): ResourcesStoreData {
  return {
    groups: filterByWorkspace(store.groups, workspaceId),
    tags: filterByWorkspace(store.tags, workspaceId),
    identities: store.identities,
    sshKeys: store.sshKeys,
    proxyProfiles: store.proxyProfiles,
    portForwardingRules: filterByWorkspace(
      store.portForwardingRules,
      workspaceId,
    ),
    snippetPackages: filterByWorkspace(store.snippetPackages, workspaceId),
    snippets: filterByWorkspace(store.snippets, workspaceId),
    snippetHistory: store.snippetHistory,
    savedWorkspaces: filterByWorkspace(store.savedWorkspaces ?? [], workspaceId),
    topologies: filterByWorkspace(store.topologies ?? [], workspaceId),
  };
}
