export type HostSource = "sshconfig" | "custom";

export type MachineAuthMethod =
  | "passwordOrKey"
  | "identity"
  | "keyboardInteractive";

export interface HostEntry {
  id: string;
  alias: string;
  hostname: string;
  user: string;
  port: number;
  identityFile?: string | null;
  identityAgent?: string | null;
  group: string;
  source: HostSource;
  remark?: string;
  tags?: string[];
  authMethod?: MachineAuthMethod;
  identityId?: string | null;
  sshKeyId?: string | null;
  proxyProfileId?: string | null;
  jumpHostId?: string | null;
  showStatus?: boolean;
  defaultSftpPath?: string;
  selectedNetworkInterface?: string | null;
  selectedVolumeDevice?: string | null;
  agentForwarding?: boolean;
  startupCommand?: string;
  envVars?: string;
  note?: string;
  noteUpdatedAt?: number;
  createdDate?: number;
  workspaceId?: string;
  suggestedIdentityName?: string | null;
}

export interface MachineGroup {
  id: string;
  name: string;
  remark: string;
  createdDate: number;
  workspaceId?: string;
}

export interface MachineTag {
  id: string;
  name: string;
  color: string;
  createdDate: number;
  workspaceId?: string;
}

export interface IdentityItem {
  id: string;
  name: string;
  remark: string;
  userName: string;
  sshKeyId?: string | null;
  hasPassword?: boolean;
  createdDate: number;
}

export interface SshKeyItem {
  id: string;
  name: string;
  remark: string;
  keyType: string;
  publicKey: string;
  privateKeyPath: string;
  fingerprint: string;
  hasPassphrase?: boolean;
  createdDate: number;
}

export interface ConnectionProxyProfile {
  id: string;
  name: string;
  remark: string;
  proxyType: "socks5" | "httpConnect";
  host: string;
  port: number;
  authenticationMethod: "none" | "usernamePassword";
  username: string;
  hasPassword?: boolean;
  createdDate: number;
}

export interface PortForwardingRule {
  id: string;
  name: string;
  remark: string;
  mode: "local" | "remote" | "dynamic";
  machineId: string;
  localHost: string;
  localPort: number;
  remoteHost: string;
  remotePort: number;
  targetHost: string;
  targetPort: number;
  connectionProxyProfileId?: string | null;
  autoStart: boolean;
  autoReconnect?: boolean;
  createdDate: number;
  lastStartedDate?: number | null;
  status: "idle" | "running" | "reconnecting" | "stopped" | "failed";
  healthStatus?: "unknown" | "healthy" | "degraded" | "reconnecting" | "down";
  latencyMs?: number | null;
  reconnectAttempts?: number;
  lastCheckedAt?: number | null;
  errorMessage?: string | null;
  workspaceId?: string;
}

export interface SavedQuickHost {
  alias: string;
  hostname: string;
  user: string;
  port: number;
}

export type SavedPaneNode =
  | {
      type: "leaf";
      kind: "ssh" | "local";
      hostId?: string | null;
      quickHost?: SavedQuickHost | null;
      title: string;
      startupCommand?: string | null;
    }
  | {
      type: "split";
      direction: "horizontal" | "vertical";
      ratio: number;
      first: SavedPaneNode;
      second: SavedPaneNode;
    };

export interface SavedWorkspaceTab {
  title: string;
  root: SavedPaneNode;
}

export interface SavedWorkspace {
  id: string;
  name: string;
  remark: string;
  tabs: SavedWorkspaceTab[];
  activeTabIndex: number;
  createdDate: number;
  workspaceId?: string;
}

export interface DockerLogEvent {
  chunk: string;
  closed: boolean;
  error?: string | null;
}

export interface BulkHostPatch {
  group?: string;
  addTags?: string[];
  removeTags?: string[];
  user?: string;
  port?: number;
  authMethod?: MachineAuthMethod;
  identityId?: string | null;
  sshKeyId?: string | null;
  proxyProfileId?: string | null;
  showStatus?: boolean;
  agentForwarding?: boolean;
}

export interface SnippetPackage {
  id: string;
  name: string;
  remark: string;
  createdDate: number;
  workspaceId?: string;
}

export interface SnippetItem {
  id: string;
  name: string;
  remark: string;
  code: string;
  packageId?: string | null;
  createdDate: number;
  workspaceId?: string;
}

export interface SnippetExecutionRecord {
  id: string;
  snippetId: string;
  snippetName: string;
  machineId: string;
  machineName: string;
  executionDate: number;
  status: "finished" | "failed";
  result: string;
}

