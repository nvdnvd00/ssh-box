import React from "react";
import type { HostEntry } from "../types";
import type { AppLanguage } from "../themes";
import { MachineNotePanel } from "./MachineNotePanel";

interface MachineNoteDrawerProps {
  isOpen: boolean;
  host: HostEntry | null;
  language: AppLanguage;
  onSaveNote: (hostId: string, note: string) => Promise<void>;
  onPasteToTerminal?: (code: string) => void;
  onClose: () => void;
  emptyReason?: "noHost" | "unsavedHost";
}

export const MachineNoteDrawer: React.FC<MachineNoteDrawerProps> = ({
  isOpen,
  host,
  language,
  onSaveNote,
  onPasteToTerminal,
  onClose,
  emptyReason,
}) => {
  if (!isOpen) return null;

  return (
    <aside className="w-[380px] lg:w-[420px] shrink-0 border-l border-border bg-card flex flex-col h-full min-h-0">
      <MachineNotePanel
        host={host}
        language={language}
        onSaveNote={onSaveNote}
        onPasteToTerminal={onPasteToTerminal}
        onClose={onClose}
        emptyReason={emptyReason}
      />
    </aside>
  );
};
