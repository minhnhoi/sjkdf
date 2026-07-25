import api from './axios';

export const usersApi = {
  // Tra cứu hồ sơ công khai theo tên hiển thị hoặc publicId (18 chữ số)
  lookup: ({ name, publicId } = {}) =>
    api.get('/users/lookup', { params: { name, publicId } }).then((r) => r.data),
};

export default usersApi;
