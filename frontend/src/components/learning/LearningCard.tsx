import { Link } from 'react-router-dom'
import { Pencil, Trash2 } from 'lucide-react'
import type { LearningItem } from '../../types/api'

interface LearningCardProps {
  item: LearningItem
  onRename: (item: LearningItem) => void
  onDelete: (item: LearningItem) => void
}

export const LearningCard = ({ item, onRename, onDelete }: LearningCardProps) => {
  const contentPath = item.current_task_id ? `/learning/${item.id}?taskId=${item.current_task_id}` : `/learning/${item.id}`

  return (
    <article className="rounded-2xl border border-stone-200/80 bg-white p-4 transition hover:border-forest-400/45 hover:shadow-sm dark:border-slate-800 dark:bg-neutral-900/90">
      <div className="mb-3 flex items-start justify-between gap-3">
        <h3 className="truncate text-lg font-semibold text-slate-900 dark:text-slate-100">
          {item.title}
        </h3>
        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label="重命名学习内容"
            onClick={() => onRename(item)}
            className="rounded-md p-1 text-slate-500 transition hover:bg-slate-100 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <Pencil size={16} />
          </button>
          <button
            type="button"
            aria-label="删除学习内容"
            onClick={() => onDelete(item)}
            className="rounded-md p-1 text-rose-500 transition hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
          >
            <Trash2 size={16} />
          </button>
        </div>
      </div>

      <Link to={contentPath} className="block">
        <p className="line-clamp-2 min-h-10 text-sm text-slate-600 dark:text-slate-300">
          {item.preview ?? '点击查看详情，继续学习该内容。'}
        </p>
        <div className="mt-4 h-3 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
          <div
            className="h-full bg-brand-500 transition"
            style={{ width: `${item.progress}%` }}
          />
        </div>
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
          完成度 {item.progress}%
        </p>
      </Link>
    </article>
  )
}

