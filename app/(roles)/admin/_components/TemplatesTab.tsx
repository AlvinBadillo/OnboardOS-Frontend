import TemplateCreateSection from './templates/TemplateCreateSection';
import PhaseOperationsSection from './templates/PhaseOperationsSection';
import StepOperationsSection from './templates/StepOperationsSection';

type TemplatesTabProps = {
  userId: string;
  onMessage: (message: string) => void;
  onCatalogMutation: () => void;
};

export default function TemplatesTab({ userId, onMessage, onCatalogMutation }: TemplatesTabProps) {
  return (
    <section className="stack">
      <TemplateCreateSection
        userId={userId}
        onMessage={onMessage}
        onCatalogMutation={onCatalogMutation}
      />
      <PhaseOperationsSection
        userId={userId}
        onMessage={onMessage}
        onCatalogMutation={onCatalogMutation}
      />
      <StepOperationsSection
        userId={userId}
        onMessage={onMessage}
        onCatalogMutation={onCatalogMutation}
      />
    </section>
  );
}
