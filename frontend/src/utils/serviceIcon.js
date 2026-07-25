// Utility to determine whether a service.icon value is a react-icon name (e.g. "FiGlobe")
// or an image reference (http(s) URL or data: URL).
export const isImageIcon = (icon) => {
  if (!icon || typeof icon !== 'string') return false;
  const v = icon.trim().toLowerCase();
  return v.startsWith('http://') || v.startsWith('https://') || v.startsWith('data:');
};
