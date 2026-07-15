import { useState, useRef, useEffect, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Mic, ImagePlus, Square, Loader2, AlertCircle,
  ArrowLeft,
} from 'lucide-react'
import { getDebateResponse } from '../services/ai'
import type { DebateLevel, DebateMessage, DebateSide } from '../types'

// ── Types ────────────────────────────
interface ISpeechRecognition extends EventTarget {
  continuous: boolean
  interimResults: boolean
  lang: string
  start(): void
  stop(): void
  onstart: (() => void) | null
  onresult: ((event: SpeechRecognitionEvent) => void) | null
  onerror: ((event: SpeechRecognitionErrorEvent) => void) | null
  onend: (() => void) | null
}
interface SpeechRecognitionEvent extends Event {
  resultIndex: number
  results: SpeechRecognitionResultList
}
interface SpeechRecognitionResultList { length: number; item(i: number): SpeechRecognitionResult; [i: number]: SpeechRecognitionResult }
interface SpeechRecognitionResult { isFinal: boolean; length: number; item(i: number): SpeechRecognitionAlternative; [i: number]: SpeechRecognitionAlternative }
interface SpeechRecognitionAlternative { transcript: string; confidence: number }
interface SpeechRecognitionErrorEvent extends Event { error: string; message: string }

type AiExpression = 'start' | 'listening' | 'thinking' | 'angry' | 'confused' | 'smile' | 'satisfied'

const AI_AVATAR = '/ai-avatar.jpeg'

const LEVELS: { value: DebateLevel; label: string }[] = [
  { value: 'kasual', label: 'Kasual' },
  { value: 'akademik', label: 'Akademik' },
  { value: 'kompetitif', label: 'Kompetitif' },
]

const TOPIC_SUGGESTIONS = [
  'Media sosial lebih banyak merugikan daripada menguntungkan',
  'Kuliah tidak lagi relevan di era digital',
  'Kerja remote lebih produktif dari kantor',
  'AI akan menggantikan sebagian besar pekerjaan manusia',
]

const EXPRESSIONS: Record<AiExpression, { emoji: string; label: string }> = {
  start:      { emoji: '😐', label: 'Siap' },
  listening:  { emoji: '👂', label: 'Menyimak' },
  thinking:   { emoji: '🤔', label: 'Menganalisis...' },
  angry:      { emoji: '😠', label: 'Menekan!' },
  confused:   { emoji: '😕', label: 'Kurang yakin' },
  smile:      { emoji: '😊', label: 'Setuju' },
  satisfied:  { emoji: '😏', label: 'Poin bagus' },
}

const SIDES: { value: DebateSide; label: string; desc: string }[] = [
  { value: 'pro', label: 'PRO', desc: 'Mendukung topik' },
  { value: 'contra', label: 'KONTRA', desc: 'Menentang topik' },
]

// ── Helpers ──────────────────────────
function createRecognition() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition
  if (!SR) return null
  const r = new SR()
  r.continuous = true
  r.interimResults = true
  r.lang = 'id-ID'
  return r
}

function speakText(text: string, onDone?: () => void) {
  if (!('speechSynthesis' in window)) { onDone?.(); return }
  window.speechSynthesis.cancel()
  const u = new SpeechSynthesisUtterance(text)
  u.lang = 'id-ID'
  u.rate = 1.0
  u.pitch = 1.1
  const speak = () => {
    const voices = window.speechSynthesis.getVoices()
    const idVoice = voices.find(v => v.lang.startsWith('id'))
    if (idVoice) u.voice = idVoice
    u.onend = () => onDone?.()
    window.speechSynthesis.speak(u)
  }
  const voices = window.speechSynthesis.getVoices()
  if (voices.length > 0) { speak() }
  else {
    window.speechSynthesis.onvoiceschanged = () => {
      window.speechSynthesis.onvoiceschanged = null
      speak()
    }
    setTimeout(speak, 1000)
  }
}

