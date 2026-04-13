import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Mic, Plus, SendHorizontal } from 'lucide-react'
import { createChatConversation, getChatProviders } from '../api/chat'
import { useChatStore } from '../store/chat'
import type { ChatProviderOption } from '../types/api'

const presetQuestions = [
  '帮我生成一份适合 B1 水平、主题是职场沟通的 7 天英语学习计划。',
  '请给我 20 个高频商务邮件句型，并配上中文解释和使用场景。',
  '我准备雅思口语，请围绕“旅行”给我 10 个追问并附示范回答。',
  '请把下面这段英文改写为更简单版本，并标注关键语法点。',
  '给我一篇 300 词左右的英语阅读材料，主题是 AI 与教育，并附 5 道题。',
]

export const QaAssistantPage = () => {
  const navigate = useNavigate()
  const provider = useChatStore((state) => state.provider)
  const setProvider = useChatStore((state) => state.setProvider)
  const setConversation = useChatStore((state) => state.setConversation)
  const [providers, setProviders] = useState<ChatProviderOption[]>([])
  const [prompt, setPrompt] = useState('')
  const [loadingProviders, setLoadingProviders] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  const enabledProviders = useMemo(() => providers.filter((item) => item.enabled), [providers])

  useEffect(() => {
    const bootstrap = async () => {
      setLoadingProviders(true)
      try {
        const providerOptions = await getChatProviders()
        setProviders(providerOptions)
        const available = providerOptions.find((item) => item.enabled)
        if (available) {
          setProvider(available.provider)
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : '模型列表加载失败'
        setError(message)
      } finally {
        setLoadingProviders(false)
      }
    }
    void bootstrap()
  }, [setProvider])

  const handleStartChat = async () => {
    const message = prompt.trim()
    if (!message || submitting) {
      return
    }
    setSubmitting(true)
    setError('')
    try {
      const conversation = await createChatConversation({ message, provider })
      setConversation(conversation)
      navigate(`/assistant/chat/${conversation.id}`, { state: { initialPrompt: message } })
    } catch (err) {
      const messageText = err instanceof Error ? err.message : '对话创建失败，请稍后重试'
      setError(messageText)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center px-6 py-12">
      <section className="rounded-3xl border border-slate-800 bg-[#0d1117] p-8 text-slate-100 shadow-xl sm:p-10">
        <p className="text-lg text-slate-300">大人，你好</p>
        <h1 className="mt-2 text-4xl font-semibold leading-tight">需要我为你做些什么？</h1>

        <div className="mt-8 rounded-3xl border border-white/10 bg-white/5 p-4">
          <textarea
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            rows={3}
            placeholder="输入你的英语学习问题..."
            className="w-full resize-none border-none bg-transparent text-base text-slate-100 outline-none placeholder:text-slate-400"
          />

          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled
                className="inline-flex items-center gap-1 rounded-full border border-white/15 px-3 py-1.5 text-sm text-slate-300 opacity-60"
              >
                <Plus className="h-4 w-4" />
                上传文档
              </button>
              <button
                type="button"
                disabled
                className="inline-flex items-center gap-1 rounded-full border border-white/15 px-3 py-1.5 text-sm text-slate-300 opacity-60"
              >
                <Mic className="h-4 w-4" />
                语音输入
              </button>
            </div>

            <div className="flex items-center gap-2">
              <select
                value={provider}
                disabled={loadingProviders || enabledProviders.length === 0}
                onChange={(event) => setProvider(event.target.value as 'glm' | 'kimi')}
                className="rounded-lg border border-white/15 bg-black/30 px-3 py-2 text-sm text-slate-100 outline-none"
              >
                {providers.map((item) => (
                  <option key={item.provider} value={item.provider} disabled={!item.enabled}>
                    {item.label}（{item.model}）{item.enabled ? '' : ' - 未配置'}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => void handleStartChat()}
                disabled={!prompt.trim() || submitting || enabledProviders.length === 0}
                className="inline-flex items-center gap-1 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <SendHorizontal className="h-4 w-4" />
                {submitting ? '进入中...' : '开始对话'}
              </button>
            </div>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap gap-2">
          {presetQuestions.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setPrompt(item)}
              className="rounded-full bg-white/10 px-4 py-2 text-sm text-slate-200 transition hover:bg-white/20"
            >
              {item}
            </button>
          ))}
        </div>

        {error ? <p className="mt-4 text-sm text-rose-400">{error}</p> : null}
      </section>
    </main>
  )
}
