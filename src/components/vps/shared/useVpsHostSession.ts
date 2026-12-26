import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { AppI18nStrings } from "../../../i18n";
import type { VpsProbe } from "../../../types";
import { vpsErrorText } from "./errors";
import type { VpsCtx } from "./useVpsResource";

export function useVpsHostSession(
  hostId: string | null,
  shouldProbe: boolean,
  t: AppI18nStrings,
) {
  const [probes, setProbes] = useState<Record<string, VpsProbe>>({});
  // Sudo passwords stay strictly in React memory for the current session only.
  const [sudoPasswords, setSudoPasswords] = useState<Record<string, string>>({});
  const [probing, setProbing] = useState(false);
  const [probeError, setProbeError] = useState<string | null>(null);
  const [sudoModalOpen, setSudoModalOpen] = useState(false);
  const [sudoError, setSudoError] = useState<string | null>(null);

  const activeHostRef = useRef<string | null>(hostId);
  activeHostRef.current = hostId;
  const sudoPasswordsRef = useRef(sudoPasswords);
  sudoPasswordsRef.current = sudoPasswords;
  const tRef = useRef(t);
  tRef.current = t;

  const runProbe = useCallback(async (targetHostId: string, password?: string) => {
    setProbing(true);
    setProbeError(null);
    try {
      const result = await invoke<VpsProbe>("vps_probe", {
        hostId: targetHostId,
        sudoPassword: password ?? null,
      });
      setProbes((prev) => ({ ...prev, [targetHostId]: result }));
      return result;
    } catch (e) {
      if (activeHostRef.current === targetHostId) {
        setProbeError(vpsErrorText(tRef.current, e));
      }
      throw e;
    } finally {
      if (activeHostRef.current === targetHostId) {
        setProbing(false);
      }
    }
  }, []);

  useEffect(() => {
    setProbeError(null);
    setSudoError(null);
    if (!hostId || !shouldProbe || probes[hostId]) return;
    runProbe(hostId, sudoPasswordsRef.current[hostId]).catch(() => {
      // probeError is already populated when activeHostRef matches.
    });
  }, [hostId, shouldProbe, probes, runProbe]);

  const unlockSudo = useCallback(
    async (
      targetHostId: string,
      password: string,
    ): Promise<{ ok: boolean; error?: string }> => {
      if (!password) return { ok: false };
      setSudoError(null);
      try {
        const result = await runProbe(targetHostId, password);
        if (result.privilege === "none") {
          const msg = tRef.current.vpsErrSudoDenied;
          setSudoError(msg);
          return { ok: false, error: msg };
        }
        setSudoPasswords((prev) => ({ ...prev, [targetHostId]: password }));
        setSudoModalOpen(false);
        return { ok: true };
      } catch (err) {
        const msg = vpsErrorText(tRef.current, err);
        setSudoError(msg);
        return { ok: false, error: msg };
      }
    },
    [runProbe],
  );

  const probe = hostId ? probes[hostId] ?? null : null;
  const sudoPassword = hostId ? sudoPasswords[hostId] : undefined;

  const vps: VpsCtx = useMemo(
    () => ({
      hostId: hostId ?? "",
      sudoPassword,
      requestSudo: () => {
        setSudoError(null);
        setSudoModalOpen(true);
      },
      t,
    }),
    [hostId, sudoPassword, t],
  );

  return {
    probe,
    probing,
    probeError,
    sudoPassword,
    sudoModalOpen,
    setSudoModalOpen,
    sudoError,
    setSudoError,
    runProbe,
    unlockSudo,
    vps,
  };
}
