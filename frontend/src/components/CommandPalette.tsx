import React, { useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";

export interface PaletteCommand {
  id: string;
  label: string;
  hint?: string;
  shortcut?: string;
  action: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  commands: PaletteCommand[];
  onClose: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  commands,
  onClose,
}) => {
  const [query, setQuery] = useState("");
  const [sel, setSel] = useState(0);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter(
      (c) =>
        c.label.toLowerCase().includes(q) ||
        (c.hint || "").toLowerCase().includes(q)
    );
  }, [commands, query]);

  useEffect(() => {
    if (open) {
      setQuery("");
      setSel(0);
    }
  }, [open]);

  useEffect(() => {
    setSel((s) => Math.max(0, Math.min(s, filtered.length - 1)));
  }, [filtered.length]);

  if (!open) return null;

  return (
    <div className="palette-backdrop" onClick={onClose}>
      <div className="palette-box" onClick={(e) => e.stopPropagation()}>
        <div className="palette-input-row">
          <Search size={14} className="palette-ico" />
          <input
            className="palette-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search commands, views, or settings…"
            autoFocus
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                onClose();
              } else if (e.key === "ArrowDown") {
                e.preventDefault();
                setSel((s) => (s + 1) % Math.max(1, filtered.length));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setSel(
                  (s) =>
                    (s - 1 + Math.max(1, filtered.length)) %
                    Math.max(1, filtered.length)
                );
              } else if (e.key === "Enter") {
                e.preventDefault();
                const cmd = filtered[sel];
                if (cmd) {
                  cmd.action();
                  onClose();
                }
              }
            }}
          />
          <kbd className="palette-esc">ESC</kbd>
        </div>

        <div className="palette-list">
          {filtered.map((cmd, idx) => (
            <button
              key={cmd.id}
              className={`palette-item ${idx === sel ? "active" : ""}`}
              onMouseEnter={() => setSel(idx)}
              onClick={() => {
                cmd.action();
                onClose();
              }}
            >
              <div className="palette-item-left">
                <span className="palette-label">{cmd.label}</span>
                {cmd.hint && <span className="palette-hint">{cmd.hint}</span>}
              </div>
              {cmd.shortcut && <kbd className="palette-key">{cmd.shortcut}</kbd>}
            </button>
          ))}
          {filtered.length === 0 && (
            <div className="palette-empty">No matching command.</div>
          )}
        </div>
      </div>
    </div>
  );
};
