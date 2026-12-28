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
  <a href="https://sshbox.zmon.me/vi/"><img alt="Trang chủ" src="https://img.shields.io/badge/website-sshbox.zmon.me%2Fvi-2563eb?style=flat-square" /></a>
  <a href="https://github.com/nvdnvd00/ssh-box/releases/latest"><img alt="Bản phát hành mới nhất" src="https://img.shields.io/github/v/release/nvdnvd00/ssh-box?style=flat-square&logo=github&label=release&color=2563eb" /></a>
  <a href="https://github.com/nvdnvd00/ssh-box/releases"><img alt="Tổng lượt tải" src="https://img.shields.io/github/downloads/nvdnvd00/ssh-box/total?style=flat-square&label=downloads&color=4f46e5" /></a>
  <a href="https://github.com/nvdnvd00/ssh-box/stargazers"><img alt="GitHub Stars" src="https://img.shields.io/github/stars/nvdnvd00/ssh-box?style=flat-square&label=stars&color=0891b2" /></a>
  <a href="#download"><img alt="Nền tảng" src="https://img.shields.io/badge/platform-macOS%20%7C%20Windows%20%7C%20Linux-10b981?style=flat-square" /></a>
  <a href="LICENSE"><img alt="Giấy phép Apache-2.0" src="https://img.shields.io/badge/license-Apache--2.0-f59e0b?style=flat-square" /></a>
</p>

<p align="center">
  <a href="https://sshbox.zmon.me/vi/"><strong>🌐 Trang chủ</strong></a>
  &nbsp;·&nbsp;
  <a href="#download"><strong>⬇️ Tải xuống</strong></a>
  &nbsp;·&nbsp;
  <a href="#features"><strong>✨ Tính năng</strong></a>
  &nbsp;·&nbsp;
  <a href="#topology"><strong>🗺️ Sơ đồ mạng</strong></a>
  &nbsp;·&nbsp;
  <a href="#ai-assistant"><strong>🤖 Trợ lý AI</strong></a>
  &nbsp;·&nbsp;
  <a href="#themes"><strong>🎨 Giao diện</strong></a>
  &nbsp;·&nbsp;
  <a href="#shortcuts"><strong>⌨️ Phím tắt</strong></a>
</p>

<br />

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/hero-workspace-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="docs/readme/hero-workspace-light.svg" />
  <img alt="Không gian làm việc SSH Box với thanh bên AppSidebar, WorkspaceSwitcher, chia khung SSH và shell cục bộ, vòng đo giám sát trực tiếp và trợ lý AI xem trước diff" src="docs/readme/hero-workspace-dark.svg" width="100%" />
</picture>

<br />

<table>
  <tr>
    <td align="center" width="25%">
      <strong>⚡ Nhanh &amp; Gọn nhẹ</strong><br />
      <sub>Ứng dụng desktop mượt mà<br />macOS, Windows &amp; Linux</sub>
    </td>
    <td align="center" width="25%">
      <strong>🗺️ Sơ đồ trực quan</strong><br />
      <sub>Bản đồ cụm tương tác<br />Tự hiện đường kết nối</sub>
    </td>
    <td align="center" width="25%">
      <strong>🛡️ Cấu hình an toàn</strong><br />
      <sub>Xem trước mọi thay đổi<br />Tự hoàn tác chống khoá</sub>
    </td>
    <td align="center" width="25%">
      <strong>🔐 Bảo mật cục bộ</strong><br />
      <sub>Lưu bằng Keychain hệ thống<br />Không cần tài khoản cloud</sub>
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

Thay vì phải chuyển qua lại giữa phần mềm Terminal, SFTP client, công cụ theo dõi máy chủ, app vẽ sơ đồ mạng, checklist cấu hình thủ công và cửa sổ chat AI bên ngoài, **SSH Box** gói gọn toàn bộ quy trình quản trị máy chủ trong một ứng dụng desktop đồng nhất.

