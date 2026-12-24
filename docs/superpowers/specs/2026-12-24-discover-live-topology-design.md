# Thiết kế: `discover_live_topology(host_ids[])` cho Cluster Topology Map AI

- **Ngày:** 2026-12-24
- **Repo:** `/Users/darien/ssh-box`
- **Nền tảng:** Tiếp nối `docs/superpowers/specs/2026-12-24-topology-ai-design.md` (commit `2edeeeb`, Pha 1 + 7 MCP tools scope `topology`)
- **Trạng thái:** Đã duyệt thiết kế — đang triển khai
- **Phương án kiến trúc:** **Phương án A — Tách module `src-tauri/src/topology_discovery.rs` + nối mỏng vào `agent_bridge.rs`, `agent_mcp.rs`, `agent_llm.rs`, `lib.rs`, `AiDrawer.tsx`**

---

## 1. Tổng quan & Các quyết định đã chốt

MCP tool chỉ-đọc `discover_live_topology(host_ids[])` (tool thứ **8** của scope `topology`) cho phép AI quét trực tiếp cấu trúc mạng & kết nối thực tế giữa các máy đang kết nối SSH để suy luận luồng dịch vụ, sau đó dựng preview trên canvas qua `propose_topology_patch`.

### Quyết định đã chốt (Q1–Q5)
1. **Q1 — UX Approval Card:** Card duyệt riêng (`agent:topology-discovery-requested` ↔ `resolve_topology_discovery`) liệt kê từng host (alias, hostname, badge `PROD`), hiển thị tóm tắt các probe chỉ-đọc cố định, cho phép **bỏ tick từng host** trước khi bấm **Quét N máy** / **Từ chối**. Không hiện nút `Insert` hay script shell dài.
2. **Q2 — Phạm vi OS & Probe:** Chỉ hỗ trợ POSIX Linux/macOS (`sh -c`). Thu thập:
   - Listening TCP ports (`ss` → `lsof` → `netstat`)
   - `ESTABLISHED` TCP connections (`ss` → `lsof` → `netstat`)
   - Interface IPs nội bộ (`ip` / `ifconfig`) để khớp cả IP VPC lẫn `HostEntry.hostname`
   - Docker containers & published ports — tái sử dụng nguyên bản `DOCKER_SNAPSHOT_PROBE_CMD` và `parse_docker_snapshot` từ `src-tauri/src/telemetry.rs`, rút gọn JSON trả AI.
   - Bổ sung `isConnected: bool` trong `list_topology_inventory` để AI biết trước máy nào đang có active SSH session.
3. **Q3 — Giới hạn & Timeout:** Tối đa **5 host/lần**, song song tối đa **3 host** (`Semaphore`), timeout **15s/host**, tổng timeout **45s/lượt**. Lỗi hoặc timeout ở từng host trả về kết quả từng phần (`errors[]`), không huỷ cả lô.
4. **Q4 — Quy tắc suy luận cạnh:**
   - Xác định chiều `client → server` dựa trên listening ports + Docker published ports của máy đích (fallback cổng thấp hơn khi máy đích chưa quét).
   - Gộp trùng hai chiều.
   - Loại bỏ loopback, Docker bridge interfaces (`docker*`, `br-*`, `veth*`, ...), và cổng SSH quản trị (`22` / `host.port`).
   - Làm giàu nhãn bằng tên container/image (Docker), tên process (`ss`/`lsof`/`netstat`), hoặc tên cổng phổ biến.
   - IP ngoài kho chỉ gom thành `unmatchedPeers` (tối đa **10** mục phổ biến nhất), không tự tạo cạnh.
5. **Q5 — Hiển thị kết nối suy luận:** Tái sử dụng schema `TopologyEdge` hiện có (không đổi `resources.json` / export-import):
   - Khớp chắc chắn (`confidence: "confirmed"`) → `style: "solid"`.
   - Quan sát một chiều (`confidence: "inferred"`) → `style: "dashed"`.
   - Nhãn dạng `:5432 postgres` / `:6379 redis`.

