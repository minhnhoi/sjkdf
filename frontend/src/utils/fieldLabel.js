// Resolve the display label for a service field.
// Priority:
//   1. Admin-provided stored label (field.fieldLabel) — this ensures that when
//      the admin renames a field in Service configuration, every account card
//      that references it updates automatically.
//   2. Localized fallback under `fields.<key>` for well-known preset keys.
//   3. The raw key as last resort.
export const translateFieldLabel = (field, t) => {
  if (!field) return '';
  const key = typeof field === 'string' ? field : field.fieldKey;
  const stored = typeof field === 'string' ? '' : (field.fieldLabel || '');
  if (stored && String(stored).trim()) return stored;
  const translated = t(`fields.${key}`);
  if (translated && translated !== `fields.${key}`) return translated;
  return key || '';
};
