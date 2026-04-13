import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type {
  AssessmentEstimateResult,
  AssessmentProfilePayload,
} from '../types/api'

interface AssessmentStoreState {
  profile: AssessmentProfilePayload | null
  estimate: AssessmentEstimateResult | null
  pendingProfile: AssessmentProfilePayload | null
  streamingText: string
  streamError: string | null
  setPendingProfile: (profile: AssessmentProfilePayload) => void
  appendStreamingText: (chunk: string) => void
  setStreamError: (message: string | null) => void
  clearStreamState: () => void
  resetStreamingForRetry: () => void
  setEstimateContext: (payload: {
    profile: AssessmentProfilePayload
    estimate: AssessmentEstimateResult
  }) => void
  reset: () => void
}

const initialState = {
  profile: null,
  estimate: null,
  pendingProfile: null,
  streamingText: '',
  streamError: null,
}

export const useAssessmentStore = create<AssessmentStoreState>()(
  persist(
    (set) => ({
      ...initialState,
      setPendingProfile: (profile) =>
        set({
          pendingProfile: profile,
          streamingText: '',
          streamError: null,
        }),
      appendStreamingText: (chunk) =>
        set((state) => ({
          streamingText: state.streamingText + chunk,
        })),
      setStreamError: (message) => set({ streamError: message }),
      clearStreamState: () =>
        set({
          pendingProfile: null,
          streamingText: '',
          streamError: null,
        }),
      resetStreamingForRetry: () =>
        set({
          streamingText: '',
          streamError: null,
        }),
      setEstimateContext: ({ profile, estimate }) =>
        set({
          profile,
          estimate,
          pendingProfile: null,
          streamingText: '',
          streamError: null,
        }),
      reset: () => set(initialState),
    }),
    {
      name: 'learn-english-assessment',
      // 仅持久化 profile；estimate 由接口拉取，避免 persist 异步 rehydrate 覆盖流式刚写入的 estimate
      partialize: (state) => ({
        profile: state.profile,
      }),
    },
  ),
)
