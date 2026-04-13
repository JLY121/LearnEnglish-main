import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { FileUp, Type, Upload } from 'lucide-react'
import { createDocumentTask, createLearningItem, getDocumentTaskStatus } from '../api/learning'
import type { DocumentTaskStatus } from '../types/api'
import { logger } from '../utils/logger'

type InputMode = 'upload' | 'text'
const STATUS_PROCESSING: DocumentTaskStatus = '上传/解析中'
const STATUS_SUCCESS: DocumentTaskStatus = '上传/解析成功！'
const STATUS_FAILED: DocumentTaskStatus = '上传/解析失败，请重试'

export const LearningCreatePage = () => {
  const navigate = useNavigate()
  const [title, setTitle] = useState('')
  const [mode, setMode] = useState<InputMode>('upload')
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [textContent, setTextContent] = useState('')
  const [errorMessage, setErrorMessage] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [taskId, setTaskId] = useState<number | null>(null)
  const [learningItemId, setLearningItemId] = useState<number | null>(null)
  const [taskStatus, setTaskStatus] = useState<DocumentTaskStatus | null>(null)
  const [taskErrorMessage, setTaskErrorMessage] = useState('')

  const previewText = useMemo(() => {
    if (mode === 'upload') {
      return selectedFile ? `文件：${selectedFile.name}` : ''
    }
    return textContent.trim().slice(0, 80)
  }, [mode, selectedFile, textContent])

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null
    setSelectedFile(file)
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    if (!title.trim()) {
      setErrorMessage('请输入学习内容名称')
      return
    }

    if (mode === 'upload' && !selectedFile) {
      setErrorMessage('请先上传文件')
      return
    }

    if (mode === 'text' && !textContent.trim()) {
      setErrorMessage('请输入学习内容')
      return
    }

    setErrorMessage('')
    setSubmitting(true)
    setTaskErrorMessage('')
    setTaskStatus(STATUS_PROCESSING)
    logger.info('Create learning task submitted', {
      title: title.trim(),
      mode,
      hasPreview: Boolean(previewText),
    })

    try {
      const session = await createLearningItem(title.trim())
      const created = await createDocumentTask({
        sessionId: session.id,
        title: title.trim(),
        sourceType: mode,
        textContent: mode === 'text' ? textContent : undefined,
        file: mode === 'upload' ? selectedFile ?? undefined : undefined,
      })
      setTaskId(created.task_id)
      setLearningItemId(created.learning_item_id)
      setTaskStatus(created.status)
    } catch (error) {
      logger.error('Create learning task failed', { error })
      const message = error instanceof Error ? error.message : '创建失败，请稍后重试'
      setErrorMessage(message)
      setTaskStatus(STATUS_FAILED)
    } finally {
      setSubmitting(false)
    }
  }

  useEffect(() => {
    if (!taskId || taskStatus !== STATUS_PROCESSING) {
      return
    }

    const timer = window.setInterval(() => {
      void (async () => {
        try {
          const task = await getDocumentTaskStatus(taskId)
          setTaskStatus(task.status)
          if (task.status === STATUS_SUCCESS) {
            window.clearInterval(timer)
            const targetId = learningItemId ?? task.task_id
            navigate(`/learning/${targetId}?taskId=${task.task_id}`)
            return
          }
          if (task.status === STATUS_FAILED) {
            window.clearInterval(timer)
            setTaskErrorMessage(task.error_message ?? '')
          }
        } catch (error) {
          logger.error('Poll document task status failed', { error, taskId })
          setTaskStatus(STATUS_FAILED)
          setTaskErrorMessage('任务状态查询失败，请重试')
          window.clearInterval(timer)
        }
      })()
    }, 1500)

    return () => {
      window.clearInterval(timer)
    }
  }, [learningItemId, navigate, taskId, taskStatus])

  const statusClassName =
    taskStatus === STATUS_SUCCESS
      ? 'text-forest-600 dark:text-forest-400'
      : taskStatus === STATUS_FAILED
        ? 'text-rose-500'
        : 'text-brand-600'

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-8">
      <section className="rounded-2xl border border-stone-200/80 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <h1 className="text-2xl font-semibold text-forest-900 dark:text-[#FFFBF0]">创建学习内容</h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
          可通过上传文档或直接输入文本两种方式创建学习任务。
        </p>

        <form className="mt-6 space-y-5" onSubmit={handleSubmit}>
          <div>
            <label className="mb-2 block text-sm font-medium text-slate-700 dark:text-slate-200">
              学习内容名称
            </label>
            <input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="例如：小王子节选"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none transition focus:border-brand-500 dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setMode('upload')}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition ${
                mode === 'upload'
                  ? 'bg-brand-600 text-white hover:bg-brand-700'
                  : 'bg-forest-100 text-forest-800 hover:bg-forest-200 dark:bg-forest-900/50 dark:text-forest-100 dark:hover:bg-forest-800/70'
              }`}
            >
              <Upload size={16} />
              上传文档
            </button>
            <button
              type="button"
              onClick={() => setMode('text')}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition ${
                mode === 'text'
                  ? 'bg-brand-600 text-white hover:bg-brand-700'
                  : 'bg-forest-100 text-forest-800 hover:bg-forest-200 dark:bg-forest-900/50 dark:text-forest-100 dark:hover:bg-forest-800/70'
              }`}
            >
              <Type size={16} />
              直接输入文本
            </button>
          </div>

          <div className="space-y-4">
            <div className="rounded-xl border border-slate-300 p-5 dark:border-slate-700">
              <label className="mb-3 block text-base font-medium">上传文档的部分（支持 PDF / Word / TXT）</label>
              <input
                type="file"
                accept=".pdf,.doc,.docx,.txt"
                onChange={handleFileChange}
                className="block w-full text-sm text-slate-600 file:mr-4 file:rounded-md file:border-0 file:bg-brand-50 file:px-3 file:py-2 file:text-brand-700 hover:file:bg-brand-100 dark:text-slate-300 dark:file:bg-brand-900/30 dark:file:text-brand-300"
              />
              {selectedFile ? (
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">已选择：{selectedFile.name}</p>
              ) : null}
            </div>

            <div className="rounded-xl border border-slate-300 p-5 dark:border-slate-700">
              <label className="mb-3 block text-base font-medium">请在下方输入框中直接输入内容</label>
              <textarea
                value={textContent}
                onChange={(event) => setTextContent(event.target.value)}
                rows={8}
                placeholder="请在这里输入学习内容..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none transition focus:border-brand-500 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>

          {errorMessage ? <p className="text-sm text-rose-500">{errorMessage}</p> : null}
          {taskStatus ? (
            <p className={`text-sm font-medium ${statusClassName}`}>
              当前状态：{taskStatus}
              {taskStatus === STATUS_FAILED && taskErrorMessage ? `（${taskErrorMessage}）` : ''}
            </p>
          ) : null}

          <div className="flex items-center gap-3">
            <button
              type="submit"
              disabled={submitting || taskStatus === STATUS_PROCESSING}
              className="inline-flex items-center gap-2 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <FileUp size={16} />
              {submitting || taskStatus === STATUS_PROCESSING ? '上传/解析中...' : '创建任务'}
            </button>
            <button
              type="button"
              onClick={() => navigate('/dashboard')}
              className="rounded-lg bg-forest-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-forest-700"
            >
              返回
            </button>
          </div>
        </form>
      </section>
    </main>
  )
}
