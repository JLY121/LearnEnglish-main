import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { register } from '../api/auth'
import { logger } from '../utils/logger'

export const RegisterPage = () => {
  const navigate = useNavigate()
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [errorMessage, setErrorMessage] = useState('')
  const [loading, setLoading] = useState(false)

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault()
    logger.info('Register form submitted', { username, email })
    if (!username || !email || !password) {
      setErrorMessage('请填写完整信息')
      logger.warn('Register validation failed: missing fields')
      return
    }
    if (password.length < 6) {
      setErrorMessage('密码长度至少 6 位')
      logger.warn('Register validation failed: password too short')
      return
    }
    if (password !== confirmPassword) {
      setErrorMessage('两次输入密码不一致')
      logger.warn('Register validation failed: password mismatch')
      return
    }

    setLoading(true)
    setErrorMessage('')
    try {
      await register({ username, email, password })
      logger.info('Register success', { email })
      navigate('/login', { replace: true })
    } catch (error) {
      logger.error('Register failed', {
        email,
        error: error instanceof Error ? error.message : 'Unknown error',
      })
      setErrorMessage(error instanceof Error ? error.message : '注册失败')
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 items-center px-6 py-10">
      <div className="w-full rounded-2xl border border-stone-200/80 bg-white p-6 dark:border-slate-800 dark:bg-neutral-900/90">
        <h1 className="text-3xl font-semibold text-forest-900 dark:text-[#FFFBF0]">注册</h1>
        <form className="mt-6 space-y-4" onSubmit={onSubmit}>
          <div>
            <label className="text-sm">用户名</label>
            <input
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-brand-500 dark:border-slate-700 dark:bg-slate-950"
              placeholder="请输入用户名"
            />
          </div>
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
              placeholder="至少 6 位"
            />
          </div>
          <div>
            <label className="text-sm">确认密码</label>
            <input
              type="password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-brand-500 dark:border-slate-700 dark:bg-slate-950"
              placeholder="再次输入密码"
            />
          </div>
          {errorMessage ? <p className="text-sm text-rose-500">{errorMessage}</p> : null}
          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-brand-600 px-4 py-2 font-medium text-white transition hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-70"
          >
            {loading ? '注册中...' : '注册'}
          </button>
        </form>
        <p className="mt-4 text-sm text-slate-600 dark:text-slate-300">
          已有账号？{' '}
          <Link to="/login" className="text-brand-600 dark:text-brand-400">
            去登录
          </Link>
        </p>
      </div>
    </main>
  )
}

