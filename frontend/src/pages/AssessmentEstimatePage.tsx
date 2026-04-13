import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { getLatestAssessmentEstimate, streamAssessmentEstimate } from '../api/assessment'
import { useAssessmentStore } from '../store/assessment'
import type { AssessmentEstimateResult, AssessmentProfilePayload } from '../types/api'
import { logger } from '../utils/logger'

export const AssessmentEstimatePage = () => {
  const navigate = useNavigate()
  const estimate = useAssessmentStore((state) => state.estimate)
  const pendingProfile = useAssessmentStore((state) => state.pendingProfile)
  const streamingText = useAssessmentStore((state) => state.streamingText)
  const streamError = useAssessmentStore((state) => state.streamError)
  const setStreamError = useAssessmentStore((state) => state.setStreamError)
  const setEstimateContext = useAssessmentStore((state) => state.setEstimateContext)
  const resetStreamingForRetry = useAssessmentStore((state) => state.resetStreamingForRetry)

  const [loadingLatest, setLoadingLatest] = useState(false)
  /** 流式完成时立即写入，避免仅依赖 store 时顶部卡片不刷新 */
  const [committedEstimate, setCommittedEstimate] = useState<AssessmentEstimateResult | null>(null)
  const abortRef = useRef<AbortController | null>(null)

  const metricsEstimate = committedEstimate ?? estimate
  const confidencePercent = useMemo(
    () => `${Math.round((metricsEstimate?.confidence ?? 0) * 100)}%`,
    [metricsEstimate],
  )

  const runStream = useCallback(
    (profile: AssessmentProfilePayload) => {
      abortRef.current?.abort()
      abortRef.current = new AbortController()
      void streamAssessmentEstimate(
        profile,
        {
          onChunk: (text) => useAssessmentStore.getState().appendStreamingText(text),
          onComplete: ({ estimate: nextEstimate, profile: nextProfile }) => {
            setCommittedEstimate(nextEstimate)
            useAssessmentStore.getState().setEstimateContext({ profile: nextProfile, estimate: nextEstimate })
          },
          onError: (detail) => {
            setStreamError(detail)
            logger.error('Assessment stream error', { detail })
          },
        },
        abortRef.current.signal,
      )
    },
    [setStreamError],
  )

  useEffect(() => {
    if (!pendingProfile) return
    runStream(pendingProfile)
    return () => {
      abortRef.current?.abort()
    }
  }, [pendingProfile, runStream])

  useEffect(() => {
    if (pendingProfile) {
      setCommittedEstimate(null)
      return
    }
    if (estimate) {
      setCommittedEstimate(estimate)
      return
    }
    if (committedEstimate?.estimated_cefr) {
      return
    }
    let cancelled = false
    setLoadingLatest(true)
    void getLatestAssessmentEstimate()
      .then((data) => {
        if (!cancelled) {
          setEstimateContext({ profile: data.profile, estimate: data.estimate })
        }
      })
      .catch(() => {
        /* 无历史记录 */
      })
      .finally(() => {
        if (!cancelled) setLoadingLatest(false)
      })
    return () => {
      cancelled = true
    }
  }, [pendingProfile, estimate, committedEstimate, setEstimateContext])

  /** 兜底：流已结束且正文有内容，但指标仍未写入时拉一次最新（与 api 内兜底互补） */
  useEffect(() => {
    if (pendingProfile || estimate?.estimated_cefr || committedEstimate?.estimated_cefr) return
    if (!streamingText.trim()) return
    let cancelled = false
    const t = window.setTimeout(() => {
      void getLatestAssessmentEstimate()
        .then((data) => {
          if (cancelled) return
          setCommittedEstimate(data.estimate)
          setEstimateContext({ profile: data.profile, estimate: data.estimate })
        })
        .catch(() => {})
    }, 400)
    return () => {
      cancelled = true
      window.clearTimeout(t)
    }
  }, [pendingProfile, estimate, committedEstimate, streamingText, setEstimateContext])

  const handleRetry = () => {
    if (!pendingProfile) return
    resetStreamingForRetry()
    runStream(pendingProfile)
  }

  if (!metricsEstimate && loadingLatest && !pendingProfile && !streamingText.trim()) {
    return (
      <main className="mx-auto flex w-full max-w-3xl flex-1 items-center px-6 py-8">
        <section className="w-full rounded-2xl border border-stone-200/80 bg-white p-6 text-center dark:border-slate-800 dark:bg-slate-900">
          <p className="text-slate-600 dark:text-slate-300">正在加载历史结果…</p>
        </section>
      </main>
    )
  }

  if (!metricsEstimate && !pendingProfile && !loadingLatest && !streamingText.trim()) {
    return (
      <main className="mx-auto flex w-full max-w-3xl flex-1 items-center px-6 py-8">
        <section className="w-full rounded-2xl border border-stone-200/80 bg-white p-6 text-center dark:border-slate-800 dark:bg-slate-900">
          <p>未找到预估结果，请先填写信息。</p>
          <button
            type="button"
            onClick={() => navigate('/assessment/profile')}
            className="mt-4 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-brand-700"
          >
            返回填写页
          </button>
        </section>
      </main>
    )
  }

  const displaySummary = metricsEstimate?.reasoning_summary ?? streamingText
  const showLoadingBlock = Boolean(pendingProfile) && !streamingText && !streamError && !metricsEstimate
  const showMetrics = Boolean(metricsEstimate?.estimated_cefr)

  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-8">
      <section className="rounded-2xl border border-stone-200/80 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <h1 className="text-2xl font-semibold text-forest-900 dark:text-[#FFFBF0]">英语水平分析结果</h1>
        {showMetrics ? (
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-stone-200/80 p-4 dark:border-slate-700">
              <p className="text-sm text-slate-500 dark:text-slate-300">CEFR 等级</p>
              <p className="mt-1 text-2xl font-bold text-forest-700 dark:text-forest-300">{metricsEstimate!.estimated_cefr}</p>
            </div>
            <div className="rounded-xl border border-stone-200/80 p-4 dark:border-slate-700">
              <p className="text-sm text-slate-500 dark:text-slate-300">置信度</p>
              <p className="mt-1 text-2xl font-bold text-forest-700 dark:text-forest-300">{confidencePercent}</p>
            </div>
          </div>
        ) : (
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-dashed border-stone-200/80 p-4 dark:border-slate-700">
              <p className="text-sm text-slate-500 dark:text-slate-300">CEFR 等级</p>
              <p className="mt-1 text-lg text-slate-400">生成中…</p>
            </div>
            <div className="rounded-xl border border-dashed border-stone-200/80 p-4 dark:border-slate-700">
              <p className="text-sm text-slate-500 dark:text-slate-300">置信度</p>
              <p className="mt-1 text-lg text-slate-400">生成中…</p>
            </div>
          </div>
        )}

        <div className="relative mt-4 min-h-[120px] rounded-xl bg-brand-50/70 dark:bg-forest-900/35">
          {showLoadingBlock ? (
            <div className="flex flex-col items-center justify-center gap-3 py-8 text-slate-500">
              <div className="h-8 w-8 animate-spin rounded-full border-2 border-brand-500 border-t-transparent" />
              <p>正在生成评估报告，请稍候…</p>
            </div>
          ) : null}
          {streamError ? (
            <div className="space-y-2 p-4">
              <p className="text-rose-600 dark:text-rose-400">{streamError}</p>
              {pendingProfile ? (
                <button
                  type="button"
                  onClick={handleRetry}
                  className="rounded-lg bg-brand-600 px-3 py-1.5 text-sm text-white transition hover:bg-brand-700"
                >
                  重试
                </button>
              ) : null}
            </div>
          ) : null}
          {displaySummary ? (
            <div
              className="max-h-[min(60vh,28rem)] overflow-y-auto overscroll-contain p-4 text-sm leading-7 text-slate-700 dark:text-slate-200"
              style={{ scrollbarGutter: 'stable' }}
            >
              <div className="whitespace-pre-wrap">{displaySummary}</div>
            </div>
          ) : null}
        </div>

        {showMetrics ? (
          <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">
            英语水平等级：
            <span className="font-medium text-forest-700 dark:text-forest-300">{metricsEstimate!.recommended_start_level}</span>
          </p>
        ) : (
          <p className="mt-3 text-sm text-slate-500">推荐起始等级将在正文生成完成后显示。</p>
        )}

        <div className="mt-6 flex gap-3">
          <button
            type="button"
            onClick={() => navigate('/dashboard')}
            disabled={!metricsEstimate}
            className="rounded-lg bg-brand-600 px-5 py-2 text-sm font-medium text-white transition hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-70"
          >
            进入学习面板
          </button>
          <button
            type="button"
            onClick={() => navigate('/assessment/profile')}
            className="rounded-lg bg-forest-600 px-5 py-2 text-sm font-medium text-white transition hover:bg-forest-700"
          >
            重新评估
          </button>
        </div>
      </section>
    </main>
  )
}
