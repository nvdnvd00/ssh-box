import React, { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ChevronDown, KeyRound, Plus, User, X } from "lucide-react";
import { AccessKeysSnapshot, LinuxAccountItem, SshKeyItem } from "../../types";
import { SelectField } from "../SelectField";
import { SettingRow } from "./shared/SettingRow";
import { StatusBadge } from "./shared/StatusBadge";
import { ConfirmButton } from "./shared/ConfirmButton";
import { ChangePreviewDialog, PendingChange } from "./shared/ChangePreviewDialog";
import { Notice } from "./shared/Notice";
import { parseVpsError, vpsErrorText } from "./shared/errors";
import { VpsResourceState, VpsStudioProps } from "./shared/useVpsResource";

type SudoMode = "none" | "noPassword" | "withPassword";
const USERNAME = /^[a-z_][a-z0-9_-]{0,30}$/;

const sudoModeOf = (a: LinuxAccountItem): SudoMode =>
  !a.hasSudo ? "none" : a.nopasswdSudo ? "noPassword" : "withPassword";

interface Pending {
  change: PendingChange;
  run: (sudoPassword: string | null) => Promise<AccessKeysSnapshot>;
}

const buttonClass =
  "shrink-0 px-3 py-1.5 rounded-xl text-xs font-medium border border-border/60 hover:bg-accent/70 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed";

export const AccessKeysStudio: React.FC<
  VpsStudioProps & {
    sshKeys: SshKeyItem[];
    resource: VpsResourceState<AccessKeysSnapshot>;
  }
