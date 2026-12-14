// Every list query uses .take(LIST_LIMIT) so one call can never read a whole table.
// TODO(production): replace with cursor pagination (.paginate() + usePaginatedQuery).
export const LIST_LIMIT = 200;
