'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';

import { apiRequest } from '../_lib/api-client';
import type {
  AdminTab,
  DbCheckResponse,
  HealthProxyResponse,
  PhaseTemplate,
  StepTemplate,
} from '../_lib/types';
import CatalogTab from './CatalogTab';
import ClientsTab from './ClientsTab';
import OverviewTab from './OverviewTab';
import TabsNav from './TabsNav';
import TemplatesTab from './TemplatesTab';

type AdminConsoleProps = {
  backendBase: string;
  defaultUserId: string;
};

export default function AdminConsole({ backendBase, defaultUserId }: AdminConsoleProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [userId, setUserId] = useState(defaultUserId);
  const [globalMessage, setGlobalMessage] = useState('');

  const [healthStatus, setHealthStatus] = useState('Checking...');
  const [dbStatus, setDbStatus] = useState('Checking...');

  const [phaseTemplates, setPhaseTemplates] = useState<PhaseTemplate[]>([]);
  const [stepTemplates, setStepTemplates] = useState<StepTemplate[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(false);

  const tabTitle = useMemo(() => {
    if (activeTab === 'overview') return 'System Overview';
    if (activeTab === 'clients') return 'Client Creation';
    if (activeTab === 'templates') return 'Template Operations';
    return 'Template Catalog';
  }, [activeTab]);

  const refreshCatalogs = useCallback(async () => {
    setLoadingCatalog(true);
    setGlobalMessage('Refreshing catalog data...');

    try {
      const [phases, steps] = await Promise.all([
        apiRequest<PhaseTemplate[]>('/phase-templates', userId),
        apiRequest<StepTemplate[]>('/step-templates', userId),
      ]);
      setPhaseTemplates(phases);
      setStepTemplates(steps);
      setGlobalMessage(`Catalog refreshed: ${phases.length} phases and ${steps.length} steps loaded.`);
    } catch (error) {
      setGlobalMessage(error instanceof Error ? error.message : 'Unable to refresh catalogs.');
    } finally {
      setLoadingCatalog(false);
    }
  }, [userId]);

  useEffect(() => {
    const runChecks = async () => {
      try {
        const health = await fetch('/api/health').then((r) => r.json() as Promise<HealthProxyResponse>);
        setHealthStatus(health.success ? 'Online' : `Error: ${health.error}`);
      } catch (error) {
        setHealthStatus(`Error: ${error instanceof Error ? error.message : 'unknown'}`);
      }

      try {
        const dbCheck = await apiRequest<DbCheckResponse>('/db-check', userId, 'GET');
        setDbStatus(dbCheck.db === 'up' ? 'Connected' : `Down: ${dbCheck.error || 'unknown error'}`);
      } catch (error) {
        setDbStatus(`Error: ${error instanceof Error ? error.message : 'unknown'}`);
      }
    };

    runChecks();
  }, [userId]);

  useEffect(() => {
    refreshCatalogs();
  }, [refreshCatalogs]);

  return (
    <main className="app-shell">
      <header className="topbar">
        <div>
          <p className="eyebrow">Medido Health</p>
          <h1>Onboarding Admin Console</h1>
          <p className="muted">Backend: {backendBase} (via /api/backend proxy)</p>
        </div>
        <label className="field compact">
          <span>Dev User ID Header</span>
          <input value={userId} onChange={(event) => setUserId(event.target.value)} />
        </label>
      </header>

      <TabsNav activeTab={activeTab} onChange={setActiveTab} />

      <section className="hero">
        <h2>{tabTitle}</h2>
        <p>Manage onboarding setup endpoints directly with a focused admin UI.</p>
      </section>

      {globalMessage && <p className="notice">{globalMessage}</p>}

      {activeTab === 'overview' && (
        <OverviewTab
          healthStatus={healthStatus}
          dbStatus={dbStatus}
          loadingCatalog={loadingCatalog}
          onRefreshCatalog={refreshCatalogs}
          onGoClients={() => setActiveTab('clients')}
          onGoTemplates={() => setActiveTab('templates')}
        />
      )}

      {activeTab === 'clients' && (
        <ClientsTab userId={userId} onMessage={setGlobalMessage} />
      )}

      {activeTab === 'templates' && (
        <TemplatesTab userId={userId} onMessage={setGlobalMessage} onCatalogMutation={refreshCatalogs} />
      )}

      {activeTab === 'catalog' && (
        <CatalogTab
          phaseTemplates={phaseTemplates}
          stepTemplates={stepTemplates}
          loadingCatalog={loadingCatalog}
          onRefresh={refreshCatalogs}
        />
      )}
    </main>
  );
}