export interface ResourcesStoreData {
  groups: MachineGroup[];
  tags: MachineTag[];
  identities: IdentityItem[];
  sshKeys: SshKeyItem[];
  proxyProfiles: ConnectionProxyProfile[];
  portForwardingRules: PortForwardingRule[];
  snippetPackages: SnippetPackage[];
  snippets: SnippetItem[];
  snippetHistory: SnippetExecutionRecord[];
  savedWorkspaces: SavedWorkspace[];
  topologies?: TopologyDiagram[];
}

export type TopologyNodeKind = "machine" | "service" | "process" | "external";

export type TopologyNodeRole =
  | "proxy"
  | "fe"
  | "be"
  | "worker"
  | "db"
  | "cache"
  | "mq"
  | "storage"
  | "monitor"
  | "vpn"
  | "infra"
  | "external";

export type TopologyNodeEnv = "prod" | "staging" | "test" | "external";

export type TopologyGroupKind = "vps" | "cross-vps" | "external" | "logical";
export type TopologyGroupBorderStyle = "solid" | "dashed";
export type TopologyMetadataValue = string | string[];

export type TopologyServiceIcon =
  | "internet"
  | "loadBalancer"
  | "database"
  | "cache"
  | "gateway"
  | "firewall"
  | "storage"
  | "service";

export interface TopologyNode {
  id: string;
  kind: TopologyNodeKind;
  hostId?: string | null;
  label: string;
  subtitle: string;
  serviceIcon?: TopologyServiceIcon | null;
  x: number;
  y: number;
  groupId?: string | null;
  color?: string | null;
  runtime?: "pm2" | "docker" | "systemd" | "process" | "external" | string;
  role?: TopologyNodeRole;
  env?: TopologyNodeEnv;
  ports?: number[];
  domains?: string[];
  note?: string;
  metadata?: Record<string, TopologyMetadataValue>;
}

export interface TopologyGroup {
  id: string;
  title: string;
  color: string;
  x: number;
  y: number;
  width: number;
  height: number;
  subtitle?: string;
  hostId?: string | null;
  kind?: TopologyGroupKind;
  borderStyle?: TopologyGroupBorderStyle;
  note?: string;
}

export type TopologyEdgeDirection = "forward" | "both" | "none";
export type TopologyEdgeStyle = "solid" | "dashed";
export type TopologyAnchorSide = "top" | "right" | "bottom" | "left";
export type TopologyEdgeRouting = "curved" | "straight" | "orthogonal";

export interface TopologyEdgeAnchor {
  side: TopologyAnchorSide;
  offset: number;
}

export interface TopologyPointOffset {
  dx: number;
  dy: number;
}

export interface TopologyEdge {
  id: string;
  sourceNodeId: string;
  targetNodeId: string;
  label: string;
  direction: TopologyEdgeDirection;
  style: TopologyEdgeStyle;
  color: string;
  sourceAnchor?: TopologyEdgeAnchor | null;
  targetAnchor?: TopologyEdgeAnchor | null;
  controlOffset?: TopologyPointOffset | null;
  routing?: TopologyEdgeRouting;
  protocol?: string;
  port?: number;
  note?: string;
  evidence?: string[];
}

export interface TopologyDiagram {
  id: string;
  name: string;
  description: string;
  nodes: TopologyNode[];
  groups: TopologyGroup[];
  edges: TopologyEdge[];
  showAutoRoutes: boolean;
  createdDate: number;
  updatedDate: number;
  workspaceId?: string;
  category?: string;
  note?: string;
  tags?: string[];
}

export interface TopologyExportHostRef {
  id: string;
  alias: string;
  hostname: string;
  user: string;
  port: number;
  group: string;
}

export interface TopologyExportBundle {
  type: "ssh-box/topology";
  version: 1;
  exportedAt: number;
  diagram: TopologyDiagram;
  hostRefs: TopologyExportHostRef[];
}

export type TabResources =
  | "machines"
  | "topology"
  | "identities"
  | "keys"
  | "knownHosts"
  | "connectionProxyProfiles"
  | "portForwarding"
  | "snippets"
  | "sftp"
  | "sessionLogs";

export interface SessionLogMeta {
  fileName: string;
  hostLabel: string;
  sizeBytes: number;
  modifiedAt: number;
  path: string;
}

export interface SessionLogPage {
  fileName: string;
  content: string;
  offset: number;
  nextOffset: number;
  totalBytes: number;
  hasMore: boolean;
}

export interface PaneDisconnectedEvent {
  paneId: string;
  reason: string;
  exitStatus?: number | null;
}

export type MachineDetailTab = "monitor" | "docker" | "security" | "packages";
export type SecuritySectionTab = "ssh" | "firewall" | "access";

