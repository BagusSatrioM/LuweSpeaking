import { useState, useRef, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, Mic, MicOff, Video, Square, Loader2 } from 'lucide-react'
import { useMediaPipe } from '../hooks/useMediaPipe'
import { useSpeech } from '../hooks/useSpeech'
import { getSpeakingFeedback } from '../services/ai'
import { useAppStore } from '../store'
import type { SpeakingSession, SpeakingFeedback } from '../types'

const TOPIC_SUGGESTIONS = [
  'Perkenalan diri dan cita-citamu',
  'Pentingnya teknologi di era modern',
  'Pengalamanku berorganisasi di kampus',
  'Mengapa AI penting untuk masa depan',
]

export default function SpeakingPage() {
  const navigate = useNavigate()
  const { addSpeakingToHistory } = useAppStore()

  const [phase, setPhase] = useState<'setup' | 'session' | 'result'>('setup')
  const [topic, setTopic] = useState('')
  const [isLoadingFeedback, setIsLoadingFeedback] = useState(false)
  const [feedback, setFeedback] = useState<SpeakingFeedback | null>(null)
  const [duration, setDuration] = useState(0)
  const [cameraError, setCameraError] = useState('')
  const [aiError, setAiError] = useState('')

  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const startTimeRef = useRef<Date>(new Date())

  const { metrics, startAnalysis, stopAnalysis, getAverageMetrics } = useMediaPipe(videoRef)
  const { transcript, isListening, isSupported, startListening, stopListening, resetTranscript } = useSpeech()

  const startCamera = async () => {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices()
      const hasVideo = devices.some(d => d.kind === 'videoinput')
      const hasAudio = devices.some(d => d.kind === 'audioinput')

      if (!hasVideo && !hasAudio) {
        const testMode = window.confirm('Kamera/mikrofon tidak terdeteksi. Klik OK untuk mode test.')
        if (testMode) {
          setCameraError('')
          return true
        }
        return false
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: hasVideo ? { width: { ideal: 1280 }, height: { ideal: 720 } } : false,
        audio: hasAudio,
      })
      streamRef.current = stream
      setCameraError('')
      return true
    } catch (err) {
      const error = err as Error
      if (error.name === 'NotAllowedError') {
        setCameraError('Akses ditolak. Klik ikon kamera di address bar browser dan izinkan.')
      } else if (error.name === 'NotFoundError') {
        setCameraError('Kamera/mikrofon tidak ditemukan.')
      } else if (error.name === 'NotReadableError') {
        setCameraError('Kamera/mikrofon sedang digunakan aplikasi lain.')
      } else {
        setCameraError('Tidak bisa akses kamera/mikrofon.')
      }
      return false
    }
  }

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach(t => t.stop())
    streamRef.current = null
  }

  const startSession = async () => {
    if (!topic.trim()) return
    const ok = await startCamera()
    if (!ok) return
    resetTranscript()
    startTimeRef.current = new Date()
    setDuration(0)
    setAiError('')
    timerRef.current = setInterval(() => {
      setDuration(Math.floor((Date.now() - startTimeRef.current.getTime()) / 1000))
    }, 1000)
    setTimeout(() => {
      startAnalysis()
      if (isSupported) startListening()
    }, 1000)
    setPhase('session')
  }

  const endSession = async () => {
    stopListening()
    stopAnalysis()
    stopCamera()
    if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null }
    const finalDuration = Math.floor((Date.now() - startTimeRef.current.getTime()) / 1000)
    const avgMetrics = getAverageMetrics()
    setIsLoadingFeedback(true)
    setPhase('result')
    try {
      const fb = await getSpeakingFeedback(topic, transcript, avgMetrics, finalDuration)
      setFeedback(fb)
      const session: SpeakingSession = {
        id: crypto.randomUUID(),
        topic, transcript, metrics: avgMetrics,
        aiFeedback: fb, duration: finalDuration,
        startedAt: startTimeRef.current,
      }
      addSpeakingToHistory(session)
    } catch (err) {
      console.error('AI feedback error:', err)
      setAiError('Gagal memuat feedback AI. Coba lagi.')
      const fallbackScore = Math.round(avgMetrics.overallVisual / 10)
      setFeedback({
        structure: 'AI tidak dapat dihubungi. Cek koneksi atau API key.',
        clarity: '',
        suggestions: [
          { timeSec: 30, text: 'Pastikan koneksi stabil.' },
          { timeSec: 60, text: 'Coba latihan lagi.' },
        ],
        overallScore: Math.max(1, fallbackScore),
        verbalScore: transcript ? 5 : 1,
        visualScore: fallbackScore,
      })
    } finally {
      setIsLoadingFeedback(false)
    }
  }

  useEffect(() => {
    return () => { stopCamera(); if (timerRef.current) clearInterval(timerRef.current) }
  }, [])

  useEffect(() => {
    if (phase !== 'session' || !streamRef.current) return
    const video = videoRef.current
    const stream = streamRef.current
    if (!video || stream.getVideoTracks().length === 0) return
    video.srcObject = stream
    video.play().catch(err => console.warn('Autoplay blocked:', err))
  }, [phase])

  const formatTime = (s: number) =>
    `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`

  const scoreColor = (n: number) =>
    n >= 7 ? 'var(--success)' : n >= 5 ? 'var(--warning)' : 'var(--error)'

  const metricBar = (value: number, color: string) => (
    <div className="metric-bar-bg">
      <div className={`metric-bar-fill`} style={{ width: `${value}%`, background: color }} />
    </div>
  )

  // ── SETUP ────────────────────────────────────────────
  if (phase === 'setup') {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center px-4 py-16 page-enter">
        <div className="w-full max-w-xl">
          <button onClick={() => navigate('/')} className="back-btn mb-10">
            <ArrowLeft size={16} /> Kembali
          </button>

          <h1 className="text-3xl mb-1">Public Speaking</h1>
          <p className="text-sm mb-8" style={{ color: 'var(--text-secondary)' }}>
            AI akan menganalisis konten bicara dan bahasa tubuhmu.
          </p>

          <div className="mb-6">
            <label className="section-label">Topik / tema pidato</label>
            <input
              value={topic}
              onChange={e => setTopic(e.target.value)}
              placeholder="Topik yang ingin kamu latih..."
              className="input"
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
                  onMouseEnter={e => { e.currentTarget.style.borderColor = 'var(--accent)'; e.currentTarget.style.color = 'var(--accent)' }}
                  onMouseLeave={e => { e.currentTarget.style.borderColor = 'var(--border)'; e.currentTarget.style.color = 'var(--text-secondary)' }}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>

          {cameraError && (
            <div
              className="mb-4 px-3 py-2 rounded-lg text-sm"
              style={{ background: 'var(--error-bg)', color: 'var(--error)', border: '1px solid rgba(239,68,68,0.15)' }}
            >
              {cameraError}
            </div>
          )}

          <div
            className="rounded-xl p-4 mb-6 text-xs space-y-1"
            style={{ background: 'var(--bg-muted)', border: '1px solid var(--border-light)', color: 'var(--text-secondary)' }}
          >
            <p>Kamera aktif untuk analisis ekspresi & postur</p>
            <p>Mikrofon aktif untuk transkripsi otomatis</p>
            <p>Feedback AI dikirim setelah sesi selesai</p>
          </div>

          <button
            onClick={startSession}
            disabled={!topic.trim()}
            className="btn-primary"
          >
            Mulai Latihan
          </button>
        </div>
      </div>
    )
  }

  // ── RESULT ───────────────────────────────────────────
  if (phase === 'result') {
    const avgMetrics = getAverageMetrics()
    return (
      <div className="min-h-screen px-4 py-12 max-w-2xl mx-auto page-enter">
        <h2 className="text-2xl mb-1">Hasil Latihanmu</h2>
        <p className="text-sm mb-8" style={{ color: 'var(--text-secondary)' }}>Topik: {topic}</p>

        {isLoadingFeedback ? (
          <div className="flex flex-col items-center py-20 gap-3" style={{ color: 'var(--text-secondary)' }}>
            <Loader2 size={32} className="animate-spin" style={{ color: 'var(--accent)' }} />
            <p className="text-sm">AI sedang menganalisis sesimu...</p>
          </div>
        ) : (
          <>
            {aiError && (
              <div className="mb-6 p-4 rounded-xl text-sm" style={{ background: 'var(--error-bg)', color: 'var(--error)', border: '1px solid rgba(239,68,68,0.15)' }}>
                {aiError}
              </div>
            )}

            {feedback && (
              <div className="grid grid-cols-3 gap-4 mb-8">
                {[
                  { label: 'Overall', val: feedback.overallScore },
                  { label: 'Verbal', val: feedback.verbalScore },
                  { label: 'Visual', val: feedback.visualScore },
                ].map(s => (
                  <div key={s.label} className="score-card">
                    <p className="text-3xl font-bold" style={{ color: scoreColor(s.val) }}>
                      {s.val}<span className="text-sm" style={{ color: 'var(--text-muted)' }}>/10</span>
                    </p>
                    <p className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>{s.label}</p>
                  </div>
                ))}
              </div>
            )}

            {/* Metrik Visual */}
            <div className="card p-5 mb-5">
              <h3 className="text-sm font-semibold mb-4">Metrik Visual</h3>
              <div className="space-y-3">
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span style={{ color: 'var(--text-secondary)' }}>Kontak Mata</span>
                    <span style={{ color: 'var(--text-primary)' }}>{avgMetrics.eyeContact}%</span>
                  </div>
                  {metricBar(avgMetrics.eyeContact, 'var(--accent)')}
                </div>
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span style={{ color: 'var(--text-secondary)' }}>Ekspresi Senyum</span>
                    <span style={{ color: 'var(--text-primary)' }}>{avgMetrics.smile}%</span>
                  </div>
                  {metricBar(avgMetrics.smile, 'var(--success)')}
                </div>
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span style={{ color: 'var(--text-secondary)' }}>Postur Tubuh</span>
                    <span style={{ color: 'var(--text-primary)' }}>{avgMetrics.posture}%</span>
                  </div>
                  {metricBar(avgMetrics.posture, 'var(--purple)')}
                </div>
              </div>
            </div>

            {/* Feedback AI */}
            {feedback && (
              <div className="space-y-4 mb-8">
                <div className="card p-5">
                  <h3 className="text-sm font-semibold mb-2">Struktur</h3>
                  <p className="text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>{feedback.structure}</p>
                </div>
                <div className="card p-5">
                  <h3 className="text-sm font-semibold mb-2">Kejelasan</h3>
                  <p className="text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>{feedback.clarity}</p>
                </div>
                <div className="card p-5">
                  <h3 className="text-sm font-semibold mb-3">Saran Perbaikan</h3>
                  <ul className="space-y-2">
                    {feedback.suggestions.map((s: { timeSec: number; text: string }, i) => (
                      <li key={i} className="flex items-start gap-2 text-sm" style={{ color: 'var(--text-secondary)' }}>
                        <span
                          className="text-xs px-2 py-0.5 rounded font-mono shrink-0"
                          style={{ background: 'var(--bg-muted)', color: 'var(--text-muted)' }}
                        >
                          {formatTime(s.timeSec)}
                        </span>
                        <span>{s.text}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}

            {transcript && (
              <div className="card p-5 mb-8">
                <h3 className="text-sm font-semibold mb-2" style={{ color: 'var(--text-secondary)' }}>Transkrip</h3>
                <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>{transcript}</p>
              </div>
            )}

            <div className="flex gap-3">
              <button onClick={() => navigate('/')} className="btn-secondary flex-1">
                Beranda
              </button>
              <button
                onClick={() => { setFeedback(null); setPhase('setup') }}
                className="btn-primary flex-1"
              >
                Latihan Lagi
              </button>
            </div>
          </>
        )}
      </div>
    )
  }

  // ── SESSION ──────────────────────────────────────────
  return (
    <div className="min-h-screen flex flex-col">
      {/* Header */}
      <div className="px-4 py-3 flex items-center justify-between" style={{ borderBottom: '1px solid var(--border)', background: 'var(--bg)' }}>
        <div>
          <p className="text-sm font-medium truncate max-w-56">{topic}</p>
          <p className="text-xs font-mono" style={{ color: 'var(--accent)' }}>{formatTime(duration)}</p>
        </div>
        <button
          onClick={endSession}
          className="flex items-center gap-2 px-4 py-2 rounded-xl text-sm transition-colors"
          style={{ background: 'var(--error-bg)', color: 'var(--error)', border: '1px solid rgba(239,68,68,0.2)' }}
        >
          <Square size={14} fill="currentColor" /> Selesai
        </button>
      </div>

      <div className="flex-1 grid md:grid-cols-2 gap-0">
        {/* Camera */}
        <div className="relative flex items-center justify-center min-h-64" style={{ background: '#0f172a' }}>
          <video
            ref={videoRef}
            autoPlay
            muted
            playsInline
            className="w-full h-full object-cover"
          />
        </div>

        {/* Transcript panel */}
        <div className="flex flex-col p-6" style={{ background: 'var(--bg-surface)' }}>
          <div className="flex items-center gap-2 mb-4">
            {isListening ? (
              <span className="flex items-center gap-2 text-xs" style={{ color: 'var(--success)' }}>
                <Mic size={14} /> Merekam suara...
              </span>
            ) : (
              <span className="flex items-center gap-2 text-xs" style={{ color: 'var(--text-muted)' }}>
                <MicOff size={14} /> {isSupported ? 'Mikrofon tidak aktif' : 'Browser tidak mendukung Speech API'}
              </span>
            )}
          </div>

          <div className="flex-1 overflow-y-auto">
            {transcript ? (
              <p className="text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>{transcript}</p>
            ) : (
              <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
                Transkrip akan muncul saat kamu berbicara...
              </p>
            )}
          </div>

          <div className="mt-4 pt-4" style={{ borderTop: '1px solid var(--border)' }}>
            <div className="flex items-center gap-2">
              <Video size={14} style={{ color: 'var(--accent)' }} />
              <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>Analisis visual aktif</span>
              <span className="ml-auto text-xs" style={{ color: 'var(--text-muted)' }}>Overall: {metrics.overallVisual}%</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
