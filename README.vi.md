<a id="top"></a>

<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/hero-banner-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="docs/readme/hero-banner-light.svg" />
  <img alt="SSH Box — Ứng dụng Quản lý SSH, Sơ đồ Cụm mạng & Trợ lý AI Hiện đại" src="docs/readme/hero-banner-dark.svg" width="100%" />
</picture>

<br />

<p align="center">
  <a href="README.md"><strong>🌐 English</strong></a>
  &nbsp;&nbsp;·&nbsp;&nbsp;
  <strong>🇻🇳 Tiếng Việt</strong>
</p>

<p align="center">
  <a href="https://github.com/nvdnvd00/ssh-box/releases/latest"><img alt="Bản phát hành mới nhất" src="https://img.shields.io/github/v/release/nvdnvd00/ssh-box?style=flat-square&logo=github&label=release&color=2563eb" /></a>
  <a href="https://github.com/nvdnvd00/ssh-box/releases"><img alt="Tổng lượt tải" src="https://img.shields.io/github/downloads/nvdnvd00/ssh-box/total?style=flat-square&label=downloads&color=4f46e5" /></a>
  <a href="https://github.com/nvdnvd00/ssh-box/stargazers"><img alt="GitHub Stars" src="https://img.shields.io/github/stars/nvdnvd00/ssh-box?style=flat-square&label=stars&color=0891b2" /></a>
  <a href="#download"><img alt="Nền tảng" src="https://img.shields.io/badge/platform-macOS%20%7C%20Windows%20%7C%20Linux-10b981?style=flat-square" /></a>
  <a href="#build"><img alt="Xây dựng bằng Rust & Tauri v2" src="https://img.shields.io/badge/built%20with-Rust%20%C2%B7%20Tauri%20v2-8b5cf6?style=flat-square&logo=rust&logoColor=white" /></a>
  <a href="LICENSE"><img alt="Giấy phép Apache-2.0" src="https://img.shields.io/badge/license-Apache--2.0-f59e0b?style=flat-square" /></a>
</p>

<p align="center">
  <a href="#download"><strong>⬇️ Tải xuống</strong></a>
  &nbsp;·&nbsp;
  <a href="#features"><strong>✨ Tính năng</strong></a>
  &nbsp;·&nbsp;
  <a href="#topology"><strong>🗺️ Sơ đồ mạng</strong></a>
  &nbsp;·&nbsp;
  <a href="#ai-mcp"><strong>🤖 AI &amp; MCP</strong></a>
  &nbsp;·&nbsp;
  <a href="#themes"><strong>🎨 Giao diện</strong></a>
  &nbsp;·&nbsp;
  <a href="#shortcuts"><strong>⌨️ Phím tắt</strong></a>
  &nbsp;·&nbsp;
  <a href="#build"><strong>🛠️ Tự build</strong></a>
</p>

<br />

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/hero-workspace-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="docs/readme/hero-workspace-light.svg" />
  <img alt="Không gian làm việc SSH Box với danh sách máy chủ lồng nhau, chia khung SSH và shell cục bộ, biểu đồ mạng và AI xem trước Diff qua MCP" src="docs/readme/hero-workspace-dark.svg" width="100%" />
</picture>

<br />

<table>
  <tr>
    <td align="center" width="25%">
      <strong>⚡ Nhân Native</strong><br />
      <sub>Rust + Tauri v2 + WebGL<br />macOS, Windows &amp; Linux</sub>
    </td>
    <td align="center" width="25%">
      <strong>🤖 27 Công cụ MCP</strong><br />
      <sub>19 Host + 8 Topology<br /><code>127.0.0.1</code> Bearer nội bộ</sub>
    </td>
    <td align="center" width="25%">
      <strong>🛡️ Chống tự khoá máy</strong><br />
      <sub>Xem trước <code>cũ → mới</code><br />Tự kiểm tra &amp; rollback</sub>
    </td>
    <td align="center" width="25%">
      <strong>🔐 Keychain Hệ điều hành</strong><br />
      <sub>macOS · Windows · Linux<br />Không phụ thuộc cloud</sub>
    </td>
  </tr>
