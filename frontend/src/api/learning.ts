import { apiClient } from './client'
import type {
  DocumentRestoreOriginalResponse,
  DocumentResultPageResponse,
  DocumentRewriteJobStatusResponse,
  DocumentRewriteStartResponse,
  DocumentTaskCreateResponse,
  DocumentTaskStatusResponse,
  DocumentViewSwitchResponse,
  LearningContent,
  LearningItem,
  TextLookupResponse,
} from '../types/api'

export const getLearningItems = async () => {
  const response = await apiClient.get<LearningItem[]>('/learning-items')
  return response.data
}

export const getLearningItemDetail = async (id: number) => {
  const response = await apiClient.get<LearningContent>(`/learning-items/${id}`)
  return response.data
}

export const createLearningItem = async (title: string) => {
  const response = await apiClient.post<LearningItem>('/learning-items', { title })
  return response.data
}

export const renameLearningItem = async (id: number, title: string) => {
  const response = await apiClient.patch<LearningItem>(`/learning-items/${id}`, { title })
  return response.data
}

export const deleteLearningItem = async (id: number) => {
  await apiClient.delete(`/learning-items/${id}`)
}

export interface CreateDocumentTaskPayload {
  sessionId?: number
  title: string
  sourceType: 'upload' | 'text'
  textContent?: string
  file?: File
}

export const createDocumentTask = async (payload: CreateDocumentTaskPayload) => {
  const formData = new FormData()
  formData.append('title', payload.title)
  formData.append('source_type', payload.sourceType)
  if (payload.sessionId) {
    formData.append('session_id', String(payload.sessionId))
  }
  if (payload.sourceType === 'text') {
    formData.append('text_content', payload.textContent ?? '')
  }
  if (payload.sourceType === 'upload' && payload.file) {
    formData.append('file', payload.file)
  }
  const response = await apiClient.post<DocumentTaskCreateResponse>('/documents/tasks', formData)
  return response.data
}

export const getDocumentTaskStatus = async (taskId: number) => {
  const response = await apiClient.get<DocumentTaskStatusResponse>(`/documents/tasks/${taskId}`)
  return response.data
}

export const getDocumentResultPage = async (taskId: number, page: number, pageSize = 200) => {
  const response = await apiClient.get<DocumentResultPageResponse>(`/documents/tasks/${taskId}/result`, {
    params: { page, page_size: pageSize },
  })
  return response.data
}

export const startDocumentRewrite = async (taskId: number) => {
  const response = await apiClient.post<DocumentRewriteStartResponse>(`/documents/tasks/${taskId}/rewrite`)
  return response.data
}

export const getDocumentRewriteJobStatus = async (taskId: number, jobId: number) => {
  const response = await apiClient.get<DocumentRewriteJobStatusResponse>(
    `/documents/tasks/${taskId}/rewrite/${jobId}`,
  )
  return response.data
}

export const restoreDocumentOriginal = async (taskId: number) => {
  const response = await apiClient.post<DocumentRestoreOriginalResponse>(
    `/documents/tasks/${taskId}/restore-original`,
  )
  return response.data
}

export const switchToRewrittenDocument = async (taskId: number) => {
  const response = await apiClient.post<DocumentViewSwitchResponse>(
    `/documents/tasks/${taskId}/switch-to-rewritten`,
  )
  return response.data
}

export const getTextLookup = async (text: string, mode: 'word' | 'sentence') => {
  const response = await apiClient.get<TextLookupResponse>('/documents/lookup', {
    params: { text, mode },
  })
  return response.data
}

