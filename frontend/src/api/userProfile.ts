import { apiClient } from './client'
import type { UserLearningProfilePayload, UserLearningProfileView } from '../types/api'

export const getUserLearningProfile = async () => {
  const response = await apiClient.get<UserLearningProfileView>('/users/me/profile')
  return response.data
}

export const updateUserLearningProfile = async (payload: UserLearningProfilePayload) => {
  const response = await apiClient.put<UserLearningProfileView>('/users/me/profile', payload)
  return response.data
}