| Quy trình | Cách làm rời rạc truyền thống | Với SSH Box |
| :--- | :--- | :--- |
| **SSH & Chia màn hình** | App terminal riêng + gõ cờ thủ công + dễ mất phiên | Split pane mượt mà, Saved Workspaces, tự kết nối lại & `tmux` |
| **Truyền & sửa file** | Mở riêng app SFTP + tải về / sửa / tải lên lại | SFTP 2 cột kéo thả, Transfer Queue & trình sửa mã tích hợp |
| **Giám sát & Docker** | Mở thêm tab chạy `htop`, `df`, `docker logs` | Bảng điều khiển CPU / RAM / Disk / RX-TX & Live Docker logs (`-f`) |
| **Sơ đồ cụm mạng** | Sơ đồ vẽ tay lỗi thời trên công cụ bên ngoài | Bản đồ Topology tương tác kèm Auto-Routes & tự vẽ từ kết nối thực |
| **Cấu hình máy chủ** | Sửa tay file SSH & tường lửa dễ bị khoá truy cập | Studio cấu hình trực quan `cũ → mới` kèm tự rollback chống khoá |
| **Trợ lý AI tích hợp** | Copy-paste log nhạy cảm sang trình duyệt web | AI sidebar & terminal tuỳ chọn, xem trước diff, duyệt & che dữ liệu |

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/divider-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="docs/readme/divider-light.svg" />
  <img alt="" src="docs/readme/divider-dark.svg" width="100%" />
</picture>

<a id="features"></a>

## ✨ Tính năng nổi bật

### 01 · Terminal, Chia khung & Quy trình làm việc hằng ngày

<table>
  <tr>
    <td width="50%" valign="top">
      <h4>🖥️ Split Workspace &amp; Lưu bố cục</h4>
      <p>Chia dọc hoặc ngang bất kỳ tab nào thành nhiều khung SSH và shell cục bộ song song. Lưu và khôi phục toàn bộ bố cục tab mà không lưu mật khẩu.</p>
      <h4>⌘K Kết nối nhanh &amp; Tìm nâng cao</h4>
      <p>Kết nối tức thì qua <strong>Bảng lệnh nhanh</strong> bằng cú pháp <code>user@host:port</code> hoặc <code>ssh ...</code>. Tìm kiếm scrollback hỗ trợ phân biệt hoa/thường (<code>Aa</code>), nguyên từ (<code>\b</code>) và regex (<code>.*</code>).</p>
    </td>
    <td width="50%" valign="top">
      <h4>🔄 Phiên bền vững &amp; Nhật ký phiên</h4>
      <p>Làm việc liên tục với tự động kết nối lại (giữ nguyên scrollback), tuỳ chọn tự gắn phiên <code>tmux</code>, <strong>Tô sáng từ khoá</strong> tuỳ chỉnh (<code>ERROR</code>, <code>WARN</code>, <code>FATAL</code>, <code>PROD</code>) và trình xem <strong>Session Logs</strong> hỗ trợ tìm kiếm toàn văn.</p>
      <h4>🗂️ Thư mục lồng nhau &amp; Ghi chú máy</h4>
      <p>Tổ chức server theo thư mục lồng nhau, cập nhật hàng loạt bằng <strong>Bulk Edit</strong> và lưu <strong>Ghi chú Markdown theo từng máy</strong> (checklist tương tác, dán lệnh vào terminal 1 chạm, export/import bundle).</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h4>↩️ Điều hướng Quay lại / Đi tới thống nhất</h4>
      <p>Di chuyển mượt giữa Dashboard, Machine Detail Hub, Tài nguyên, Cài đặt và các tab Terminal với lịch sử xuyên suốt (<code>Ctrl+-</code> / <code>Ctrl+⇧+-</code> trên macOS, <code>Alt+[</code> / <code>Alt+]</code> trên Windows/Linux), nút quay lại theo ngữ cảnh và giữ nguyên trạng thái từng màn hình.</p>
    </td>
    <td width="50%" valign="top">
      <h4>🔄 Workspace nhóm &amp; Đồng bộ chọn lọc</h4>
      <p>Đồng bộ qua <strong>Git Repo</strong> hoặc <strong>Thư mục dùng chung</strong> với phạm vi linh hoạt (<code>Machines</code>, <code>Notes</code>, <code>Topologies</code>, <code>Snippets</code>, <code>Port Forwards</code>, <code>Layouts</code>), cửa sổ <strong>Sync Review Popover</strong> chọn lọc mục đẩy/hoàn tác, commit message tuỳ chỉnh, ghi delta và chế độ <strong>Chỉ kéo về (Pull-Only)</strong>.</p>
    </td>
  </tr>
