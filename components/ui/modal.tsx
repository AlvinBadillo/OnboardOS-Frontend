'use client';

import { ReactNode, useEffect, useId } from 'react';

type ModalProps = {
  open: boolean;
  title: string;
  description?: ReactNode;
  onClose: () => void;
  children: ReactNode;
};

export default function Modal({ open, title, description, onClose, children }: ModalProps) {
  const titleId = useId();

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

  if (!open) return null;

  return (
    <div className="modal-root" role="presentation">
      <button className="modal-backdrop" type="button" aria-label={`Close ${title}`} onClick={onClose} />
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
          {children}
        </article>
      </div>
    </div>
  );
}
