# LuweSpeaking

Platform AI untuk melatih kemampuan **public speaking** dan **debat** — langsung dari browser, tanpa instalasi.

![LuweSpeaking Home](src/assets/screenshots/home.png)

LuweSpeaking membantu kamu berlatih berbicara di depan umum dan berdebat lewat lawan AI yang kritis. Semua analisis berjalan di sisi klien (webcam + mikrofon browser) dengan umpan balik AI real-time. Cocok untuk mahasiswa, siswa, atau siapa saja yang ingin lebih percaya diri berbicara.

## Dua Mode Latihan

### Public Speaking
Latihan pidato dengan analisis visual langsung:
- **Deteksi wajah real-time** via MediaPipe — kontak mata, senyum, dan postur tubuh dinilai otomatis.
- **Transkripsi suara** via Web Speech API (Bahasa Indonesia).
- **Feedback AI** berupa skor 1–10 (visual & verbal) plus saran bertahap sesuai detik waktu bicara.

### Debate Mode
Debat melawan AI bernama "AI Rudi" yang selalu mengambil posisi berlawanan:
- **3 level lawan**: Kasual, Akademik, Kompetitif.
- **Deteksi logical fallacy** — AI menandai jatuhnya argumen.
- **Skor argumen 1–10** per putaran.
- **Voice** — balasan AI bisa dibacakan langsung.

![Debate Setup](src/assets/screenshots/debate.png)

## Teknologi

| Lapisan | Stack |
| --- | --- |
| Frontend | React 19 + TypeScript + Vite + Tailwind CSS |
| State | Zustand |
| Computer Vision | Google MediaPipe Tasks Vision |
| Speech | Web Speech API |
| AI | OpenRouter (Nemotron 3 Ultra / Gemma 4 `:free`) dengan fallback Groq LLaMA 3.3 70B |
| Routing | React Router v7 |

AI dijalankan lewat rantai provider **gratis** (cost-first): OpenRouter model `:free` dicoba berurutan, lalu fallback ke Groq bila semua gagal. Tidak ada API berbayar yang wajib.

## Cara Menjalankan (Lokal)

```bash
# 1. Install dependency
npm install

# 2. Salin file environment, isi API key gratis (OpenRouter / Groq)
cp .env.example .env
#   VITE_OPENROUTER_API_KEY=...   (wajib untuk debate & feedback)
#   VITE_GROQ_API_KEY=...          (opsional, fallback)

# 3. Jalankan dev server
npm run dev
# buka http://localhost:5173
```

Catatan: Public Speaking butuh izin kamera & mikrofon. Debate butuh koneksi ke provider AI (key di `.env`).

## Build Produksi

```bash
npm run build      # tsc -b && vite build → dist/
npm run preview    # cek hasil build secara lokal
```

## Struktur Direktori

```
src/
  pages/        HomePage, SpeakingPage, DebatePage
  hooks/        useMediaPipe (CV), useSpeech (STT)
  services/ai.ts  Orkestrasi provider AI + fallback
  store/        Zustand state (riwayat sesi)
  types/        Tipe data shared
  assets/       Screenshot & aset statis
```

## Keamanan & Privasi

- File `.env` (berisi API key) **tidak di-commit** — sudah masuk `.gitignore`.
- Pemrosesan video/audio berjalan di browser pengguna; tidak ada rekaman yang diunggah ke server pihak ketiga.
- Jangan pernah commit `.env` atau menaruh API key di source code.

## Lisensi

MIT
