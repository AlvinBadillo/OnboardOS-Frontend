'use client';

import { useState } from 'react';

type CopyIdButtonProps = {
  value: string;
};

export default function CopyIdButton({ value }: CopyIdButtonProps) {
  const [done, setDone] = useState(false);

  return (
    <button
      type="button"
      className="button button-ghost"
      aria-label={done ? 'Copied' : 'Copy ID'}
      onClick={async () => {
        await navigator.clipboard.writeText(value);
        setDone(true);
        window.setTimeout(() => setDone(false), 1200);
      }}
    >
      <span aria-hidden="true">{done ? '✓' : '⎘'}</span>
      {done ? 'Copied' : 'Copy ID'}
    </button>
  );
}
