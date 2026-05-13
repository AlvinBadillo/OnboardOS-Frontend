'use client';

import { useParams } from 'next/navigation';

import { ClientDashboard } from '../../../components/client/client-dashboard';

export default function ClientDashboardPage() {
  const { client_id } = useParams<{ client_id: string }>();
  return <ClientDashboard clientId={client_id} />;
}