</table>

</div>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/divider-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="docs/readme/divider-light.svg" />
  <img alt="" src="docs/readme/divider-dark.svg" width="100%" />
</picture>

## ⚡ Thay thế 6 công cụ rời rạc bằng một ứng dụng duy nhất

Thay vì phải chuyển qua lại giữa phần mềm Terminal, SFTP client, công cụ theo dõi máy chủ, app vẽ sơ đồ mạng, checklist hardening thủ công và cửa sổ chat AI bên ngoài, **SSH Box** gói gọn toàn bộ quy trình quản trị máy chủ trong một ứng dụng desktop gọn nhẹ và đồng nhất.

| Quy trình | Cách làm rời rạc truyền thống | Với SSH Box |
| :--- | :--- | :--- |
| **SSH & Chia màn hình** | App terminal + gõ cờ `ssh` thủ công + dễ mất phiên | Split pane tăng tốc GPU, Saved Workspaces, tự kết nối lại & `tmux` |
| **Truyền & sửa file** | Mở riêng app SFTP + tải về / sửa / tải lên lại | SFTP 2 cột kéo thả, Transfer Queue & trình sửa mã tích hợp |
| **Giám sát & Docker** | Mở thêm tab chạy `htop`, `df`, `docker logs` | Bảng điều khiển CPU / RAM / Disk / RX-TX & Live Docker logs (`-f`) |
| **Sơ đồ cụm mạng** | Sơ đồ vẽ tay lỗi thời trên công cụ bên ngoài | Bản đồ Topology tương tác kèm Auto-Routes & quét live đa máy |
| **Cấu hình bảo mật VPS** | Sửa tay `sshd_config` & tường lửa dễ bị khoá SSH | Studio cấu hình trực quan `cũ → mới` kèm tự rollback chống khoá |
| **Trợ lý AI vận hành** | Copy-paste log nhạy cảm sang trình duyệt web | Cầu nối MCP cục bộ, xem trước diff, cổng duyệt `PROD` & che bí mật |

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/divider-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="docs/readme/divider-light.svg" />
  <img alt="" src="docs/readme/divider-dark.svg" width="100%" />
</picture>

<a id="features"></a>

## ✨ Tính năng nổi bật

### 01 · Terminal tăng tốc GPU, Chia khung & Quy trình chuyên nghiệp

<table>
  <tr>
    <td width="50%" valign="top">
      <h4>🖥️ Split Workspace &amp; Lưu bố cục</h4>
      <p>Chia dọc hoặc ngang bất kỳ tab nào thành nhiều khung SSH và shell cục bộ song song. Lưu và khôi phục toàn bộ bố cục tab mà không lưu mật khẩu.</p>
      <h4>⌘K Kết nối nhanh &amp; Tìm Regex</h4>
      <p>Kết nối tức thì qua <strong>Bảng lệnh nhanh</strong> bằng cú pháp <code>user@host:port</code> hoặc <code>ssh ...</code>. Tìm kiếm scrollback hỗ trợ phân biệt hoa/thường (<code>Aa</code>), nguyên từ (<code>\b</code>) và regex (<code>.*</code>).</p>
    </td>
    <td width="50%" valign="top">
      <h4>🔄 Phiên bền vững &amp; Nhật ký phiên</h4>
      <p>Tự động kết nối lại theo exponential backoff (<code>2s → 30s</code>, giữ nguyên scrollback), tuỳ chọn tự gắn phiên <code>tmux</code>, <strong>Tô sáng từ khoá</strong> tuỳ chỉnh (<code>ERROR</code>, <code>WARN</code>, <code>FATAL</code>, <code>PROD</code>) và trình xem <strong>Session Logs</strong> tìm kiếm toàn văn.</p>
      <h4>🗂️ Thư mục lồng nhau &amp; Ghi chú máy</h4>
      <p>Tổ chức server theo thư mục lồng nhau, cập nhật hàng loạt bằng <strong>Bulk Edit</strong> và lưu <strong>Ghi chú Markdown theo từng máy</strong> an toàn XSS (checklist tương tác, dán lệnh vào terminal 1 chạm, export/import bundle JSON).</p>
    </td>
  </tr>
