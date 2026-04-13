import { apiClient } from './client'
import type {
  ChatConversation,
  ChatConvertToLearningResponse,
  ChatProvider,
  ChatProviderOption,
} from '../types/api'
import { getApiBaseUrl } from './client'
import { getAuthToken } from '../store/auth'

export const getChatProviders = async () => {
  const response = await apiClient.get<ChatProviderOption[]>('/chat/providers')
  return response.data
}

export const createChatConversation = async (payload: { message: string; provider: ChatProvider }) => {
  const response = await apiClient.post<ChatConversation>('/chat/conversations', payload)
  return response.data
}

export const getChatConversation = async (conversationId: number) => {
  const response = await apiClient.get<ChatConversation>(`/chat/conversations/${conversationId}`)
  return response.data
}

export const appendChatMessage = async (
  conversationId: number,
  payload: { message: string; provider?: ChatProvider },
) => {
  const response = await apiClient.post<ChatConversation>(`/chat/conversations/${conversationId}/messages`, payload)
  return response.data
}

export type ChatStreamEvent =
  | { type: 'chunk'; text: string }
  | { type: 'complete'; conversation_id: number; user_message_id: number; assistant_message_id: number }
  | { type: 'error'; detail: string }

export const streamChatMessage = async (
  conversationId: number,
  payload: { message: string; provider?: ChatProvider },
  onEvent: (event: ChatStreamEvent) => void,
  signal?: AbortSignal,
) => {
  const baseUrl = getApiBaseUrl()
  const token = getAuthToken()
  const res = await fetch(`${baseUrl}/chat/conversations/${conversationId}/messages/stream`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(payload),
    signal,
  })

  if (!res.ok) {
    let message = '请求失败，请稍后重试'
    try {
      const data = (await res.json()) as { detail?: unknown }
      if (typeof data.detail === 'string') {
        message = data.detail
      } else if (
        data.detail &&
        typeof data.detail === 'object' &&
        'message' in data.detail &&
        typeof (data.detail as { message?: unknown }).message === 'string'
      ) {
        message = (data.detail as { message: string }).message
      }
    } catch {
      // ignore
    }
    throw new Error(message)
  }

  const reader = res.body?.getReader()
  if (!reader) {
    throw new Error('无法读取流式响应')
  }
  const decoder = new TextDecoder('utf-8')
  let buffer = ''

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const parts = buffer.split('\n\n')
    buffer = parts.pop() ?? ''
    for (const part of parts) {
      const line = part
        .split('\n')
        .map((l) => l.trim())
        .find((l) => l.startsWith('data: '))
      if (!line) continue
      const raw = line.replace(/^data:\s*/, '')
      try {
        const event = JSON.parse(raw) as ChatStreamEvent
        onEvent(event)
      } catch {
        // ignore malformed chunk
      }
    }
  }
}

export const streamReplyForLatestUserMessage = async (
  conversationId: number,
  onEvent: (event: ChatStreamEvent) => void,
  signal?: AbortSignal,
) => {
  const baseUrl = getApiBaseUrl()
  const token = getAuthToken()
  const res = await fetch(`${baseUrl}/chat/conversations/${conversationId}/reply/stream`, {
    method: 'POST',
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    signal,
  })

  if (!res.ok) {
    let message = '请求失败，请稍后重试'
    try {
      const data = (await res.json()) as { detail?: unknown }
      if (typeof data.detail === 'string') {
        message = data.detail
      }
    } catch {
      // ignore
    }
    throw new Error(message)
  }

  const reader = res.body?.getReader()
  if (!reader) {
    throw new Error('无法读取流式响应')
  }
  const decoder = new TextDecoder('utf-8')
  let buffer = ''

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const parts = buffer.split('\n\n')
    buffer = parts.pop() ?? ''
    for (const part of parts) {
      const line = part
        .split('\n')
        .map((l) => l.trim())
        .find((l) => l.startsWith('data: '))
      if (!line) continue
      const raw = line.replace(/^data:\s*/, '')
      try {
        const event = JSON.parse(raw) as ChatStreamEvent
        onEvent(event)
      } catch {
        // ignore
      }
    }
  }
}

export const convertChatMessageToLearning = async (conversationId: number, messageId: number) => {
  const response = await apiClient.post<ChatConvertToLearningResponse>(
    `/chat/conversations/${conversationId}/messages/${messageId}/convert-to-learning`,
  )
  return response.data
}
