import { useEffect, useRef, type ReactNode } from "react";

type ModalProps = {
  labelledBy: string;
  children: ReactNode;
  onEscape?: () => void;
  className?: string;
  panelClassName?: string;
  /** Role defaults to dialog. Use alertdialog for destructive confirmation. */
  role?: "dialog" | "alertdialog";
};

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Accessible required-choice modal: focus moves inside, Tab stays inside, and Escape only closes
 * when the caller supplies onEscape (for example, a confirmation dialog).
 */
export function Modal({ labelledBy, children, onEscape, className = "", panelClassName = "", role = "dialog" }: ModalProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const escapeRef = useRef(onEscape);
  escapeRef.current = onEscape;

  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const focusables = () =>
      Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (element) => element.offsetParent !== null && !element.hasAttribute("disabled"),
      );
    const preferred = panel.querySelector<HTMLElement>("[data-autofocus]");
    (preferred ?? focusables()[0] ?? panel).focus({ preventScroll: true });

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && escapeRef.current) {
        event.preventDefault();
        escapeRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      const items = focusables();
      if (items.length === 0) {
        event.preventDefault();
        panel.focus();
        return;
      }
      const first = items[0] as HTMLElement;
      const last = items[items.length - 1] as HTMLElement;
      if (event.shiftKey && (document.activeElement === first || document.activeElement === panel)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      if (previouslyFocused && document.contains(previouslyFocused)) {
        previouslyFocused.focus({ preventScroll: true });
      }
    };
  }, []);

  return (
    <div className={`modal-backdrop animate-fade-in fixed inset-0 z-50 overflow-y-auto p-2 sm:p-4 ${className}`}>
      <div className="flex min-h-full items-center justify-center">
        <div
          ref={panelRef}
          role={role}
          aria-modal="true"
          aria-labelledby={labelledBy}
          tabIndex={-1}
          className={`paper-panel animate-dialog-in relative w-full max-w-lg outline-none ${panelClassName}`}
        >
          {children}
        </div>
      </div>
    </div>
  );
}
