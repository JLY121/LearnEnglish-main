import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { AlignLeft, BookMarked, Volume2, X } from 'lucide-react'
import { List, type RowComponentProps } from 'react-window'
import {
  getDocumentResultPage,
  getDocumentRewriteJobStatus,
  getDocumentTaskStatus,
  getLearningItemDetail,
  getTextLookup,
  restoreDocumentOriginal,
  startDocumentRewrite,
  switchToRewrittenDocument,
} from '../api/learning'
import type { DocumentParagraph, DocumentTaskStatus, LearningContent } from '../types/api'
import { logger } from '../utils/logger'

const fallbackContent: LearningContent = {
  id: 1,
  title: '商务英语表达',
  content:
    'Here is your processed learning content. You can read key phrases, grammar points, and example sentences here.',
  progress: 35,
}

const STATUS_PROCESSING: DocumentTaskStatus = '上传/解析中'
const STATUS_SUCCESS: DocumentTaskStatus = '上传/解析成功！'
const STATUS_FAILED: DocumentTaskStatus = '上传/解析失败，请重试'
const PAGE_SIZE = 30

interface ParagraphRowProps {
  paragraphs: DocumentParagraph[]
  selectedTokenIdx: number | null
  onSelect: (idx: number, word: string, event: ReactMouseEvent<HTMLButtonElement>) => void
}

type LookupPopup =
  | {
      type: 'word'
      text: string
      lemma: string
      translation: string
      x: number
      y: number
    }
  | {
      type: 'sentence'
      text: string
      translation: string
      x: number
      y: number
    }

const lookupPopupGlassClass =
  'fixed z-50 min-w-[min(22rem,calc(100vw-2rem))] max-w-[min(28rem,calc(100vw-2rem))] rounded-xl border border-white/10 bg-black/70 px-3 py-2.5 text-sm text-slate-100 shadow-2xl ring-1 ring-white/5 backdrop-blur-xl'