export type HostOs = "linux" | "macos" | "windows";
export interface InstallMethod { os: HostOs; manager: string; package: string; service: string | null }
export type ToolStatus = { kind: "notInstalled" } | { kind: "installed"; via: Owner[] } | { kind: "external" };
export interface Owner { manager: string; package: string }
export interface ServiceState { enabled: boolean; active: boolean }
export interface ManagerState { id: string; present: boolean }
export interface ToolView {
  id: string;
  name: string;
  category: string;
  recommended: boolean;
  descriptionVi: string;
  descriptionEn: string;
  status: ToolStatus;
  service: string | null;
  serviceState: ServiceState | null;
  install: InstallMethod | null;
  blockedBy: string | null;
}
export interface InstallerScan { os: HostOs; managers: ManagerState[]; tools: ToolView[] }
export type InstallAction =
  | { kind: "install"; manager: string; package: string }
  | { kind: "uninstall"; manager: string; package: string }
  | { kind: "enableService"; service: string }
  | { kind: "installManager"; manager: string }
  | { kind: "refresh" };
export interface SearchHit { manager: string; package: string; description: string }

export type AuthUsed = { kind: "password" } | { kind: "key"; publicKeyBody: string };
export type PrivilegeLevel = "root" | "sudoNoPassword" | "sudoPassword" | "admin" | "none";
export type FirewallEngine = "ufw" | "firewalld" | "iptables" | "windows" | "none";
export type OsFamily = "linux" | "macos" | "windows";
export type SupportLevel = "full" | "readOnly" | "hidden";
export interface TabSupport { level: SupportLevel; reason: string | null }
export interface VpsSupport {
  ssh: TabSupport;
  sshRows: { port: boolean; permitRootLogin: boolean; allowDenyUsers: boolean };
  firewall: TabSupport;
  access: TabSupport;
  passwordCoupled: boolean;
}

export interface ConnectionContext {
  loginUser: string;
  auth: AuthUsed;
  clientIp: string;
  serverIp: string;
  serverPort: number;
}

export interface VpsProbe {
  privilege: PrivilegeLevel;
  context: ConnectionContext;
  osId: string;
  osVersion: string;
  opensshVersion: string;
  hasSystemd: boolean;
  sshSocketActive: boolean;
  selinuxEnforcing: boolean;
  firewallEngine: FirewallEngine;
  osFamily: OsFamily;
  support: VpsSupport;
}

export interface SshdSettings {
  port: number;
  permitRootLogin: string;
  passwordAuthentication: boolean;
  kbdInteractiveAuthentication: boolean;
  pubkeyAuthentication: boolean;
  allowUsers: string[];
  denyUsers: string[];
  maxAuthTries: number;
  maxSessions: number;
  loginGraceTime: number;
  clientAliveInterval: number;
  clientAliveCountMax: number;
}

export type WriteTarget = "dropIn" | "mainFile";

export interface SshdView {
  settings: SshdSettings;
  writeTarget: WriteTarget;
  rollbackPending: boolean;
}

export interface SshdApplyStarted {
  rollbackAt: number;
  serverNow: number;
  newPort: number | null;
}

export interface ListeningSocketItem {
  protocol: string;
  bindAddr: string;
  port: number;
  isPublic: boolean;
  processName: string;
  pid?: number | null;
  exposure: string;
}

export interface FirewallRuleItem {
  index: number;
  toPort: string;
  protocol: string;
  action: string;
  fromSource: string;
  v6: boolean;
  comment: string;
  rawSpec: string;
  effective?: boolean;
}

export interface FirewallSnapshot {
  engine: string;
  enabled: boolean;
  defaultIncoming: string;
  defaultOutgoing: string;
  ipv6Filtered: boolean;
  rules: FirewallRuleItem[];
  listeningSockets: ListeningSocketItem[];
}

export interface RemoteAuthorizedKey {
  index: number;
  keyType: string;
  publicKeyBody: string;
  comment: string;
  shortPreview: string;
  rawLine: string;
}

export interface LinuxAccountItem {
  username: string;
  uid: number;
  gid: number;
  homeDir: string;
  shell: string;
  locked: boolean;
  groups: string[];
  hasSudo: boolean;
  nopasswdSudo: boolean;
  authorizedKeys: RemoteAuthorizedKey[];
  keysFile?: string;
  keysFileUnknown?: boolean;
}

export interface AccessKeysSnapshot {
  accounts: LinuxAccountItem[];
}

export interface KnownHostEntry {
  id: string;
  hostPattern: string;
  keyType: string;
  fingerprint: string;
  publicKeyBase64: string;
  lineIndex: number;
}

export type SftpTransferMode = "fast_sync" | "chunk_stream" | "local_copy";

