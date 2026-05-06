import type { AuthUser } from '../types';

const ADMIN_ROLES = ['medido_admin'];
const ACCOUNT_MANAGER_ROLES = ['medido_admin', 'client_admin'];
const ONBOARDING_MANAGER_ROLES = ['medido_admin', 'medido_onboarding_manager'];
const VIEWER_ROLES = ['medido_admin', 'client_member'];
const CLIENT_ROLES = ['medido_admin'];

export function canAccessWorkspace(
  user: AuthUser | null,
  allowedRoles: string[],
  options: { allowClientLinkedUser?: boolean } = {},
) {
  if (!user) return false;
  if (options.allowClientLinkedUser && Boolean((user.client_id || '').trim())) {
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
  if (roleSet.has('medido_admin')) {
    return { href: '/admin', label: 'Medido Admin workspace' };
  }
  if (roleSet.has('client_admin')) {
    return { href: '/account-manager', label: 'Client Admin workspace' };
  }
  if (roleSet.has('medido_onboarding_manager')) {
    return { href: '/onboarding-manager', label: 'Medido Onboarding Manager workspace' };
  }
  if (roleSet.has('client_member')) {
    return { href: '/viewers', label: 'Client Member workspace' };
  }
  return null;
}

const ROLE_LABELS: Record<string, string> = {
  medido_admin: 'Medido Admin',
  medido_onboarding_manager: 'Medido Onboarding Manager',
  client_admin: 'Client Admin',
  client_member: 'Client Member',
};

export function formatRoleLabel(role: string) {
  if (ROLE_LABELS[role]) return ROLE_LABELS[role];
  return role
    .split('_')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export const workspaceAccess = {
  medidoAdmin: ADMIN_ROLES,
  clientAdmin: ACCOUNT_MANAGER_ROLES,
  medidoOnboardingManager: ONBOARDING_MANAGER_ROLES,
  clientMember: VIEWER_ROLES,
  client: CLIENT_ROLES,
};