> = ({ vps, probe, sshKeys, resource: res }) => {
  const { t, hostId } = vps;
  const [pending, setPending] = useState<Pending | null>(null);
  const [blocked, setBlocked] = useState<string | null>(null);
  const [applying, setApplying] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [newUser, setNewUser] = useState({
    name: "",
    mode: "none" as SudoMode,
    password: "",
  });
  const [drafts, setDrafts] = useState<
    Record<string, { mode: SudoMode; password: string; keyId: string }>
  >({});
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const initializedRef = useRef(false);

  const ctx = probe.context;
  useEffect(() => {
    if (initializedRef.current || !res.data || res.data.accounts.length === 0) return;
    initializedRef.current = true;
    const match = res.data.accounts.find((a) => a.username === ctx.loginUser);
    const defaultUser = match?.username ?? res.data.accounts[0].username;
    setExpanded(new Set([defaultUser]));
  }, [res.data, ctx.loginUser]);

  const toggleExpanded = (username: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(username)) next.delete(username);
      else next.add(username);
      return next;
    });
  };

  const { level, reason } = probe.support.access;
  const readOnly = level === "readOnly";
  const isWindows = probe.osFamily === "windows";
  const appKey = ctx.auth.kind === "key" ? ctx.auth.publicKeyBody : null;
  const modeOptions = (["none", "noPassword", "withPassword"] as SudoMode[]).map(
    (m) => ({ value: m, label: t.vpsUsersSudoModes[m] }),
  );

  const ask = (change: PendingChange, run: Pending["run"]) => {
    setBlocked(null);
    setPending({ change, run });
  };
  const apply = async () => {
    if (!pending) return;
    setApplying(true);
    try {
      const next = await pending.run(vps.sudoPassword ?? null);
      await res.mutate(async () => next);
      setPending(null);
      setDrafts({});
      if (createOpen && newUser.name) {
        setExpanded((prev) => new Set([...prev, newUser.name]));
      }
      setCreateOpen(false);
      setNewUser({ name: "", mode: "none", password: "" });
    } catch (e) {
      if (parseVpsError(e).code === "LOCKOUT_BLOCKED")
        setBlocked(vpsErrorText(t, e));
      else {
        setPending(null);
        res.failWrite(e);
      }
    } finally {
      setApplying(false);
    }
  };
  const act = (cmd: string, args: Record<string, unknown>) =>
    res.mutate((pw) =>
      invoke<AccessKeysSnapshot>(cmd, {
        hostId,
        ...args,
        sudoPassword: pw ?? null,
      }),
    );

  if (res.loading && !res.data)
    return <p className="text-sm text-muted-foreground">{t.vpsCommonLoading}</p>;
  if (!res.data)
    return res.error ? <Notice tone="danger">{res.error}</Notice> : null;

  const nameOk = USERNAME.test(newUser.name) && newUser.name !== "root";
  const passwordOk = (mode: SudoMode, pw: string) =>
    mode !== "withPassword" || (pw.length > 0 && !/[\r\n]/.test(pw));
  const passwordInput = (value: string, onChange: (v: string) => void) => (
    <input
      type="password"
      autoComplete="new-password"
      className="ui-input"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  );

  return (
    <div className="space-y-4">
      {res.error && <Notice tone="danger">{res.error}</Notice>}
      {reason && (
        <Notice tone="warn">{t.vpsUnsupportedReasons[reason] ?? reason}</Notice>
      )}

      {!readOnly && (
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-muted-foreground">
            {t.secCardAccessTitle} ({res.data.accounts.length})
          </h3>
          <button
            type="button"
            onClick={() => {
              setNewUser({ name: "", mode: "none", password: "" });
              setCreateOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-primary text-primary-foreground hover:opacity-90 cursor-pointer transition-opacity"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{t.vpsUsersCreateBtn}</span>
          </button>
        </div>
      )}

      <fieldset disabled={readOnly} className="space-y-2.5 min-w-0">
        {res.data.accounts.map((a) => {
          const isRoot = a.username === "root";
          const isCurrent = a.username === ctx.loginUser;
          const isOpen = expanded.has(a.username);
          const current = sudoModeOf(a);
          const draft = drafts[a.username] ?? {
            mode: current,
            password: "",
            keyId: "",
          };
          const setDraft = (patch: Partial<typeof draft>) =>
            setDrafts((d) => ({ ...d, [a.username]: { ...draft, ...patch } }));
          const grantKey = sshKeys.find((k) => k.id === draft.keyId);

          return (
            <section
              key={a.username}
              className="surface-card rounded-2xl overflow-hidden"
            >
              <button
                type="button"
                onClick={() => toggleExpanded(a.username)}
                className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-accent/40 transition-colors cursor-pointer"
              >
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <User className="w-4 h-4 shrink-0 text-muted-foreground" />
                  <span className="text-sm font-semibold font-mono text-foreground">
                    {a.username}
                  </span>
                  {isCurrent && (
                    <StatusBadge tone="ok">{t.vpsUsersCurrentSession}</StatusBadge>
                  )}
                  <StatusBadge tone={current === "none" ? "neutral" : "ok"}>
                    {isWindows
                      ? a.hasSudo
                        ? t.vpsPrivAdmin
                        : t.vpsPrivStandard
                      : t.vpsUsersSudoModes[current]}
                  </StatusBadge>
                  {a.locked && (
                    <StatusBadge tone="warn">{t.vpsUsersLocked}</StatusBadge>
                  )}
                </div>
                <div className="flex items-center gap-2.5 shrink-0">
                  <span className="inline-flex items-center gap-1 text-xs text-muted-foreground font-mono tabular-nums">
                    <KeyRound className="w-3.5 h-3.5" />
                    {t.vpsUsersKeysCount(a.authorizedKeys.length)}
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 text-muted-foreground transition-transform duration-200 ${
                      isOpen ? "rotate-180" : ""
                    }`}
                  />
                </div>
              </button>

              {isOpen && (
                <div className="border-t border-border/70 divide-y divide-border/60">
                  <div className="px-4 py-2 bg-header/30 text-[10.5px] font-mono font-bold uppercase tracking-wider text-muted-foreground">
                    {t.vpsUsersKeysTitle}
                  </div>
                  {a.authorizedKeys.length === 0 && (
                    <p className="px-4 py-3 text-sm text-muted-foreground">
                      {a.keysFileUnknown
                        ? t.vpsUsersKeysFileUnknown
                        : t.vpsUsersNoKeys}
                    </p>
                  )}
                  {a.authorizedKeys.map((k) => (
                    <SettingRow
                      key={k.rawLine}
                      label={k.comment || k.shortPreview}
                      directive={`${k.keyType} ${k.shortPreview}`}
                    >
                      <div className="flex items-center gap-2">
                        {appKey === k.publicKeyBody && isCurrent && (
                          <StatusBadge tone="ok">{t.vpsUsersKeyInUse}</StatusBadge>
                        )}
                        {!isRoot && (
                          <ConfirmButton
                            label={t.vpsUsersRevoke}
                            confirmLabel={t.vpsUsersRevokeConfirm}
                            cancelLabel={t.vpsCommonCancel}
                            onConfirm={() =>
                              act("vps_revoke_ssh_key", {
                                username: a.username,
                                keyBody: k.publicKeyBody,
                              }).then(() => undefined)
                            }
                          />
                        )}
                      </div>
                    </SettingRow>
                  ))}
                  {!isRoot && !isWindows && (
                    <SettingRow
                      label={t.vpsUsersGrant}
                      description={
                        sshKeys.length === 0 ? t.vpsUsersNoLocalKeys : undefined
                      }
                    >
                      {sshKeys.length > 0 && (
                        <div className="flex gap-2">
                          <SelectField
                            size="sm"
                            className="w-full sm:w-48"
                            value={draft.keyId}
                            placeholder={t.vpsUsersGrant}
                            options={sshKeys.map((k) => ({
                              value: k.id,
                              label: k.name,
                            }))}
                            onChange={(keyId) => setDraft({ keyId })}
                          />
                          <button
                            type="button"
                            disabled={!grantKey}
                            className={buttonClass}
                            onClick={() =>
                              grantKey &&
                              ask(
                                {
                                  label: `${a.username} · ${t.vpsUsersKeysTitle}`,
                                  from: "",
                                  to: grantKey.name,
                                },
                                (pw) =>
                                  invoke<AccessKeysSnapshot>(
                                    "vps_authorize_ssh_key",
                                    {
                                      hostId,
                                      username: a.username,
                                      keyLine: grantKey.publicKey,
                                      sudoPassword: pw,
                                    },
                                  ),
                              )
                            }
                          >
                            {t.vpsUsersGrantBtn}
                          </button>
                        </div>
                      )}
                    </SettingRow>
                  )}

                  {!isRoot && !isWindows && (
                    <>
                      <div className="px-4 py-2 bg-header/30 text-[10.5px] font-mono font-bold uppercase tracking-wider text-muted-foreground">
                        {t.vpsUsersPermissionsTitle}
                      </div>
                      <SettingRow label={t.vpsUsersSudo}>
                        <div className="flex flex-col gap-2 sm:items-end">
                          <SelectField
                            size="sm"
                            className="w-full sm:w-56"
                            value={draft.mode}
                            options={modeOptions}
                            onChange={(m) =>
                              setDraft({ mode: m as SudoMode })
                            }
                          />
                          {draft.mode !== current &&
                            draft.mode === "withPassword" &&
                            passwordInput(draft.password, (password) =>
                              setDraft({ password }),
                            )}
                          {draft.mode !== current && (
                            <button
                              type="button"
                              disabled={!passwordOk(draft.mode, draft.password)}
                              className={buttonClass}
                              onClick={() =>
                                ask(
                                  {
                                    label: `${a.username} · ${t.vpsUsersSudo}`,
                                    from: t.vpsUsersSudoModes[current],
                                    to: t.vpsUsersSudoModes[draft.mode],
                                  },
                                  (pw) =>
                                    invoke<AccessKeysSnapshot>(
                                      "vps_set_user_sudo",
                                      {
                                        hostId,
                                        username: a.username,
                                        sudo: draft.mode,
                                        password:
                                          draft.mode === "withPassword"
                                            ? draft.password
                                            : null,
                                        sudoPassword: pw,
                                      },
                                    ),
                                )
                              }
                            >
                              {t.vpsCommonPreviewApply}
                            </button>
                          )}
                        </div>
                      </SettingRow>
                      <SettingRow
                        label={t.vpsUsersLock}
                        description={t.vpsUsersLockHint}
                      >
                        {a.locked ? (
                          <button
                            type="button"
                            className={buttonClass}
                            onClick={() =>
                              act("vps_set_user_lock", {
                                username: a.username,
                                lock: false,
                              })
                            }
                          >
                            {t.vpsUsersUnlock}
                          </button>
                        ) : (
                          <ConfirmButton
                            label={t.vpsUsersLock}
                            confirmLabel={t.vpsUsersLockConfirm}
                            cancelLabel={t.vpsCommonCancel}
                            onConfirm={() =>
                              act("vps_set_user_lock", {
                                username: a.username,
                                lock: true,
                              }).then(() => undefined)
                            }
                          />
                        )}
                      </SettingRow>
                    </>
                  )}

                  {(isRoot || !isWindows || a.keysFile) && (
                    <div className="px-4 py-2 bg-header/20 font-mono text-[11px] text-muted-foreground break-all flex flex-wrap gap-x-3 gap-y-0.5">
                      {isRoot && <span>{t.vpsUsersRootReadOnly}</span>}
                      {!isWindows && (
                        <span>
                          uid {a.uid} · {a.shell}
                        </span>
                      )}
                      {a.keysFile && <span>{a.keysFile}</span>}
                    </div>
                  )}
                </div>
              )}
            </section>
          );
        })}
      </fieldset>

      {createOpen && !readOnly && (
        <div className="ui-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
          <div className="ui-modal-content w-full max-w-md rounded-2xl bg-popover border border-border shadow-2xl">
            <div className="px-5 py-3.5 border-b border-border flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-foreground">
                {t.vpsUsersCreateTitle}
              </h3>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="p-1 rounded-lg text-muted-foreground hover:text-foreground hover:bg-accent/70 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="px-5 py-4 space-y-3">
              <label className="block space-y-1">
                <span className="ui-label">{t.vpsUsersName}</span>
                <input
                  autoFocus
                  className="ui-input font-mono"
                  value={newUser.name}
                  onChange={(e) =>
                    setNewUser({ ...newUser, name: e.target.value })
                  }
                />
                {newUser.name && !nameOk && (
                  <span className="text-xs text-danger">
                    {t.vpsUsersInvalidName}
                  </span>
                )}
              </label>
              <label className="block space-y-1">
                <span className="ui-label">{t.vpsUsersSudo}</span>
                <SelectField
                  size="sm"
                  value={newUser.mode}
                  options={modeOptions}
                  onChange={(m) =>
                    setNewUser({ ...newUser, mode: m as SudoMode })
                  }
                />
              </label>
              {newUser.mode === "withPassword" && (
                <label className="block space-y-1">
                  <span className="ui-label">{t.vpsUsersPassword}</span>
                  {passwordInput(newUser.password, (password) =>
                    setNewUser({ ...newUser, password }),
                  )}
                </label>
              )}
            </div>
            <div className="px-5 py-3 border-t border-border flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="px-3 py-1.5 rounded-xl text-xs font-medium border border-border/60 text-muted-foreground hover:text-foreground hover:bg-accent/70 cursor-pointer"
              >
                {t.vpsCommonCancel}
              </button>
              <button
                type="button"
                disabled={!nameOk || !passwordOk(newUser.mode, newUser.password)}
                className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-primary text-primary-foreground hover:opacity-90 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                onClick={() =>
                  ask(
                    {
                      label: t.vpsUsersCreateTitle,
                      from: "",
                      to: `${newUser.name} · ${t.vpsUsersSudoModes[newUser.mode]}`,
                    },
                    (pw) =>
                      invoke<AccessKeysSnapshot>("vps_create_linux_user", {
                        hostId,
                        username: newUser.name,
                        sudo: newUser.mode,
                        password:
                          newUser.mode === "withPassword"
                            ? newUser.password
                            : null,
                        sudoPassword: pw,
                      }),
                  )
                }
              >
                {t.vpsUsersCreate}
              </button>
            </div>
          </div>
        </div>
      )}

      <ChangePreviewDialog
        t={t}
        open={!!pending}
        changes={pending ? [pending.change] : []}
        blockedReason={blocked}
        applying={applying}
        onCancel={() => setPending(null)}
        onApply={apply}
      />
    </div>
  );
};
