// One-based pagination; filters are applied before slicing.
export function pageBounds(total, requested, size) {
  const pages = Math.max(1, Math.ceil(total / size));
  const page = Math.min(pages, Math.max(1, Number.isSafeInteger(requested) ? requested : 1));
  const start = (page - 1) * size;
  return { page, pages, start, end: Math.min(start + size, total) };
}
