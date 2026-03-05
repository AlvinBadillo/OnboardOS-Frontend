import type { AdminTab } from '../_lib/types';

type TabsNavProps = {
  activeTab: AdminTab;
  onChange: (tab: AdminTab) => void;
};

export default function TabsNav({ activeTab, onChange }: TabsNavProps) {
  return (
    <nav className="tabs">
      <button className={activeTab === 'overview' ? 'active' : ''} onClick={() => onChange('overview')}>
        Overview
      </button>
      <button className={activeTab === 'clients' ? 'active' : ''} onClick={() => onChange('clients')}>
        Clients
      </button>
      <button className={activeTab === 'templates' ? 'active' : ''} onClick={() => onChange('templates')}>
        Templates
      </button>
      <button className={activeTab === 'catalog' ? 'active' : ''} onClick={() => onChange('catalog')}>
        Catalog
      </button>
    </nav>
  );
}
