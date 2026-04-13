import { apiClient } from './client'
import type {
  AuthTokens,
  LoginRequest,
  RegisterRequest,
  UserProfile,
} from '../types/api'

export const login = async (payload: LoginRequest) => {
  const response = await apiClient.post<AuthTokens>('/auth/login', payload)
  return response.data
}

export const register = async (payload: RegisterRequest) => {
  const response = await apiClient.post<UserProfile>('/auth/register', payload)
  return response.data
}

export const getCurrentUser = async () => {
  const response = await apiClient.get<UserProfile>('/users/me')
  return response.data
}

