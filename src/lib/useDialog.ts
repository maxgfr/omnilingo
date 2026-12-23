import { useEffect, useRef, type RefObject } from "react";

/**
 * Keyboard behaviour of a modal window: Escape closes it, Tab stays inside, and the
 * focus goes back to where it was. Put the ref on the window itself.
 */
export function useDialog(ref: RefObject<HTMLElement | null>, open: boolean, onClose: () => void) {
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    if (!open) return;
    const before = document.activeElement;
    ref.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus();

    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        close.current();
        return;
      }
      if (e.key !== "Tab" || !ref.current) return;
      const items = [...ref.current.querySelectorAll<HTMLElement>("button, input, select, textarea, a[href]")].filter(
        (item) => !item.hasAttribute("disabled"),
      );
      if (items.length === 0) return;
      const last = items[items.length - 1];
      const outside = !ref.current.contains(document.activeElement);
      if (e.shiftKey ? outside || document.activeElement === items[0] : outside || document.activeElement === last) {
        e.preventDefault();
        (e.shiftKey ? last : items[0]).focus();
      }
    };
    document.addEventListener("keydown", handler);
    return () => {
      document.removeEventListener("keydown", handler);
      if (before instanceof HTMLElement) before.focus();
    };
  }, [open, ref]);
}
