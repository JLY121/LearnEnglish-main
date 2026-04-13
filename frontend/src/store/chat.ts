import { create } from 'zustand'
import type { ChatConversation, ChatProvider } from '../types/api'

interface ChatState {
  provider: ChatProvider
  conversation: ChatConversation | null
  setProvider: (provider: ChatProvider) => void
  setConversation: (
    conversation: ChatConversation | null | ((prev: ChatConversation | null) => ChatConversation | null),
  ) => void
}

export const useChatStore = create<ChatState>((set) => ({
  provider: 'glm',
  conversation: null,
  setProvider: (provider) => set({ provider }),
  setConversation: (conversation) =>
    set((state) => ({
      conversation: typeof conversation === 'function' ? conversation(state.conversation) : conversation,
    })),
}))
