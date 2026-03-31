type PaginationProps = {
  offset: number;
  limit: number;
  hasNextPage: boolean;
  onChangeOffset: (nextOffset: number) => void;
};

export default function Pagination({ offset, limit, hasNextPage, onChangeOffset }: PaginationProps) {
  const page = Math.floor(offset / limit) + 1;

  return (
    <div className="pagination-shell">
      <button
        type="button"
        className="button button-secondary"
        onClick={() => onChangeOffset(Math.max(0, offset - limit))}
        disabled={offset === 0}
      >
        Prev
      </button>
      <p className="pagination-label">Page {page}</p>
      <button
        type="button"
        className="button button-secondary"
        onClick={() => onChangeOffset(offset + limit)}
        disabled={!hasNextPage}
      >
        Next
      </button>
    </div>
  );
}
