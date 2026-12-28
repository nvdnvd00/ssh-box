import iconSvg from "../../docs/brand/ssh-box-icon.svg";
import heroWorkspaceDark from "../../docs/readme/hero-workspace-dark.svg";
import heroWorkspaceLight from "../../docs/readme/hero-workspace-light.svg";
import featureTopologyDark from "../../docs/readme/feature-topology-dark.svg";
import featureTopologyLight from "../../docs/readme/feature-topology-light.svg";
import featureAiDark from "../../docs/readme/feature-ai-dark.svg";
import featureAiLight from "../../docs/readme/feature-ai-light.svg";
import featureOpsSftpDark from "../../docs/readme/feature-ops-sftp-dark.svg";
import featureOpsSftpLight from "../../docs/readme/feature-ops-sftp-light.svg";
import themesGalleryDark from "../../docs/readme/themes-gallery-dark.svg";
import themesGalleryLight from "../../docs/readme/themes-gallery-light.svg";

export { iconSvg };

export const SHOWCASE_ASSETS = {
  heroWorkspace: { dark: heroWorkspaceDark, light: heroWorkspaceLight },
  featureTopology: { dark: featureTopologyDark, light: featureTopologyLight },
  featureAi: { dark: featureAiDark, light: featureAiLight },
  featureOpsSftp: { dark: featureOpsSftpDark, light: featureOpsSftpLight },
  themesGallery: { dark: themesGalleryDark, light: themesGalleryLight },
} as const;
