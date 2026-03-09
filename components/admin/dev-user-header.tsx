'use client';

import { useDevUser } from '../providers/dev-user-context';

export default function DevUserHeader() {
  const { userId, setUserId } = useDevUser();

  return (
    <label className="field compact">
      <span>Working User ID</span>
      <input
        value={userId}
        onChange={(event) => setUserId(event.target.value)}
        placeholder="Paste user UUID"
      />
    </label>
  );
}
