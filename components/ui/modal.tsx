'use client';

import { ReactNode, useEffect, useId, useState } from 'react';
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

  if (!open || !mounted) return null;

  return createPortal(
    <div className="modal-root" role="presentation">
      <button className="modal-backdrop" type="button" aria-label="Dismiss modal" onClick={onClose} />
      <div className="modal-shell" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <article className="card modal-card">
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
