import api from './axios';

export const chatWithBee = async ({ messages, language }) => {
  const { data } = await api.post('/bee/chat', { messages, language });
  return data;
};
