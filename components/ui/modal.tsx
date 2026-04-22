'use client';

import { ReactNode, TouchEvent, useEffect, useId, useRef, useState, WheelEvent } from 'react';
import { createPortal } from 'react-dom';

type ModalProps = {
  open: boolean;
  title: string;
  description?: ReactNode;
  onClose: () => void;
  children: ReactNode;
};

export default function Modal({ open, title, description, onClose, children }: ModalProps) {
  const titleId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLElement>(null);
  const touchYRef = useRef<number | null>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) return undefined;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    function handleKeydown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onClose();
      }
    }

    window.addEventListener('keydown', handleKeydown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeydown);
    };
  }, [open, onClose]);

  function applyScroll(container: HTMLElement | null, deltaY: number) {
    if (!container) return false;

    const maxScrollTop = container.scrollHeight - container.clientHeight;
    if (maxScrollTop <= 0) return false;

    const nextScrollTop = Math.max(0, Math.min(maxScrollTop, container.scrollTop + deltaY));
    if (nextScrollTop === container.scrollTop) return false;

    container.scrollTop = nextScrollTop;
    return true;
  }

  function scrollOverlay(deltaY: number) {
    if (applyScroll(cardRef.current, deltaY)) {
      return true;
    }

    const root = rootRef.current;
    return applyScroll(root, deltaY);
  }

  function handleWheelCapture(event: WheelEvent<HTMLDivElement>) {
    if (scrollOverlay(event.deltaY)) {
      event.preventDefault();
    }
  }

  function handleTouchStartCapture(event: TouchEvent<HTMLDivElement>) {
    touchYRef.current = event.touches[0]?.clientY ?? null;
  }

  function handleTouchMoveCapture(event: TouchEvent<HTMLDivElement>) {
    const currentY = event.touches[0]?.clientY;
    if (currentY == null || touchYRef.current == null) return;

    const deltaY = touchYRef.current - currentY;
    touchYRef.current = currentY;

    if (scrollOverlay(deltaY)) {
      event.preventDefault();
    }
  }

  function handleTouchEndCapture() {
    touchYRef.current = null;
  }

  if (!open || !mounted) return null;

  return createPortal(
    <div
      ref={rootRef}
      className="modal-root"
      role="presentation"
      onWheelCapture={handleWheelCapture}
      onTouchStartCapture={handleTouchStartCapture}
      onTouchMoveCapture={handleTouchMoveCapture}
      onTouchEndCapture={handleTouchEndCapture}
    >
      <button className="modal-backdrop" type="button" aria-label="Dismiss modal" onClick={onClose} />
      <div className="modal-shell" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <article ref={cardRef} className="card modal-card">
          <div className="modal-header">
            <div className="workspace-section-heading">
              <h3 id={titleId}>{title}</h3>
              {description ? <p className="workspace-section-copy">{description}</p> : null}
            </div>
            <button className="button button-ghost modal-close" type="button" onClick={onClose}>
              Close
            </button>
          </div>
          <div className="modal-body">
            {children}
          </div>
        </article>
      </div>
    </div>,
    document.body,
  );
}
