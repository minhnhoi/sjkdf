// Các nhóm quyền có thể cấp cho một tài khoản.
// Dùng chung giữa thẻ tài khoản (AccountCard) và trang duyệt quyền (AccessRequestsPage).
export const PERMISSION_CATEGORIES = [
  { key: '__account__', label: 'Tài khoản' },
  { key: '__password__', label: 'Mật khẩu' },
  { key: '__otp__', label: 'Get OTP' },
  { key: '__twofa__', label: 'Get 2FA' },
  { key: '__mail__', label: 'Get Mail' },
  { key: 'notes', label: 'Ghi chú' },
];

export const ALL_PERMISSION_KEYS = PERMISSION_CATEGORIES.map((c) => c.key);

// Yêu cầu tổng (xin quyền tổng) dùng key này
export const REQUEST_ALL_KEY = '__all__';

export const permissionLabel = (key) => {
  const found = PERMISSION_CATEGORIES.find((c) => c.key === key);
  if (found) return found.label;
  if (key === REQUEST_ALL_KEY) return 'Xin quyền tổng';
  return key;
};
