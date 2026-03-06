export function LoadingState({ label }: { label: string }) {
  return <p className="muted">{label}</p>;
}

export function EmptyState({ label }: { label: string }) {
  return <p className="muted">{label}</p>;
}

export function ErrorState({ title, description }: { title: string; description: string }) {
  return (
    <article className="card blocked">
      <h3>{title}</h3>
      <p className="muted">{description}</p>
    </article>
  );
}
