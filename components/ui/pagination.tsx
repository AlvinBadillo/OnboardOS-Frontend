type PaginationProps = {
  offset: number;
  limit: number;
  hasNextPage: boolean;
  onChangeOffset: (nextOffset: number) => void;
};

export default function Pagination({ offset, limit, hasNextPage, onChangeOffset }: PaginationProps) {
  const page = Math.floor(offset / limit) + 1;

  return (
    <nav className="pagination-shell" aria-label="Pagination">
      <button
        type="button"
        className="pagination-button"
        onClick={() => onChangeOffset(Math.max(0, offset - limit))}
        disabled={offset === 0}
        aria-label="Go to previous page"
      >
        <span className="pagination-button-arrow" aria-hidden="true">‹</span>
        <span>Prev</span>
      </button>
      <p className="pagination-label" aria-live="polite">Page {page}</p>
      <button
        type="button"
        className="pagination-button"
        onClick={() => onChangeOffset(offset + limit)}
        disabled={!hasNextPage}
        aria-label="Go to next page"
      >
        <span>Next</span>
        <span className="pagination-button-arrow" aria-hidden="true">›</span>
      </button>
    </nav>
  );
}