</table>

<br />

<a id="topology"></a>

### 02 · Sơ đồ Cụm mạng (Cluster Topology Map)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/feature-topology-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="docs/readme/feature-topology-light.svg" />
  <img alt="Sơ đồ Cluster Topology tương tác với các cụm external, edge và core VPS, luồng định tuyến 1-hop nổi bật và bảng Details cùng Markdown Note" src="docs/readme/feature-topology-dark.svg" width="100%" />
</picture>

- **Sơ đồ kiến trúc mức tiến trình & Cluster:** Gom các tiến trình/container chung 1 VPS thành cluster (`vps`, `cross-vps`, `external`, `logical` kèm phụ đề CPU/RAM/IP, viền liền/nét đứt, mở SSH nhanh), hỗ trợ node `machine`, `service`, `process`, và `External` với thanh màu theo `role`, badge `runtime`/`env`, chip `:ports` và domain.
- **Điều hướng mật độ cao & Auto-Layout thông minh:** Làm việc mượt với 30–60 sơ đồ và map 130+ node / 300+ edge nhờ **1-hop highlight**, chế độ **Focus-only edges**, tự ẩn nhãn cạnh khi quá dày, **Auto-Layout** theo tầng `role` / lưới gọn nhiều cột cho cluster lớn, **Fit to Screen** tránh đè UI nổi, sidebar gom nhóm `category`, tìm kiếm toàn cục và lọc nhanh (`Có External`, `Xuyên VPS`, `Staging/Test`, `Có Note`).
- **Inspector 2 tab (Chi tiết / Ghi chú Markdown) & Xuất/Nhập:** Xem đầy đủ metadata, danh sách domain (tìm/copy nhanh), liên kết Inbound/Outbound nhảy focus, và ghi chú Markdown tự lưu cho từng Node/Edge/Group/Topology (đồng bộ qua Git, tương thích ngược hoàn toàn với file `kind: "machine"` cũ). Hỗ trợ **tự động dựng sơ đồ 1 chạm**, **Import JSON đơn/batch** và **Export SVG/PNG** theo theme.

<br />

<a id="ai-assistant"></a>

### 03 · Trợ lý AI tích hợp

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/feature-ai-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="docs/readme/feature-ai-light.svg" />
  <img alt="Trợ lý AI tích hợp với chế độ AI Sidebar và Terminal AI nhúng, ngữ cảnh đã che bí mật, bản xem trước diff, tự sao lưu và xác nhận PROD" src="docs/readme/feature-ai-dark.svg" width="100%" />
</picture>

- **Hai chế độ linh hoạt (tùy chọn bật/tắt):** Làm việc qua **AI Sidebar** (dùng mô hình cục bộ như Ollama hoặc các nhà cung cấp OpenAI, Anthropic, MiniMax) hoặc mở **Terminal AI nhúng** (Claude Code, Codex, OpenCode) có hỗ trợ đầy đủ bộ gõ tiếng Việt trên macOS.
- **Hỗ trợ thực tế cho vận hành:** Chẩn đoán lỗi từ log và số liệu máy chủ, kiểm tra log Docker/dịch vụ, soạn sửa file cấu hình, rà soát bảo mật và sắp xếp sơ đồ cụm mạng.
- **Luôn trong tầm kiểm soát:** Dữ liệu nhạy cảm được tự động che ẩn, mọi chỉnh sửa file đều có xem trước diff kèm sao lưu tự động và **Hoàn tác 1 chạm**, và các thao tác trên máy `PROD` luôn yêu cầu bạn xác nhận rõ ràng trước khi thực hiện.

<br />

### 04 · Giám sát Live, Docker, Cấu hình máy chủ & SFTP 2 cột

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/feature-ops-sftp-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="docs/readme/feature-ops-sftp-light.svg" />
  <img alt="Machine Detail Hub với vòng đo giám sát, thanh tải CPU 28 đoạn LED, Docker Compose, cấu hình an toàn và SFTP 2 cột kèm trình sửa mã tích hợp" src="docs/readme/feature-ops-sftp-dark.svg" width="100%" />
</picture>

