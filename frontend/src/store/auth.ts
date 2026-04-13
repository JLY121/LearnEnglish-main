import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { UserProfile } from '../types/api'

interface AuthState {
  token: string | null
  user: UserProfile | null
  isAuthenticated: boolean
  setSession: (token: string, user: UserProfile | null) => void
  setUser: (user: UserProfile) => void
  logout: () => void
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      token: null,
      user: null,
      isAuthenticated: false,
      setSession: (token, user) => {
        set({
          token,
          user,
          isAuthenticated: true,
        })
      },
      setUser: (user) => set({ user }),
      logout: () =>
        set({
          token: null,
          user: null,
          isAuthenticated: false,
        }),
    }),
    {
      name: 'learn-english-auth',
    },
  ),
)

export const getAuthToken = () => useAuthStore.getState().token

