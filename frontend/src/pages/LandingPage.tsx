import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { BarChart3, BookOpen, MessageCircle, Users } from 'lucide-react'
import { getLatestAssessmentEstimate } from '../api/assessment'
import { useAssessmentStore } from '../store/assessment'
import { useAuthStore } from '../store/auth'
import { logger } from '../utils/logger'

export const LandingPage = () => {
  const navigate = useNavigate()
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated)
  const setEstimateContext = useAssessmentStore((state) => state.setEstimateContext)
  const [checkingAssessment, setCheckingAssessment] = useState(false)

  const goToLearning = () => {
    if (isAuthenticated) {
      navigate('/dashboard')
      return
    }
    navigate('/login')
  }

  const goToAssistant = () => {
    if (isAuthenticated) {
      navigate('/assistant')
      return
    }
    navigate('/login', { state: { from: '/assistant' } })
  }

  const goToAssessment = async () => {
    if (isAuthenticated) {
      setCheckingAssessment(true)
      try {
        const latest = await getLatestAssessmentEstimate()
        setEstimateContext({
          profile: latest.profile,
          estimate: latest.estimate,
        })
        navigate('/assessment/estimate')
      } catch (error) {
        const maybeApiError = error as Error & { statusCode?: number }
        if (maybeApiError.statusCode === 404) {
          navigate('/assessment/profile')
          return
        }
        logger.error('Fetch latest assessment failed', { error })
        navigate('/assessment/profile')
      } finally {
        setCheckingAssessment(false)
      }
      return
    }
    navigate('/login', { state: { from: '/assessment/profile' } })
  }

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-6 py-12">
      <section className="max-w-2xl">
        <h1 className="text-4xl font-bold text-forest-900 dark:text-[#FFFBF0] sm:text-5xl">
          英语学习AI助手，激发你的学习热情
        </h1>
        <p className="mt-6 text-lg text-stone-600 dark:text-stone-300">
          上传你喜欢的英文文章、段落或短语，使用系统的学习模式快速进行高效英语学习。
          同时也支持大模型对话生成学习内容，尽情创造适合你的英语学习语料！
        </p>
      </section>

      <section className="mt-12 grid gap-6 sm:grid-cols-2 xl:grid-cols-4">
        <button
          type="button"
          onClick={goToAssessment}
          disabled={checkingAssessment}
          className="group flex flex-col overflow-hidden rounded-2xl border border-stone-200/80 bg-white text-left shadow-sm transition hover:border-forest-400/45 hover:shadow-md disabled:opacity-70 dark:border-slate-800 dark:bg-neutral-900/90 dark:hover:border-brand-500"
        >
          <div className="relative flex h-36 items-center justify-center overflow-hidden bg-gradient-to-br from-forest-700 via-forest-800 to-forest-900">
            <div
              className="pointer-events-none absolute inset-0 opacity-[0.18]"
              style={{
                backgroundImage: `repeating-linear-gradient(
                  -45deg,
                  transparent,
                  transparent 2px,
                  rgba(255,255,255,0.06) 2px,
                  rgba(255,255,255,0.06) 3px
                )`,
              }}
            />
            <BarChart3 className="relative z-10 h-12 w-12 text-white/95" strokeWidth={1.25} aria-hidden />
          </div>
          <div className="flex flex-1 flex-col p-5">
            <h2 className="text-lg font-semibold text-forest-900 dark:text-[#FFFBF0]">
              {checkingAssessment ? '正在加载…' : '预估你的英语水平'}
            </h2>
            <p className="mt-2 flex-1 text-sm leading-relaxed text-stone-600 dark:text-stone-400">
              通过问卷与能力评估，了解你当前的阅读与综合水平，为后续个性化学习推荐提供依据。
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={goToLearning}
          className="group flex flex-col overflow-hidden rounded-2xl border border-stone-200/80 bg-white text-left shadow-sm transition hover:border-forest-400/45 hover:shadow-md dark:border-slate-800 dark:bg-neutral-900/90 dark:hover:border-brand-500"
        >
          <div className="relative flex h-36 items-center justify-center overflow-hidden bg-gradient-to-br from-forest-700 via-forest-800 to-forest-900">
            <div
              className="pointer-events-none absolute inset-0 opacity-[0.18]"
              style={{
                backgroundImage: `repeating-linear-gradient(
                  -45deg,
                  transparent,
                  transparent 2px,
                  rgba(255,255,255,0.06) 2px,
                  rgba(255,255,255,0.06) 3px
                )`,
              }}
            />
            <BookOpen className="relative z-10 h-12 w-12 text-white/95" strokeWidth={1.25} aria-hidden />
          </div>
          <div className="flex flex-1 flex-col p-5">
            <h2 className="text-lg font-semibold text-forest-900 dark:text-[#FFFBF0]">学习界面</h2>
            <p className="mt-2 flex-1 text-sm leading-relaxed text-stone-600 dark:text-stone-400">
              上传英文文章或段落，系统按你的水平生成循序渐进的学习路径与练习内容。
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={goToAssistant}
          className="group flex flex-col overflow-hidden rounded-2xl border border-stone-200/80 bg-white text-left shadow-sm transition hover:border-forest-400/45 hover:shadow-md dark:border-slate-800 dark:bg-neutral-900/90 dark:hover:border-brand-500"
        >
          <div className="relative flex h-36 items-center justify-center overflow-hidden bg-gradient-to-br from-forest-700 via-forest-800 to-forest-900">
            <div
              className="pointer-events-none absolute inset-0 opacity-[0.18]"
              style={{
                backgroundImage: `repeating-linear-gradient(
                  -45deg,
                  transparent,
                  transparent 2px,
                  rgba(255,255,255,0.06) 2px,
                  rgba(255,255,255,0.06) 3px
                )`,
              }}
            />
            <MessageCircle className="relative z-10 h-12 w-12 text-white/95" strokeWidth={1.25} aria-hidden />
          </div>
          <div className="flex flex-1 flex-col p-5">
            <h2 className="text-lg font-semibold text-forest-900 dark:text-[#FFFBF0]">智能问答助手</h2>
            <p className="mt-2 flex-1 text-sm leading-relaxed text-stone-600 dark:text-stone-400">
              可以回答您有关英语学习的一切问题，并支持将对话结果转化为学习内容，用于后续持久化学习。
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => navigate('/about')}
          className="group flex flex-col overflow-hidden rounded-2xl border border-stone-200/80 bg-white text-left shadow-sm transition hover:border-forest-400/45 hover:shadow-md dark:border-slate-800 dark:bg-neutral-900/90 dark:hover:border-brand-500"
        >
          <div className="relative flex h-36 items-center justify-center overflow-hidden bg-gradient-to-br from-forest-700 via-forest-800 to-forest-900">
            <div
              className="pointer-events-none absolute inset-0 opacity-[0.18]"
              style={{
                backgroundImage: `repeating-linear-gradient(
                  -45deg,
                  transparent,
                  transparent 2px,
                  rgba(255,255,255,0.06) 2px,
                  rgba(255,255,255,0.06) 3px
                )`,
              }}
            />
            <Users className="relative z-10 h-12 w-12 text-white/95" strokeWidth={1.25} aria-hidden />
          </div>
          <div className="flex flex-1 flex-col p-5">
            <h2 className="text-lg font-semibold text-forest-900 dark:text-[#FFFBF0]">关于我们</h2>
            <p className="mt-2 flex-1 text-sm leading-relaxed text-stone-600 dark:text-stone-400">
              了解产品与团队愿景，以及我们如何通过 AI 降低学习门槛、提升效率。
            </p>
          </div>
        </button>
      </section>
    </main>
  )
}
