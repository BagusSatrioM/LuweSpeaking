import type { DebateLevel, DebateMessage, SpeakingMetrics, SpeakingFeedback, TimedSuggestion } from '../types'

// ── OPENROUTER (Primary: Free Nemotron 3 Ultra 550B) ──
const OR_KEY = import.meta.env.VITE_OPENROUTER_API_KEY
const OR_API = 'https://openrouter.ai/api/v1/chat/completions'
const OR_MODEL = 'nvidia/nemotron-3-ultra-550b-a55b:free'
const OR_FALLBACK_MODELS = [
  'nvidia/nemotron-3-ultra-550b-a55b:free',
  'nvidia/nemotron-3-super-120b-a12b:free',
  'nousresearch/hermes-3-llama-3.1-405b:free',
  'google/gemma-4-31b-it:free',
]

// ── GROQ (Fallback) ──
const GROQ_KEY = import.meta.env.VITE_GROQ_API_KEY
const GROQ_API = 'https://api.groq.com/openai/v1/chat/completions'
const GROQ_MODEL = 'llama-3.3-70b-versatile'

async function openRouterChat(systemPrompt: string, userPrompt: string, modelOverride?: string): Promise<string> {
  const model = modelOverride || OR_MODEL
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), 20000)

  try {
    const res = await fetch(OR_API, {
      signal: controller.signal,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + OR_KEY,
        'HTTP-Referer': 'https://luwespeaking.app',
        'X-Title': 'LuweSpeaking',
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        temperature: 0.7,
        max_tokens: 1024,
      }),
    })
    clearTimeout(timeoutId)

    if (!res.ok) {
      const err = await res.text()
      throw new Error('OpenRouter API error (' + model + '): ' + res.status + ' - ' + err)
    }

    const data = await res.json()
    return data.choices?.[0]?.message?.content ?? ''
  } catch (err) {
    clearTimeout(timeoutId)
    throw err
  }
}

async function groqChat(systemPrompt: string, userPrompt: string): Promise<string> {
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), 10000)

  try {
    const res = await fetch(GROQ_API, {
      signal: controller.signal,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + GROQ_KEY,
      },
      body: JSON.stringify({
        model: GROQ_MODEL,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        temperature: 0.7,
        max_tokens: 1024,
      }),
    })
    clearTimeout(timeoutId)

    if (!res.ok) {
      const err = await res.text()
      throw new Error('Groq API error: ' + res.status + ' - ' + err)
    }

    const data = await res.json()
    return data.choices?.[0]?.message?.content ?? ''
  } catch (err) {
    clearTimeout(timeoutId)
    throw err
  }
}

// ── Smart chat with fallback ──
async function smartChat(systemPrompt: string, userPrompt: string): Promise<string> {
  // Try each OpenRouter free model in order
  for (const m of OR_FALLBACK_MODELS) {
    try {
      const text = await openRouterChat(systemPrompt, userPrompt, m)
      console.log('OpenRouter free success:', m)
      return text
    } catch (err) {
      console.warn('OpenRouter free failed, next model:', m, err)
    }
  }

  // Fallback to Groq
  console.warn('All OpenRouter free models failed, fallback to Groq')
  try {
    const text = await groqChat(systemPrompt, userPrompt)
    console.log('Groq fallback success')
    return text
  } catch (gqErr) {
    console.error('Both providers failed:', gqErr)
    throw new Error('Semua provider gagal. Cek koneksi/API key.', { cause: gqErr })
  }
}

function clampScore(n: number): number {
  return Math.max(1, Math.min(10, Math.round(n)))
}

function fallbackFeedback(duration: number, transcript: string, metrics: SpeakingMetrics): SpeakingFeedback {
  const d = Math.max(30, duration)
  const suggestions: TimedSuggestion[] = [
    { timeSec: Math.round(d * 0.2), text: 'Awali dengan napas dalam — jangan buru-buru' },
    { timeSec: Math.round(d * 0.4), text: 'Kontak mata ke kamera di bagian penting' },
    { timeSec: Math.round(d * 0.6), text: 'Variasi intonasi — hindari datar' },
  ]

  return {
    structure: 'Analisis sementara: buka dengan kuat, isi dengan 3 poin utama, tutup dengan ringkasan.',
    clarity: 'Artikulasi dan tempo perlu dilatih — coba rekam ulang.',
    suggestions,
    overallScore: clampScore((transcript ? 6 : 4) + metrics.overallVisual / 30),
    verbalScore: transcript ? clampScore(metrics.overallVisual / 10 + 2) : 3,
    visualScore: clampScore(metrics.overallVisual / 10),
  }
}

