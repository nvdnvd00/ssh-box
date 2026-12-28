import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const websiteDir = path.resolve(__dirname, "..");
const distDir = path.join(websiteDir, "dist");
const ssrDir = path.join(websiteDir, "dist-ssr");

const rootPkg = JSON.parse(
  fs.readFileSync(path.resolve(websiteDir, "../package.json"), "utf8"),
);
const version = String(rootPkg.version);

const entryPath = path.join(ssrDir, "entry-server.js");
const { render, CONTENT } = await import(pathToFileURL(entryPath).href);

const indexPath = path.join(distDir, "index.html");
const templateHtml = fs.readFileSync(indexPath, "utf8");

const SEO_START = "<!--seo-head-start-->";
const SEO_END = "<!--seo-head-end-->";
const APP_MARKER = "<!--app-html-->";

for (const marker of [APP_MARKER, SEO_START, SEO_END]) {
  if (!templateHtml.includes(marker)) {
    throw new Error(`Missing required marker in dist/index.html: ${marker}`);
  }
}

function buildViSeoHead(appVersion, viFaqItems) {
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "SoftwareApplication",
        name: "SSH Box",
        alternateName: "sshbox",
        applicationCategory: "DeveloperApplication",
        operatingSystem: "macOS, Windows, Linux",
        inLanguage: "vi",
        softwareVersion: appVersion,
        url: "https://sshbox.zmon.me/vi/",
        downloadUrl: "https://github.com/nvdnvd00/ssh-box/releases/latest",
        installUrl: "https://sshbox.zmon.me/vi/#download",
        license: "https://www.apache.org/licenses/LICENSE-2.0",
        isAccessibleForFree: true,
        offers: {
          "@type": "Offer",
          price: "0",
          priceCurrency: "USD",
        },
        author: {
          "@type": "Person",
          name: "Neos Nguyen",
          url: "https://github.com/nvdnvd00",
        },
        image: "https://sshbox.zmon.me/og-image.png",
        screenshot: "https://sshbox.zmon.me/og-image.png",
        description:
          "Ứng dụng SSH desktop nhanh, bảo mật cục bộ cho macOS, Windows và Linux với chia khung terminal, sơ đồ cụm mạng tương tác, SFTP 2 cột, giám sát Docker trực tiếp, cấu hình máy chủ an toàn, CLI độc lập, MCP server 55 công cụ và trợ lý AI tuỳ chọn.",
        featureList: [
          "Chia khung SSH và terminal cục bộ kèm lưu bố cục và tự động kết nối lại",
          "Sơ đồ cụm mạng tương tác kèm Auto-Layout và xuất SVG/PNG",
          "SFTP 2 cột kéo thả kèm hàng đợi truyền tệp và trình sửa mã tích hợp",
          "Giám sát trực tiếp CPU, RAM, Disk, RX/TX và quản lý Docker container",
          "Cấu hình máy chủ an toàn với xem trước diff và tự rollback chống khoá",
          "AI sidebar và terminal AI nhúng tuỳ chọn kèm tự động che bí mật",
          "Vault mã hoá AES-256-GCM mở khoá bằng Keychain hệ thống",
          "CLI sshbox độc lập và stdio MCP server gồm 55 công cụ",
        ],
      },
      {
        "@type": "WebSite",
        name: "SSH Box",
        url: "https://sshbox.zmon.me/",
        inLanguage: ["en", "vi"],
      },
      {
        "@type": "FAQPage",
        inLanguage: "vi",
        mainEntity: viFaqItems.map((item) => ({
          "@type": "Question",
          name: item.q,
          acceptedAnswer: {
            "@type": "Answer",
            text: item.a,
          },
        })),
      },
    ],
  };

  const jsonLdStr = JSON.stringify(jsonLd, null, 2)
    .replaceAll("<", "\\u003c")
    .split("\n")
    .map((line) => `      ${line}`)
    .join("\n");

  return `${SEO_START}
    <title>SSH Box — Ứng dụng SSH hiện đại, Sơ đồ Cụm mạng &amp; Trợ lý AI</title>
    <meta
      name="description"
      content="Ứng dụng SSH desktop miễn phí, mã nguồn mở cho macOS, Windows &amp; Linux với chia khung terminal, sơ đồ cụm mạng, SFTP 2 cột, giám sát Docker, CLI/MCP &amp; AI."
    />
    <meta
      name="keywords"
      content="ứng dụng SSH, phần mềm SSH, SSH client, SFTP client, quản lý VPS, sơ đồ cụm mạng, giám sát Docker, bảo mật VPS, MCP server, terminal AI, SSH macOS, SSH Windows, SSH Linux, Tauri, mã nguồn mở"
    />

    <link rel="canonical" href="https://sshbox.zmon.me/vi/" />
    <link rel="alternate" hreflang="en" href="https://sshbox.zmon.me/" />
    <link rel="alternate" hreflang="vi" href="https://sshbox.zmon.me/vi/" />
    <link rel="alternate" hreflang="x-default" href="https://sshbox.zmon.me/" />

    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="SSH Box" />
    <meta property="og:url" content="https://sshbox.zmon.me/vi/" />
    <meta property="og:title" content="SSH Box — Ứng dụng SSH hiện đại, Sơ đồ Cụm mạng &amp; Trợ lý AI" />
    <meta
      property="og:description"
      content="Thay thế 6 công cụ rời rạc bằng một ứng dụng desktop nhanh, bảo mật cục bộ cho macOS, Windows và Linux."
    />
    <meta property="og:image" content="https://sshbox.zmon.me/og-image.png" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content="SSH Box — Ứng dụng Quản lý SSH, Sơ đồ Cụm mạng &amp; Trợ lý AI Hiện đại" />
    <meta property="og:locale" content="vi_VN" />
    <meta property="og:locale:alternate" content="en_US" />

    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="SSH Box — Ứng dụng SSH hiện đại, Sơ đồ Cụm mạng &amp; Trợ lý AI" />
    <meta
      name="twitter:description"
      content="Thay thế 6 công cụ rời rạc bằng một ứng dụng desktop nhanh, bảo mật cục bộ cho macOS, Windows và Linux."
    />
    <meta name="twitter:image" content="https://sshbox.zmon.me/og-image.png" />
    <meta name="twitter:image:alt" content="SSH Box — Ứng dụng Quản lý SSH, Sơ đồ Cụm mạng &amp; Trợ lý AI Hiện đại" />

    <script type="application/ld+json">
${jsonLdStr}
    </script>
    ${SEO_END}`;
}

