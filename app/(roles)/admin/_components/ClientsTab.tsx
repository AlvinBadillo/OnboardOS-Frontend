import { FormEvent, useState } from 'react';

import { defaultClientForm } from '../_lib/defaults';
import { apiRequest } from '../_lib/api-client';
import type { ClientCreatePayload } from '../_lib/types';

type ClientsTabProps = {
  userId: string;
  onMessage: (message: string) => void;
};

export default function ClientsTab({ userId, onMessage }: ClientsTabProps) {
  const [clientForm, setClientForm] = useState<ClientCreatePayload>(defaultClientForm());

  async function submitClient(event: FormEvent) {
    event.preventDefault();

    try {
      const payload: ClientCreatePayload = {
        ...clientForm,
        secondary_contact_name: clientForm.secondary_contact_name || undefined,
        secondary_contact_email: clientForm.secondary_contact_email || undefined,
        time_zone: clientForm.time_zone || undefined,
        billing_address: clientForm.billing_address || undefined,
        notes: clientForm.notes || undefined,
      };

      const created = await apiRequest<{ client_id: string; name: string }>(
        '/clients',
        userId,
        'POST',
        payload,
      );

      onMessage(`Client created: ${created.name} (${created.client_id})`);
      setClientForm(defaultClientForm());
    } catch (error) {
      onMessage(error instanceof Error ? error.message : 'Client creation failed.');
    }
  }

  return (
    <section className="card">
      <h3>Create Client</h3>
      <form className="stack" onSubmit={submitClient}>
        <div className="grid-2">
          <label className="field"><span>Name *</span><input required value={clientForm.name} onChange={(e) => setClientForm({ ...clientForm, name: e.target.value })} /></label>
          <label className="field"><span>Business Email *</span><input required type="email" value={clientForm.business_email} onChange={(e) => setClientForm({ ...clientForm, business_email: e.target.value })} /></label>
          <label className="field"><span>Primary Contact Name *</span><input required value={clientForm.primary_contact_name} onChange={(e) => setClientForm({ ...clientForm, primary_contact_name: e.target.value })} /></label>
          <label className="field"><span>Primary Contact Email *</span><input required type="email" value={clientForm.primary_contact_email} onChange={(e) => setClientForm({ ...clientForm, primary_contact_email: e.target.value })} /></label>
          <label className="field"><span>Phone Number *</span><input required value={clientForm.phone_number} onChange={(e) => setClientForm({ ...clientForm, phone_number: e.target.value })} /></label>
          <label className="field"><span>Country / Region *</span><input required value={clientForm.country_region} onChange={(e) => setClientForm({ ...clientForm, country_region: e.target.value })} /></label>
          <label className="field"><span>Secondary Contact Name</span><input value={clientForm.secondary_contact_name || ''} onChange={(e) => setClientForm({ ...clientForm, secondary_contact_name: e.target.value })} /></label>
          <label className="field"><span>Secondary Contact Email</span><input type="email" value={clientForm.secondary_contact_email || ''} onChange={(e) => setClientForm({ ...clientForm, secondary_contact_email: e.target.value })} /></label>
          <label className="field"><span>Time Zone</span><input value={clientForm.time_zone || ''} onChange={(e) => setClientForm({ ...clientForm, time_zone: e.target.value })} /></label>
          <label className="field">
            <span>Status</span>
            <select value={clientForm.status} onChange={(e) => setClientForm({ ...clientForm, status: e.target.value as 'draft' | 'active' })}>
              <option value="draft">draft</option>
              <option value="active">active</option>
            </select>
          </label>
          <label className="field span-2"><span>Billing Address</span><input value={clientForm.billing_address || ''} onChange={(e) => setClientForm({ ...clientForm, billing_address: e.target.value })} /></label>
          <label className="field span-2"><span>Notes</span><textarea rows={3} value={clientForm.notes || ''} onChange={(e) => setClientForm({ ...clientForm, notes: e.target.value })} /></label>
        </div>
        <label className="checkbox-inline">
          <input type="checkbox" checked={clientForm.confirm_duplicate || false} onChange={(e) => setClientForm({ ...clientForm, confirm_duplicate: e.target.checked })} />
          confirm_duplicate
        </label>
        <div className="inline-actions"><button className="button button-primary" type="submit">Create Client</button></div>
      </form>
    </section>
  );
}
