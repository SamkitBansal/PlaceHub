import { useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";

export function Modal({ title, onClose, children, busy = false }: {
    title: string;
    onClose: () => void;
    children: ReactNode;
    busy?: boolean;
}) {
    const ref = useRef<HTMLDialogElement>(null);
    const titleId = useId();
    useEffect(() => {
        const dialog = ref.current;
        dialog?.showModal();
        return () => dialog?.close();
    }, []);

    return (
        <dialog
            ref={ref}
            aria-labelledby={titleId}
            onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}
            className="fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-0 text-slate-950 shadow-2xl backdrop:bg-slate-950/40"
        >
            <header className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-slate-200 bg-white px-6 py-4">
                <h2 id={titleId} className="text-lg font-semibold">{title}</h2>
                <button type="button" aria-label="Close" onClick={onClose} disabled={busy}
                    className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-50">
                    <X size={20}/>
                </button>
            </header>
            <div className="p-6">{children}</div>
        </dialog>
    );
}
