import { createSession, json } from './_shared.js';
import { admitAiRequest } from '../_shared/ai-usage.js';
import { isSameOrigin } from '../_shared/rate-limit.js';

export async function onRequest({ request, env = {} }) {
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  if (!isSameOrigin(request) ||
      request.headers.get('Content-Type')?.split(';')[0].trim() !== 'application/json') {
    return json({ error: '请从 MapKAI 语音访谈页面开始对话。' }, 403);
  }
  if (!env.GEMINI_API_KEY) return json({ error: '语音服务正在准备中，请稍后重试。' }, 503);
  const admission = await admitAiRequest(env, 'speakingToken', request);
  if (admission.status !== 200) {
    return json({ error: '语音服务暂时不可用，请稍后再试。' }, admission.status, admission.headers);
  }
  return createSession(env, admission);
}
