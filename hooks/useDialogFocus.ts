import { useEffect, type RefObject } from 'react';

const inertRefCounts = new WeakMap<HTMLElement, number>();
const previousAriaHidden = new WeakMap<HTMLElement, string | null>();
const previousInert = new WeakMap<HTMLElement, boolean>();

function acquireBackgroundInert(dialog: HTMLElement): HTMLElement[] {
  const modified: HTMLElement[] = [];
  let node: HTMLElement | null = dialog;
  while (node && node !== document.body) {
    const parent: HTMLElement | null = node.parentElement;
    if (!parent) break;
    for (const child of Array.from(parent.children)) {
      if (!(child instanceof HTMLElement)) continue;
      if (child === node) continue;
      if (child.tagName === 'SCRIPT' || child.tagName === 'STYLE') continue;
      if (child.hasAttribute('data-dialog-keep-alive')) continue;
      const count = inertRefCounts.get(child) ?? 0;
      if (count === 0) {
        previousAriaHidden.set(child, child.getAttribute('aria-hidden'));
        previousInert.set(child, child.inert);
        child.inert = true;
        child.setAttribute('aria-hidden', 'true');
      }
      inertRefCounts.set(child, count + 1);
      modified.push(child);
    }
    node = parent;
  }
  return modified;
}

function releaseBackgroundInert(elements: HTMLElement[]) {
  for (const el of elements) {
    const count = (inertRefCounts.get(el) ?? 1) - 1;
    if (count <= 0) {
      inertRefCounts.delete(el);
      const prevInert = previousInert.get(el) ?? false;
      const prevHidden = previousAriaHidden.get(el) ?? null;
      el.inert = prevInert;
      if (prevHidden === null) {
        el.removeAttribute('aria-hidden');
      } else {
        el.setAttribute('aria-hidden', prevHidden);
      }
      previousInert.delete(el);
      previousAriaHidden.delete(el);
    } else {
      inertRefCounts.set(el, count);
    }
  }
}

export const useDialogFocus = (
  isOpen: boolean,
  dialogRef: RefObject<HTMLElement | null>,
  onClose: () => void,
  initialFocusRef?: RefObject<HTMLElement | null>,
) => {
  useEffect(() => {
    if (!isOpen) return;

    const trigger = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const inertedElements = dialogRef.current ? acquireBackgroundInert(dialogRef.current) : [];

    const focusInitialControl = () => {
      const dialog = dialogRef.current;
      if (!dialog) return;
      const target =
        initialFocusRef?.current ??
        dialog.querySelector<HTMLElement>(
          '[autofocus], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ) ??
        dialog;
      target.focus();
    };

    const frame = requestAnimationFrame(focusInitialControl);

    const handleKeyDown = (event: KeyboardEvent) => {
      const dialog = dialogRef.current;
      if (dialog && (dialog.inert || dialog.closest('[inert], [aria-hidden="true"]'))) {
        return;
      }

      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }

      if (event.key !== 'Tab') return;
      if (!dialog) return;
      const focusable = Array.from(
        dialog.querySelectorAll<HTMLElement>(
          'button:not([disabled]), a[href], input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((element) => element.offsetParent !== null);

      if (focusable.length === 0) {
        event.preventDefault();
        dialog.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
      releaseBackgroundInert(inertedElements);
      if (trigger?.isConnected) trigger.focus();
    };
  }, [dialogRef, initialFocusRef, isOpen, onClose]);
};