export interface SftpTransferProgress {
  transferId: string;
  fileName: string;
  direction: "upload" | "download" | "remote_to_remote" | "local";
  mode: SftpTransferMode;
  modeDetail: string;
  bytesTransferred: number;
  totalBytes: number;
  speedBytesPerSec: number;
  percent: number;
  status: "running" | "completed" | "failed" | "cancelled";
  errorMessage?: string | null;
}

export interface SftpTransferResult {
  transferId: string;
  fileName: string;
  mode: SftpTransferMode;
  modeDetail: string;
  bytesTransferred: number;
  durationMs: number;
  speedBytesPerSec: number;
}

export interface SftpEntry {
  name: string;
  path: string;
  kind: "dir" | "file" | "symlink";
  size: number;
  modified: number;
  permissions: string;
  modeOctal: string;
}

export interface SftpListResponse {
  cwd: string;
  entries: SftpEntry[];
}

export type ResourceDisplayStyle = "grid" | "list";
export type DashboardDisplayStyle = "grid" | "compact" | "list";
export type ResourceSortStyle = "name" | "date";
export type DockerPanelTab =
  | "containers"
  | "compose"
  | "images"
  | "volumes"
  | "networks";

export type PaneStatus = "connecting" | "connected" | "disconnected" | "error";

export interface LeafPaneNode {
  type: "leaf";
  paneId: string;
  kind: "ssh" | "local";
  host?: HostEntry;
  passwordOverride?: string;
  title: string;
  status: PaneStatus;
  errorMessage?: string;
  fingerprint?: string;
  reconnectNonce: number;
  // Typed into the shell after every (re)connect, e.g. a docker exec
  startupCommand?: string;
}

export interface SplitPaneNode {
  type: "split";
  id: string;
  direction: "horizontal" | "vertical";
  ratio: number;
  first: PaneNode;
  second: PaneNode;
}

export type PaneNode = LeafPaneNode | SplitPaneNode;

export interface WorkspaceTab {
  id: string;
  title: string;
  root: PaneNode;
  activePaneId: string;
}

export interface CpuCoreMetric {
  id: string;
  usage: number;
  user: number;
  system: number;
  idle: number;
}

export interface StorageVolumeMetric {
  device: string;
  mount: string;
  totalGb: number;
  usedGb: number;
  availableGb: number;
  usedPercent: number;
  readBytesPerSec: number;
  writeBytesPerSec: number;
  iopsRead: number;
  iopsWrite: number;
}

export interface NetInterfaceMetric {
  name: string;
  ip: string;
  rxKbps: number;
  txKbps: number;
  rxPacketsPerSec: number;
  txPacketsPerSec: number;
  rxTotalBytes: number;
  txTotalBytes: number;
}

export interface ProcessItem {
  pid: number;
  cpuPct: number;
  memPct: number;
  rssKb: number;
  threads: number;
  user: string;
  command: string;
  args: string;
}

export interface GpuMetric {
  index: number;
  uuid: string;
  name: string;
  driverVersion: string;
  utilizationGpu: number;
  utilizationMem: number;
  memoryTotalMb: number;
  memoryUsedMb: number;
  memoryFreeMb: number;
  fanSpeedPct: number;
  temperatureGpu: number;
  powerDrawW: number;
  powerLimitW: number;
}

export interface DockerSummaryMetric {
  installed: boolean;
  version: string;
  totalContainers: number;
  runningContainers: number;
  pausedContainers: number;
  stoppedContainers: number;
  imagesCount: number;
}

export interface ServerMetrics {
  hostId: string;
  loadOne: number;
  loadFive: number;
  loadFifteen: number;
  cpuPercent: number;
  cpuUserPercent: number;
  cpuSystemPercent: number;
  cpuIowaitPercent: number;
  cpuModel: string;
  cpuCores: number;
  cores: CpuCoreMetric[];
  osName: string;
  hostname: string;
  uptimeSeconds: number;
  temperatureCelsius?: number | null;
  memUsedMb: number;
  memTotalMb: number;
  memFreeMb: number;
  memCachedMb: number;
  memBuffersMb: number;
  memAvailableMb: number;
  swapUsedMb: number;
  swapTotalMb: number;
  diskUsedGb: number;
  diskTotalGb: number;
  diskPercent: number;
  volumes: StorageVolumeMetric[];
  netRxKbps: number;
  netTxKbps: number;
  interfaces: NetInterfaceMetric[];
  topProcesses: ProcessItem[];
  gpus: GpuMetric[];
  docker?: DockerSummaryMetric | null;
}

export type TelemetryStatusState =
  | "connecting"
  | "live"
  | "offline"
  | "auth_error"
  | "missing_auth"
  | "unsupported";

export interface TelemetryStatusEvent {
  hostId: string;
  state: TelemetryStatusState;
  message?: string;
  retryInSecs?: number;
}