// ── PUBLIC SPEAKING (DeepSeek) ──────────────────────
export async function getSpeakingFeedback(
  topic: string,
  transcript: string,
  metrics: SpeakingMetrics,
  duration: number
): Promise<SpeakingFeedback> {
  const systemPrompt = [
    'Kamu adalah pelatih public speaking profesional. Jawab HANYA JSON valid, tanpa teks lain.',
    'Gunakan Bahasa Indonesia.',
    'Feedback jujur dan konstruktif.',
    '',
    'Setiap saran WAJIB punya "timeSec" (detik ke berapa).',
    'Estimasi timeSec berdasarkan durasi total jika tidak ada data spesifik.',
    '',
    'Format JSON:',
    '{',
    '  "structure": "analisis struktur (2-3 kalimat)",',
    '  "clarity": "analisis kejelasan (2-3 kalimat)",',
    '  "suggestions": [',
    '    { "timeSec": 45, "text": "saran 1" },',
    '    { "timeSec": 120, "text": "saran 2" }',
    '  ],',
    '  "overallScore": 5,',
    '  "verbalScore": 6,',
    '  "visualScore": 7',
    '}',
  ].join('\n')

  const userPrompt = [
    'Topik: "' + topic + '"',
    'Durasi: ' + Math.round(duration) + ' detik',
    'Transkrip: "' + (transcript || '(tidak ada)') + '"',
    'Kontak mata: ' + metrics.eyeContact + '%',
    'Senyum: ' + metrics.smile + '%',
    'Postur: ' + metrics.posture + '%',
    'Overall visual: ' + metrics.overallVisual + '%',
  ].join('\n')

  try {
    const text = await smartChat(systemPrompt, userPrompt)
    const cleaned = text.replace(/```json|```/g, '').trim()
    console.log('AI speaking raw:', cleaned.slice(0, 200))

    try {
      const parsed = JSON.parse(cleaned)
      if (Array.isArray(parsed.suggestions) && parsed.suggestions.length > 0) {
        return parsed
      }
      console.warn('Invalid suggestions format:', parsed)
      return fallbackFeedback(duration, transcript, metrics)
    } catch (parseErr) {
      console.warn('JSON parse failed for speaking feedback:', parseErr)
      return fallbackFeedback(duration, transcript, metrics)
    }
  } catch (err) {
    console.warn('AI speaking call failed:', err)
    return fallbackFeedback(duration, transcript, metrics)
  }
}

// ── DEBATE (DeepSeek) ──────────────────────
const levelPrompt: Record<DebateLevel, string> = {
  kasual: 'Gunakan bahasa santai dan mudah dipahami. Argumen tidak harus terlalu teknikal.',
  akademik: 'Gunakan bahasa formal dan referensi akademis bila relevan. Argumen harus terstruktur.',
  kompetitif: 'Jadilah sangat kritis dan agresif secara argumentatif. Temukan celah sekecil apapun.',
}

export async function getDebateResponse(
  topic: string,
  level: DebateLevel,
  history: DebateMessage[],
  userArgument: string,
  userSide: 'pro' | 'contra'
): Promise<{ counterArgument: string; fallacies: string[]; score: number; voiceText: string }> {
  const aiSide = userSide === 'pro' ? 'kontra' : 'pro'
  const historyText = history
    .map(m => (m.role === 'user' ? 'User' : 'AI') + ': ' + m.content)
    .join('\n')

  const systemPrompt = [
    'Kamu adalah lawan debat yang cerdas dan kritis bernama "AI Rudi".',
    levelPrompt[level],
    '',
    'Posisi kamu: ' + aiSide + ' dari topik ini.',
    'User memilih posisi ' + (userSide === 'pro' ? 'PRO (mendukung)' : 'KONTRA (menentang)') + '.',
    'Jadi kamu harus selalu mengambil posisi SEBALIKNYA dan mempertahankannya.',
    '',
    'Aturan:',
    '- Jangan pernah setuju begitu saja',
    '- Skor 1-4 = argumen lemah, 5-7 = cukup kuat, 8-10 = sangat kuat',
    '- Tetap sopan tapi tegas',
    '- Gunakan Bahasa Indonesia',
    '- Jawaban padat dan langsung ke inti (maks 3 paragraf pendek)',
    '- voiceText = versi singkat counterArgument (1-2 kalimat)',
    '',
    'Balas HANYA dengan JSON:',
    '{',
    '  "counterArgument": "tanding argumen (2-3 paragraf pendek)",',
    '  "voiceText": "versi singkat untuk dibacakan (1-2 kalimat)",',
    '  "fallacies": ["nama fallacy jika ada"],',
    '  "score": 1-10',
    '}',
  ].join('\n')

  const userPrompt = [
    'Topik: "' + topic + '"',
    '',
    'Riwayat:',
    historyText || '(belum ada)',
    '',
    'Argumen saya: "' + userArgument + '"',
  ].join('\n')

  try {
    const text = await smartChat(systemPrompt, userPrompt)
    const cleaned = text.replace(/```json|```/g, '').trim()

    try {
      return JSON.parse(cleaned)
    } catch {
      return {
        counterArgument: cleaned || 'Saya tidak dapat merespons saat ini.',
        voiceText: cleaned || 'Maaf, saya tidak dapat merespons.',
        fallacies: [],
        score: 5,
      }
    }
  } catch {
    return {
      counterArgument: 'Gagal terhubung ke AI. Cek koneksi internet.',
      voiceText: 'Gagal terhubung ke AI.',
      fallacies: [],
      score: 5,
    }
  }
}
