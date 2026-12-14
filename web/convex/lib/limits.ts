// Every list query uses .take(LIST_LIMIT) so one call can never read a whole table.
// TODO(production): replace with cursor pagination (.paginate() + usePaginatedQuery).
export const LIST_LIMIT = 200;

// Shared with the UI (character counters and hints). Enforced in validate.ts.
export const TEXT_LIMITS = {
  toolName: { min: 2, max: 60 },
  description: { min: 0, max: 500 },
  note: { min: 0, max: 280 },
  removalReason: { min: 3, max: 200 },
};

/** Counts both the first and the last day. */
export const MAX_LOAN_DAYS = 30;
