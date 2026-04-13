import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { Mic, Plus, SendHorizontal } from 'lucide-react'
import {
  convertChatMessageToLearning,
  getChatConversation,
  getChatProviders,
  streamChatMessage,
  streamReplyForLatestUserMessage,
} from '../api/chat'
import { useChatStore } from '../store/chat'
import type { ChatMessage, ChatProviderOption } from '../types/api'

export const QaAssistantChatPage = () => {
  const { conversationId } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const provider = useChatStore((state) => state.provider)
  const conversation = useChatStore((state) => state.conversation)
  const setProvider = useChatStore((state) => state.setProvider)
  const setConversation = useChatStore((state) => state.setConversation)
  const [providers, setProviders] = useState<ChatProviderOption[]>([])
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const [convertingId, setConvertingId] = useState<number | null>(null)
  const [input, setInput] = useState('')
  const [error, setError] = useState('')
  const bottomRef = useRef<HTMLDivElement | null>(null)
  const streamAbortRef = useRef<AbortController | null>(null)
  const numericConversationId = Number(conversationId)

  const messages: ChatMessage[] = useMemo(() => conversation?.messages ?? [], [conversation])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages, sending])

  useEffect(() => {
    return () => {
      streamAbortRef.current?.abort()
      streamAbortRef.current = null
    }
  }, [])

  useEffect(() => {
    const bootstrap = async () => {
      if (Number.isNaN(numericConversationId)) {
        setError('会话参数无效')
        setLoading(false)
        return
      }
      setLoading(true)
      setError('')
      try {
        const [providerOptions, conversationData] = await Promise.all([
          getChatProviders(),
          getChatConversation(numericConversationId),
        ])
        setProviders(providerOptions)
        setConversation(conversationData)
        setProvider(conversationData.provider)

        const initialPrompt = (location.state as { initialPrompt?: string } | null)?.initialPrompt?.trim()
        if (initialPrompt) {
          // 入口页已创建并持久化首条 user 消息，此处仅对“最新 user 消息”生成 assistant 的流式回复。
          void startInitialReplyStream(conversationData.provider, conversationData)
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : '会话加载失败'
        setError(message)
      } finally {
        setLoading(false)
      }
    }
    void bootstrap()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [numericConversationId, setConversation, setProvider])

  const startStream = async (text: string, providerValue: 'glm' | 'kimi', baseConversation = conversation) => {
    const activeConversation = baseConversation
    if (!activeConversation || sending) return

    streamAbortRef.current?.abort()
    const controller = new AbortController()
    streamAbortRef.current = controller

    setSending(true)
    setError('')
    const userTempId = -Date.now()
    const assistantTempId = userTempId - 1

    // 先本地插入 user + 空 assistant，形成“跳转后立刻看到对话在生成”的体验
    setConversation({
      ...activeConversation,
      provider: providerValue,
      messages: [
        ...activeConversation.messages,
        { id: userTempId, role: 'user', content: text, created_at: new Date().toISOString() },
        { id: assistantTempId, role: 'assistant', content: '', created_at: new Date().toISOString() },
      ],
    })

    try {
      await streamChatMessage(
        activeConversation.id,
        { message: text, provider: providerValue },
        (event) => {
          if (event.type === 'chunk') {
            setConversation((prev) => {
              if (!prev) return prev
              const nextMessages = prev.messages.map((m) =>
                m.id === assistantTempId ? { ...m, content: `${m.content}${event.text}` } : m,
              )
              return { ...prev, messages: nextMessages }
            })
            return
          }
          if (event.type === 'complete') {
            setConversation((prev) => {
              if (!prev) return prev
              const nextMessages = prev.messages.map((m) => {
                if (m.id === userTempId) {
                  return { ...m, id: event.user_message_id }
                }
                if (m.id === assistantTempId) {
                  return { ...m, id: event.assistant_message_id }
                }
                return m
              })
              return { ...prev, messages: nextMessages }
            })
            return
          }
          if (event.type === 'error') {
            setError(event.detail || '生成失败，请稍后重试')
          }
        },
        controller.signal,
      )
    } catch (err) {
      const message = err instanceof Error ? err.message : '发送失败，请稍后重试'
      setError(message)
    } finally {
      setSending(false)
      streamAbortRef.current = null
    }
  }

  const startInitialReplyStream = async (providerValue: 'glm' | 'kimi', baseConversation = conversation) => {
    const activeConversation = baseConversation
    if (!activeConversation || sending) return

    streamAbortRef.current?.abort()
    const controller = new AbortController()
    streamAbortRef.current = controller

    setSending(true)
    setError('')
    const assistantTempId = -Date.now()

    // 首轮：user 已存在于 messages 末尾，这里只插入一个空 assistant 来承接流式输出
    setConversation({
      ...activeConversation,
      provider: providerValue,
      messages: [
        ...activeConversation.messages,
        { id: assistantTempId, role: 'assistant', content: '', created_at: new Date().toISOString() },
      ],
    })

    try {
      await streamReplyForLatestUserMessage(
        activeConversation.id,
        (event) => {
          if (event.type === 'chunk') {
            setConversation((prev) => {
              if (!prev) return prev
              const nextMessages = prev.messages.map((m) =>
                m.id === assistantTempId ? { ...m, content: `${m.content}${event.text}` } : m,
              )
              return { ...prev, messages: nextMessages }
            })
            return
          }
          if (event.type === 'complete') {
            setConversation((prev) => {
              if (!prev) return prev
              const nextMessages = prev.messages.map((m) =>
                m.id === assistantTempId ? { ...m, id: event.assistant_message_id } : m,
              )
              return { ...prev, messages: nextMessages }
            })
            return
          }
          if (event.type === 'error') {
            setError(event.detail || '生成失败，请稍后重试')
          }
        },
        controller.signal,
      )
    } catch (err) {
      const message = err instanceof Error ? err.message : '发送失败，请稍后重试'
      setError(message)
    } finally {
      setSending(false)
      streamAbortRef.current = null
    }
  }

  const handleSend = async () => {
    const text = input.trim()
    if (!conversation || !text || sending) return
    setInput('')
    await startStream(text, provider)
  }

  const handleConvert = async (messageId: number) => {
    if (!conversation || convertingId) {
      return
    }
    setConvertingId(messageId)
    setError('')
    try {
      const result = await convertChatMessageToLearning(conversation.id, messageId)
      navigate(`/learning/${result.learning_item_id}?taskId=${result.task_id}`)
    } catch (err) {
      const message = err instanceof Error ? err.message : '转化失败，请稍后重试'
      setError(message)
    } finally {
      setConvertingId(null)
    }
  }

  if (loading) {
    return (
      <main className="mx-auto flex w-full max-w-5xl flex-1 items-center justify-center px-6 py-12">
        <p className="text-base text-slate-500">加载会话中...</p>
      </main>
    )
  }

  if (!conversation) {
    return (
      <main className="mx-auto flex w-full max-w-5xl flex-1 items-center justify-center px-6 py-12">
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-6 py-4 text-rose-600">{error || '会话不存在'}</div>
      </main>
    )
  }

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col px-6 py-8">
      <section className="flex-1 rounded-3xl border border-slate-800 bg-[#0d1117] p-5 text-slate-100 shadow-xl">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
          <div>
            <h1 className="text-xl font-semibold">{conversation.title}</h1>
            <p className="text-sm text-slate-400">多轮对话助手（支持转为学习内容）</p>
          </div>
          <select
            value={provider}
            onChange={(event) => setProvider(event.target.value as 'glm' | 'kimi')}
            className="rounded-lg border border-white/20 bg-black/30 px-3 py-2 text-sm text-slate-100 outline-none"
          >
            {providers.map((item) => (
              <option key={item.provider} value={item.provider} disabled={!item.enabled}>
                {item.label}（{item.model}）{item.enabled ? '' : ' - 未配置'}
              </option>
            ))}
          </select>
        </div>

        <div className="max-h-[58vh] space-y-4 overflow-y-auto pr-1">
          {messages.map((message) => {
            const isAssistant = message.role === 'assistant'
            return (
              <article key={message.id} className={`flex ${isAssistant ? 'justify-start' : 'justify-end'}`}>
                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-7 ${
                    isAssistant ? 'bg-white/10 text-slate-100' : 'bg-brand-600 text-white'
                  }`}
                >
                  <p className="whitespace-pre-wrap">{message.content}</p>
                  {isAssistant ? (
                    <div className="mt-3 flex justify-end">
                      <button
                        type="button"
                        disabled={convertingId === message.id}
                        onClick={() => void handleConvert(message.id)}
                        className="rounded-md border border-white/20 px-3 py-1 text-xs text-slate-200 transition hover:bg-white/10 disabled:opacity-60"
                      >
                        {convertingId === message.id ? '转化中...' : '转为学习内容'}
                      </button>
                    </div>
                  ) : null}
                </div>
              </article>
            )
          })}
          <div ref={bottomRef} />
        </div>

        <div className="mt-5 rounded-2xl border border-white/10 bg-white/5 p-3">
          <textarea
            rows={3}
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder="继续提问..."
            className="w-full resize-none border-none bg-transparent text-sm text-slate-100 outline-none placeholder:text-slate-400"
          />
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled
                className="inline-flex items-center gap-1 rounded-full border border-white/15 px-3 py-1 text-xs text-slate-300 opacity-60"
              >
                <Plus className="h-3.5 w-3.5" />
                上传文档
              </button>
              <button
                type="button"
                disabled
                className="inline-flex items-center gap-1 rounded-full border border-white/15 px-3 py-1 text-xs text-slate-300 opacity-60"
              >
                <Mic className="h-3.5 w-3.5" />
                语音输入
              </button>
            </div>
            <button
              type="button"
              disabled={sending || !input.trim()}
              onClick={() => void handleSend()}
              className="inline-flex items-center gap-1 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-brand-700 disabled:opacity-60"
            >
              <SendHorizontal className="h-4 w-4" />
              {sending ? '发送中...' : '发送'}
            </button>
          </div>
        </div>
        {error ? <p className="mt-3 text-sm text-rose-400">{error}</p> : null}
      </section>
    </main>
  )
}
