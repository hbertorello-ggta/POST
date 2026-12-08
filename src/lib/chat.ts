/**
 * Cliente del chat con sesiones (asistente con acceso al servidor).
 */
import { apiFetch, jsonBody } from './api';

export type ChatPart =
  | { type: 'text'; text: string }
  | { type: 'command'; command: string; output: string; exitCode: number; durationMs: number }
  | { type: 'error'; message: string };

export type ChatStatus = 'done' | 'pending' | 'error' | 'interrupted';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  parts: ChatPart[];
  status: ChatStatus;
  created_at: string;
}

export interface ChatSession {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
  messages?: number;
}

export interface ChatStatusInfo {
  enabled: boolean;
  model: string | null;
}

export async function getChatStatus(): Promise<ChatStatusInfo> {
  return apiFetch<ChatStatusInfo>('/api/chat/status');
}

export async function listChatSessions(): Promise<ChatSession[]> {
  const data = await apiFetch<{ sessions: ChatSession[] }>('/api/chat/sessions');
  return data.sessions ?? [];
}

export async function createChatSession(title?: string): Promise<ChatSession> {
  const data = await apiFetch<{ session: ChatSession }>('/api/chat/sessions', {
    method: 'POST',
    body: jsonBody(title ? { title } : {}),
  });
  return data.session;
}

export async function renameChatSession(id: string, title: string): Promise<ChatSession> {
  const data = await apiFetch<{ session: ChatSession }>('/api/chat/sessions/' + id, {
    method: 'PATCH',
    body: jsonBody({ title }),
  });
  return data.session;
}

export async function deleteChatSession(id: string): Promise<void> {
  await apiFetch('/api/chat/sessions/' + id, { method: 'DELETE' });
}

export async function listChatMessages(id: string): Promise<{ session: ChatSession; messages: ChatMessage[] }> {
  return apiFetch<{ session: ChatSession; messages: ChatMessage[] }>('/api/chat/sessions/' + id + '/messages');
}

export async function sendChatMessage(id: string, content: string): Promise<void> {
  await apiFetch('/api/chat/sessions/' + id + '/messages', {
    method: 'POST',
    body: jsonBody({ content }),
  });
}

export function hasPending(messages: ChatMessage[]): boolean {
  return messages.some((message) => message.status === 'pending');
}