export interface DockerContainerItem {
  id: string;
  name: string;
  image: string;
  state: string;
  status: string;
  ports: string;
  createdAt: string;
  command: string;
  composeProject?: string;
  composeService?: string;
  cpuPerc: string;
  memUsage: string;
  memPerc: string;
  netIo: string;
  blockIo: string;
  pids: string;
}

export interface DockerPortBinding {
  containerPort: string;
  hostIp: string;
  hostPort: string;
}

export interface DockerEnvVar {
  key: string;
  value: string;
}

export interface DockerMountItem {
  mountType: string;
  source: string;
  destination: string;
  mode: string;
  rw: boolean;
  name: string;
}

export interface DockerNetworkAttachment {
  name: string;
  ipAddress: string;
  gateway: string;
  macAddress: string;
  aliases: string[];
}

export interface DockerContainerDetail {
  id: string;
  name: string;
  image: string;
  created: string;
  stateStatus: string;
  healthStatus?: string | null;
  restartPolicy: string;
  entrypoint: string[];
  cmd: string[];
  workingDir: string;
  ports: DockerPortBinding[];
  env: DockerEnvVar[];
  mounts: DockerMountItem[];
  networks: DockerNetworkAttachment[];
}

export interface DockerComposeItem {
  name: string;
  status: string;
  configFiles: string;
}

export interface DockerImageItem {
  id: string;
  repository: string;
  tag: string;
  size: string;
  createdSince: string;
}

export interface DockerVolumeItem {
  name: string;
  driver: string;
  mountpoint: string;
  scope: string;
}

export interface DockerNetworkItem {
  id: string;
  name: string;
  driver: string;
  scope: string;
}

export interface DockerFullSnapshot {
  installed: boolean;
  daemonRunning?: boolean;
  daemonError?: string | null;
  serverVersion: string;
  os: string;
  arch: string;
  totalContainers: number;
  runningContainers: number;
  pausedContainers: number;
  stoppedContainers: number;
  totalImages: number;
  containers: DockerContainerItem[];
  composeProjects: DockerComposeItem[];
  images: DockerImageItem[];
  volumes: DockerVolumeItem[];
  networks: DockerNetworkItem[];
}

export type AgentRuntimeKind = "claude" | "codex" | "opencode";

export type AgentExecutionPolicy = "suggestOnly" | "askAll" | "autoReadOnly";

export type CommandRisk = "safeRead" | "mutate" | "highRisk";

export type ApprovalDecision = "run" | "insertInstead" | "deny";

export type AgentExecutionEnv =
  | { kind: "native" }
  | { kind: "wsl"; distro: string };

export interface AgentRuntimeOverrides {
  claudePath: string;
  codexPath: string;
  opencodePath: string;
}

export interface DetectedAgentRuntime {
  kind: AgentRuntimeKind;
  id: string;
  label: string;
  available: boolean;
  executablePath?: string | null;
  version?: string | null;
  executionEnv: AgentExecutionEnv;
  note?: string | null;
}

export interface StartAgentSessionResponse {
  sessionId: string;
  paneId: string;
  runtimeId: string;
  runtimeLabel: string;
  mcpPort: number;
}

export interface AgentOpenPaneSummary {
  paneId: string;
  kind: "ssh" | "local";
  hostId?: string | null;
  hostLabel: string;
  hostTags: string[];
  status: string;
}

export type AgentWorkspaceScope = "host" | "topology";

export interface AgentTopologyDiagramSummary {
  id: string;
  name: string;
  nodeCount: number;
  groupCount: number;
  edgeCount: number;
}

export interface AgentTopologyContext {
  activeDiagram?: TopologyDiagram | null;
  existingDiagrams: AgentTopologyDiagramSummary[];
  selectedNodeIds: string[];
  selectedGroupId?: string | null;
  selectedEdgeId?: string | null;
}

export type TopologyAiLayoutMode = "layered" | "grid";

export type TopologyAiOp =
  | {
      op: "update_diagram_meta";
      name?: string;
      description?: string;
      showAutoRoutes?: boolean;
    }
  | {
      op: "add_group";
      tempId?: string;
      title: string;
      color?: string;
      tier?: number;
    }
  | {
      op: "update_group";
      groupId: string;
      title?: string;
      color?: string;
    }
  | {
      op: "delete_group";
      groupId: string;
    }
  | {
      op: "add_machine_node";
      tempId?: string;
      hostId: string;
      groupId?: string | null;
      color?: string;
      tier?: number;
    }
  | {
      op: "add_service_node";
      tempId?: string;
      serviceIcon: TopologyServiceIcon;
      label: string;
      subtitle?: string;
      groupId?: string | null;
      color?: string;
      tier?: number;
    }
  | {
      op: "update_node";
      nodeId: string;
      label?: string;
      subtitle?: string;
      serviceIcon?: TopologyServiceIcon;
      color?: string | null;
      groupId?: string | null;
    }
  | {
      op: "delete_node";
      nodeId: string;
    }
  | {
      op: "add_edge";
      sourceNodeId: string;
      targetNodeId: string;
      label?: string;
      direction?: TopologyEdgeDirection;
      style?: TopologyEdgeStyle;
      color?: string;
      routing?: TopologyEdgeRouting;
    }
  | {
      op: "update_edge";
      edgeId: string;
      label?: string;
      direction?: TopologyEdgeDirection;
      style?: TopologyEdgeStyle;
      color?: string;
      routing?: TopologyEdgeRouting;
      swap?: boolean;
    }
  | {
      op: "delete_edge";
      edgeId: string;
    }
  | {
      op: "auto_arrange";
      layout?: TopologyAiLayoutMode;
    };

