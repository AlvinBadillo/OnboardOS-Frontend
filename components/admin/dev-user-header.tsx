'use client';

import { useDevUser } from '../providers/dev-user-context';

export default function DevUserHeader() {
  const { userId, setUserId } = useDevUser();

  return (
    <div className="dev-user-shell">
      <div className="dev-user-heading">
        <p className="dev-user-caption">Working user</p>
        <p className="dev-user-inline-note">Forwarded as `X-User-Id`</p>
      </div>
      <label className="dev-user-field" htmlFor="working-user-id">
        <input
          id="working-user-id"
          aria-label="Working User ID"
          value={userId}
          onChange={(event) => setUserId(event.target.value)}
          placeholder="Paste user UUID"
        />
      </label>
    </div>
  );
}
