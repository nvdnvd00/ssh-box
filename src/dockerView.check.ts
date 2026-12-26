// Self-check for Docker view pure helpers. Run: node src/dockerView.check.ts
import type { DockerContainerItem, DockerImageItem } from "./types.ts";
import {
  computeUsedImageRefs,
  filterDockerContainers,
  groupContainersByCompose,
  isDockerImageInUse,
  isSensitiveEnvKey,
  parseDockerPercent,
  parseDockerPortsList,
} from "./utils/dockerView.ts";

function check(cond: boolean, why: string): void {
  if (!cond) throw new Error(`FAIL: ${why}`);
}

const makeContainer = (
  overrides: Partial<DockerContainerItem>,
): DockerContainerItem => ({
  id: "aaaa111122223333",
  name: "app",
  image: "nginx:alpine",
  state: "running",
  status: "Up 2 hours",
  ports: "",
  createdAt: "2026-12-26",
  command: "nginx",
  composeProject: "",
  composeService: "",
  cpuPerc: "0%",
  memUsage: "0B / 0B",
  memPerc: "0%",
  netIo: "0B / 0B",
  blockIo: "0B / 0B",
  pids: "1",
  ...overrides,
});

// 1. Percent & ports helpers
check(parseDockerPercent("12.5%") === 12.5, "parses decimal percent");
check(parseDockerPercent("140%") === 100, "clamps percent above 100");
check(parseDockerPercent("invalid") === 0, "returns 0 on invalid percent");
check(
  parseDockerPortsList("0.0.0.0:80->80/tcp, [::]:80->80/tcp, ").length === 2,
  "splits non-empty ports",
);

// 2. Filtering containers
const sample: DockerContainerItem[] = [
  makeContainer({
    id: "111111111111",
    name: "api-gateway",
    image: "nginx:1.27",
    state: "running",
    ports: "0.0.0.0:8080->80/tcp",
    composeProject: "web",
    composeService: "gateway",
  }),
  makeContainer({
    id: "222222222222",
    name: "worker",
    image: "node:22",
    state: "exited",
    composeProject: "web",
    composeService: "worker",
  }),
  makeContainer({
    id: "333333333333",
    name: "redis-cache",
    image: "redis",
    state: "paused",
  }),
  makeContainer({
    id: "444444444444",
    name: "standalone-db",
    image: "sha256:abcdef1234567890",
    state: "running",
  }),
];

check(
  filterDockerContainers(sample, { stateFilter: "running" }).length === 2,
  "filters running containers",
);
check(
  filterDockerContainers(sample, { stateFilter: "paused" }).length === 1,
  "filters paused containers",
);
check(
  filterDockerContainers(sample, { stateFilter: "stopped" }).length === 1,
  "filters stopped containers",
);
check(
  filterDockerContainers(sample, { composeProjectFilter: "web" }).length === 2,
  "filters by compose project",
);
check(
  filterDockerContainers(sample, { query: "8080" })[0]?.name === "api-gateway",
  "search matches published ports",
);
check(
  filterDockerContainers(sample, { query: "gateway" })[0]?.name === "api-gateway",
  "search matches compose service",
);

// 3. Grouping by Compose stack
const groups = groupContainersByCompose(sample);
check(groups.length === 2, "creates one compose group plus standalone");
check(
  groups[0].isCompose && groups[0].label === "web" && groups[0].containers.length === 2,
  "sorts compose stacks before standalone",
);
check(
  !groups[1].isCompose && groups[1].containers.length === 2,
  "places non-compose containers in standalone group",
);

// 4. Image in-use detection
const usedRefs = computeUsedImageRefs(sample);
const imgNginx: DockerImageItem = {
  id: "sha256:111122223333",
  repository: "nginx",
  tag: "1.27",
  size: "40MB",
  createdSince: "1d",
};
const imgRedis: DockerImageItem = {
  id: "sha256:444455556666",
  repository: "redis",
  tag: "latest",
  size: "30MB",
  createdSince: "2d",
};
const imgById: DockerImageItem = {
  id: "sha256:abcdef1234567890ffff",
  repository: "<none>",
  tag: "<none>",
  size: "90MB",
  createdSince: "3d",
};
const imgUnused: DockerImageItem = {
  id: "sha256:999988887777",
  repository: "alpine",
  tag: "3.19",
  size: "7MB",
  createdSince: "10d",
};
check(isDockerImageInUse(imgNginx, usedRefs), "matches repo:tag");
check(isDockerImageInUse(imgRedis, usedRefs), "matches implicit :latest");
check(isDockerImageInUse(imgById, usedRefs), "matches sha256 image ID prefix");
check(!isDockerImageInUse(imgUnused, usedRefs), "marks unreferenced image unused");

// 5. Sensitive env masking
check(isSensitiveEnvKey("DB_PASSWORD"), "masks DB_PASSWORD");
check(isSensitiveEnvKey("JWT_SECRET"), "masks JWT_SECRET");
check(isSensitiveEnvKey("openai_api_key"), "masks lowercase api key");
check(isSensitiveEnvKey("DATABASE_URL"), "masks DATABASE_URL");
check(!isSensitiveEnvKey("NODE_ENV"), "does not mask NODE_ENV");
check(!isSensitiveEnvKey("PORT"), "does not mask PORT");

console.log("dockerView: all checks passed");