### Ngoài phạm vi
- Không hỗ trợ Windows SSH hosts (PowerShell probe) trong phiên bản này.
- Không sửa `src-tauri/src/telemetry.rs`, `src-tauri/src/resources.rs`, `TopologyCanvas.tsx`, `TopologyWorkspace.tsx`, `src/utils/topologyAi.ts`.
- Không tự mở kết nối SSH cho host offline — **chỉ** gọi `ssh_pool.exec_command` trên host đã có active session.

---

## 2. Kiến trúc & Luồng dữ liệu

```mermaid
flowchart LR
    LLM["agent_llm / ACP (scope=topology)"] -->|"tools/call discover_live_topology"| MCP["agent_mcp.rs (tool #8)"]
    MCP -->|"validate host_ids + check has_active_session"| Bridge["agent_bridge.rs"]
    Bridge -->|"emit agent:topology-discovery-requested"| UI["AiDrawer.tsx (Discovery Approval Card)"]
    UI -->|"resolve_topology_discovery(selectedHostIds)"| Lib["lib.rs -> AgentBridge"]
    Lib -->|"oneshot approved host list"| Disc["topology_discovery.rs (Semaphore=3, 15s/host, 45s total)"]
    Disc -->|"ssh_pool.exec_command (NO offline fallback)"| Hosts["Active SSH Hosts (POSIX sh)"]
    Disc -->|"infer_topology_links + redact_secrets + wrap untrusted"| LLM
    LLM -->|"propose_topology_patch (solid / dashed)"| Canvas["TopologyCanvas Preview"]
```

---

## 3. Bộ probe cố định, Giới hạn & Parser (`src-tauri/src/topology_discovery.rs`)

- **Hằng số:** `MAX_DISCOVERY_HOSTS = 5`, `MAX_DISCOVERY_CONCURRENCY = 3`, `HOST_TIMEOUT_SECS = 15`, `TOTAL_TIMEOUT_SECS = 45`, `MAX_UNMATCHED_PEERS = 10`, `MAX_LISTEN_PORTS_PER_HOST = 100`.
- **Thực thi từng host:**
  - Kiểm tra lại `ssh_pool.has_active_session(&host.id).await` trước khi chạy; tuyệt đối không dùng `telemetry::run_host_or_local_cmd`.
  - Gắn `deadline = Instant::now() + 15s`: chạy `TOPOLOGY_NET_PROBE_CMD` trước, sau đó dùng phần thời gian còn lại để chạy `telemetry::DOCKER_SNAPSHOT_PROBE_CMD`. Nếu Docker lỗi/timeout, vẫn giữ dữ liệu mạng của host và ghi `dockerError`.
- **Lệnh `TOPOLOGY_NET_PROBE_CMD` cố định (không nội suy tham số AI):**
  - `---IFACE---`: `ip -o -4 addr show` + `ip -o -6 addr show scope global` (fallback `ifconfig`).
  - `---LISTEN---`: `ss -tlnpH || ss -tlnH || ss -tln` → `lsof -nP -iTCP -sTCP:LISTEN` → `netstat -tlnp || netstat -tln` (`head -n 300`).
  - `---ESTAB---`: `ss -tnpH state established || ss -tnH state established || ss -tn` → `lsof -nP -iTCP -sTCP:ESTABLISHED` → `netstat -tn` lọc `ESTABLISHED` (`head -n 500`).
- **Chuẩn hoá & lọc:**
  - `normalize_ip()`: bỏ `[`/`]`, CIDR `/prefix`, zone `%iface`, tiền tố IPv4-mapped `::ffff:`.
  - Loại bỏ interface `lo`, `lo0`, `docker*`, `br-*`, `veth*`, `cni*`, `flannel*`, `virbr*`, `kube-ipvs*` để tránh đụng IP bridge (`172.17.0.1`).
  - Loại bỏ IP loopback, unspecified, multicast, IPv6 link-local (`fe80::/10`).
  - Docker snapshot được rút gọn chỉ giữ `installed`, `containers[]` (`name`, `image`, `state`, `publishedPorts[]`), `networks[]` (`name`, `driver`, `scope`).

