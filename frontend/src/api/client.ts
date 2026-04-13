import axios from 'axios'
import { getAuthToken, useAuthStore } from '../store/auth'
import { logger } from '../utils/logger'

export const getApiBaseUrl = () => {
  const configuredUrl = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8000/api/v1'
  // Docker service name "backend" is reachable in containers, not directly in browser.
  if (typeof window !== 'undefined' && configuredUrl.includes('://backend:')) {
    return configuredUrl.replace('://backend:', '://localhost:')
  }
  return configuredUrl
}

const API_BASE_URL = getApiBaseUrl()
logger.info('API client initialized', { baseURL: API_BASE_URL })

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
})

apiClient.interceptors.request.use((config) => {
  const token = getAuthToken()
  const isFormDataPayload = typeof FormData !== 'undefined' && config.data instanceof FormData
  if (isFormDataPayload && config.headers) {
    // Let axios/browser set multipart boundary automatically for FormData.
    delete config.headers['Content-Type']
  }
  logger.debug('API request', {
    method: config.method,
    url: `${config.baseURL ?? ''}${config.url ?? ''}`,
    isFormDataPayload,
  })
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const statusCode = error.response?.status
    logger.error('API response error', {
      statusCode,
      url: error.config?.url,
      detail: error.response?.data?.detail,
    })
    if (statusCode === 401) {
      useAuthStore.getState().logout()
    }
    const rawDetail = error.response?.data?.detail as unknown
    const messageFromDetail =
      typeof rawDetail === 'string'
        ? rawDetail
        : rawDetail &&
            typeof rawDetail === 'object' &&
            rawDetail !== null &&
            'message' in rawDetail &&
            typeof (rawDetail as { message: unknown }).message === 'string'
          ? (rawDetail as { message: string }).message
          : '请求失败，请稍后重试'
    const normalizedError = new Error(messageFromDetail) as Error & {
      statusCode?: number
      detail?: unknown
    }
    normalizedError.statusCode = statusCode
    normalizedError.detail = rawDetail
    return Promise.reject(normalizedError)
  },
)

