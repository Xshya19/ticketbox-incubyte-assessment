import { ChevronLeft, ChevronRight } from 'lucide-react'

interface PaginationProps {
  page: number
  totalPages: number
  onPageChange: (page: number) => void
}

export default function Pagination({
  page,
  totalPages,
  onPageChange,
}: PaginationProps) {
  if (totalPages <= 1) return null
  const pageItems: Array<number | 'ellipsis-start' | 'ellipsis-end'> =
    totalPages <= 7
      ? Array.from({ length: totalPages }, (_, i) => i + 1)
      : page <= 4
        ? [1, 2, 3, 4, 5, 'ellipsis-end', totalPages]
        : page >= totalPages - 3
          ? [1, 'ellipsis-start', totalPages - 4, totalPages - 3, totalPages - 2, totalPages - 1, totalPages]
          : [1, 'ellipsis-start', page - 1, page, page + 1, 'ellipsis-end', totalPages]
  return (
    <nav aria-label="Pagination" className="flex max-w-full flex-wrap items-center justify-center gap-2 tabular-nums">
      <button
        type="button"
        onClick={() => onPageChange(page - 1)}
        disabled={page <= 1}
        aria-label="Previous page"
        className="tb-secondary min-w-11 px-3"
      >
        <ChevronLeft size={16} strokeWidth={2} aria-hidden="true" focusable="false" />
        <span className="max-[410px]:sr-only">Previous</span>
      </button>
      {pageItems.map((item) =>
        typeof item === 'number' ? (
          <button
            key={item}
            type="button"
            onClick={() => onPageChange(item)}
            aria-label={`Page ${item}`}
            aria-current={item === page ? 'page' : undefined}
            className={`${item === page ? 'tb-primary' : 'tb-secondary'} min-w-11 px-3 ${totalPages > 3 && item !== page ? 'max-sm:hidden' : ''}`}
          >
            {item}
          </button>
        ) : (
          <span key={item} aria-hidden="true" className="hidden px-1 text-muted sm:inline">
            …
          </span>
        ),
      )}
      <button
        type="button"
        onClick={() => onPageChange(page + 1)}
        disabled={page >= totalPages}
        aria-label="Next page"
        className="tb-secondary min-w-11 px-3"
      >
        <span className="max-[410px]:sr-only">Next</span>
        <ChevronRight size={16} strokeWidth={2} aria-hidden="true" focusable="false" />
      </button>
    </nav>
  )
}
