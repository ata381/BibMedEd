export type Fields = Map<string, string[]>;
export type Warn = (message: string) => void;

export function add(fields: Fields, key: string, value: string) {
  const clean = value.trim().replace(/\s+/g, " ");
  if (!clean) return;
  if (!fields.has(key)) fields.set(key, []);
  fields.get(key)!.push(clean);
}

export function normalizeDoi(value?: string | null) {
  const doi = value?.trim().toLowerCase().replace(/^doi:\s*/, "").replace(/^https?:\/\/(?:dx\.)?doi\.org\//, "");
  return doi && doi.length <= 255 && /^10\.\d{4,9}\/[^\s\uD800-\uDFFF]+$/u.test(doi) ? doi : null;
}
