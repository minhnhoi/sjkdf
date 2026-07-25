import api from './axios';

export const accountsApi = {
  checkDuplicate: (serviceId, identifier, excludeId) =>
    api.get('/accounts/check-duplicate', { params: { serviceId, identifier, excludeId } })
      .then(r => r.data),

  updateStatus: (id, status) =>
    api.put(`/accounts/${id}`, { status }).then(r => r.data),

  saveImap: (id, payload) =>
    api.post(`/accounts/${id}/imap`, payload).then(r => r.data),

  testImap: (id, payload) =>
    api.post(`/accounts/${id}/imap/test`, payload || {}).then(r => r.data),

  getOtp: (id) => api.post(`/accounts/${id}/otp`).then(r => r.data),

  saveTwofa: (id, payload) =>
    api.post(`/accounts/${id}/twofa`, payload || {}).then(r => r.data),
  getTwofaCode: (id) =>
    api.post(`/accounts/${id}/twofa/code`).then(r => r.data),

  listMails: (id, params = {}) => {
    const { limit = 30, senders } = typeof params === 'number' ? { limit: params } : params;
    return api.get(`/accounts/${id}/mails`, { params: { limit, senders } }).then(r => r.data);
  },

  getMail: (id, uid) =>
    api.get(`/accounts/${id}/mails/${uid}`).then(r => r.data),

  claim:   (id) => api.post(`/accounts/${id}/claim`).then(r => r.data),
  release: (id) => api.post(`/accounts/${id}/release`).then(r => r.data),
  listMyClaims: () => api.get('/accounts/mine').then(r => r.data),

  addProject:    (id, name)             => api.post(`/accounts/${id}/projects`, { name }).then(r => r.data),
  updateProject: (id, projectId, name)  => api.put(`/accounts/${id}/projects/${projectId}`, { name }).then(r => r.data),
  deleteProject: (id, projectId)        => api.delete(`/accounts/${id}/projects/${projectId}`).then(r => r.data),
};