</table>

<br />

<a id="topology"></a>

### 02 · Sơ đồ Cụm mạng (Cluster Topology Map) & Tự động dò quét Live

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/feature-topology-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="docs/readme/feature-topology-light.svg" />
  <img alt="Sơ đồ Cluster Topology Map với cụm nhóm dính kết, luồng gói tin động, lớp ProxyJump / Port Forwarding và thẻ duyệt Discovery Approval" src="docs/readme/feature-topology-dark.svg" width="100%" />
</picture>

- **Không gian sơ đồ hạ tầng trực quan:** Xây dựng bản đồ cụm máy chủ trong mục **Tài nguyên** với cụm nhóm dính kết (sticky clusters), thẻ máy và preset dịch vụ ảo (`Internet`, `Load Balancer`, `Firewall`, `Gateway`, `Database`, `Cache`, `Storage`, `Service`).
- **Tự động phủ đường đi (Auto-Routes):** Hiển thị trực tiếp các tuyến **SSH Jump (`ProxyJump`)** và **Port Forwarding** lên bản đồ với mũi tên cong/thẳng/vuông góc kéo neo tự do và Undo/Redo 40 bước (<kbd>⌘Z</kbd> / <kbd>⌘⇧Z</kbd>).
- **Dò quét hạ tầng live bằng AI:** Chạy probe POSIX chỉ-đọc trên các phiên SSH đang mở để phát hiện cổng đang lắng nghe, Docker ports và kết nối TCP `ESTABLISHED`—duyệt kỹ từng node và cạnh mới qua **Discovery Approval Card** trước khi áp dụng.

<details>
<summary><strong>▸ Xem chi tiết: Cơ chế an toàn khi dò quét &amp; suy luận cạnh</strong></summary>

<br />

- Tập lệnh chỉ-đọc cố định (`ss` / `lsof` / `netstat`, lấy IP interface đã lọc loopback/Docker/VM bridge và danh sách Docker published ports gọn nhẹ).
- Giới hạn nghiêm ngặt trong các phiên SSH đang kết nối (**tối đa 5 host**, song song 3, timeout 15s/host / 45s tổng).
- Phân biệt cạnh **confirmed** (hai chiều, nét liền) và cạnh **inferred** (nét đứt) kèm nhãn và cảnh báo `PROD` ngay trên từng checkbox chọn host.
- Tự động che bí mật, bọc `<untrusted_topology_discovery>`, xem trước ghost diff ngay trên canvas, ghi Audit Log bền vững và hỗ trợ export/import JSON.

</details>

<br />

<a id="ai-mcp"></a>

### 03 · Trợ lý AI tích hợp & Cầu nối MCP cục bộ (27 công cụ)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/feature-ai-mcp-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="docs/readme/feature-ai-mcp-light.svg" />
  <img alt="Sơ đồ kiến trúc Trợ lý AI SSH Box kết nối qua cầu nối MCP loopback tới 19 công cụ Host và 8 công cụ Topology" src="docs/readme/feature-ai-mcp-dark.svg" width="100%" />
</picture>

