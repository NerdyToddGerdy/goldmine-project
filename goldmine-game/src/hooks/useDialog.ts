import { useEffect, useRef } from 'react';

const FOCUSABLE = 'button:not(:disabled), a[href], input, [tabindex]:not([tabindex="-1"])';

/** Moves focus into a modal dialog, keeps it there, closes on Escape and gives focus back afterwards. */
export function useDialog<T extends HTMLElement>(onClose: () => void) {
    const ref = useRef<T>(null);
    const close = useRef(onClose);
    useEffect(() => { close.current = onClose; });

    useEffect(() => {
        const dialog = ref.current;
        if (!dialog) return;
        const before = document.activeElement as HTMLElement | null;
        dialog.focus();

        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                e.preventDefault();
                close.current();
                return;
            }
            if (e.key !== 'Tab') return;
            const items = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE));
            if (items.length === 0) return;
            const first = items[0];
            const last = items[items.length - 1];
            const active = document.activeElement;
            const outside = active === dialog || !dialog.contains(active);
            if (e.shiftKey && (outside || active === first)) {
                e.preventDefault();
                last.focus();
            } else if (!e.shiftKey && (active === last || !dialog.contains(active))) {
                e.preventDefault();
                first.focus();
            }
        };
        document.addEventListener('keydown', onKeyDown);
        return () => {
            document.removeEventListener('keydown', onKeyDown);
            before?.focus();
        };
    }, []);

    return ref;
}
