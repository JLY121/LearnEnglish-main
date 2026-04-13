import { apiClient, getApiBaseUrl } from './client'
import { getAuthToken, useAuthStore } from '../store/auth'
import type {
  AssessmentEstimateResponse,
  AssessmentLatestResponse,
  AssessmentProfilePayload,
  AssessmentEstimateResult,
} from '../types/api'
import { logger } from '../utils/logger'

export const estimateAssessmentLevel = async (profile: AssessmentProfilePayload) => {
  const response = await apiClient.post<AssessmentEstimateResponse>('/assessment/estimate', {
    profile,
  })
  return response.data
}

export const getLatestAssessmentEstimate = async () => {
  const response = await apiClient.get<AssessmentLatestResponse>('/assessment/latest')
  return response.data
}

type StreamEvent =
  | { type: 'chunk'; text: string }
  | { type: 'complete'; estimate: AssessmentEstimateResult; profile: AssessmentProfilePayload; message: string }
  | { type: 'error'; detail: string }

export async function streamAssessmentEstimate(
  profile: AssessmentProfilePayload,
  handlers: {
    onChunk: (text: string) => void
    onComplete: (payload: {
      estimate: AssessmentEstimateResult
      profile: AssessmentProfilePayload
      message: string
    }) => void
    onError: (detail: string) => void
  },
  signal?: AbortSignal,
): Promise<void> {
  let sawComplete = false
  let didStreamContent = false
  const token = getAuthToken()
  const url = `${getApiBaseUrl()}/assessment/estimate/stream`
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ profile }),
    signal,
  })

  if (response.status === 401) {
    useAuthStore.getState().logout()
    handlers.onError('登录已过期，请重新登录')
    return
  }

  if (!response.ok) {
    let detail = '流式评估请求失败'
    try {
      const err = (await response.json()) as { detail?: string }
      if (err.detail) detail = err.detail
    } catch {
      /* ignore */
    }
    handlers.onError(detail)
    return
  }

  const reader = response.body?.getReader()
  if (!reader) {
    handlers.onError('无法读取响应流')
    return
  }

  const decoder = new TextDecoder()
  let buffer = ''

  const processLine = (line: string) => {
    const trimmed = line.trim()
    if (!trimmed.startsWith('data: ')) return
    const raw = trimmed.slice(6).trim()
    if (!raw) return
    try {
      const payload = JSON.parse(raw) as StreamEvent
      if (payload.type === 'chunk' && payload.text) {
        didStreamContent = true
        handlers.onChunk(payload.text)
      } else if (payload.type === 'complete' && 'estimate' in payload && 'profile' in payload) {
        sawComplete = true
        handlers.onComplete({
          estimate: payload.estimate,
          profile: payload.profile,
          message: 'message' in payload && typeof payload.message === 'string' ? payload.message : '',
        })
      } else if (payload.type === 'error' && 'detail' in payload && typeof payload.detail === 'string') {
        handlers.onError(payload.detail)
      }
    } catch (e) {
      logger.warn('SSE JSON parse skipped', { raw, error: e })
    }
  }

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      buffer = buffer.replace(/\r\n/g, '\n')
      const parts = buffer.split('\n\n')
      buffer = parts.pop() ?? ''
      for (const part of parts) {
        const lines = part.split('\n').filter((l) => l.trim())
        for (const line of lines) {
          processLine(line)
        }
      }
    }
    if (buffer.trim()) {
      const tail = buffer.replace(/\r\n/g, '\n')
      for (const line of tail.split('\n')) {
        processLine(line)
      }
    }
  } catch (e) {
    if (signal?.aborted) return
    handlers.onError(e instanceof Error ? e.message : '流式连接中断')
  }

  // 若未收到 complete 事件（大 JSON 分片解析失败等），且后端已成功落库，拉取最新结果以刷新 CEFR/置信度
  if (!sawComplete && !signal?.aborted && didStreamContent) {
    try {
      const data = await getLatestAssessmentEstimate()
      handlers.onComplete({
        estimate: data.estimate,
        profile: data.profile,
        message: data.message,
      })
    } catch {
      /* 404 等：无已保存结果则忽略 */
    }
  }
}
