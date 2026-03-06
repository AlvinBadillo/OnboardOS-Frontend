'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';

import { useDevUser } from '../../../../components/providers/dev-user-context';
import { useToast } from '../../../../components/providers/toast-context';
import CopyIdButton from '../../../../components/ui/copy-id-button';
import { LoadingState } from '../../../../components/ui/page-states';
import { apiRequest, normalizeErrorMessage } from '../../../../lib/api';
import { formatDate } from '../../../../lib/format';
import { Client } from '../../../../types';

export default function ClientDetailPage() {
  const { client_id } = useParams<{ client_id: string }>();
  const { userId } = useDevUser();
  const { notify } = useToast();

  const [loading, setLoading] = useState(true);
  const [client, setClient] = useState<Client | null>(null);

  useEffect(() => {
    async function load() {
      setLoading(true);
      try {
        const row = await apiRequest<Client>({ path: `/clients/${client_id}`, userId });
        setClient(row);
      } catch (error) {
        const msg = normalizeErrorMessage(error);
        notify({ kind: 'error', title: msg.title, description: msg.description });
        setClient(null);
      } finally {
        setLoading(false);
      }
    }

    load();
  }, [client_id, userId, notify]);

  if (loading) return <LoadingState label="Loading client details..." />;

  if (!client) {
    return (
      <article className="card blocked">
        <h3>Client not found</h3>
        <p className="muted">Could not load client details.</p>
      </article>
    );
  }

  return (
    <section className="stack">
      <article className="card">
        <div className="inline-actions spread">
          <div>
            <h2>{client.name}</h2>
            <p className="muted">Status: {client.status}</p>
          </div>
          <div className="inline-actions">
            <CopyIdButton value={client.client_id} />
            <Link href="/admin/clients" className="button button-secondary">Back</Link>
          </div>
        </div>
      </article>

      <article className="card details-grid">
        <p><strong>Business Email:</strong> {client.business_email || '-'}</p>
        <p><strong>Primary Contact:</strong> {client.primary_contact_name || '-'}</p>
        <p><strong>Primary Contact Email:</strong> {client.primary_contact_email || '-'}</p>
        <p><strong>Phone:</strong> {client.phone_number || '-'}</p>
        <p><strong>Country / Region:</strong> {client.country_region || '-'}</p>
        <p><strong>Time Zone:</strong> {client.time_zone || '-'}</p>
        <p><strong>Billing Address:</strong> {client.billing_address || '-'}</p>
        <p><strong>Notes:</strong> {client.notes || '-'}</p>
        <p><strong>Created:</strong> {formatDate(client.created_at)}</p>
        <p><strong>Updated:</strong> {formatDate(client.updated_at)}</p>
      </article>
    </section>
  );
}
