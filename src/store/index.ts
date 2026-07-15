import { create } from 'zustand'
import type { DebateSession, SpeakingSession } from '../types'

interface AppStore {
  // Debate
  currentDebate: DebateSession | null
  debateHistory: DebateSession[]
  setCurrentDebate: (session: DebateSession | null) => void
  addDebateToHistory: (session: DebateSession) => void

  // Speaking
  currentSpeaking: SpeakingSession | null
  speakingHistory: SpeakingSession[]
  setCurrentSpeaking: (session: SpeakingSession | null) => void
  addSpeakingToHistory: (session: SpeakingSession) => void
}

export const useAppStore = create<AppStore>((set) => ({
  currentDebate: null,
  debateHistory: [],
  setCurrentDebate: (session) => set({ currentDebate: session }),
  addDebateToHistory: (session) =>
    set((state) => ({ debateHistory: [session, ...state.debateHistory] })),

  currentSpeaking: null,
  speakingHistory: [],
  setCurrentSpeaking: (session) => set({ currentSpeaking: session }),
  addSpeakingToHistory: (session) =>
    set((state) => ({ speakingHistory: [session, ...state.speakingHistory] })),
}))
