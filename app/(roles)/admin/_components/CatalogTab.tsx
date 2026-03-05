import type { PhaseTemplate, StepTemplate } from '../_lib/types';

type CatalogTabProps = {
  phaseTemplates: PhaseTemplate[];
  stepTemplates: StepTemplate[];
  loadingCatalog: boolean;
  onRefresh: () => void;
};

export default function CatalogTab({ phaseTemplates, stepTemplates, loadingCatalog, onRefresh }: CatalogTabProps) {
  return (
    <section className="stack">
      <article className="card">
        <div className="inline-actions spread">
          <div>
            <h3>Phase Templates ({phaseTemplates.length})</h3>
            <p className="muted">Reusable phase catalog from backend</p>
          </div>
          <button className="button button-primary" onClick={onRefresh}>
            {loadingCatalog ? 'Refreshing...' : 'Refresh'}
          </button>
        </div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Phase Template ID</th><th>Template</th><th>Phase</th><th>Order</th><th>Steps</th></tr></thead>
            <tbody>
              {phaseTemplates.length === 0 && <tr><td colSpan={5}>No phase templates found.</td></tr>}
              {phaseTemplates.map((phase) => (
                <tr key={phase.phase_template_id}>
                  <td>{phase.phase_template_id}</td><td>{phase.template_name}</td><td>{phase.name}</td><td>{phase.phase_order}</td><td>{phase.step_count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </article>

      <article className="card">
        <h3>Step Templates ({stepTemplates.length})</h3>
        <p className="muted">Reusable step catalog from backend</p>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Step Template ID</th><th>Template</th><th>Phase</th><th>Step</th><th>Order</th><th>Flags</th></tr></thead>
            <tbody>
              {stepTemplates.length === 0 && <tr><td colSpan={6}>No step templates found.</td></tr>}
              {stepTemplates.map((step) => (
                <tr key={step.step_template_id}>
                  <td>{step.step_template_id}</td><td>{step.template_name}</td><td>{step.phase_name}</td><td>{step.name}</td><td>{step.step_order}</td>
                  <td>{step.is_mandatory ? 'M' : '-'} / {step.requires_approval ? 'A' : '-'} / {step.requires_attachment ? 'ATT' : '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </article>
    </section>
  );
}