- **Hai chế độ linh hoạt (tùy chọn bật/tắt):** Dùng **AI Sidebar** gốc (Ollama, OpenAI-compatible, Anthropic, MiniMax hoặc ACP tool: OpenCode, Gemini CLI, Claude Agent, Codex) hoặc nhúng **Terminal AI** (Claude Code, Codex, OpenCode) có hỗ trợ đầy đủ bộ gõ tiếng Việt trên macOS.
- **Cô lập nội bộ Zero-Trust:** Kết nối độc quyền qua cầu nối MCP loopback `127.0.0.1` với Bearer token 256-bit tạm thời. AI Topology và AI Host bị tách phạm vi hoàn toàn—AI Topology không bao giờ được cấp tool chạy shell hay SFTP.
- **Ưu tiên an toàn tuyệt đối:** Cô lập 1-1 theo từng split pane (badge `#1`/`#2` & `✦ AI`), cổng duyệt lệnh bảo vệ máy `PROD`, bộ lọc che bí mật viết bằng Rust thuần, tự động backup theo mốc thời gian kèm **Hoàn tác 1 chạm** khi sửa file và lưu Audit Log bền vững.

<details>
<summary><strong>▸ Mở rộng danh sách đầy đủ: 19 Host MCP Tools &amp; 8 Topology MCP Tools</strong></summary>

<br />

**Phạm vi Host (19 Công cụ)**

| Nhóm | Tên công cụ |
| :--- | :--- |
| **Ngữ cảnh & Chẩn đoán** | `get_active_context`, `read_terminal_tail`, `get_host_diagnostics`, `list_listening_ports` |
| **Container & Dịch vụ** | `read_docker_logs`, `manage_docker_container`, `inspect_systemd_services`, `manage_systemd_service` |
| **Thực thi lệnh** | `stage_command`, `run_ssh_command` *(cần duyệt)* |
| **File từ xa & Sửa an toàn** | `list_remote_dir`, `search_remote_files`, `read_remote_file`, `propose_file_edit` *(diff + backup + rollback)* |
| **Bảo mật & Dữ liệu app** | `inspect_vps_security`, `check_vps_change_safety`, `search_snippets`, `list_port_forwards`, `search_session_logs` |

**Phạm vi Topology (8 Công cụ — Cô lập)**

| Nhóm | Tên công cụ |
| :--- | :--- |
| **Kiểm tra & Ngữ cảnh** | `get_topology_context`, `list_topology_inventory`, `get_host_notes`, `get_topology_diagram` |
| **Audit & Tuyến tự động** | `audit_topology_diagram`, `get_topology_auto_routes` |
| **Xem trước & Quét Live** | `propose_topology_patch` *(xem trước ghost diff)*, `discover_live_topology` *(quét đa máy có duyệt)* |

</details>

<br />

### 04 · Giám sát Live, Docker, Hardening VPS & Trình quản lý SFTP 2 cột

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/feature-ops-sftp-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="docs/readme/feature-ops-sftp-light.svg" />
  <img alt="Ba thẻ Bento giới thiệu giám sát máy chủ và Docker logs, hardening VPS chống tự khoá máy, và trình quản lý SFTP 2 cột kèm trình sửa mã" src="docs/readme/feature-ops-sftp-dark.svg" width="100%" />
</picture>

<table>
  <tr>
    <td width="50%" valign="top">
      <h4>📊 Giám sát Live &amp; Quản lý Docker</h4>
      <p>Theo dõi tải CPU từng nhân, RAM &amp; Swap, ổ đĩa, tốc độ mạng RX/TX, nhiệt độ CPU và top tiến trình. Quản lý container/image và xem stream log Docker trực tiếp (<code>-f</code>, timestamps, lọc, tìm kiếm, tải <code>.log</code>).</p>
      <h4>🛡️ Cấu hình bảo mật VPS đa hệ điều hành</h4>
      <p>Chỉnh trực quan <strong>SSH</strong>, <strong>Tường lửa (Firewall)</strong> và <strong>Người dùng &amp; Khoá SSH</strong> trên Linux, macOS và Windows. Xem trước mọi khác biệt <code>cũ → mới</code>—SSH Box tự kiểm tra kết nối trước khi áp dụng và hoàn tác nếu có nguy cơ mất truy cập.</p>
    </td>
    <td width="50%" valign="top">
      <h4>📂 SFTP 2 cột &amp; Hàng đợi truyền tệp</h4>
      <p>Duyệt song song Local ↔ Remote, chọn nhiều file để Upload, Download, đổi quyền <code>chmod</code> và xoá hàng loạt. Kéo thả giữa 2 pane hoặc từ hệ điều hành, quản lý qua <strong>Transfer Queue</strong> có thể thu gọn (tốc độ, tiến trình, huỷ, thử lại).</p>
      <h4>🧰 Trình sửa mã tích hợp</h4>
      <p>Sửa trực tiếp file cấu hình và script từ xa ngay trong ứng dụng với tô sáng cú pháp (syntax highlighting) và phân quyền trực quan.</p>
    </td>
  </tr>