export interface TopologyAiProposal {
  proposalId: string;
  summary: string;
  mode: "update_active" | "create_diagram";
  diagramName?: string | null;
  baseDiagramId?: string | null;
  operations: TopologyAiOp[];
  createdAt: number;
}

export interface TopologyAiDiffStats {
  groupsAdded: number;
  groupsUpdated: number;
  groupsRemoved: number;
  nodesAdded: number;
  nodesUpdated: number;
  nodesRemoved: number;
  edgesAdded: number;
  edgesUpdated: number;
  edgesRemoved: number;
}

export interface TopologyAiPreview {
  proposalId: string;
  mode: "update_active" | "create_diagram";
  summary: string;
  baseDiagramId?: string | null;
  previewDiagram: TopologyDiagram;
  addedGroupIds: Set<string>;
  updatedGroupIds: Set<string>;
  removedGroups: TopologyGroup[];
  addedNodeIds: Set<string>;
  updatedNodeIds: Set<string>;
  removedNodes: TopologyNode[];
  addedEdgeIds: Set<string>;
  updatedEdgeIds: Set<string>;
  removedEdges: TopologyEdge[];
  warnings: string[];
  stats: TopologyAiDiffStats;
}

export interface AgentActiveContext {
  activePaneId?: string | null;
  paneKind?: "ssh" | "local" | null;
  hostId?: string | null;
  hostLabel?: string | null;
  hostTags: string[];
  osInfo?: string | null;
  activeContainerId?: string | null;
  activeContainerName?: string | null;
  contextSharingEnabled: boolean;
  workspaceScope?: AgentWorkspaceScope;
  topologyShareNotes?: boolean;
  topologyContext?: AgentTopologyContext | null;
  openPanes: AgentOpenPaneSummary[];
  latestMetrics?: ServerMetrics | null;
}

export interface AgentApprovalRequest {
  requestId: string;
  hostId: string;
  hostLabel: string;
  paneId?: string | null;
  isProd: boolean;
  command: string;
  reason: string;
  risk: CommandRisk;
  riskReasons: string[];
  createdAt: number;
}

export interface TopologyDiscoveryHost {
  hostId: string;
  alias: string;
  hostname: string;
  port: number;
  tags: string[];
  isProd: boolean;
}

export interface TopologyDiscoveryRequest {
  requestId: string;
  hosts: TopologyDiscoveryHost[];
  reason: string;
  probes: string[];
  createdAt: number;
}

export type TopologyDiscoveryDecision =
  | { kind: "scan"; hostIds: string[] }
  | { kind: "deny" };

export type FileEditDecision = "apply" | "deny";
export type DiffLineKind = "context" | "add" | "remove" | "skip";

export interface DiffLine {
  kind: DiffLineKind;
  oldLine?: number | null;
  newLine?: number | null;
  text: string;
}

export interface AgentFileEditRequest {
  requestId: string;
  hostId: string;
  hostLabel: string;
  isProd: boolean;
  path: string;
  reason: string;
  isNewFile: boolean;
  addedLines: number;
  removedLines: number;
  truncated: boolean;
  diffLines: DiffLine[];
  createdAt: number;
}

export interface AgentFileBackupRecord {
  backupId: string;
  hostId: string;
  hostLabel: string;
  originalPath: string;
  backupPath: string;
  createdAt: number;
}

export interface AgentCommandStagedEvent {
  paneId: string;
  command: string;
  explanation: string;
}

export interface AgentAuditEntry {
  id: string;
  timestamp: number;
  hostId: string;
  hostLabel: string;
  tool: string;
  command: string;
  risk: CommandRisk;
  decision: string;
  outcome: string;
}

export type AiDrawerMode = "sidebar" | "tui";

export type AiSidebarBackend = "llm" | "acp";

export type LlmProviderKind =
  | "ollama"
  | "openaiCompatible"
  | "anthropic"
  | "minimax";

