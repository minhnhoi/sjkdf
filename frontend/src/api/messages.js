import api from './axios';

export const messagesApi = {
  // Feed / broadcast
  listBroadcast: (params = {}) => api.get('/messages/broadcast', { params }).then(r => r.data),
  postBroadcast: (payload) =>
    api.post('/messages/broadcast', typeof payload === 'string' ? { body: payload } : payload).then(r => r.data),
  editBroadcast: (id, payload) => api.patch(`/messages/broadcast/${id}`, payload).then(r => r.data),
  deleteBroadcast: (id) => api.delete(`/messages/broadcast/${id}`).then(r => r.data),
  pinBroadcast: (id) => api.post(`/messages/broadcast/${id}/pin`).then(r => r.data),
  markSeenBroadcast: (id) => api.post(`/messages/broadcast/${id}/seen`).then(r => r.data),
  searchBroadcast: (q) => api.get(`/messages/broadcast/search`, { params: { q } }).then(r => r.data),

  listComments: (postId) => api.get(`/messages/broadcast/${postId}/comments`).then(r => r.data),
  postComment: (postId, payload) => api.post(`/messages/broadcast/${postId}/comments`, payload).then(r => r.data),
  toggleReaction: (id, emoji) => api.post(`/messages/reactions/${id}`, { emoji }).then(r => r.data),

  // Direct
  listDirectThreads: () => api.get('/messages/direct/threads').then(r => r.data),
  listDirect: (userId) => api.get('/messages/direct', { params: userId ? { userId } : {} }).then(r => r.data),
  postDirect: (payload, toUserId) => {
    const base = typeof payload === 'string' ? { body: payload } : { ...payload };
    if (toUserId) base.toUserId = toUserId;
    return api.post('/messages/direct', base).then(r => r.data);
  },

  // Group chat
  listGroup: (params = {}) => api.get('/messages/group', { params }).then(r => r.data),
  postGroup: (payload) =>
    api.post('/messages/group', typeof payload === 'string' ? { body: payload } : payload).then(r => r.data),
  deleteGroup: (id) => api.delete(`/messages/group/${id}`).then(r => r.data),


  markRead: (channel, threadUserId) => api.post('/messages/read', { channel, threadUserId }).then(r => r.data),
  unreadCount: () => api.get('/messages/unread-count').then(r => r.data),

  // Moderation
  getModStatus: (userId) => api.get(`/messages/mod/${userId}`).then(r => r.data),
  warnUser: (userId, reason) => api.post(`/messages/mod/${userId}/warn`, { reason }).then(r => r.data),
  banUser: (userId, { amount, unit, reason }) =>
    api.post(`/messages/mod/${userId}/ban`, { amount, unit, reason }).then(r => r.data),
  unbanUser: (userId) => api.post(`/messages/mod/${userId}/unban`).then(r => r.data),
};