</table>

<details>
<summary><strong>▸ Danh mục trình cài đặt công cụ 1 chạm (Tool Installer)</strong></summary>

<br />

Kiểm tra các gói bảo mật & phát triển còn thiếu trên máy chủ từ xa hoặc máy cục bộ và cài đặt hàng loạt kèm log terminal trực tiếp và thanh tiến trình:
`UFW` · `Fail2ban` · `Unattended Upgrades` · `Docker` · `Git` · `Node.js` · `Nginx` · `Tailscale` · `Claude Code` · `tmux` · `ripgrep` · `htop` — và nhiều công cụ khác.

</details>

<details>
<summary><strong>▸ Bảo mật Keychain &amp; Bộ công cụ mạng chuyên sâu</strong></summary>

<br />

- **Tự động đồng bộ `~/.ssh/config`:** Nhận diện ngay danh sách host sẵn có (bao gồm `ProxyJump` đơn hoặc nhiều hop) và sắp xếp khoa học theo thư mục lồng nhau hoặc thẻ màu.
- **Keychain hệ điều hành gốc:** Mật khẩu và passphrase được bảo vệ trực tiếp trong **macOS Keychain**, **Windows Credential Manager**, hoặc **Linux Secret Service**.
- **Đầy đủ đồ nghề SSH:** Tích hợp **Tạo SSH Key**, **Định danh (Identities)** dùng lại, **Jump Host (Bastion)** nhiều hop kèm phát hiện vòng lặp & nhãn lộ trình, **Proxy SOCKS5 / HTTP CONNECT**, **Port Forwarding** (`Local`, `Remote`, `Dynamic`) kèm kiểm tra sức khoẻ & tự kết nối lại, kho **Snippets có biến** (`{{var:default}}`) và **Sao lưu/Khôi phục mã hoá**.

</details>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/divider-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="docs/readme/divider-light.svg" />
  <img alt="" src="docs/readme/divider-dark.svg" width="100%" />
</picture>

<a id="themes"></a>

## 🎨 Giao diện, Màu nhấn & Cá nhân hoá

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/themes-gallery-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="docs/readme/themes-gallery-light.svg" />
  <img alt="Bộ sưu tập 5 chủ đề ứng dụng, 6 màu nhấn và 8 bảng màu terminal của SSH Box" src="docs/readme/themes-gallery-dark.svg" width="100%" />
</picture>

<p align="center">
  <strong>Hỗ trợ sẵn Nerd Fonts</strong> (<code>SF Mono</code>, <code>JetBrains Mono</code>, <code>Menlo</code>, <code>Fira Code</code>)
  &nbsp;·&nbsp;
  <strong>Tuỳ biến mọi phím tắt</strong>
  &nbsp;·&nbsp;
  <strong>Chuyển đổi nhanh Tiếng Việt / English</strong>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/divider-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="docs/readme/divider-light.svg" />
  <img alt="" src="docs/readme/divider-dark.svg" width="100%" />
</picture>

<a id="download"></a>

## ⬇️ Tải xuống

