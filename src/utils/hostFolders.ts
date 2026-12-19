import type { HostEntry, MachineGroup } from "../types";

export const SSH_CONFIG_GROUP = "~/.ssh/config";

export interface FolderTreeNode {
  name: string;
  fullPath: string;
  depth: number;
  directCount: number;
  totalCount: number;
  groupId?: string;
  isSpecial?: boolean;
  children: FolderTreeNode[];
}

export function normalizeFolderPath(raw: string): string {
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

export function splitFolderSegments(path: string): string[] {
  const norm = normalizeFolderPath(path);
  if (!norm) return [];
  if (norm === SSH_CONFIG_GROUP) return [SSH_CONFIG_GROUP];
  return norm.split("/");
}

export function getParentFolderPath(path: string): string | null {
  const norm = normalizeFolderPath(path);
  if (!norm || norm === SSH_CONFIG_GROUP) return null;
  const idx = norm.lastIndexOf("/");
  return idx >= 0 ? norm.slice(0, idx) : null;
}

export function folderMatchesFilter(hostGroup: string, filterPath: string): boolean {
  if (!filterPath || filterPath === "ALL") return true;
  const g = normalizeFolderPath(hostGroup);
  const f = normalizeFolderPath(filterPath);
  if (!f) return true;
  if (g === f) return true;
  if (f === SSH_CONFIG_GROUP || g === SSH_CONFIG_GROUP) return false;
  return g.startsWith(`${f}/`);
}

export function renameFolderPath(
  currentPath: string,
  oldPrefix: string,
  newPrefix: string,
): string {
  const curr = normalizeFolderPath(currentPath);
  const oldP = normalizeFolderPath(oldPrefix);
  const newP = normalizeFolderPath(newPrefix);
  if (!oldP || !newP) return curr;
  if (curr === oldP) return newP;
  if (oldP === SSH_CONFIG_GROUP || curr === SSH_CONFIG_GROUP) return curr;
  if (curr.startsWith(`${oldP}/`)) {
    return `${newP}${curr.slice(oldP.length)}`;
  }
  return curr;
}

interface MutableNode extends Omit<FolderTreeNode, "children"> {
  childrenMap: Map<string, MutableNode>;
}

export function buildFolderTree(
  groups: MachineGroup[],
  hosts: HostEntry[],
): FolderTreeNode[] {
  const roots = new Map<string, MutableNode>();

  const ensurePath = (
    rawPath: string,
    groupId?: string,
  ): MutableNode | null => {
    const norm = normalizeFolderPath(rawPath);
    if (!norm) return null;
    const segments = splitFolderSegments(norm);
    let currentMap = roots;
    let built = "";
    let last: MutableNode | null = null;
    segments.forEach((seg, depth) => {
      built = built ? `${built}/${seg}` : seg;
      let node = currentMap.get(seg);
      if (!node) {
        node = {
          name: seg,
          fullPath: built,
          depth,
          directCount: 0,
          totalCount: 0,
          isSpecial: built === SSH_CONFIG_GROUP,
          childrenMap: new Map(),
        };
        currentMap.set(seg, node);
      }
      if (depth === segments.length - 1 && groupId) {
        node.groupId = groupId;
      }
      last = node;
      currentMap = node.childrenMap;
    });
    return last;
  };

  for (const g of groups) {
    ensurePath(g.name, g.id);
  }
  for (const h of hosts) {
    const node = ensurePath(h.group);
    if (node) {
      node.directCount += 1;
    }
  }

  const finalize = (map: Map<string, MutableNode>): FolderTreeNode[] => {
    const list: FolderTreeNode[] = [];
    for (const item of map.values()) {
      const children = finalize(item.childrenMap);
      const childrenSum = children.reduce((sum, c) => sum + c.totalCount, 0);
      list.push({
        name: item.name,
        fullPath: item.fullPath,
        depth: item.depth,
        directCount: item.directCount,
        totalCount: item.directCount + childrenSum,
        groupId: item.groupId,
        isSpecial: item.isSpecial,
        children,
      });
    }
    list.sort((a, b) => {
      if (a.isSpecial && !b.isSpecial) return 1;
      if (!a.isSpecial && b.isSpecial) return -1;
      return a.name.localeCompare(b.name);
    });
    return list;
  };

  return finalize(roots);
}

export function flattenFolderOptions(
  tree: FolderTreeNode[],
): { value: string; label: string; depth: number; isSpecial?: boolean }[] {
  const out: { value: string; label: string; depth: number; isSpecial?: boolean }[] = [];
  const walk = (nodes: FolderTreeNode[]) => {
    for (const node of nodes) {
      const indent = node.depth > 0 ? `${"  ".repeat(node.depth)}└ ` : "";
      out.push({
        value: node.fullPath,
        label: `${indent}${node.name}`,
        depth: node.depth,
        isSpecial: node.isSpecial,
      });
      if (node.children.length > 0) {
        walk(node.children);
      }
    }
  };
  walk(tree);
  return out;
}
