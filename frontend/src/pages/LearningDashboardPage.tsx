import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Plus, X } from 'lucide-react'
import { LearningCard } from '../components/learning/LearningCard'
import type { LearningItem } from '../types/api'
import { deleteLearningItem, getLearningItems, renameLearningItem } from '../api/learning'
import { logger } from '../utils/logger'

export const LearningDashboardPage = () => {
  const [items, setItems] = useState<LearningItem[]>([])
  const [loading, setLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')
  const [renameTarget, setRenameTarget] = useState<LearningItem | null>(null)
  const [renameDraft, setRenameDraft] = useState('')
  const [renameSubmitting, setRenameSubmitting] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<LearningItem | null>(null)
  const [deleteSubmitting, setDeleteSubmitting] = useState(false)
  const renameInputRef = useRef<HTMLInputElement>(null)
  const normalizedItems = useMemo(
    () =>
      items.map((item) => ({
        ...item,
        preview: item.preview ?? '点击查看详情，继续学习该内容。',
      })),
    [items],
  )

  const fetchItems = async () => {
    setLoading(true)
    try {
      const data = await getLearningItems()
      setItems(
        data.map((item) => ({
          ...item,
          preview: item.preview ?? `学习主题：${item.title}`,
        })),
      )
      setErrorMessage('')
    } catch (error) {
      logger.error('Load learning sessions failed', { error })
      setErrorMessage('学习任务加载失败，请刷新重试')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void fetchItems()
  }, [])

  useEffect(() => {
    if (renameTarget) {
      renameInputRef.current?.focus()
      renameInputRef.current?.select()
    }
  }, [renameTarget])

  const openRenameModal = (item: LearningItem) => {
    setRenameTarget(item)
    setRenameDraft(item.title)
  }

  const closeRenameModal = () => {
    if (renameSubmitting) return
    setRenameTarget(null)
    setRenameDraft('')
  }

  const confirmRename = async () => {
    if (!renameTarget) return
    const title = renameDraft.trim()
    if (!title) return

    setRenameSubmitting(true)
    try {
      const updated = await renameLearningItem(renameTarget.id, title)
      setItems((prev) =>
        prev.map((entry) =>
          entry.id === renameTarget.id
            ? {
                ...entry,
                title: updated.title,
                preview: updated.preview ?? entry.preview ?? `学习主题：${updated.title}`,
              }
            : entry,
        ),
      )
      setRenameTarget(null)
      setRenameDraft('')
    } catch (error) {
      logger.error('Rename learning session failed', { error, id: renameTarget.id })
      setErrorMessage(error instanceof Error ? error.message : '重命名失败，请重试')
    } finally {
      setRenameSubmitting(false)
    }
  }

  const openDeleteModal = (item: LearningItem) => {
    setDeleteTarget(item)
  }

  const closeDeleteModal = () => {
    if (deleteSubmitting) return
    setDeleteTarget(null)
  }

  const confirmDelete = async () => {
    if (!deleteTarget) return

    setDeleteSubmitting(true)
    try {
      await deleteLearningItem(deleteTarget.id)
      setItems((prev) => prev.filter((entry) => entry.id !== deleteTarget.id))
      setDeleteTarget(null)
    } catch (error) {
      logger.error('Delete learning session failed', { error, id: deleteTarget.id })
      setErrorMessage(error instanceof Error ? error.message : '删除失败，请重试')
    } finally {
      setDeleteSubmitting(false)
    }
  }

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-8">
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {loading ? <p className="text-sm text-slate-500">加载学习任务中...</p> : null}
        {!loading && errorMessage ? <p className="text-sm text-rose-500">{errorMessage}</p> : null}
        {!loading && !errorMessage && normalizedItems.length === 0 ? (
          <p className="text-sm text-slate-500">还没有学习任务，点击右侧卡片开始创建。</p>
        ) : null}
        {normalizedItems.map((item) => (
          <LearningCard key={item.id} item={item} onRename={openRenameModal} onDelete={openDeleteModal} />
        ))}

        <div className="rounded-2xl border border-dashed border-forest-400/50 bg-white p-4 dark:bg-neutral-900/90">
          <h3 className="text-lg font-semibold text-forest-900 dark:text-[#FFFBF0]">新建学习内容</h3>
          <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">
            支持上传文档或直接输入文本，快速创建新的学习任务。
          </p>
          <Link
            to="/learning/create"
            className="mt-4 inline-flex items-center gap-2 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-brand-700"
          >
            <Plus size={16} />
            创建任务
          </Link>
          {!loading ? (
            <button
              type="button"
              onClick={() => void fetchItems()}
              className="ml-2 mt-4 inline-flex items-center rounded-lg bg-forest-600 px-3 py-2 text-sm font-medium text-white transition hover:bg-forest-700"
            >
              刷新列表
            </button>
          ) : null}
        </div>
      </div>

      {renameTarget ? (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="rename-learning-modal-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-stone-200/80 bg-white p-6 shadow-xl dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-3">
              <h2 id="rename-learning-modal-title" className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                重命名学习内容
              </h2>
              <button
                type="button"
                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
                aria-label="关闭"
                onClick={closeRenameModal}
                disabled={renameSubmitting}
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-4 space-y-4 text-sm text-slate-600 dark:text-slate-300">
              <label className="block">
                <span className="mb-2 block">请输入新的学习内容名称</span>
                <input
                  ref={renameInputRef}
                  type="text"
                  value={renameDraft}
                  onChange={(e) => setRenameDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void confirmRename()
                  }}
                  className="w-full rounded-lg border border-stone-200/80 bg-white px-3 py-2 text-slate-900 outline-none ring-brand-500 focus:ring-2 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"
                  disabled={renameSubmitting}
                />
              </label>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={closeRenameModal}
                  disabled={renameSubmitting}
                  className="rounded-lg border border-stone-200/80 px-3 py-1.5 text-sm disabled:opacity-50 dark:border-slate-600"
                >
                  取消
                </button>
                <button
                  type="button"
                  disabled={renameSubmitting || !renameDraft.trim()}
                  onClick={() => void confirmRename()}
                  className="inline-flex min-h-[2.5rem] items-center justify-center rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white shadow-md transition hover:bg-brand-700 disabled:opacity-50"
                >
                  {renameSubmitting ? '保存中…' : '确定'}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {deleteTarget ? (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-learning-modal-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-stone-200/80 bg-white p-6 shadow-xl dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-3">
              <h2 id="delete-learning-modal-title" className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                删除学习内容
              </h2>
              <button
                type="button"
                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
                aria-label="关闭"
                onClick={closeDeleteModal}
                disabled={deleteSubmitting}
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-4 space-y-4 text-sm text-slate-600 dark:text-slate-300">
              <p>确定要删除学习内容「{deleteTarget.title}」吗？该操作无法撤销。</p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={closeDeleteModal}
                  disabled={deleteSubmitting}
                  className="rounded-lg border border-stone-200/80 px-3 py-1.5 text-sm disabled:opacity-50 dark:border-slate-600"
                >
                  取消
                </button>
                <button
                  type="button"
                  disabled={deleteSubmitting}
                  onClick={() => void confirmDelete()}
                  className="inline-flex min-h-[2.5rem] items-center justify-center rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white shadow-md transition hover:bg-rose-700 disabled:opacity-50"
                >
                  {deleteSubmitting ? '删除中…' : '删除'}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </main>
  )
}

