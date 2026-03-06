'use client';

import { useDevUser } from '../providers/dev-user-context';

export default function DevUserHeader() {
  const { userId, setUserId } = useDevUser();

  return (
    <label className="field compact">
      <span>Dev User Header (X-User-Id)</span>
      <input
        value={userId}
        onChange={(event) => setUserId(event.target.value)}
        placeholder="Paste UUID here"
      />
    </label>
  );
}
