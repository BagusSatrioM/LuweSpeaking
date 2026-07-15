import { useNavigate } from 'react-router-dom'
import { Mic, Swords, ChevronRight } from 'lucide-react'

export default function HomePage() {
  const navigate = useNavigate()

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-4 py-16 page-enter">
      {/* Header */}
      <div className="text-center mb-14">
        <div
          className="inline-flex items-center gap-1.5 px-3 py-1 mb-5 rounded-full text-xs font-semibold tracking-wide"
          style={{ background: 'var(--accent-lighter)', color: 'var(--accent-dark)' }}
        >
          AI Communication Trainer
        </div>
        <h1 className="text-5xl md:text-7xl mb-3">
          Luwe<span className="font-display" style={{ color: 'var(--accent)' }}>Speaking</span>
        </h1>
        <p className="text-base max-w-md mx-auto" style={{ color: 'var(--text-secondary)' }}>
          Latih kemampuan berbicara dan berdebat kamu bersama AI.
        </p>
      </div>

      {/* Mode Cards */}
      <div className="grid md:grid-cols-2 gap-5 w-full max-w-2xl">
        {/* Public Speaking */}
        <button
          onClick={() => navigate('/speaking')}
          className="card card-hover group relative p-6 text-left"
          style={{ '--card-hover-color': 'var(--accent)' } as React.CSSProperties}
        >
          <div className="flex items-start justify-between mb-4">
            <div
              className="p-3 rounded-xl"
              style={{ background: 'var(--accent-lighter)', color: 'var(--accent)' }}
            >
              <Mic size={28} />
            </div>
            <ChevronRight
              size={20}
              className="transition-all group-hover:translate-x-1"
              style={{ color: 'var(--text-muted)' }}
            />
          </div>
          <h2 className="text-lg font-semibold mb-1.5">Public Speaking</h2>
          <p className="text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            Latihan pidato dgn analisis ekspresi, postur, & feedback AI real-time.
          </p>
          <div className="mt-5 flex gap-2 flex-wrap">
            {['Kamera', 'Transkripsi', 'AI Feedback'].map(tag => (
              <span key={tag} className="tag tag-teal">{tag}</span>
            ))}
          </div>
        </button>

        {/* Debate */}
        <button
          onClick={() => navigate('/debate')}
          className="card card-hover group relative p-6 text-left"
        >
          <div className="flex items-start justify-between mb-4">
            <div
              className="p-3 rounded-xl"
              style={{ background: 'var(--purple-bg)', color: 'var(--purple)' }}
            >
              <Swords size={28} />
            </div>
            <ChevronRight
              size={20}
              className="transition-all group-hover:translate-x-1"
              style={{ color: 'var(--text-muted)' }}
            />
          </div>
          <h2 className="text-lg font-semibold mb-1.5">Debate Mode</h2>
          <p className="text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            Debat lawan AI kritis. Latih argumen, deteksi logical fallacy, dpt skor.
          </p>
          <div className="mt-5 flex gap-2 flex-wrap">
            {['Counter-arg', 'Fallacy Check', 'Skor 1-10'].map(tag => (
              <span key={tag} className="tag tag-purple">{tag}</span>
            ))}
          </div>
        </button>
      </div>

      <p className="mt-12 text-xs" style={{ color: 'var(--text-muted)' }}>
        Powered by Gemini AI · MediaPipe · Web Speech API
      </p>
    </div>
  )
}