// 英文可交互词判定：仅对英文单词开放点击/悬浮，标点符号直接按普通文本渲染
const WORD_TOKEN_PATTERN = /^[A-Za-z]+(?:'[A-Za-z]+)?$/

// 段落排版参数（控制段落高度估算）
const ESTIMATED_CHARS_PER_LINE = 105
const PARAGRAPH_LINE_HEIGHT = 32
const PARAGRAPH_VERTICAL_PADDING = 8

const getParagraphRowHeight = (index: number, rowProps: ParagraphRowProps) => {
  const paragraph = rowProps.paragraphs[index]
  if (!paragraph) {
    return 96
  }
  const textLength = paragraph.runs.reduce(
    (total, run) => total + run.word.length + (run.trailing?.length ?? 0),
    0,
  )
  const lineCount = Math.max(1, Math.ceil(textLength / ESTIMATED_CHARS_PER_LINE))
  return lineCount * PARAGRAPH_LINE_HEIGHT + PARAGRAPH_VERTICAL_PADDING
}

const ParagraphRow = ({
  index,
  style,
  paragraphs,
  selectedTokenIdx,
  onSelect,
}: RowComponentProps<ParagraphRowProps>) => {
  const paragraph = paragraphs[index]

  // 前端将后端返回的 paragraphs[].runs[] 渲染成交互文本
  return (
    <div style={style} className="border-b border-slate-100 px-2 py-3 dark:border-slate-800">
      <p className="text-base leading-8 text-slate-800 dark:text-slate-100">
        {paragraph.runs.map((run) => {
          const active = run.idx === selectedTokenIdx
          const interactive = run.clickable && WORD_TOKEN_PATTERN.test(run.word)
          if (!interactive) {
            // 标点符号不需要交互，直接渲染
            return (
              <span key={run.idx}>
                {run.word}
                {run.trailing}
              </span>
            )
          }
          // 可交互单词渲染为按钮
          return (
            <span key={run.idx}>
              <button
                type="button"
                onClick={(event) => onSelect(run.idx, run.word, event)}
                className={`rounded-sm px-0 py-0 transition ${
                  active
                    ? 'bg-brand-100 text-brand-700 dark:bg-brand-900/30 dark:text-brand-300'
                    : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {run.word}
              </button>
              {run.trailing}
            </span>
          )
        })}
      </p>
    </div>
  )
}

type RewriteModalMode =
  | 'confirm'
  | 'progress'
  | 'assessment_required'
  | 'error'
  | 'already_rewritten_choice'

export const LearningContentPage = () => {
  const { id } = useParams()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const [content, setContent] = useState<LearningContent>(fallbackContent)
  const [taskStatus, setTaskStatus] = useState<DocumentTaskStatus | null>(null)
  const [taskError, setTaskError] = useState('')
  const [paragraphs, setParagraphs] = useState<DocumentParagraph[]>([])
  const [page, setPage] = useState(1)
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(false)
  const [totalTokens, setTotalTokens] = useState(0)
  const [selectedTokenIdx, setSelectedTokenIdx] = useState<number | null>(null)
  const [isTaskMode, setIsTaskMode] = useState(false)
  const [lookupPopup, setLookupPopup] = useState<LookupPopup | null>(null)
  const [viewingRewritten, setViewingRewritten] = useState(false)
  const [hasRewrittenSnapshot, setHasRewrittenSnapshot] = useState(false)
  const [switchingView, setSwitchingView] = useState(false)
  const [rewriteModalOpen, setRewriteModalOpen] = useState(false)
  const [rewriteModalMode, setRewriteModalMode] = useState<RewriteModalMode>('confirm')
  const [rewriteJobId, setRewriteJobId] = useState<number | null>(null)
  const [rewriteStage, setRewriteStage] = useState<string | null>(null)
  const [rewriteError, setRewriteError] = useState('')
  const [rewriteSubmitting, setRewriteSubmitting] = useState(false)
  const [restoring, setRestoring] = useState(false)
  const selectionScopeRef = useRef<HTMLDivElement | null>(null)
  const popupRef = useRef<HTMLDivElement | null>(null)
  const lookupRequestSeqRef = useRef(0)
  const rewritePollRef = useRef<ReturnType<typeof window.setInterval> | null>(null)

  const resolvedTaskId = useMemo(() => {
    const fromQuery = searchParams.get('taskId')
    if (!fromQuery) {
      return null
    }
    const taskId = Number(fromQuery)
    return Number.isNaN(taskId) ? null : taskId
  }, [id, searchParams])

  const loadParagraphPage = useCallback(
    async (taskId: number, nextPage: number) => {
      setLoading(true)
      try {
        // 前端访问后端接口：按页拉取解析后的段落数据（/documents/tasks/{taskId}/result）
        const result = await getDocumentResultPage(taskId, nextPage, PAGE_SIZE)
        setParagraphs((prev) => (nextPage === 1 ? result.paragraphs : [...prev, ...result.paragraphs]))
        setTotalTokens(result.total_tokens)
        if (nextPage === 1) {
          setViewingRewritten(Boolean(result.viewing_rewritten))
          setHasRewrittenSnapshot(Boolean(result.has_rewritten_snapshot))
        }
        setPage(nextPage)
        setHasMore(result.has_more)
      } finally {
        setLoading(false)
      }
    },
    [],
  )

  useEffect(() => {
    const fetchContent = async () => {
      if (!id) return
      try {
        if (resolvedTaskId) {
          // 前端访问后端接口：查询任务状态（/documents/tasks/{taskId}）
          const task = await getDocumentTaskStatus(resolvedTaskId)
          setIsTaskMode(true)
          setTaskStatus(task.status)
          setContent((prev) => ({ ...prev, id: task.task_id, title: task.title }))
          if (task.status === STATUS_SUCCESS) {
            await loadParagraphPage(resolvedTaskId, 1)
          } else if (task.status === STATUS_FAILED) {
            setTaskError(task.error_message ?? '')
          }
          return
        }
      } catch {
        // 任务接口不存在时回落为旧学习详情模式
      }

      try {
        // 前端访问后端接口：旧模式详情接口（/learning-items/{id}）
        const data = await getLearningItemDetail(Number(id))
        setContent(data)
        setIsTaskMode(false)
      } catch {
        logger.warn('Learning content fallback request failed', { id })
      }
    }

    void fetchContent()
  }, [id, loadParagraphPage, resolvedTaskId])

  useEffect(() => {
    if (!isTaskMode || !resolvedTaskId || taskStatus !== STATUS_PROCESSING) {
      return
    }

    const timer = window.setInterval(() => {
      void (async () => {
        try {
          // 轮询查询后端任务状态，成功后触发段落加载
          const task = await getDocumentTaskStatus(resolvedTaskId)
          setTaskStatus(task.status)
          setContent((prev) => ({ ...prev, title: task.title }))
          if (task.status === STATUS_SUCCESS) {
            window.clearInterval(timer)
            await loadParagraphPage(resolvedTaskId, 1)
            return
          }
          if (task.status === STATUS_FAILED) {
            window.clearInterval(timer)
            setTaskError(task.error_message ?? '')
          }
        } catch (error) {
          logger.error('Polling document status failed on content page', { error, resolvedTaskId })
          window.clearInterval(timer)
          setTaskStatus(STATUS_FAILED)
          setTaskError('任务状态查询失败，请稍后重试')
        }
      })()
    }, 1500)

    return () => {
      window.clearInterval(timer)
    }
  }, [isTaskMode, loadParagraphPage, resolvedTaskId, taskStatus])

  const handleRowsRendered = (
    visibleRows: { startIndex: number; stopIndex: number },
    _allRows: { startIndex: number; stopIndex: number },
  ) => {
    if (!isTaskMode || !resolvedTaskId || loading || !hasMore) {
      return
    }
    if (visibleRows.stopIndex >= paragraphs.length - 6) {
      void loadParagraphPage(resolvedTaskId, page + 1)
    }
  }

  const speakText = useCallback((text: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return
    }
    window.speechSynthesis.cancel()
    const utterance = new SpeechSynthesisUtterance(text)
    utterance.lang = 'en-US'
    utterance.rate = 0.95
    utterance.pitch = 1
    utterance.volume = 1
    window.speechSynthesis.speak(utterance)
  }, [])

  const stopSpeaking = useCallback(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return
    }
    window.speechSynthesis.cancel()
  }, [])

  const closeLookupPopup = useCallback(() => {
    lookupRequestSeqRef.current += 1
    stopSpeaking()
    setLookupPopup((prev) => {
      if (prev?.type === 'sentence' && typeof window !== 'undefined') {
        window.getSelection()?.removeAllRanges()
      }
      return null
    })
    setSelectedTokenIdx(null)
  }, [stopSpeaking])

  useEffect(() => {
    return () => {
      stopSpeaking()
    }
  }, [stopSpeaking])

  useEffect(() => {
    if (!lookupPopup) {
      return
    }
    const handleDocumentMouseDown = (event: MouseEvent) => {
      const target = event.target
      if (!(target instanceof Node)) {
        return
      }
      if (popupRef.current?.contains(target)) {
        return
      }
      closeLookupPopup()
    }
    document.addEventListener('mousedown', handleDocumentMouseDown, true)
    return () => {
      document.removeEventListener('mousedown', handleDocumentMouseDown, true)
    }
  }, [lookupPopup, closeLookupPopup])

  const handleWordClick = useCallback(
    (idx: number, word: string, event: ReactMouseEvent<HTMLButtonElement>) => {
      const requestSeq = ++lookupRequestSeqRef.current
      setSelectedTokenIdx(idx)
      speakText(word)
      const rect = event.currentTarget.getBoundingClientRect()
      setLookupPopup({
        type: 'word',
        text: word,
        lemma: word.toLowerCase(),
        translation: '翻译中...',
        x: rect.left + rect.width / 2,
        y: rect.top - 8,
      })
      void (async () => {
        try {
          const result = await getTextLookup(word, 'word')
          setLookupPopup((prev) => {
            if (requestSeq !== lookupRequestSeqRef.current) {
              return prev
            }
            if (!prev || prev.type !== 'word' || prev.text !== word) {
              return prev
            }
            return {
              ...prev,
              lemma: result.lemma?.trim() || word.toLowerCase(),
              translation: result.translation?.trim() || '暂无翻译',
            }
          })
        } catch {
          setLookupPopup((prev) => {
            if (requestSeq !== lookupRequestSeqRef.current) {
              return prev
            }
            if (!prev || prev.type !== 'word' || prev.text !== word) {
              return prev
            }
            return { ...prev, translation: '翻译查询失败' }
          })
        }
      })()
    },
    [speakText],
  )

  const handleSelectionMouseUp = useCallback(() => {
    if (typeof window === 'undefined') {
      return
    }
    const selection = window.getSelection()
    if (!selection || selection.isCollapsed) {
      return
    }
    const anchorNode = selection.anchorNode
    if (!anchorNode || !selectionScopeRef.current?.contains(anchorNode)) {
      return
    }
    const text = selection.toString().replace(/\s+/g, ' ').trim()
    if (!text || !/[A-Za-z]/.test(text) || text.length < 2) {
      return
    }
    const range = selection.rangeCount > 0 ? selection.getRangeAt(0) : null
    const rect = range?.getBoundingClientRect()
    const x = rect ? rect.left + rect.width / 2 : window.innerWidth / 2
    const y = rect ? rect.top - 8 : 120
    const requestSeq = ++lookupRequestSeqRef.current
    setSelectedTokenIdx(null)
    speakText(text)
    setLookupPopup({ type: 'sentence', text, translation: '翻译中...', x, y })
    void (async () => {
      try {
        const result = await getTextLookup(text, 'sentence')
        setLookupPopup((prev) => {
          if (requestSeq !== lookupRequestSeqRef.current) {
            return prev
          }
          if (!prev || prev.type !== 'sentence' || prev.text !== text) {
            return prev
          }
          return {
            ...prev,
            translation: result.translation?.trim() || '暂无翻译',
          }
        })
      } catch {
        setLookupPopup((prev) => {
          if (requestSeq !== lookupRequestSeqRef.current) {
            return prev
          }
          if (!prev || prev.type !== 'sentence' || prev.text !== text) {
            return prev
          }
          return {
            ...prev,
            translation: '翻译查询失败',
          }
        })
      }
    })()
  }, [speakText])

  const closeRewriteModal = useCallback(() => {
    if (rewritePollRef.current) {
      window.clearInterval(rewritePollRef.current)
      rewritePollRef.current = null
    }
    setRewriteModalOpen(false)
    setRewriteModalMode('confirm')
    setRewriteJobId(null)
    setRewriteStage(null)
    setRewriteError('')
    setRewriteSubmitting(false)
  }, [])

  useEffect(() => {
    return () => {
      if (rewritePollRef.current) {
        window.clearInterval(rewritePollRef.current)
      }
    }
  }, [])

  const rewriteStageLabel = (stage: string | null) => {
    if (!stage) {
      return '准备中…'
    }
    if (stage === 'evaluating') {
      return '正在评估当前文档的 CEFR 等级'
    }
    if (stage === 'rewriting') {
      return '正在改写'
    }
    if (stage === 'grammar_checking') {
      return '正在进行语法检查'
    }
    if (stage === 'completed') {
      return '已完成'
    }
    return stage
  }

  const handleOpenRewriteModal = useCallback(() => {
    setRewriteError('')
    setRewriteStage(null)
    setRewriteJobId(null)
    if (hasRewrittenSnapshot && !viewingRewritten) {
      setRewriteModalMode('already_rewritten_choice')
      setRewriteModalOpen(true)
      return
    }
    setRewriteModalMode('confirm')
    setRewriteModalOpen(true)
  }, [hasRewrittenSnapshot, viewingRewritten])

  const handleConfirmRewrite = useCallback(async () => {
    if (!resolvedTaskId) {
      return
    }
    setRewriteSubmitting(true)
    setRewriteError('')
    try {
      const { job_id: jid } = await startDocumentRewrite(resolvedTaskId)
      setRewriteJobId(jid)
      setRewriteModalMode('progress')
      const poll = async () => {
        try {
          const st = await getDocumentRewriteJobStatus(resolvedTaskId, jid)
          setRewriteStage(st.stage ?? null)
          if (st.status === 'success') {
            if (rewritePollRef.current) {
              window.clearInterval(rewritePollRef.current)
              rewritePollRef.current = null
            }
            closeRewriteModal()
            await loadParagraphPage(resolvedTaskId, 1)
          } else if (st.status === 'failed') {
            if (rewritePollRef.current) {
              window.clearInterval(rewritePollRef.current)
              rewritePollRef.current = null
            }
            setRewriteModalMode('error')
            setRewriteError(st.error_message ?? '改写失败')
          }
        } catch {
          if (rewritePollRef.current) {
            window.clearInterval(rewritePollRef.current)
            rewritePollRef.current = null
          }
          setRewriteModalMode('error')
          setRewriteError('状态查询失败，请稍后重试')
        }
      }
      await poll()
      rewritePollRef.current = window.setInterval(poll, 1500)
    } catch (e) {
      const err = e as Error & { detail?: unknown; statusCode?: number }
      const detail =
        err.detail && typeof err.detail === 'object' && err.detail !== null
          ? (err.detail as { code?: string; message?: string })
          : undefined
      if (err.statusCode === 403 && detail?.code === 'ASSESSMENT_REQUIRED') {
        setRewriteModalMode('assessment_required')
      } else if (detail?.code === 'REWRITE_IN_PROGRESS') {
        setRewriteModalMode('error')
        setRewriteError(detail.message ?? '该文档正在改写中')
      } else if (detail?.code === 'ALREADY_VIEWING_REWRITTEN') {
        setRewriteModalMode('error')
        setRewriteError(detail.message ?? '请先恢复原文后再发起改写')
      } else {
        setRewriteModalMode('error')
        setRewriteError(err.message || '请求失败')
      }
    } finally {
      setRewriteSubmitting(false)
    }
  }, [closeRewriteModal, loadParagraphPage, resolvedTaskId])

  const handleRestoreOriginal = useCallback(async () => {
    if (!resolvedTaskId) {
      return
    }
    setRestoring(true)
    try {
      const res = await restoreDocumentOriginal(resolvedTaskId)
      if (res.restored) {
        await loadParagraphPage(resolvedTaskId, 1)
      }
    } finally {
      setRestoring(false)
    }
  }, [loadParagraphPage, resolvedTaskId])

  const handleSwitchToRewritten = useCallback(
    async (fromModal: boolean) => {
      if (!resolvedTaskId) {
        return
      }
      setSwitchingView(true)
      try {
        const res = await switchToRewrittenDocument(resolvedTaskId)
        if (res.switched) {
          if (fromModal) {
            closeRewriteModal()
          }
          await loadParagraphPage(resolvedTaskId, 1)
        }
      } finally {
        setSwitchingView(false)
      }
    },
    [closeRewriteModal, loadParagraphPage, resolvedTaskId],
  )

  const handleChooseReRewrite = useCallback(() => {
    setRewriteModalMode('confirm')
  }, [])

  const rowProps = useMemo<ParagraphRowProps>(
    () => ({
      paragraphs,
      selectedTokenIdx,
      onSelect: handleWordClick,
    }),
    [paragraphs, selectedTokenIdx, handleWordClick],
  )

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-8">
      <section className="rounded-2xl border border-stone-200/80 bg-white p-8 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 flex-1">
            <h1 className="text-3xl font-semibold text-forest-900 dark:text-[#FFFBF0]">{content.title}</h1>
          </div>
          {isTaskMode && resolvedTaskId && taskStatus === STATUS_SUCCESS ? (
            <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
              {viewingRewritten && hasRewrittenSnapshot ? (
                <button
                  type="button"
                  disabled={restoring}
                  onClick={() => void handleRestoreOriginal()}
                  className="inline-flex min-h-[2.5rem] items-center justify-center rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white shadow-md transition hover:bg-brand-700 disabled:opacity-50"
                >
                  {restoring ? '恢复中…' : '恢复为原文档'}
                </button>
              ) : null}
              {!viewingRewritten && hasRewrittenSnapshot ? (
                <>
                  <button
                    type="button"
                    onClick={handleOpenRewriteModal}
                    className="inline-flex min-h-[2.5rem] items-center justify-center rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white shadow-md transition hover:bg-brand-700"
                  >
                    文档改写
                  </button>
                  <button
                    type="button"
                    disabled={switchingView}
                    onClick={() => void handleSwitchToRewritten(false)}
                    className="inline-flex min-h-[2.5rem] items-center justify-center rounded-xl bg-forest-600 px-4 py-2 text-sm font-semibold text-white shadow-md transition hover:bg-forest-700 disabled:opacity-50"
                  >
                    {switchingView ? '切换中…' : '进入改写后文档'}
                  </button>
                </>
              ) : null}
              {!viewingRewritten && !hasRewrittenSnapshot ? (
                <button
                  type="button"
                  onClick={handleOpenRewriteModal}
                  className="inline-flex min-h-[2.5rem] items-center justify-center rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white shadow-md transition hover:bg-brand-700"
                >
                  文档改写
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
        {!isTaskMode ? (
          <p className="mt-6 whitespace-pre-wrap text-lg leading-8 text-slate-700 dark:text-slate-300">
            {content.content}
          </p>
        ) : (
          <div className="mt-6">
            {taskStatus === STATUS_PROCESSING ? (
              <p className="text-base font-medium text-brand-600">{STATUS_PROCESSING}</p>
            ) : null}
            {taskStatus === STATUS_FAILED ? (
              <p className="text-base font-medium text-rose-500">
                {STATUS_FAILED}
                {taskError ? `（${taskError}）` : ''}
              </p>
            ) : null}
            {taskStatus === STATUS_SUCCESS ? (
              <div ref={selectionScopeRef} onMouseUp={handleSelectionMouseUp}>
                <p className="mb-3 text-sm text-slate-500 dark:text-slate-400">
                  点击单词：弹出释义并发音；划选句子：弹窗翻译并可发音。当前已加载 {paragraphs.length} 个段落，共{' '}
                  {totalTokens} 个词
                </p>
                <List<ParagraphRowProps>
                  rowCount={paragraphs.length}
                  rowHeight={getParagraphRowHeight}
                  rowComponent={ParagraphRow}
                  rowProps={rowProps}
                  onRowsRendered={handleRowsRendered}
                  // 文本容器参数：height 控制可视区高度；width 控制内容区宽度
                  style={{ height: 520, width: '100%' }}
                />
                {loading ? (
                  <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">加载中...</p>
                ) : null}
              </div>
            ) : null}
          </div>
        )}
      </section>
      {lookupPopup ? (
        <div
          ref={popupRef}
          onMouseDown={(event) => event.preventDefault()}
          className={lookupPopupGlassClass}
          style={{ left: lookupPopup.x, top: lookupPopup.y, transform: 'translate(-50%, -100%)' }}
        >
          <div className="flex items-start justify-between gap-2 border-b border-white/10 pb-2">
            <div className="min-w-0 font-semibold text-white">
              {lookupPopup.type === 'word' ? lookupPopup.text : '整句翻译'}
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-xs text-slate-300 hover:bg-white/10 hover:text-white"
                onClick={() => speakText(lookupPopup.text)}
              >
                <Volume2 className="h-3.5 w-3.5" aria-hidden />
                朗读
              </button>
              <button
                type="button"
                className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white"
                aria-label="关闭"
                onClick={closeLookupPopup}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
          {lookupPopup.type === 'word' ? (
            <div className="mt-2 max-h-[min(50vh,22rem)] space-y-3 overflow-y-auto pr-0.5">
              <div className="flex items-start gap-2">
                <BookMarked className="mt-0.5 h-3.5 w-3.5 shrink-0 text-forest-400" aria-hidden />
                <div className="min-w-0">
                  <span className="text-xs text-slate-400">原型</span>
                  <div className="text-sm text-slate-100">
                    {lookupPopup.lemma || (lookupPopup.translation === '翻译中...' ? '…' : '—')}
                  </div>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <AlignLeft className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-300" aria-hidden />
                <div className="min-w-0 flex-1">
                  <span className="text-xs text-slate-400">释义</span>
                  <p className="mt-0.5 text-sm leading-relaxed text-slate-200">{lookupPopup.translation}</p>
                </div>
              </div>
            </div>
          ) : (
            <div className="mt-2 text-sm leading-relaxed text-slate-200">
              <span className="inline-flex items-center gap-1.5 text-xs text-brand-300">
                <AlignLeft className="h-3.5 w-3.5" aria-hidden />
                译文
              </span>
              <p className="mt-1 pl-5">{lookupPopup.translation}</p>
            </div>
          )}
        </div>
      ) : null}
      {rewriteModalOpen ? (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="rewrite-modal-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-stone-200/80 bg-white p-6 shadow-xl dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-3">
              <h2 id="rewrite-modal-title" className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                文档改写
              </h2>
              <button
                type="button"
                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
                aria-label="关闭"
                onClick={closeRewriteModal}
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {rewriteModalMode === 'already_rewritten_choice' ? (
              <div className="mt-4 space-y-4 text-sm text-slate-600 dark:text-slate-300">
                <p>该文档已进行过改写。您想查看最近一次改写结果，还是基于原文重新改写？</p>
                <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:justify-end">
                  <button
                    type="button"
                    disabled={switchingView}
                    onClick={() => void handleSwitchToRewritten(true)}
                    className="inline-flex min-h-[2.5rem] items-center justify-center rounded-xl bg-forest-600 px-4 py-2 text-sm font-semibold text-white shadow-md transition hover:bg-forest-700 disabled:opacity-50"
                  >
                    {switchingView ? '切换中…' : '进入改写后文档'}
                  </button>
                  <button
                    type="button"
                    onClick={handleChooseReRewrite}
                    className="inline-flex min-h-[2.5rem] items-center justify-center rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white shadow-md transition hover:bg-brand-700"
                  >
                    重新改写
                  </button>
                  <button
                    type="button"
                    onClick={closeRewriteModal}
                    className="rounded-lg border border-stone-200/80 px-3 py-2 text-sm dark:border-slate-600"
                  >
                    取消
                  </button>
                </div>
              </div>
            ) : null}
            {rewriteModalMode === 'confirm' ? (
              <div className="mt-4 space-y-4 text-sm text-slate-600 dark:text-slate-300">
                <p>
                  将根据您在英语能力评估中的等级，对全文进行升级或降级改写，并做语法微调。处理可能需要数十秒至数分钟，请保持页面打开。
                </p>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={closeRewriteModal}
                    className="rounded-lg border border-stone-200/80 px-3 py-1.5 text-sm dark:border-slate-600"
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    disabled={rewriteSubmitting}
                    onClick={() => void handleConfirmRewrite()}
                    className="inline-flex min-h-[2.5rem] items-center justify-center rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white shadow-md transition hover:bg-brand-700 disabled:opacity-50"
                  >
                    {rewriteSubmitting ? '提交中…' : '确认改写'}
                  </button>
                </div>
              </div>
            ) : null}
            {rewriteModalMode === 'progress' ? (
              <div className="mt-4 space-y-3 text-sm text-slate-600 dark:text-slate-300">
                <p className="font-medium text-brand-700 dark:text-brand-300">{rewriteStageLabel(rewriteStage)}</p>
                <p className="text-xs text-slate-500">任务编号：{rewriteJobId ?? '—'}</p>
              </div>
            ) : null}
            {rewriteModalMode === 'assessment_required' ? (
              <div className="mt-4 space-y-4 text-sm text-slate-600 dark:text-slate-300">
                <p>要使用文档改写功能，需要先完成英语能力评估。</p>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={closeRewriteModal}
                    className="rounded-lg border border-stone-200/80 px-3 py-1.5 text-sm dark:border-slate-600"
                  >
                    关闭
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/assessment/profile')}
                    className="rounded-lg bg-brand-600 px-3 py-1.5 text-sm font-medium text-white transition hover:bg-brand-700"
                  >
                    去评估
                  </button>
                </div>
              </div>
            ) : null}
            {rewriteModalMode === 'error' ? (
              <div className="mt-4 space-y-4 text-sm text-slate-600 dark:text-slate-300">
                <p className="text-rose-600 dark:text-rose-400">{rewriteError || '操作失败'}</p>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={closeRewriteModal}
                    className="rounded-lg bg-forest-700 px-3 py-1.5 text-sm text-white transition hover:bg-forest-600"
                  >
                    关闭
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </main>
  )
}