Tải bản cài đặt mới nhất tại [**GitHub Releases**](https://github.com/nvdnvd00/ssh-box/releases/latest):

<p align="center">
  <a href="https://github.com/nvdnvd00/ssh-box/releases/latest/download/ssh-box.dmg"><img alt="Tải cho macOS (Universal .dmg)" src="docs/readme/dl-macos.svg" width="215" /></a>&nbsp;
  <a href="https://github.com/nvdnvd00/ssh-box/releases/latest/download/ssh-box-setup.exe"><img alt="Tải cho Windows (64-bit .exe)" src="docs/readme/dl-windows.svg" width="215" /></a>&nbsp;
  <a href="https://github.com/nvdnvd00/ssh-box/releases/latest/download/ssh-box.AppImage"><img alt="Tải cho Linux (.AppImage)" src="docs/readme/dl-linux-appimage.svg" width="215" /></a>&nbsp;
  <a href="https://github.com/nvdnvd00/ssh-box/releases/latest/download/ssh-box.deb"><img alt="Tải cho Linux (.deb)" src="docs/readme/dl-linux-deb.svg" width="215" /></a>
</p>

> [!TIP]
> - **Mở lần đầu trên macOS:** Nếu Gatekeeper chặn khi mở lần đầu, chạy lệnh sau trong Terminal:
>   ```bash
>   xattr -cr "/Applications/SSH Box.app"
>   ```
> - **Linux AppImage:** Cấp quyền thực thi trước khi khởi chạy:
>   ```bash
>   chmod +x ssh-box.AppImage && ./ssh-box.AppImage
>   ```
> - **Tự cập nhật không gián đoạn & Changelog:** SSH Box tự tải bản mới ngầm mà không làm đứt phiên SSH đang mở, đồng thời hiển thị popup **Có gì mới** sau khi nâng cấp (xem lại bất cứ lúc nào trong **Cài đặt → Giới thiệu**).

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/divider-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="docs/readme/divider-light.svg" />
  <img alt="" src="docs/readme/divider-dark.svg" width="100%" />
</picture>

<a id="shortcuts"></a>

## ⌨️ Phím tắt thông dụng

Bạn có thể tuỳ chỉnh lại toàn bộ phím tắt trong **Cài đặt → Phím tắt**.

| Thao tác | macOS | Windows / Linux |
| :--- | :---: | :---: |
| **Bảng lệnh nhanh (Command Palette)** | <kbd>⌘</kbd> <kbd>K</kbd> | <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>P</kbd> |
| **Mở tab Local mới** | <kbd>⌘</kbd> <kbd>T</kbd> | <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>T</kbd> |
| **Chia dọc / Chia ngang khung** | <kbd>⌘</kbd> <kbd>D</kbd> &nbsp;/&nbsp; <kbd>⌘</kbd> <kbd>⇧</kbd> <kbd>D</kbd> | <kbd>Alt</kbd> + <kbd>Shift</kbd> + <kbd>=</kbd> &nbsp;/&nbsp; <kbd>Alt</kbd> + <kbd>Shift</kbd> + <kbd>-</kbd> |
| **Đóng khung hiện tại** | <kbd>⌘</kbd> <kbd>W</kbd> | <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>W</kbd> |
| **Chuyển khung kế / trước** | <kbd>⌘</kbd> <kbd>]</kbd> &nbsp;/&nbsp; <kbd>⌘</kbd> <kbd>[</kbd> | <kbd>Alt</kbd> + <kbd>→</kbd> &nbsp;/&nbsp; <kbd>Alt</kbd> + <kbd>←</kbd> |
| **Chuyển tab kế / trước** | <kbd>⌘</kbd> <kbd>⇧</kbd> <kbd>]</kbd> &nbsp;/&nbsp; <kbd>⌘</kbd> <kbd>⇧</kbd> <kbd>[</kbd> | <kbd>Ctrl</kbd> + <kbd>Tab</kbd> &nbsp;/&nbsp; <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>Tab</kbd> |
| **Chuyển nhanh tới Tab 1 – 9** | <kbd>⌘</kbd> <kbd>1</kbd> … <kbd>9</kbd> | <kbd>Ctrl</kbd> + <kbd>Alt</kbd> + <kbd>1</kbd> … <kbd>9</kbd> |
| **Bật/tắt bảng giám sát máy chủ** | <kbd>⌘</kbd> <kbd>I</kbd> | <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>I</kbd> |
| **Tìm kiếm trong Terminal** | <kbd>⌘</kbd> <kbd>F</kbd> | <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>F</kbd> |
| **Mở Cài đặt** | <kbd>⌘</kbd> <kbd>,</kbd> | <kbd>Ctrl</kbd> + <kbd>,</kbd> |

<a id="build"></a>

## 🛠️ Công nghệ & Tự build từ mã nguồn

<p>
  <img alt="Rust" src="https://img.shields.io/badge/Rust-000000?style=flat-square&logo=rust&logoColor=white" />
  <img alt="Tauri v2" src="https://img.shields.io/badge/Tauri%20v2-24C8DB?style=flat-square&logo=tauri&logoColor=0f172a" />
  <img alt="React 18" src="https://img.shields.io/badge/React%2018-61DAFB?style=flat-square&logo=react&logoColor=0f172a" />
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white" />
  <img alt="Tailwind CSS v4" src="https://img.shields.io/badge/Tailwind%20v4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white" />
  <img alt="xterm.js" src="https://img.shields.io/badge/xterm.js-16161e?style=flat-square&logo=gnubash&logoColor=34d399" />
  <img alt="russh" src="https://img.shields.io/badge/russh-4f46e5?style=flat-square" />
</p>

Yêu cầu cài sẵn **Node.js 20+** và **Rust (stable)**.

```bash
git clone https://github.com/nvdnvd00/ssh-box.git
cd ssh-box
npm install

# Chạy môi trường phát triển
npx tauri dev

# Đóng gói bộ cài đặt ứng dụng
npx tauri build
```

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/divider-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="docs/readme/divider-light.svg" />
  <img alt="" src="docs/readme/divider-dark.svg" width="100%" />
</picture>

## 📈 Biểu đồ Star History

<div align="center">

<a href="https://star-history.com/#nvdnvd00/ssh-box&Date">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=nvdnvd00/ssh-box&type=Date&theme=dark" />
    <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=nvdnvd00/ssh-box&type=Date" />
    <img alt="Biểu đồ Star History của SSH Box" src="https://api.star-history.com/svg?repos=nvdnvd00/ssh-box&type=Date&theme=dark" width="82%" />
  </picture>
</a>

</div>

---

## 📄 Giấy phép (License)

Phát hành theo giấy phép [**Apache License 2.0**](LICENSE). Bản quyền © 2026 **Neos Nguyen** ([`@nvdnvd00`](https://github.com/nvdnvd00)).

<div align="center">
  <p>
    <a href="https://github.com/nvdnvd00/ssh-box"><strong>⭐ Tặng sao trên GitHub</strong></a>
    &nbsp;·&nbsp;
    <a href="https://github.com/nvdnvd00/ssh-box/releases/latest"><strong>Bản phát hành</strong></a>
    &nbsp;·&nbsp;
    <a href="CHANGELOG.md"><strong>Changelog</strong></a>
    &nbsp;·&nbsp;
    <a href="https://github.com/nvdnvd00/ssh-box/issues"><strong>Báo lỗi</strong></a>
    &nbsp;·&nbsp;
    <a href="#top"><strong>↑ Về đầu trang</strong></a>
  </p>
  <sub>Được phát triển với ❤️ bởi Neos Nguyen · <a href="https://github.com/nvdnvd00/ssh-box">github.com/nvdnvd00/ssh-box</a></sub>
</div>
