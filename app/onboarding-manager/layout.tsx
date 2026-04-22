import { ReactNode } from 'react';

import ManagerShell from '../../components/manager/manager-shell';

export default function OnboardingManagerLayout({ children }: { children: ReactNode }) {
  return <ManagerShell>{children}</ManagerShell>;
}