function pickExpression(msg: DebateMessage, score?: number): AiExpression {
  if (!score && msg.role === 'ai') {
    const c = msg.content.toLowerCase()
    if (c.includes('salah') || c.includes('keliru') || c.includes('tidak tepat')) return 'angry'
    if (c.includes('setuju') || c.includes('benar') || c.includes('tepat')) return 'satisfied'
    if (c.includes('mungkin') || c.includes('bingung') || c.includes('tidak yakin')) return 'confused'
    if (c.includes('senang') || c.includes('bagus') || c.includes('hebat')) return 'smile'
  }
  if (score && score >= 8) return 'satisfied'
  if (score && score <= 4) return 'angry'
  return 'thinking'
}

// ── Component ────────────────────────
export default function DebatePage() {
  const navigate = useNavigate()

  // Phase
  const [phase, setPhase] = useState<'setup' | 'debate' | 'done'>('setup')
  const [topic, setTopic] = useState('')
  const [level, setLevel] = useState<DebateLevel>('akademik')
  const [side, setSide] = useState<DebateSide>('pro')

  // Debate
  const [messages, setMessages] = useState<DebateMessage[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState('')

  // Voice
  const [isRecording, setIsRecording] = useState(false)
  const [interimText, setInterimText] = useState('')
  const recogRef = useRef<ISpeechRecognition | null>(null)
  const silenceTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  // AI expression
  const [aiExpression, setAiExpression] = useState<AiExpression>('listening')
  const [isAiSpeaking, setIsAiSpeaking] = useState(false)

  // Image
  const [uploadedImage, setUploadedImage] = useState<string | null>(null)

  // Camera
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)

  const messagesEndRef = useRef<HTMLDivElement>(null)

  // ── Camera ──────────────────────────
  const startCamera = useCallback(async () => {
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: true })
      streamRef.current = s
      // element already mounted? assign immediately
      if (videoRef.current) {
        videoRef.current.srcObject = s
        videoRef.current.play().catch(console.warn)
      }
    } catch {
      setError('Kamera tidak tersedia. Tetap bisa pakai teks.')
    }
  }, [])

  // element mounts after stream ready — assign
  useEffect(() => {
    if (phase !== 'debate' || !streamRef.current) return
    const video = videoRef.current
    if (!video || video.srcObject) return
    video.srcObject = streamRef.current
    video.play().catch(err => console.warn('Autoplay blocked:', err))
  }, [phase])

  // ── Teks input manual ───────────────
  const [textInput, setTextInput] = useState('')
  const textInputRef = useRef<HTMLTextAreaElement>(null)

  // ── Submit ──────────────────────────
  const submitArgument = useCallback(async (text: string, image?: string | null) => {
    if (!text.trim() || isLoading) return
    setError('')
    setIsAiSpeaking(false)

    const userMsg: DebateMessage = {
      role: 'user', content: text.trim(),
      imageData: image || undefined, timestamp: new Date(),
    }

    const historyWithLatest = [...messages, userMsg]
    setMessages(historyWithLatest)
    setUploadedImage(null)
    setIsLoading(true)
    setAiExpression('thinking')

    try {
      const res = await getDebateResponse(topic, level, historyWithLatest, userMsg.content, side)
      const aiMsg: DebateMessage = {
        role: 'ai', content: res.counterArgument,
        voiceText: res.voiceText, score: res.score,
        fallacies: res.fallacies, timestamp: new Date(),
      }
      setMessages(p => [...p, aiMsg])
      setAiExpression(pickExpression(aiMsg, res.score))

      if (res.voiceText) {
        setIsAiSpeaking(true)
        speakText(res.voiceText, () => setIsAiSpeaking(false))
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal hubungi AI')
      setAiExpression('confused')
    } finally {
      setIsLoading(false)
    }
  }, [topic, level, side, messages, isLoading])

  // ── Voice with silence detection ────
  const startListening = useCallback(() => {
    const r = createRecognition()
    if (!r) { setError('Speech recognition tidak didukung. Pakai Chrome.'); return }

    r.onresult = (e: SpeechRecognitionEvent) => {
      let t = ''
      for (let i = e.resultIndex; i < e.results.length; i++) t += e.results[i][0].transcript
      setInterimText(t)

      if (silenceTimer.current) clearTimeout(silenceTimer.current)
      silenceTimer.current = setTimeout(() => {
        if (t.trim()) {
          setIsRecording(false)
          setInterimText('')
          submitArgument(t.trim(), uploadedImage)
        }
      }, 2000)
    }

    r.onerror = () => { setIsRecording(false); recogRef.current = null }
    r.onend = () => { setIsRecording(false) }

    recogRef.current = r
    r.start()
    setIsRecording(true)
    setAiExpression('listening')
    setError('')
  }, [uploadedImage, submitArgument])

  const stopListening = useCallback(() => {
    if (silenceTimer.current) clearTimeout(silenceTimer.current)
    recogRef.current?.stop()
    recogRef.current = null
    setIsRecording(false)
    if (interimText.trim()) {
      submitArgument(interimText.trim(), uploadedImage)
    }
    setInterimText('')
  }, [interimText, uploadedImage, submitArgument])

  const toggleMic = useCallback(() => {
    if (isRecording) { stopListening(); return }
    startListening()
  }, [isRecording, startListening, stopListening])

  // ── Image ────────────────────────────
  const handleImage = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => setUploadedImage((reader.result as string).split(',')[1])
    reader.readAsDataURL(file)
  }, [])

  // ── Scroll ───────────────────────────
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  // ── Cleanup ──────────────────────────
  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach(t => t.stop())
      window.speechSynthesis.cancel()
      recogRef.current?.stop()
      if (silenceTimer.current) clearTimeout(silenceTimer.current)
    }
  }, [])

  const formatTime = (d: Date) =>
    d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })

  const sideLabel = side === 'pro' ? 'PRO' : 'KONTRA'

  // ====================================================================
  // SETUP
  // ====================================================================
  if (phase === 'setup') {
    return (
      <div className="min-h-screen flex items-center justify-center px-4 py-16 page-enter">
        <div className="w-full max-w-xl">
          <button onClick={() => navigate('/')}
            className="back-btn mb-10"
          >
            <ArrowLeft size={16} /> Kembali
          </button>
          <h1 className="text-3xl mb-2">Debat dengan AI</h1>
          <p className="text-sm mb-8" style={{ color: 'var(--text-secondary)' }}>
            Kamu ngomong, AI jawab dengan suara. Uji argumenmu!
          </p>

          {/* Topic */}
          <div className="mb-6">
            <label className="section-label">Topik debat</label>
            <textarea
              value={topic}
              onChange={e => setTopic(e.target.value)}
              placeholder="Contoh: Media sosial lebih banyak merugikan..."
              rows={3}
              className="input resize-none"
              style={{ minHeight: '80px' }}
            />
            <div className="mt-3 flex flex-wrap gap-2">
              {TOPIC_SUGGESTIONS.map(s => (
                <button
                  key={s}
                  onClick={() => setTopic(s)}
                  className="tag"
                  style={{
                    border: '1px solid var(--border)',
                    color: 'var(--text-secondary)',
                    cursor: 'pointer',
                    transition: 'all 0.2s',
                  }}
                  onMouseEnter={e => { e.currentTarget.style.borderColor = 'var(--purple)'; e.currentTarget.style.color = 'var(--purple)' }}
                  onMouseLeave={e => { e.currentTarget.style.borderColor = 'var(--border)'; e.currentTarget.style.color = 'var(--text-secondary)' }}
                >
                  {s.length > 40 ? s.slice(0, 40) + '…' : s}
                </button>
              ))}
            </div>
          </div>

          {/* Side (Pro/Kontra) */}
          <div className="mb-6">
            <label className="section-label">Posisi kamu</label>
            <div className="grid grid-cols-2 gap-3">
              {SIDES.map(s => (
                <button
                  key={s.value}
                  onClick={() => setSide(s.value)}
                  className="p-4 rounded-xl border text-left transition-all text-sm"
                  style={{
                    borderColor: side === s.value
                      ? (s.value === 'pro' ? 'var(--success)' : 'var(--error)')
                      : 'var(--border)',
                    background: side === s.value
                      ? (s.value === 'pro' ? 'var(--success-bg)' : 'var(--error-bg)')
                      : 'transparent',
                    color: side === s.value ? 'var(--text-primary)' : 'var(--text-secondary)',
                  }}
                >
                  <p className="font-semibold">
                    {s.value === 'pro' ? '✓' : '✕'} {s.label}
                  </p>
                  <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>{s.desc}</p>
                </button>
              ))}
            </div>
          </div>

          {/* Level */}
          <div className="mb-8">
            <label className="section-label">Level lawan</label>
            <div className="grid grid-cols-3 gap-3">
              {LEVELS.map(l => (
                <button
                  key={l.value}
                  onClick={() => setLevel(l.value)}
                  className="p-4 rounded-xl border text-left transition-all text-sm"
                  style={{
                    borderColor: level === l.value ? 'var(--purple)' : 'var(--border)',
                    background: level === l.value ? 'var(--purple-bg)' : 'transparent',
                    color: level === l.value ? 'var(--purple)' : 'var(--text-secondary)',
                  }}
                >
                  <p className="font-medium">{l.label}</p>
                </button>
              ))}
            </div>
          </div>

          <button
            onClick={() => { setPhase('debate'); startCamera() }}
            disabled={!topic.trim()}
            className="btn-primary"
            style={{ background: 'var(--purple)', borderColor: 'var(--purple)' as string }}
            onMouseEnter={e => { e.currentTarget.style.background = '#7c3aed'; e.currentTarget.style.borderColor = '#7c3aed' }}
            onMouseLeave={e => { e.currentTarget.style.background = 'var(--purple)'; e.currentTarget.style.borderColor = 'var(--purple)' }}
          >
            Mulai Debat
          </button>
        </div>
      </div>
    )
  }

  // ====================================================================
  // DONE
  // ====================================================================
  if (phase === 'done') {
    const avg = messages.filter(m => m.role === 'ai' && m.score)
      .reduce((a, m, _, arr) => a + (m.score ?? 0) / arr.length, 0)
    const userCount = messages.filter(m => m.role === 'user').length
    const fallacies = messages.reduce((acc, m) => {
      if (m.fallacies?.length) acc.push(...m.fallacies)
      return acc
    }, [] as string[])

    return (
      <div className="min-h-screen flex flex-col items-center justify-center px-4 py-16 page-enter">
        <div className="w-full max-w-md text-center">
          <div className="text-5xl mb-4">{avg >= 7 ? '🔥' : avg >= 5 ? '👍' : '💪'}</div>
          <h2 className="text-2xl mb-2">Sesi Selesai!</h2>
          <p className="text-sm mb-1" style={{ color: 'var(--text-secondary)' }}>{topic}</p>
          <p className="text-xs mb-6" style={{ color: 'var(--text-muted)' }}>
            Posisi: <span style={{ color: side === 'pro' ? 'var(--success)' : 'var(--error)' }}>{sideLabel}</span>
          </p>

          <div className="grid grid-cols-2 gap-4 mb-6">
            <div className="score-card">
              <p className="text-3xl font-bold" style={{ color: 'var(--purple)' }}>{avg.toFixed(1)}</p>
              <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>Rata-rata skor</p>
            </div>
            <div className="score-card">
              <p className="text-3xl font-bold" style={{ color: 'var(--purple)' }}>{userCount}</p>
              <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>Argumen kamu</p>
            </div>
          </div>

          {fallacies.length > 0 && (
            <div className="mb-6 p-4 rounded-xl text-left text-sm" style={{ background: 'var(--error-bg)', color: 'var(--error)', border: '1px solid rgba(239,68,68,0.15)' }}>
              <h3 className="font-semibold mb-2">Fallacies terdeteksi</h3>
              <ul className="space-y-1">
                {[...new Set(fallacies)].map((f, i) => (
                  <li key={i} className="text-xs">⚠ {f}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="mb-8 p-4 rounded-xl text-left text-sm" style={{ background: 'var(--bg-muted)', border: '1px solid var(--border-light)', color: 'var(--text-secondary)' }}>
            <h3 className="font-semibold mb-2">Saran</h3>
            <ul className="space-y-1">
              {avg < 5 && <li>• Cari data/fakta sebelum debat</li>}
              {avg < 7 && <li>• Gunakan struktur argumen yang jelas</li>}
              <li>• Latihan rutin untuk meningkatkan</li>
            </ul>
          </div>

          <div className="flex gap-3">
            <button
              onClick={() => navigate('/')}
              className="btn-secondary flex-1"
            >
              Beranda
            </button>
            <button
              onClick={() => { setMessages([]); setPhase('debate'); startCamera() }}
              className="btn-primary flex-1"
              style={{ background: 'var(--purple)', borderColor: 'var(--purple)' as string }}
              onMouseEnter={e => { e.currentTarget.style.background = '#7c3aed'; e.currentTarget.style.borderColor = '#7c3aed' }}
              onMouseLeave={e => { e.currentTarget.style.background = 'var(--purple)'; e.currentTarget.style.borderColor = 'var(--purple)' }}
            >
              Ulang
            </button>
          </div>
        </div>
      </div>
    )
  }

  // ====================================================================
  // DEBATE — split layout
  // ====================================================================
  const userMsgs = messages.filter(m => m.role === 'user')
  const aiMsgs = messages.filter(m => m.role === 'ai')

  return (
    <div className="min-h-screen flex flex-col relative overflow-hidden" style={{ background: 'var(--bg)' }}>
      {/* Subtle diagonal accent */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background: `
            linear-gradient(
              135deg,
              transparent 0%,
              transparent 49%,
              rgba(13,148,136,0.03) 49.5%,
              rgba(13,148,136,0.05) 50%,
              rgba(139,92,246,0.03) 50.5%,
              rgba(139,92,246,0.05) 51%,
              transparent 51.5%,
              transparent 100%
            )
          `,
        }}
      />

      {/* Center vertical line */}
      <div
        className="absolute top-0 bottom-0 w-px pointer-events-none"
        style={{ left: '50%', background: 'linear-gradient(to bottom, transparent, var(--accent), var(--purple), transparent)' }}
      />

      {/* Header */}
      <div className="relative z-10 flex items-center justify-between px-4 py-3" style={{ borderBottom: '1px solid var(--border)', background: 'rgba(255,255,255,0.9)', backdropFilter: 'blur(8px)' }}>
        <button
          onClick={() => { window.speechSynthesis.cancel(); recogRef.current?.stop(); stopListening(); streamRef.current?.getTracks().forEach(t => t.stop()); navigate('/') }}
          className="text-sm transition-colors"
          style={{ color: 'var(--text-muted)' }}
        >
          <ArrowLeft size={20} />
        </button>
        <div className="text-center flex-1 mx-4">
          <p className="text-sm font-medium truncate" style={{ color: 'var(--text-primary)' }}>{topic}</p>
          <div className="flex items-center justify-center gap-2">
            <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
              {level.charAt(0).toUpperCase() + level.slice(1)}
            </span>
            <span className="text-xs font-medium" style={{ color: side === 'pro' ? 'var(--success)' : 'var(--error)' }}>
              {sideLabel}
            </span>
          </div>
        </div>
        <button
          onClick={() => { window.speechSynthesis.cancel(); recogRef.current?.stop(); stopListening(); streamRef.current?.getTracks().forEach(t => t.stop()); setPhase('done') }}
          className="text-xs px-3 py-1.5 rounded-lg border transition-colors"
          style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
        >
          Akhiri
        </button>
      </div>

      {/* Main content */}
      <div className="relative z-10 flex-1 flex items-center justify-center px-6">

        {/* ── LEFT: User side ── */}
        <div className="flex-1 flex flex-col items-start justify-start pr-8 min-w-0">
          <div className="flex items-center gap-4 mb-4">
            <div
              className="w-24 h-24 rounded-full overflow-hidden border-2 shrink-0"
              style={{
                borderColor: 'rgba(13,148,136,0.3)',
                boxShadow: isRecording ? '0 0 30px rgba(13,148,136,0.4)' : 'none',
                transition: 'box-shadow 0.3s',
              }}
            >
              <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-cover" />
            </div>
            <div className="min-w-0">
              <h3 className="font-semibold" style={{ color: 'var(--text-primary)' }}>Kamu ({sideLabel})</h3>
              {isRecording && (
                <p className="text-xs flex items-center gap-1" style={{ color: 'var(--success)' }}>
                  <span className="w-1.5 h-1.5 rounded-full animate-pulse" style={{ background: 'var(--success)' }} />
                  Bicara
                </p>
              )}
            </div>
          </div>

          {/* User bubbles */}
          <div className="flex flex-col gap-2 overflow-y-auto max-h-[45vh] pr-2 w-full">
            {uploadedImage && (
              <div className="relative w-20 h-20 rounded-xl overflow-hidden border self-start shrink-0" style={{ borderColor: 'rgba(139,92,246,0.3)' }}>
                <img src={`data:image/jpeg;base64,${uploadedImage}`} className="w-full h-full object-cover" />
              </div>
            )}
            {interimText && (
              <div className="rounded-2xl px-4 py-2 text-sm self-start" style={{ background: 'var(--success-bg)', color: 'var(--success)', border: '1px solid rgba(16,185,129,0.1)' }}>
                {interimText}
              </div>
            )}
            {userMsgs.slice(-5).reverse().map((m, i) => (
              <div key={i} className="rounded-2xl px-4 py-2 text-sm self-start max-w-full" style={{ background: 'var(--bg-card)', color: 'var(--text-primary)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-sm)' }}>
                <p className="wrap-break-words">{m.content}</p>
                <p className="text-[10px] mt-1" style={{ color: 'var(--text-muted)' }}>{formatTime(m.timestamp)}</p>
              </div>
            ))}
          </div>
        </div>

        {/* ── RIGHT: AI side ── */}
        <div className="flex-1 flex flex-col items-end justify-end pl-8 min-w-0">
          <div className="flex flex-col items-center gap-2 mb-4">
            <div
              className="w-24 h-24 rounded-full overflow-hidden border-2 shrink-0 relative"
              style={{
                borderColor: 'rgba(139,92,246,0.5)',
                boxShadow: isAiSpeaking ? '0 0 30px rgba(139,92,246,0.4)' : 'none',
                transition: 'box-shadow 0.3s',
              }}
            >
              <img src={AI_AVATAR} className="w-full h-full object-cover" alt="AI" />
            </div>
            <div className="flex items-center gap-1 text-xs">
              <span className="text-lg">{EXPRESSIONS[aiExpression].emoji}</span>
              <span style={{ color: 'var(--purple)' }}>{EXPRESSIONS[aiExpression].label}</span>
            </div>
          </div>

          {/* AI bubbles */}
          <div className="flex flex-col gap-2 overflow-y-auto max-h-[45vh] pl-2 w-full items-end">
            {aiMsgs.slice(-5).reverse().map((m, i) => (
              <div key={i} className="rounded-2xl px-4 py-2 text-sm self-end max-w-full" style={{ background: 'var(--purple-bg)', color: 'var(--text-primary)', border: '1px solid rgba(139,92,246,0.1)' }}>
                <p className="wrap-break-words">{m.content}</p>
                {m.score && (
                  <p className="text-[10px] mt-1" style={{ color: 'var(--purple)' }}>Skor: {m.score}/10</p>
                )}
              </div>
            ))}
            {isLoading && (
              <div className="flex items-center gap-2 text-sm self-end" style={{ background: 'rgba(139,92,246,0.08)', color: 'var(--purple)', border: '1px solid rgba(139,92,246,0.1)', borderRadius: 'var(--radius-xl)', padding: '0.5rem 1rem' }}>
                <Loader2 size={14} className="animate-spin" />
                AI merespons...
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Error */}
      {error && (
        <div className="relative z-20 px-4 pb-2">
          <div className="flex items-center gap-2 text-xs max-w-lg mx-auto" style={{ background: 'var(--error-bg)', color: 'var(--error)', border: '1px solid rgba(239,68,68,0.15)', borderRadius: 'var(--radius-xl)', padding: '0.5rem 0.75rem' }}>
            <AlertCircle size={14} /> {error}
          </div>
        </div>
      )}

      {/* Fixed centered controls */}
      <div className="relative z-20 px-4 py-5" style={{ background: 'linear-gradient(to top, var(--bg), transparent)' }}>
        <div className="flex items-center justify-center gap-3 max-w-lg mx-auto">
          {/* Text input */}
          <textarea
            ref={textInputRef}
            value={textInput}
            onChange={e => setTextInput(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                if (textInput.trim() && !isLoading && !isAiSpeaking) {
                  submitArgument(textInput.trim(), uploadedImage)
                  setTextInput('')
                }
              }
            }}
            placeholder="Ketik argumen..."
            rows={1}
            className="flex-1 resize-none text-sm rounded-xl px-4 py-3"
            style={{
              background: 'var(--bg-card)',
              color: 'var(--text-primary)',
              border: '1px solid var(--border)',
              outline: 'none',
              minHeight: 44,
              maxHeight: 80,
            }}
            disabled={isLoading || isAiSpeaking}
          />

          {/* Send button */}
          <button
            onClick={() => {
              if (textInput.trim() && !isLoading && !isAiSpeaking) {
                submitArgument(textInput.trim(), uploadedImage)
                setTextInput('')
              }
            }}
            disabled={!textInput.trim() || isLoading || isAiSpeaking}
            className="transition-colors disabled:opacity-40 shrink-0"
            style={{
              width: 44, height: 44, borderRadius: '50%',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              background: textInput.trim() ? 'var(--purple)' : 'var(--bg-muted)',
              color: textInput.trim() ? 'white' : 'var(--text-muted)',
              border: 'none',
            }}
            title="Kirim"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="22" y1="2" x2="11" y2="13" /><polygon points="22 2 15 22 11 13 2 9 22 2" />
            </svg>
          </button>
          {/* Mic button */}
          <button
            onClick={toggleMic}
            disabled={isLoading || isAiSpeaking}
            className="transition-colors disabled:opacity-50"
            style={{
              width: 52, height: 52, borderRadius: '50%',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              background: isRecording ? 'var(--error)' : 'var(--bg-card)',
              color: isRecording ? 'white' : 'var(--text-secondary)',
              border: isRecording ? 'none' : '1px solid var(--border)',
              boxShadow: isRecording ? '0 0 20px rgba(239,68,68,0.3)' : 'var(--shadow-sm)',
            }}
            title={isRecording ? 'Kirim' : 'Bicara'}
          >
            {isRecording ? <Square size={20} /> : <Mic size={20} />}
          </button>

          {/* Image upload */}
          <label
            className="cursor-pointer transition-colors"
            style={{
              width: 52, height: 52, borderRadius: '50%',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              background: isLoading || isAiSpeaking ? 'var(--bg-muted)' : 'var(--bg-card)',
              color: isLoading || isAiSpeaking ? 'var(--text-muted)' : 'var(--text-secondary)',
              border: '1px solid var(--border)',
            }}
            title="Upload gambar bukti"
          >
            <ImagePlus size={20} />
            <input type="file" accept="image/*" onChange={handleImage} className="hidden" disabled={isLoading || isAiSpeaking} />
          </label>
        </div>
      </div>

      <div ref={messagesEndRef} />
    </div>
  )
}