export type AcpRuntimeKind =
  | "opencode"
  | "gemini"
  | "claudeAcp"
  | "codexAcp";

export interface DetectedAcpRuntime {
  kind: AcpRuntimeKind;
  id: string;
  label: string;
  available: boolean;
  executablePath?: string | null;
  args: string[];
  note?: string | null;
}

export type AiSidebarEvent =
  | { kind: "textDelta"; text: string }
  | { kind: "thoughtDelta"; text: string }
  | {
      kind: "toolCall";
      id: string;
      name: string;
      title: string;
      status: string;
      summary?: string | null;
    }
  | { kind: "done"; stopReason: string }
  | { kind: "error"; message: string };

export interface AiToolCallTrace {
  id: string;
  name: string;
  title: string;
  status: string;
  summary?: string | null;
}

export interface AiChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  thought?: string;
  toolCalls?: AiToolCallTrace[];
  error?: boolean;
}

export function createPaneId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `pane-${crypto.randomUUID()}`;
  }
  return `pane-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function createLocalLeaf(title = "Local"): LeafPaneNode {
  return {
    type: "leaf",
    paneId: createPaneId(),
    kind: "local",
    title,
    status: "connecting",
    reconnectNonce: 0,
  };
}

export function createSshLeaf(
  host: HostEntry,
  passwordOverride?: string,
): LeafPaneNode {
  return {
    type: "leaf",
    paneId: createPaneId(),
    kind: "ssh",
    host,
    passwordOverride,
    title: `${host.user}@${host.alias || host.hostname}`,
    status: "connecting",
    reconnectNonce: 0,
  };
}

export function findLeafById(
  node: PaneNode,
  paneId: string,
): LeafPaneNode | null {
  if (node.type === "leaf") {
    return node.paneId === paneId ? node : null;
  }
  return (
    findLeafById(node.first, paneId) ?? findLeafById(node.second, paneId)
  );
}

export function collectLeaves(node: PaneNode): LeafPaneNode[] {
  if (node.type === "leaf") {
    return [node];
  }
  return [...collectLeaves(node.first), ...collectLeaves(node.second)];
}

export function splitPaneInTree(
  node: PaneNode,
  targetPaneId: string,
  direction: "horizontal" | "vertical",
  newLeaf: LeafPaneNode,
): PaneNode {
  if (node.type === "leaf") {
    if (node.paneId !== targetPaneId) {
      return node;
    }
    return {
      type: "split",
      id: `split-${newLeaf.paneId}`,
      direction,
      ratio: 0.5,
      first: node,
      second: newLeaf,
    };
  }
  return {
    ...node,
    first: splitPaneInTree(node.first, targetPaneId, direction, newLeaf),
    second: splitPaneInTree(node.second, targetPaneId, direction, newLeaf),
  };
}

export function removePaneFromTree(
  node: PaneNode,
  targetPaneId: string,
): PaneNode | null {
  if (node.type === "leaf") {
    return node.paneId === targetPaneId ? null : node;
  }
  const nextFirst = removePaneFromTree(node.first, targetPaneId);
  const nextSecond = removePaneFromTree(node.second, targetPaneId);
  if (!nextFirst && !nextSecond) {
    return null;
  }
  if (!nextFirst) {
    return nextSecond;
  }
  if (!nextSecond) {
    return nextFirst;
  }
  return {
    ...node,
    first: nextFirst,
    second: nextSecond,
  };
}

export function updateLeafInTree(
  node: PaneNode,
  targetPaneId: string,
  updater: (leaf: LeafPaneNode) => LeafPaneNode,
): PaneNode {
  if (node.type === "leaf") {
    return node.paneId === targetPaneId ? updater(node) : node;
  }
  return {
    ...node,
    first: updateLeafInTree(node.first, targetPaneId, updater),
    second: updateLeafInTree(node.second, targetPaneId, updater),
  };
}

export function updateSplitRatioInTree(
  node: PaneNode,
  splitId: string,
  ratio: number,
): PaneNode {
  if (node.type === "leaf") {
    return node;
  }
  const clamped = Math.min(0.85, Math.max(0.15, ratio));
  if (node.id === splitId) {
    return {
      ...node,
      ratio: clamped,
    };
  }
  return {
    ...node,
    first: updateSplitRatioInTree(node.first, splitId, clamped),
    second: updateSplitRatioInTree(node.second, splitId, clamped),
  };
}

// ============================================================================
// Unified Workspace & Team Sync (Milestone 1 — Desktop)
// ============================================================================

export type GitAuthMode =
  | { type: "system" }
  | { type: "sshKey"; sshKeyId: string }
  | { type: "httpsPat"; username?: string | null };

export interface SyncScopeConfig {
  machines: boolean;
  notes: boolean;
  topologies: boolean;
  snippets: boolean;
  portForwards: boolean;
  layouts: boolean;
}

export type WorkspaceSyncMode = "sync" | "pullOnly";

export interface GitSyncConfig {
  repoUrl: string;
  branch: string;
  subdir: string;
  authMode: GitAuthMode;
  readOnly: boolean;
  autoPullOnLaunch: boolean;
  autoSyncIntervalMins: number;
  autoSyncOnChange?: boolean;
  autoSyncDelaySecs?: number;
  syncScopes?: SyncScopeConfig;
}

export interface FolderSyncConfig {
  folderPath: string;
  readOnly: boolean;
  autoSyncOnLaunch: boolean;
  autoSyncOnChange?: boolean;
  autoSyncDelaySecs?: number;
  syncScopes?: SyncScopeConfig;
}

export type WorkspaceSyncConfig =
  | { kind: "localOnly" }
  | ({ kind: "git" } & GitSyncConfig)
  | ({ kind: "sharedFolder" } & FolderSyncConfig);

export interface WorkspaceMeta {
  id: string;
  name: string;
  remark: string;
  icon?: string | null;
  color?: string | null;
  sync: WorkspaceSyncConfig;
  createdDate: number;
  updatedDate: number;
}

export interface WorkspacesStoreData {
  activeWorkspaceId: string;
  workspaces: WorkspaceMeta[];
}

export interface LocalAuthBinding {
  user?: string | null;
  authMethod?: string | null;
  identityId?: string | null;
  sshKeyId?: string | null;
  identityFile?: string | null;
  identityAgent?: string | null;
  proxyProfileId?: string | null;
}

export interface LocalHostPrefs {
  startupCommand: string;
  envVars: string;
  showStatus: boolean;
  selectedNetworkInterface?: string | null;
  selectedVolumeDevice?: string | null;
  pinned: boolean;
  orphanedAt?: number | null;
}

export interface LocalPortForwardPrefs {
  autoStart: boolean;
  connectionProxyProfileId?: string | null;
}

export interface WorkspaceLocalBinding {
  defaultAuth: LocalAuthBinding;
  folders: Record<string, LocalAuthBinding>;
  hosts: Record<string, LocalAuthBinding>;
  hostPrefs: Record<string, LocalHostPrefs>;
  portForwardPrefs: Record<string, LocalPortForwardPrefs>;
}

export interface ActiveWorkspacePayload {
  workspace: WorkspaceMeta;
  hosts: HostEntry[];
  resources: ResourcesStoreData;
  bindings: WorkspaceLocalBinding;
}

export interface WorkspaceInviteConfig {
  type: "ssh-box/workspace-invite";
  version: 1;
  name: string;
  transport: "git";
  repoUrl: string;
  branch: string;
  subdir: string;
}

export type SyncConflictKind =
  | "machineField"
  | "machineDelete"
  | "machineNote"
  | "topology"
  | "snippet"
  | "portForward"
  | "layout"
  | "manifestItem";

export interface SyncConflict {
  id: string;
  kind: SyncConflictKind;
  entityId: string;
  entityName: string;
  field?: string | null;
  localPreview: string;
  remotePreview: string;
  allowKeepBothCopy: boolean;
}

export type SyncConflictResolutionChoice =
  | "keepLocal"
  | "takeRemote"
  | "keepBothCopy";

export interface SyncConflictResolution {
  conflictId: string;
  choice: SyncConflictResolutionChoice;
}

export interface SecretGuardFinding {
  id: string;
  file: string;
  line: number;
  ruleId: string;
  maskedPreview: string;
}

export interface SyncSummary {
  pulled: number;
  pushed: number;
  autoMerged: number;
  deleted: number;
}

export interface SyncWorkspaceResult {
  status: "synced" | "conflict" | "secretBlocked";
  summary: SyncSummary;
  warnings: string[];
  conflicts: SyncConflict[];
  secretFindings: SecretGuardFinding[];
}

export interface TransportTestResult {
  ok: boolean;
  message: string;
  latencyMs: number;
  writable: boolean;
  emptyRemote: boolean;
}

export interface PendingSyncChange {
  id: string;
  scope: keyof SyncScopeConfig;
  entityKind:
    | "machine"
    | "note"
    | "topology"
    | "snippet"
    | "portForward"
    | "layout"
    | "group"
    | "tag"
    | "snippetPackage";
  entityId: string;
  entityName: string;
  action: "added" | "modified" | "deleted";
  detail: string;
}

export interface WorkspaceSyncStatus {
  pendingChanges: number;
  localHash: string;
  readOnly: boolean;
  changes: PendingSyncChange[];
  hasBase: boolean;
}
