import React, { useEffect, useMemo, useState } from "react";
import { Server, X } from "lucide-react";
import type {
  BulkHostPatch,
  HostEntry,
  MachineAuthMethod,
  ResourcesStoreData,
} from "../types";
import type { AppLanguage } from "../themes";
import { getI18n } from "../i18n";
import { SelectField } from "./SelectField";
import { normalizeFolderPath } from "../utils/hostFolders";

interface BulkEditHostsModalProps {
  selectedHosts: HostEntry[];
  folderOptions: { value: string; label: string }[];
  resources: ResourcesStoreData;
  language?: AppLanguage;
  onClose: () => void;
  onApply: (patch: BulkHostPatch) => Promise<void>;
}

const UNCHANGED = "__UNCHANGED__";
const CLEAR = "__CLEAR__";

export const BulkEditHostsModal: React.FC<BulkEditHostsModalProps> = ({
  selectedHosts,
  folderOptions,
  resources,
  language,
  onClose,
  onApply,
}) => {
  const t = getI18n(language);
  const [groupValue, setGroupValue] = useState("");
  const [addTags, setAddTags] = useState<string[]>([]);
  const [removeTags, setRemoveTags] = useState<string[]>([]);
  const [userValue, setUserValue] = useState("");
  const [portValue, setPortValue] = useState("");
  const [authMethod, setAuthMethod] = useState(UNCHANGED);
  const [identityId, setIdentityId] = useState(UNCHANGED);
  const [sshKeyId, setSshKeyId] = useState(UNCHANGED);
  const [proxyProfileId, setProxyProfileId] = useState(UNCHANGED);
  const [showStatus, setShowStatus] = useState(UNCHANGED);
  const [agentForwarding, setAgentForwarding] = useState(UNCHANGED);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const toggleTag = (
    name: string,
    list: string[],
    setList: (next: string[]) => void,
    other: string[],
    setOther: (next: string[]) => void,
  ) => {
    if (list.includes(name)) {
      setList(list.filter((item) => item !== name));
    } else {
      setList([...list, name]);
      if (other.includes(name)) {
        setOther(other.filter((item) => item !== name));
      }
    }
  };

  const pendingPatch = useMemo<BulkHostPatch>(() => {
    const patch: BulkHostPatch = {};
    const normGroup = normalizeFolderPath(groupValue);
    if (normGroup) patch.group = normGroup;
    if (addTags.length > 0) patch.addTags = addTags;
    if (removeTags.length > 0) patch.removeTags = removeTags;
    if (userValue.trim()) patch.user = userValue.trim();
    const parsedPort = Number.parseInt(portValue, 10);
    if (Number.isFinite(parsedPort) && parsedPort > 0 && parsedPort <= 65535) {
      patch.port = parsedPort;
    }
    if (authMethod !== UNCHANGED) {
      patch.authMethod = authMethod as MachineAuthMethod;
    }
    if (identityId !== UNCHANGED) {
      patch.identityId = identityId === CLEAR ? null : identityId;
    }
    if (sshKeyId !== UNCHANGED) {
      patch.sshKeyId = sshKeyId === CLEAR ? null : sshKeyId;
    }
    if (proxyProfileId !== UNCHANGED) {
      patch.proxyProfileId = proxyProfileId === CLEAR ? null : proxyProfileId;
    }
    if (showStatus !== UNCHANGED) {
      patch.showStatus = showStatus === "true";
    }
    if (agentForwarding !== UNCHANGED) {
      patch.agentForwarding = agentForwarding === "true";
    }
    return patch;
  }, [
    groupValue,
    addTags,
    removeTags,
    userValue,
    portValue,
    authMethod,
    identityId,
    sshKeyId,
    proxyProfileId,
    showStatus,
    agentForwarding,
  ]);

  const pendingChangeCount = Object.keys(pendingPatch).length;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pendingChangeCount === 0) return;

    setSaving(true);
    try {
      await onApply(pendingPatch);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const quickFolders = folderOptions.slice(0, 8);
  const previewHosts = selectedHosts.slice(0, 4);
  const extraCount = Math.max(0, selectedHosts.length - previewHosts.length);

  return (
    <div
      onClick={onClose}
      className="ui-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4"
    >
      <form
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
        className="ui-modal-content w-full max-w-lg max-h-[86vh] flex flex-col rounded-2xl bg-popover border border-border shadow-2xl overflow-hidden"
      >
        {/* Fixed Header */}
        <div className="px-5 py-3.5 border-b border-border shrink-0 space-y-2 bg-header/60">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-foreground">
              {t.bulkTitle.replace("{n}", String(selectedHosts.length))}
            </h3>
            <button
              type="button"
              onClick={onClose}
              className="p-1 rounded-lg hover:bg-secondary text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {previewHosts.map((h) => (
              <span
                key={h.id}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-secondary border border-border/70 text-[11px] font-mono text-foreground"
              >
                <Server className="w-2.5 h-2.5 text-primary shrink-0" />
                <span className="truncate max-w-[140px]">{h.alias || h.hostname}</span>
              </span>
            ))}
            {extraCount > 0 && (
              <span className="px-2 py-0.5 rounded-md bg-primary/15 text-primary text-[11px] font-mono font-semibold">
                +{extraCount}
              </span>
            )}
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4 space-y-4 text-xs">
          <div className="space-y-2">
            <label className="ui-label">{t.bulkMoveFolder}</label>
            <input
              type="text"
              value={groupValue}
              onChange={(e) => setGroupValue(e.target.value)}
              placeholder={`${t.bulkKeepUnchanged} (e.g. Production/EU)`}
              className="ui-input"
            />
            {quickFolders.length > 0 && (
              <div className="flex flex-wrap items-center gap-1">
                <span className="text-[10.5px] text-muted-foreground mr-0.5">
                  {t.bulkQuickFolders}
                </span>
                {quickFolders.map((opt) => {
                  const active = normalizeFolderPath(groupValue) === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() =>
                        setGroupValue(active ? "" : opt.value)
                      }
                      className={`px-2 py-0.5 rounded-md border text-[10.5px] font-medium cursor-pointer transition-colors ${
                        active
                          ? "bg-primary/15 text-primary border-primary/40"
                          : "bg-secondary/70 text-muted-foreground border-border/70 hover:text-foreground"
                      }`}
                    >
                      {opt.value}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3.5">
            <div>
              <label className="ui-label">User</label>
              <input
                type="text"
                value={userValue}
                onChange={(e) => setUserValue(e.target.value)}
                placeholder={t.bulkKeepUnchanged}
                className="ui-input"
              />
            </div>
            <div>
              <label className="ui-label">SSH Port</label>
              <input
                type="number"
                min={1}
                max={65535}
                value={portValue}
                onChange={(e) => setPortValue(e.target.value)}
                placeholder={t.bulkKeepUnchanged}
                className="ui-input"
              />
            </div>
          </div>

          {resources.tags.length > 0 && (
            <div className="space-y-2.5 p-3 rounded-xl bg-secondary/40 border border-border/70">
              <div className="text-[11px] text-muted-foreground">{t.bulkTagsHint}</div>
              <div>
                <div className="text-[11px] font-medium text-foreground mb-1.5">
                  {t.bulkAddTags}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {resources.tags.map((tag) => {
                    const active = addTags.includes(tag.name);
                    return (
                      <button
                        key={`add-${tag.id}`}
                        type="button"
                        onClick={() =>
                          toggleTag(tag.name, addTags, setAddTags, removeTags, setRemoveTags)
                        }
                        className={`px-2 py-1 rounded-full border text-[11px] cursor-pointer inline-flex items-center gap-1.5 transition-colors ${
                          active
                            ? "bg-success/15 text-success border-success/40"
                            : "bg-card text-muted-foreground border-border hover:text-foreground"
                        }`}
                      >
                        <span
                          className="w-1.5 h-1.5 rounded-full"
                          style={{ backgroundColor: tag.color }}
                        />
                        {tag.name}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-medium text-foreground mb-1.5">
                  {t.bulkRemoveTags}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {resources.tags.map((tag) => {
                    const active = removeTags.includes(tag.name);
                    return (
                      <button
                        key={`rm-${tag.id}`}
                        type="button"
                        onClick={() =>
                          toggleTag(tag.name, removeTags, setRemoveTags, addTags, setAddTags)
                        }
                        className={`px-2 py-1 rounded-full border text-[11px] cursor-pointer inline-flex items-center gap-1.5 transition-colors ${
                          active
                            ? "bg-danger/15 text-danger border-danger/40"
                            : "bg-card text-muted-foreground border-border hover:text-foreground"
                        }`}
                      >
                        <span
                          className="w-1.5 h-1.5 rounded-full"
                          style={{ backgroundColor: tag.color }}
                        />
                        {tag.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3.5">
            <div>
              <label className="ui-label">Auth Method</label>
              <SelectField
                value={authMethod}
                onChange={setAuthMethod}
                options={[
                  { value: UNCHANGED, label: t.bulkKeepUnchanged },
                  { value: "passwordOrKey", label: "Password / Key" },
                  { value: "identity", label: "Identity" },
                  { value: "keyboardInteractive", label: "Keyboard Interactive" },
                ]}
              />
            </div>
            <div>
              <label className="ui-label">Identity</label>
              <SelectField
                value={identityId}
                onChange={setIdentityId}
                options={[
                  { value: UNCHANGED, label: t.bulkKeepUnchanged },
                  { value: CLEAR, label: t.bulkNoneClear },
                  ...resources.identities.map((i) => ({
                    value: i.id,
                    label: `${i.name} (${i.userName})`,
                  })),
                ]}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3.5">
            <div>
              <label className="ui-label">SSH Key</label>
              <SelectField
                menuPlacement="top"
                value={sshKeyId}
                onChange={setSshKeyId}
                options={[
                  { value: UNCHANGED, label: t.bulkKeepUnchanged },
                  { value: CLEAR, label: t.bulkNoneClear },
                  ...resources.sshKeys.map((k) => ({
                    value: k.id,
                    label: k.name,
                  })),
                ]}
              />
            </div>
            <div>
              <label className="ui-label">Proxy Profile</label>
              <SelectField
                menuPlacement="top"
                value={proxyProfileId}
                onChange={setProxyProfileId}
                options={[
                  { value: UNCHANGED, label: t.bulkKeepUnchanged },
                  { value: CLEAR, label: t.bulkNoneClear },
                  ...resources.proxyProfiles.map((p) => ({
                    value: p.id,
                    label: p.name,
                  })),
                ]}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3.5">
            <div>
              <label className="ui-label">Dashboard Monitor</label>
              <SelectField
                menuPlacement="top"
                value={showStatus}
                onChange={setShowStatus}
                options={[
                  { value: UNCHANGED, label: t.bulkKeepUnchanged },
                  { value: "true", label: t.bulkEnable },
                  { value: "false", label: t.bulkDisable },
                ]}
              />
            </div>
            <div>
              <label className="ui-label">Agent Forwarding</label>
              <SelectField
                menuPlacement="top"
                value={agentForwarding}
                onChange={setAgentForwarding}
                options={[
                  { value: UNCHANGED, label: t.bulkKeepUnchanged },
                  { value: "true", label: t.bulkEnable },
                  { value: "false", label: t.bulkDisable },
                ]}
              />
            </div>
          </div>
        </div>

        {/* Pinned Footer */}
        <div className="px-5 py-3.5 border-t border-border bg-header/60 flex items-center justify-between gap-2.5 shrink-0 text-xs">
          <span className="text-[11px] text-muted-foreground">
            {pendingChangeCount === 0
              ? t.bulkNoChanges
              : t.bulkChangesCount.replace("{n}", String(pendingChangeCount))}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 rounded-xl bg-secondary hover:bg-accent text-foreground cursor-pointer transition-colors"
            >
              {t.termCancelBtn}
            </button>
            <button
              type="submit"
              disabled={saving || pendingChangeCount === 0}
              className="h-9 px-4 rounded-xl bg-primary text-primary-foreground font-semibold hover:opacity-90 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed transition-opacity"
            >
              {pendingChangeCount > 0
                ? t.bulkChangesCount.replace("{n}", String(pendingChangeCount))
                : t.bulkApply}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
