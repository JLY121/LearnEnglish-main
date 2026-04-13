import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { getUserLearningProfile, updateUserLearningProfile } from '../api/userProfile'
import { useAuthStore } from '../store/auth'
import { logger } from '../utils/logger'

const preferenceOptions = ['科技与AI', '商业财经', '文化历史', '旅行生活', '教育心理', '影视娱乐']

function ProfileRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2 border-b border-slate-100 py-4 last:border-b-0 sm:flex-row sm:items-start sm:gap-10 dark:border-slate-800">
      <div className="shrink-0 text-sm text-slate-500 dark:text-slate-400 sm:w-36">{label}</div>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  )
}

export const UserProfilePage = () => {
  const navigate = useNavigate()
  const { logout } = useAuthStore()

  const [education, setEducation] = useState('')
  const [englishBackground, setEnglishBackground] = useState('')
  const [englishAbilityDescription, setEnglishAbilityDescription] = useState('')
  const [learningGoals, setLearningGoals] = useState('')
  const [readingPreferences, setReadingPreferences] = useState<string[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [errorMessage, setErrorMessage] = useState('')

  useEffect(() => {
    let cancelled = false
    void getUserLearningProfile()
      .then((data) => {
        if (cancelled) return
        setEducation(data.education ?? '')
        setEnglishBackground(data.english_background ?? '')
        setEnglishAbilityDescription(data.english_ability_description ?? '')
        setLearningGoals(data.learning_goals ?? '')
        setReadingPreferences(data.reading_preferences ?? [])
      })
      .catch((e) => {
        logger.error('Load user profile failed', { error: e })
        if (!cancelled) setErrorMessage('加载资料失败，请稍后重试')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const togglePreference = (item: string) => {
    setReadingPreferences((prev) => (prev.includes(item) ? prev.filter((value) => value !== item) : [...prev, item]))
  }

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!education.trim() || !englishBackground.trim()) {
      setErrorMessage('学历与英语背景为必填项')
      return
    }
    setSaving(true)
    setErrorMessage('')
    setMessage('')
    try {
      await updateUserLearningProfile({
        education: education.trim(),
        english_background: englishBackground.trim(),
        english_ability_description: englishAbilityDescription.trim() || null,
        learning_goals: learningGoals.trim() || null,
        reading_preferences: readingPreferences,
      })
      setMessage('已保存')
    } catch (error) {
      logger.error('Update user profile failed', { error })
      setErrorMessage(error instanceof Error ? error.message : '保存失败，请稍后重试')
    } finally {
      setSaving(false)
    }
  }

  const handleLogout = () => {
    logout()
    navigate('/', { replace: true })
  }

  if (loading) {
    return (
      <main className="mx-auto flex w-full max-w-3xl flex-1 items-center justify-center px-6 py-16">
        <p className="text-slate-600 dark:text-slate-300">加载中…</p>
      </main>
    )
  }

  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-8">
      <section className="rounded-xl border border-stone-200/80 bg-white dark:border-slate-800 dark:bg-neutral-900/90">
        <div className="border-b border-stone-200/80 px-6 py-5 dark:border-slate-800">
          <h1 className="text-lg font-semibold text-forest-900 dark:text-[#FFFBF0]">基本信息</h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            查看与编辑学习档案；学习目标与阅读偏好不参与自动英语水平评估。
          </p>
        </div>

        <form onSubmit={onSubmit}>
          <div className="px-6">
            <ProfileRow label="学历">
              <input
                value={education}
                onChange={(event) => setEducation(event.target.value)}
                className="w-full rounded-md border border-stone-200/80 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-brand-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                placeholder="例如：本科 / 研究生 / 高中"
              />
            </ProfileRow>
            <ProfileRow label="英语背景">
              <input
                value={englishBackground}
                onChange={(event) => setEnglishBackground(event.target.value)}
                className="w-full rounded-md border border-stone-200/80 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-brand-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                placeholder="例如：四六级 / 雅思 / 托福 / 高考等"
              />
            </ProfileRow>
            <ProfileRow label="英语能力描述">
              <textarea
                value={englishAbilityDescription}
                onChange={(event) => setEnglishAbilityDescription(event.target.value)}
                rows={4}
                className="w-full resize-y rounded-md border border-stone-200/80 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-brand-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                placeholder="可选，用自然语言补充听说读写与使用场景"
              />
            </ProfileRow>
            <ProfileRow label="学习目标">
              <input
                value={learningGoals}
                onChange={(event) => setLearningGoals(event.target.value)}
                className="w-full rounded-md border border-stone-200/80 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-brand-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                placeholder="例如：准备托福考试 / 提高英语对话能力"
              />
            </ProfileRow>
            <ProfileRow label="阅读偏好">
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
            </ProfileRow>
          </div>

          <div className="flex flex-col gap-3 border-t border-stone-200/80 px-6 py-5 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-brand-600 px-5 py-2 text-sm font-medium text-white transition hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-70"
              >
                {saving ? '保存中…' : '保存'}
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="rounded-lg bg-neutral-700 px-5 py-2 text-sm font-medium text-white transition hover:bg-neutral-600 dark:bg-neutral-600 dark:hover:bg-neutral-500"
              >
                退出登录
              </button>
            </div>
            <div className="text-sm">
              {message ? <span className="text-forest-600 dark:text-forest-400">{message}</span> : null}
              {errorMessage ? <span className="text-rose-600 dark:text-rose-400">{errorMessage}</span> : null}
            </div>
          </div>
        </form>
      </section>
    </main>
  )
}
