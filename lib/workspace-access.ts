import type { AuthUser } from '../types';

const ADMIN_ROLES = ['admin'];
const ACCOUNT_MANAGER_ROLES = ['admin', 'account_manager'];
const ONBOARDING_MANAGER_ROLES = ['admin', 'onboarding_manager'];
const VIEWER_ROLES = ['admin', 'viewer'];
const CLIENT_ROLES = ['admin', 'client'];

export function canAccessWorkspace(user: AuthUser | null, allowedRoles: string[]) {
  if (!user) return false;
  if (allowedRoles.includes('client') && Boolean((user.client_id || '').trim())) {
    return true;
  }
  const roleSet = new Set(user.roles || []);
  return allowedRoles.some((role) => roleSet.has(role));
}

export function workspaceForUser(user: AuthUser | null) {
  if (!user) return null;

  const clientID = (user.client_id || '').trim();
  if (clientID) {
    return { href: `/client/${clientID}`, label: 'Client workspace' };
  }

  const roleSet = new Set(user.roles || []);
  if (roleSet.has('client')) {
    return { href: '/client', label: 'Client workspace' };
  }
  if (roleSet.has('admin')) {
    return { href: '/admin', label: 'Admin workspace' };
  }
  if (roleSet.has('account_manager')) {
    return { href: '/account-manager', label: 'Account manager workspace' };
  }
  if (roleSet.has('onboarding_manager')) {
    return { href: '/onboarding-manager', label: 'Onboarding manager workspace' };
  }
  if (roleSet.has('viewer')) {
    return { href: '/viewers', label: 'Viewer workspace' };
  }
  return null;
}

export function formatRoleLabel(role: string) {
  return role
    .split('_')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export const workspaceAccess = {
  admin: ADMIN_ROLES,
  accountManager: ACCOUNT_MANAGER_ROLES,
  onboardingManager: ONBOARDING_MANAGER_ROLES,
  viewer: VIEWER_ROLES,
  client: CLIENT_ROLES,
};
