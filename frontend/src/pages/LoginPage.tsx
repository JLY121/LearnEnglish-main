import { useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { getCurrentUser, login } from '../api/auth'
import { useAuthStore } from '../store/auth'
import { logger } from '../utils/logger'

export const LoginPage = () => {
  const navigate = useNavigate()
  const location = useLocation()
  const setSession = useAuthStore((state) => state.setSession)

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errorMessage, setErrorMessage] = useState('')
  const [loading, setLoading] = useState(false)

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault()
    logger.info('Login form submitted', { email })
    if (!email || !password) {
      setErrorMessage('请完整填写邮箱和密码')
      logger.warn('Login validation failed: missing fields')
      return
    }
    setLoading(true)
    setErrorMessage('')
    try {
      const tokenData = await login({ email, password })
      try {
        const profile = await getCurrentUser()
        setSession(tokenData.access_token, profile)
        logger.info('Login success with profile', { userId: profile.id })
      } catch {
        setSession(tokenData.access_token, null)
        logger.warn('Login success but profile fetch failed')
      }
      const from = (location.state as { from?: string } | null)?.from
      navigate(from ?? '/dashboard', { replace: true })
    } catch (error) {
      logger.error('Login failed', {
        email,
        error: error instanceof Error ? error.message : 'Unknown error',
      })
      setErrorMessage(error instanceof Error ? error.message : '登录失败')
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 items-center px-6 py-10">
      <div className="w-full rounded-2xl border border-stone-200/80 bg-white p-6 dark:border-slate-800 dark:bg-neutral-900/90">
        <h1 className="text-3xl font-semibold text-forest-900 dark:text-[#FFFBF0]">登录</h1>
        <form className="mt-6 space-y-4" onSubmit={onSubmit}>
          <div>
            <label className="text-sm">邮箱</label>
            <input
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-brand-500 dark:border-slate-700 dark:bg-slate-950"
              placeholder="you@example.com"
            />
          </div>
          <div>
            <label className="text-sm">密码</label>
            <input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-brand-500 dark:border-slate-700 dark:bg-slate-950"
              placeholder="请输入密码"
            />
          </div>
          {errorMessage ? <p className="text-sm text-rose-500">{errorMessage}</p> : null}
          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-brand-600 px-4 py-2 font-medium text-white transition hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-70"
          >
            {loading ? '登录中...' : '登录'}
          </button>
        </form>
        <p className="mt-4 text-sm text-slate-600 dark:text-slate-300">
          还没有账号？{' '}
          <Link to="/register" className="text-brand-600 dark:text-brand-400">
            立即注册
          </Link>
        </p>
      </div>
    </main>
  )
}

