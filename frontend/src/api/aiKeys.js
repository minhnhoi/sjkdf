import api from './axios';

export const listAiKeys = async () => (await api.get('/ai-keys')).data;
export const listAiProviders = async () => (await api.get('/ai-keys/providers')).data;
export const createAiKey = async (payload) => (await api.post('/ai-keys', payload)).data;
export const updateAiKey = async (id, payload) => (await api.patch(`/ai-keys/${id}`, payload)).data;
export const deleteAiKey = async (id) => (await api.delete(`/ai-keys/${id}`)).data;
export const checkAiKeyQuota = async (id) => (await api.post(`/ai-keys/${id}/check`)).data;
export const getAiConfig = async () => (await api.get('/ai-keys/config/me')).data;
export const updateAiConfig = async (payload) => (await api.put('/ai-keys/config/me', payload)).data;