<table>
  <tr>
    <td width="50%" valign="top">
      <h4>📊 Giám sát Live &amp; Quản lý Docker</h4>
      <p>Theo dõi tải CPU từng nhân, RAM &amp; Swap, ổ đĩa, tốc độ mạng RX/TX, nhiệt độ CPU và top tiến trình. Quản lý Docker ngay trong <strong>Machine Detail Hub</strong> của từng máy SSH với bảng gọn / thẻ, tìm kiếm, nhóm <strong>Compose stack</strong>, ngăn <strong>Container Inspect</strong> (đầy đủ ports, mounts, networks và biến môi trường tự che bí mật), stream log trực tiếp (<code>-f</code>, timestamps, lọc, tìm kiếm, tải <code>.log</code>), shell container và hộp thoại xác nhận khi xoá/dọn dẹp.</p>
      <h4>🛡️ Cấu hình máy chủ an toàn (Machine Detail Hub)</h4>
      <p>Tích hợp trực tiếp trong <strong>Machine Detail Hub</strong> của từng máy bên cạnh tab <strong>Giám sát</strong>: tab <strong>Bảo mật</strong> gom <strong>Đăng nhập SSH</strong>, <strong>Tường lửa</strong> và <strong>Tài khoản &amp; Khoá</strong> với thẻ trạng thái trực tiếp và mở khoá <code>sudo</code> thống nhất; tab <strong>Gói phần mềm</strong> nhúng sẵn <strong>Tool Installer</strong> theo máy. Mọi thay đổi đều xem trước diff <code>cũ → mới</code> kèm kiểm tra kết nối và tự hoàn tác chống khoá.</p>
    </td>
    <td width="50%" valign="top">
      <h4>📂 SFTP 2 cột &amp; Hàng đợi truyền tệp</h4>
      <p>Duyệt song song Local ↔ Remote, chọn nhiều file để Upload, Download, đổi quyền <code>chmod</code> và xoá hàng loạt. Kéo thả giữa 2 pane hoặc từ máy tính, quản lý qua <strong>Transfer Queue</strong> thu gọn (tốc độ, tiến trình, huỷ, thử lại).</p>
      <h4>🧰 Trình sửa mã tích hợp</h4>
      <p>Sửa trực tiếp file cấu hình và script từ xa ngay trong ứng dụng với tô sáng cú pháp (syntax highlighting) và phân quyền trực quan.</p>
    </td>
  </tr>
</table>

<details>
<summary><strong>▸ Danh mục trình cài đặt công cụ 1 chạm (Tool Installer)</strong></summary>

<br />

Kiểm tra các gói bảo mật & phát triển còn thiếu trên máy chủ từ xa hoặc máy cục bộ và cài đặt hàng loạt kèm tiến trình trực tiếp:
`UFW` · `Fail2ban` · `Unattended Upgrades` · `Docker` · `Git` · `Node.js` · `Nginx` · `Tailscale` · `Claude Code` · `tmux` · `ripgrep` · `htop` — và nhiều công cụ khác.

</details>

<details>
<summary><strong>▸ Bảo mật &amp; Bộ công cụ mạng chuyên sâu</strong></summary>

<br />

- **Tự động đồng bộ `~/.ssh/config`:** Nhận diện ngay danh sách host sẵn có (bao gồm `ProxyJump`) và sắp xếp khoa học theo thư mục lồng nhau hoặc thẻ màu.
- **Lưu bằng Keychain hệ thống:** Mật khẩu, passphrase và API key được lưu trong vault cục bộ mã hoá AES-256-GCM, mở khoá bằng 1 master key duy nhất lưu trong **macOS Keychain**, **Windows Credential Manager**, hoặc **Linux Secret Service**.
- **Đầy đủ đồ nghề SSH:** Tích hợp **Tạo SSH Key**, **Định danh (Identities)** dùng lại, **Jump Host (Bastion)** nhiều hop kèm nhãn lộ trình, **Proxy SOCKS5 / HTTP CONNECT**, **Port Forwarding** (`Local`, `Remote`, `Dynamic`) kèm kiểm tra sức khoẻ & tự kết nối lại, kho **Snippets có biến** (`{{var:default}}`) và **Sao lưu/Khôi phục mã hoá**.

</details>

<details>
<summary><strong>▸ CLI độc lập &amp; MCP bên ngoài (<code>sshbox</code>)</strong></summary>

