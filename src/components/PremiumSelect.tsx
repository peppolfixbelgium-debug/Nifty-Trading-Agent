import { selectPlacement } from "../lib/select-placement.js";
import { useEffect, useId, useRef, useState } from "react";

export type PremiumSelectOption = {
  value: string;
  label: string;
  hint?: string;
  disabled?: boolean;
};

type PremiumSelectProps = {
  value: string;
  options: PremiumSelectOption[];
  onChange: (value: string) => void;
  ariaLabel: string;
  className?: string;
};

export default function PremiumSelect({
  value,
  options,
  onChange,
  ariaLabel,
  className = ""
}: PremiumSelectProps) {
  const [open, setOpen] = useState(false);
  const [placement, setPlacement] = useState<ReturnType<typeof selectPlacement> | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listId = useId();
  const selected = options.find((option) => option.value === value);
  const enabled = options.some((option) => !option.disabled);
  function focusOption(last = false) {
    const items = Array.from(rootRef.current?.querySelectorAll<HTMLButtonElement>(".premium-select-option:not(:disabled)") ?? []);
    (last ? items.at(-1) : items.find((item) => item.getAttribute("aria-selected") === "true") ?? items[0])?.focus();
  }

  useEffect(() => {
    if (!open) return;
    const reposition = () => { if (triggerRef.current) setPlacement(selectPlacement(triggerRef.current.getBoundingClientRect(), {width: window.innerWidth, height: window.innerHeight})); };
    reposition();
    window.addEventListener("resize", reposition);
    window.addEventListener("scroll", reposition, true);
    const frame = window.requestAnimationFrame(() => focusOption());
    const closeOnOutsidePointer = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Node && !rootRef.current?.contains(target)) setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") { setOpen(false); triggerRef.current?.focus(); }
    };
    document.addEventListener("pointerdown", closeOnOutsidePointer);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", reposition);
      window.removeEventListener("scroll", reposition, true);
      document.removeEventListener("pointerdown", closeOnOutsidePointer);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  return (
    <div className={`premium-select ${open ? "is-open" : ""} ${className}`} ref={rootRef} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}>
      <button
        ref={triggerRef}
        type="button"
        className="premium-select-trigger"
        aria-label={ariaLabel + ": " + (selected?.label ?? "Choose an option")}
        disabled={!enabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        onClick={() => setOpen((current) => !current)}
        onKeyDown={(event) => {
          if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
          event.preventDefault();
          setOpen(true);
          if (event.key === "ArrowUp") window.requestAnimationFrame(() => focusOption(true));
        }}
      >
        <span className="premium-select-value">
          <strong>{selected?.label ?? "Choose an option"}</strong>
          {selected?.hint && <small>{selected.hint}</small>}
        </span>
        <span className="premium-select-chevron" aria-hidden="true">⌄</span>
      </button>
      {open && (
        <div className="premium-select-menu" style={placement ? {position:"fixed",right:"auto", ...placement, top:placement.top ?? "auto"} : {visibility:"hidden"}} id={listId} role="listbox" aria-label={ariaLabel}>
          {options.map((option) => (
            <button
              type="button"
              key={option.value}
              role="option"
              tabIndex={-1}
              aria-selected={option.value === value}
              aria-disabled={option.disabled ?? false}
              disabled={option.disabled}
              className={`premium-select-option ${option.value === value ? "is-selected" : ""}`}
              onClick={() => {
                onChange(option.value);
                setOpen(false);
                triggerRef.current?.focus();
              }}
              onKeyDown={(event) => {
                if (event.key === "Tab") {
                  // Continue from the trigger in normal tab order, not through every option.
                  triggerRef.current?.focus();
                  setOpen(false);
                  return;
                }
                if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
                event.preventDefault();
                const items = Array.from(rootRef.current?.querySelectorAll<HTMLButtonElement>(".premium-select-option:not(:disabled)") ?? []);
                const currentIndex = items.indexOf(event.currentTarget);
                const nextIndex = event.key === "Home" ? 0 : event.key === "End" ? items.length - 1 : (currentIndex + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
                items[nextIndex]?.focus();
              }}
            >
              <span className="premium-select-option-copy">
                <strong>{option.label}</strong>
                {option.hint && <small>{option.hint}</small>}
              </span>
              <span className="premium-select-radio" aria-hidden="true">
                {option.value === value ? "✓" : ""}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