// English page: dist/index.html
const enAppHtml = render("en");
const enHtml = templateHtml
  .replace(APP_MARKER, enAppHtml)
  .replaceAll("__APP_VERSION__", version);
fs.writeFileSync(indexPath, enHtml, "utf8");

// Vietnamese page: dist/vi/index.html
const seoStartIdx = templateHtml.indexOf(SEO_START);
const seoEndIdx = templateHtml.indexOf(SEO_END) + SEO_END.length;
const viAppHtml = render("vi");
const viHtml = (
  templateHtml.slice(0, seoStartIdx) +
  buildViSeoHead(version, CONTENT.vi.faq.items) +
  templateHtml.slice(seoEndIdx)
)
  .replace('<html lang="en" class="dark">', '<html lang="vi" class="dark">')
  .replace(APP_MARKER, viAppHtml)
  .replaceAll("__APP_VERSION__", version);

const viDir = path.join(distDir, "vi");
fs.mkdirSync(viDir, { recursive: true });
fs.writeFileSync(path.join(viDir, "index.html"), viHtml, "utf8");

fs.rmSync(ssrDir, { recursive: true, force: true });
console.log(
  `Prerendered dist/index.html (${enAppHtml.length} chars) & dist/vi/index.html (${viAppHtml.length} chars) — version ${version}`,
);
