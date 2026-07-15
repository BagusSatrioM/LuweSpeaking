import { useEffect, useRef, useState, useCallback } from 'react'
import { FilesetResolver, FaceLandmarker, type FaceLandmarkerResult } from '@mediapipe/tasks-vision'
import type { SpeakingMetrics } from '../types'

const MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task'

let visionReady = false
let faceLandmarker: FaceLandmarker | null = null

async function initVision() {
  if (visionReady) return
  const vision = await FilesetResolver.forVisionTasks(
    'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.33/wasm'
  )
  faceLandmarker = await FaceLandmarker.createFromOptions(vision, {
    baseOptions: {
      modelAssetPath: MODEL_URL,
      delegate: 'GPU',
    },
    runningMode: 'VIDEO',
    numFaces: 1,
    outputFaceBlendshapes: true,
    outputFacialTransformationMatrixes: true,
  })
  visionReady = true
}

export function useMediaPipe(videoRef: React.RefObject<HTMLVideoElement | null>) {
  const [metrics, setMetrics] = useState<SpeakingMetrics>({ eyeContact: 0, smile: 0, posture: 0, overallVisual: 0 })
  const historyRef = useRef<SpeakingMetrics[]>([])
  const rafRef = useRef<number | null>(null)
  const lastFrameTime = useRef(0)

  const startAnalysis = useCallback(async () => {
    historyRef.current = []
    if (!visionReady) await initVision()
    if (!faceLandmarker || !videoRef.current) return

    const tick = (now: number) => {
      if (!videoRef.current || videoRef.current.readyState < 2) {
        rafRef.current = requestAnimationFrame(tick)
        return
      }
      if (now - lastFrameTime.current < 300) { // ~3 FPS sampling
        rafRef.current = requestAnimationFrame(tick)
        return
      }
      lastFrameTime.current = now

      try {
        const result: FaceLandmarkerResult = faceLandmarker!.detectForVideo(videoRef.current, now)
        if (result.faceBlendshapes?.[0]) {
          const bs = result.faceBlendshapes[0].categories
          const get = (name: string) => bs.find(c => c.categoryName === name)?.score ?? 0

          // blendshape scores 0-1, map to 0-100
          const eyeContact = Math.round((1 - get('eyeLookDownLeft') - get('eyeLookDownRight') - get('eyeLookOutLeft') - get('eyeLookOutRight') - get('eyeLookUpLeft') - get('eyeLookUpRight') - get('eyeLookInLeft') - get('eyeLookInRight')) * 50 + get('eyeWideLeft') * 50 + get('eyeWideRight') * 50)
          const smile = Math.round((get('mouthSmileLeft') + get('mouthSmileRight')) * 50)
          const posture = Math.round((1 - get('browInnerUp') - get('browOuterUpLeft') - get('browOuterUpRight')) * 50 + (get('jawOpen') * -20 + 100))

          const clamped = {
            eyeContact: Math.max(0, Math.min(100, eyeContact)),
            smile: Math.max(0, Math.min(100, smile)),
            posture: Math.max(0, Math.min(100, posture)),
            overallVisual: 0,
          }
          clamped.overallVisual = Math.round((clamped.eyeContact + clamped.smile + clamped.posture) / 3)

          historyRef.current.push(clamped)
          setMetrics(clamped)
        }
      } catch (e) {
        console.warn('MediaPipe detect error:', e)
      }

      rafRef.current = requestAnimationFrame(tick)
    }

    rafRef.current = requestAnimationFrame(tick)
  }, [videoRef])

  const stopAnalysis = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }
  }, [])

  const getAverageMetrics = useCallback((): SpeakingMetrics => {
    const h = historyRef.current
    if (h.length === 0) return { eyeContact: 0, smile: 0, posture: 0, overallVisual: 0 }
    const sum = h.reduce((a, b) => ({
      eyeContact: a.eyeContact + b.eyeContact,
      smile: a.smile + b.smile,
      posture: a.posture + b.posture,
      overallVisual: a.overallVisual + b.overallVisual,
    }))
    return {
      eyeContact: Math.round(sum.eyeContact / h.length),
      smile: Math.round(sum.smile / h.length),
      posture: Math.round(sum.posture / h.length),
      overallVisual: Math.round(sum.overallVisual / h.length),
    }
  }, [])

  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
    }
  }, [])

  return { metrics, startAnalysis, stopAnalysis, getAverageMetrics }
}