---

## 4. Thuật toán suy luận cạnh (`infer_topology_links`)

1. Xây bảng `ip_to_host` từ `HostEntry.hostname` (chỉ literal IP, không gọi DNS blocking) và `interface_ips` của các host đã quét. Nếu 1 IP trùng giữa 2 host khác nhau → đưa vào `ambiguous_ips`, bỏ khỏi bảng khớp và ghi vào `warnings[]`.
2. Duyệt từng kết nối `ESTABLISHED` của từng host:
   - Bỏ qua loopback, kết nối tới chính host, và cổng SSH (`22` hoặc `host.port`).
   - Nếu `remote_ip` không khớp host trong kho (và không ambiguous) → cộng dồn vào `unmatchedPeers` (chỉ lấy `remote_port < 32768`), sắp xếp giảm dần theo `connectionCount`, cắt tối đa `10`.
   - Nếu `remote_ip` khớp `peer_host_id`:
     - So khớp listening/Docker published ports trên cả hai phía để quyết định `client → server` và `confidence`: `"confirmed"` khi xác nhận từ port đang mở của đích, `"inferred"` khi chỉ thấy 1 chiều và chọn cổng thấp hơn `< 32768`. Bỏ qua cặp cả 2 cổng đều ephemeral (`>= 32768`).
     - Gộp trùng theo `(sourceHostId, targetHostId, targetPort)`, cộng dồn `connectionCount`, nâng `"inferred"` → `"confirmed"` nếu có xác nhận từ bất kỳ phía nào.
3. Gắn `serviceHint` theo thứ tự ưu tiên: Docker published container/image → process name → well-known port (`5432 postgres`, `6379 redis`, `3306 mysql`, ...). Sinh `suggestedLabel` và `suggestedStyle` (`"solid"` / `"dashed"`).

---

## 5. Approval Gate, Bảo mật & UI

- **Bắt buộc duyệt:** Mọi lượt gọi `discover_live_topology` có ít nhất 1 host online đều đi qua `AgentBridge::request_topology_discovery_approval()` (timeout 300s) bất kể `aiExecutionPolicy`.
- **Nếu rỗng / > 5 host / tất cả đều offline:** trả lỗi ngay cho AI, **không** bật Approval Card.
- **Intersection an toàn:** sau khi nhận `TopologyDiscoveryDecision::Scan { host_ids }`, backend giao lại chặt chẽ với tập `online_hosts` trước khi chạy.
- **Bảo mật dữ liệu trả về:** chạy `redact_secrets()` + cắt UTF-8 an toàn theo `MAX_OUTPUT_BYTES` + bọc `<untrusted_topology_discovery>…</untrusted_topology_discovery>`.
- **Audit log:** ghi mọi lần duyệt/từ chối vào `AgentBridge::append_audit_entry()` (`tool: "discover_live_topology"`, `risk: SafeRead`).
- **UI `AiDrawer.tsx`:** queue card riêng `border-l-cyan-500` hiển thị badge `Safe Read`, pill các probe cố định, checkbox từng host (mặc định tick sẵn các host online) + badge `PROD` đỏ + cảnh báo nhẹ nếu danh sách chọn có host `PROD`, nút **Quét N máy** (khóa khi N = 0) và **Từ chối**.

---

## 6. Kiểm thử & Xác minh

1. Unit test thuần trong `src-tauri/src/topology_discovery.rs` (parser `ss`/`lsof`/`netstat`, filter interface Docker/loopback, IPv4-mapped `::ffff:`, Docker published ports, suy luận 2 chiều/1 chiều/SSH/ephemeral/IP trùng/`unmatchedPeers ≤ 10`, redact & wrap).
2. Unit test trong `src-tauri/src/agent_mcp.rs` và `src-tauri/src/agent_llm.rs` (8 tool trong scope `topology`, cách ly với `host`, `isConnected` trong `list_topology_inventory`, validate `host_ids`, cập nhật system prompt).
3. `cd src-tauri && cargo test`
4. `node src/topology.check.ts && node src/topologyAi.check.ts`
5. `npm run build`
