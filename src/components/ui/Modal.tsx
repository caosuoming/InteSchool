import { type ReactNode, useEffect } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { DraggableModalSurface } from "./DraggableModalSurface";

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  description?: ReactNode;
  /** 隐藏可视标题时仍为无障碍对话框提供名称。 */
  accessibleLabel?: string;
  children: ReactNode;
  footer?: ReactNode;
  size?: "sm" | "md" | "lg" | "xl" | "full";
  className?: string;
  nonModal?: boolean;
}

const sizeClass = {
  sm: "max-w-md",
  md: "max-w-xl",
  lg: "max-w-3xl",
  xl: "max-w-5xl",
  full: "max-w-[95vw] max-h-[95vh]",
};

export function Modal({
  open,
  onClose,
  title,
  description,
  accessibleLabel,
  children,
  footer,
  size = "md",
  className,
  nonModal = false,
}: ModalProps) {
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handler);
    if (!nonModal) document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", handler);
      if (!nonModal) document.body.style.overflow = "";
    };
  }, [open, onClose, nonModal]);

  if (!open) return null;

  return createPortal(
    <div className={cn("fixed inset-0 z-50 flex items-center p-4 animate-fade-in", nonModal ? "pointer-events-none justify-end" : "justify-center")}>
      {!nonModal && <div
        className="absolute inset-0 bg-ink-950/50 backdrop-blur-sm"
        onClick={onClose}
      />}
      <DraggableModalSurface
        role={nonModal ? "dialog" : undefined}
        aria-modal={nonModal ? false : undefined}
        aria-label={nonModal ? accessibleLabel ?? (typeof title === "string" ? title : undefined) : undefined}
        className={cn(
          "relative bg-paper rounded-xl shadow-2xl border border-ink-100 w-full max-h-[90vh] flex flex-col animate-scale-in",
          sizeClass[size],
          nonModal && "pointer-events-auto",
          className,
        )}
      >
        {!title && !description && (
          <>
            <div
              data-modal-drag-handle
              className="absolute inset-x-0 top-0 z-10 h-3 cursor-move touch-none select-none"
              aria-hidden="true"
            />
            <button type="button" aria-label="关闭弹窗" data-modal-drag-ignore onClick={onClose}
              className="absolute right-2 top-2 z-20 rounded-md bg-paper/90 p-1.5 text-ink-500 shadow-sm hover:bg-mist hover:text-ink-800">
              <X className="h-4 w-4" />
            </button>
          </>
        )}
        {(title || description) && (
          <div
            data-modal-drag-handle
            className="px-6 py-4 border-b border-ink-100 flex-shrink-0 cursor-move touch-none select-none"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                {title && (
                  <h3 className="font-serif text-lg font-semibold text-ink-900">{title}</h3>
                )}
                {description && (
                  <p className="text-sm text-ink-500 mt-1">{description}</p>
                )}
              </div>
              <button
                data-modal-drag-ignore
                onClick={onClose}
                className="p-1.5 rounded-md text-ink-400 hover:bg-mist hover:text-ink-700 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
        <div className="flex-1 overflow-y-auto px-6 py-4">{children}</div>
        {footer && (
          <div className="px-6 py-3 border-t border-ink-100 flex items-center justify-end gap-2 flex-shrink-0 bg-mist/40 rounded-b-xl">
            {footer}
          </div>
        )}
      </DraggableModalSurface>
    </div>,
    document.body,
  );
}

export default Modal;
