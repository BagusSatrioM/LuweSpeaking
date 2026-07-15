export type DebateLevel = 'kasual' | 'akademik' | 'kompetitif'
export type DebateSide = 'pro' | 'contra'

export interface DebateMessage {
  role: 'user' | 'ai'
  content: string
  score?: number
  fallacies?: string[]
  voiceText?: string // teks pendek untuk dibacakan suara
  imageData?: string // base64 gambar user
  timestamp: Date
}

export interface DebateSession {
  id: string
  topic: string
  level: DebateLevel
  messages: DebateMessage[]
  startedAt: Date
}

export interface SpeakingMetrics {
  eyeContact: number      // 0-100
  smile: number           // 0-100
  posture: number         // 0-100
  overallVisual: number   // rata-rata ketiganya
}

export interface SpeakingSession {
  id: string
  topic: string
  transcript: string
  metrics: SpeakingMetrics
  aiFeedback: SpeakingFeedback | null
  duration: number        // detik
  startedAt: Date
}

export interface TimedSuggestion {
  timeSec: number  // detik ke berapa issue muncul
  text: string
}

export interface SpeakingFeedback {
  structure: string
  clarity: string
  suggestions: TimedSuggestion[]
  overallScore: number    // 1-10
  verbalScore: number     // 1-10
  visualScore: number     // 1-10
}