<br />

- **Chạy độc lập trên mọi workspace:** Hoạt động trên **macOS, Windows và Linux** ngay cả khi đã tắt cửa sổ SSH Box. Khi bạn sửa host, resource, workspace, settings hoặc `~/.ssh/config` (thủ công hay qua CLI), cửa sổ SSH Box đang mở sẽ tự cập nhật sau ~500ms.
- **Cài đặt 1 chạm:** Vào **Cài đặt → Trợ lý AI → Cài đặt CLI** để cài `sshbox` vào `~/.local/bin/sshbox` (macOS/Linux) hoặc `%LOCALAPPDATA%\SSH Box\bin\sshbox.exe` (Windows, tự thêm vào User `PATH`).
- **Bao phủ toàn bộ tính năng:** Hỗ trợ `status`, `workspaces`, `hosts`, `exec`, `sftp`, `groups`, `tags`, `identities`, `keys`, `proxies`, `known-hosts`, `pf`, `snippets`, `docker`, `metrics`, `ps`, `logs`, `audit`, `vps`, `topology`, `sync`, `installer`, và `mcp` (thêm `--json` để xuất JSON chuẩn).
- **Chính sách Fail-Fast an toàn:** Mặc định là `standard` (chọn `read-only` / `standard` / `full` trong Cài đặt, biến `SSHBOX_POLICY`, hoặc cờ `--policy`). Không treo chờ popup UI — từ chối ngay lệnh nguy hiểm nếu thiếu `--yes` và thao tác thay đổi trên host `prod` nếu thiếu `--allow-prod`, không lộ secret/private key, tự che secret trong output và ghi chung `ai-audit.jsonl`.

```bash
sshbox hosts list --json
sshbox exec prod-api -- "uptime"
sshbox sftp ls prod-api /etc/nginx
sshbox docker ps prod-api
sshbox pf run pg-tunnel
sshbox vps probe prod-api
sshbox topology discover prod-api db-1
sshbox sync status team-workspace
sshbox installer scan prod-api
```

- **Stdio MCP Server (55 tool):** Gắn `sshbox mcp` vào Claude Code, Codex, Cursor hoặc Antigravity:

```json
{
  "mcpServers": {
    "sshbox": {
      "command": "sshbox",
      "args": ["mcp"]
    }
  }
}
```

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
  <img alt="Bộ sưu tập 6 chủ đề ứng dụng SSH Box (Obsidian, Zinc, Carbon, Midnight, Daylight, Paper), 6 màu nhấn và 8 bảng màu terminal" src="docs/readme/themes-gallery-dark.svg" width="100%" />
</picture>

<p align="center">
  <strong>Chế độ Tối / Sáng / Hệ thống</strong>
  &nbsp;·&nbsp;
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
> - **Hỏi Keychain khi cập nhật macOS:** Vì bản macOS được ký ad-hoc, mỗi lần cập nhật chỉ hỏi quyền truy cập Keychain tối đa 1 lần cho mục `vault:master-key` (chọn **Always Allow**).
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
| **Thu gọn / mở rộng thanh bên** | <kbd>⌘</kbd> <kbd>B</kbd> | <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>B</kbd> |
| **Tìm kiếm trong Terminal** | <kbd>⌘</kbd> <kbd>F</kbd> | <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>F</kbd> |
| **Quay lại / Đi tới màn hình** | <kbd>Ctrl</kbd> + <kbd>-</kbd> &nbsp;/&nbsp; <kbd>Ctrl</kbd> + <kbd>⇧</kbd> + <kbd>-</kbd> | <kbd>Alt</kbd> + <kbd>[</kbd> &nbsp;/&nbsp; <kbd>Alt</kbd> + <kbd>]</kbd> |
| **Mở Cài đặt** | <kbd>⌘</kbd> <kbd>,</kbd> | <kbd>Ctrl</kbd> + <kbd>,</kbd> |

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

Phát hành theo giấy phép [**Apache License 2.0**](LICENSE). Copyright © 2026 **Neos Nguyen** ([`@nvdnvd00`](https://github.com/nvdnvd00)).

<div align="center">
  <p>
    <a href="https://sshbox.zmon.me/vi/"><strong>Trang chủ</strong></a>
    &nbsp;·&nbsp;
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
