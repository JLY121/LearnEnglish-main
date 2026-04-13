import { Link } from 'react-router-dom'
import { ThemeToggle } from '../common/ThemeToggle'
import { useAuthStore } from '../../store/auth'

interface HeaderProps {
  showAuthActions?: boolean
}

const avatarLetter = (username: string | undefined) => {
  const u = (username ?? 'U').trim()
  return u.slice(0, 1).toUpperCase()
}

export const Header = ({ showAuthActions = true }: HeaderProps) => {
  const { isAuthenticated, user } = useAuthStore()

  return (
    <header className="flex items-center justify-between border-b border-forest-600/15 bg-[#FFFBF0]/90 px-6 py-4 backdrop-blur-sm dark:border-forest-400/20 dark:bg-[#0a0a0a]/90">
      <Link
        to="/"
        className="text-xl font-semibold text-forest-800 no-underline hover:no-underline dark:text-[#FFFBF0]"
      >
        英语学习AI助手
      </Link>

      <div className="flex items-center gap-3">
        {showAuthActions ? (
          <>
            {isAuthenticated ? (
              <Link
                to="/profile"
                title="用户信息"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-forest-600 text-sm font-semibold text-white ring-2 ring-white transition hover:bg-forest-700 dark:ring-[#0a0a0a]"
              >
                {avatarLetter(user?.username)}
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white no-underline transition hover:bg-brand-700 hover:no-underline"
                >
                  登录
                </Link>
                <Link
                  to="/register"
                  className="rounded-lg bg-forest-600 px-4 py-2 text-sm font-medium text-white no-underline transition hover:bg-forest-700 hover:no-underline"
                >
                  注册
                </Link>
              </>
            )}
          </>
        ) : null}
        <ThemeToggle />
      </div>
    </header>
  )
}

