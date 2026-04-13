import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAssessmentStore } from '../store/assessment'
import { logger } from '../utils/logger'

const preferenceOptions = ['科技与AI', '商业财经', '文化历史', '旅行生活', '教育心理', '影视娱乐']

export const AssessmentProfilePage = () => {
  const navigate = useNavigate()
  const setPendingProfile = useAssessmentStore((state) => state.setPendingProfile)
  const reset = useAssessmentStore((state) => state.reset)

  const [education, setEducation] = useState('')
  const [englishBackground, setEnglishBackground] = useState('')
  const [englishAbilityDescription, setEnglishAbilityDescription] = useState('')
  const [learningGoals, setLearningGoals] = useState('')
  const [readingPreferences, setReadingPreferences] = useState<string[]>([])
  const [errorMessage, setErrorMessage] = useState('')

  const togglePreference = (item: string) => {
    setReadingPreferences((prev) => (prev.includes(item) ? prev.filter((value) => value !== item) : [...prev, item]))
  }

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!education.trim() || !englishBackground.trim()) {
      setErrorMessage('请先填写学历和英语背景信息')
      return
    }
    setErrorMessage('')
    reset()
    const profile = {
      education: education.trim(),
      english_background: englishBackground.trim(),
      english_ability_description: englishAbilityDescription.trim() || null,
      learning_goals: learningGoals.trim() || null,
      reading_preferences: readingPreferences,
    }
    try {
      setPendingProfile(profile)
      navigate('/assessment/estimate')
    } catch (error) {
      logger.error('Start assessment stream failed', { error })
      setErrorMessage(error instanceof Error ? error.message : '无法进入评估页，请稍后重试')
    }
  }

  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-8">
      <section className="rounded-2xl border border-stone-200/80 bg-white p-6 dark:border-slate-800 dark:bg-neutral-900/90">
        <h1 className="text-2xl font-semibold text-forest-900 dark:text-[#FFFBF0]">英语能力评估和阅读偏好设置</h1>
        <p className="mt-2 text-sm text-stone-600 dark:text-stone-300">
          请填写以下信息，系统将根据您的信息评估您的英语能力水平（CEFR 等级），并记录您的阅读偏好。
        </p>

        <form className="mt-6 space-y-5" onSubmit={onSubmit}>
          <div>
            <label className="mb-2 block text-sm font-medium">学历</label>
            <input
              value={education}
              onChange={(event) => setEducation(event.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-brand-500 dark:border-slate-700 dark:bg-slate-950"
              placeholder="例如：本科 / 研究生 / 高中"
            />
          </div>
          <div>
            <label className="mb-2 block text-sm font-medium">英语背景（四六级/雅思/托福/高考等）</label>
            <input
              value={englishBackground}
              onChange={(event) => setEnglishBackground(event.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-brand-500 dark:border-slate-700 dark:bg-slate-950"
              placeholder="例如：CET-6 520/雅思 6.5"
            />
          </div>
          <div>
            <label className="mb-2 block text-sm font-medium">请具体描述你的英语能力（可选）</label>
            <textarea
              value={englishAbilityDescription}
              onChange={(event) => setEnglishAbilityDescription(event.target.value)}
              rows={4}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-brand-500 dark:border-slate-700 dark:bg-slate-950"
              placeholder="可用自然语言补充说明听说读写、使用场景等"
            />
          </div>
          <div>
            <label className="mb-2 block text-sm font-medium">学习目标（可选）</label>
            <input
              value={learningGoals}
              onChange={(event) => setLearningGoals(event.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-brand-500 dark:border-slate-700 dark:bg-slate-950"
              placeholder="例如：准备托福考试 / 备战考研 / 提高英语对话能力 / 出国旅游"
            />
          </div>
          <div>
            <label className="mb-2 block text-sm font-medium">阅读偏好（可多选）</label>
            <div className="flex flex-wrap gap-2">
              {preferenceOptions.map((item) => {
                const active = readingPreferences.includes(item)
                return (
                  <button
                    key={item}
                    type="button"
                    onClick={() => togglePreference(item)}
                    className={`rounded-full px-3 py-1 text-sm font-medium transition ${
                      active
                        ? 'bg-brand-600 text-white hover:bg-brand-700'
                        : 'bg-forest-100 text-forest-800 hover:bg-forest-200 dark:bg-forest-900/50 dark:text-forest-100 dark:hover:bg-forest-800/70'
                    }`}
                  >
                    {item}
                  </button>
                )
              })}
            </div>
          </div>
          {errorMessage ? <p className="text-sm text-rose-500">{errorMessage}</p> : null}
          <div className="flex gap-3">
            <button
              type="submit"
              className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-brand-700"
            >
              提交并生成初始预估
            </button>
            <button
              type="button"
              onClick={() => navigate('/')}
              className="rounded-lg bg-forest-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-forest-700"
            >
              返回首页
            </button>
          </div>
        </form>
      </section>
    </main>
  )
}
