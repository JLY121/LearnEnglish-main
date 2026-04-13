import { Navigate, Outlet, createBrowserRouter, useLocation } from 'react-router-dom'
import type { ReactElement } from 'react'
import { Header } from '../components/layout/Header'
import { useAuthStore } from '../store/auth'
import { AssessmentEstimatePage } from '../pages/AssessmentEstimatePage'
import { AssessmentProfilePage } from '../pages/AssessmentProfilePage'
import { AboutPage } from '../pages/AboutPage'
import { LearningCreatePage } from '../pages/LearningCreatePage'
import { LandingPage } from '../pages/LandingPage'
import { LearningContentPage } from '../pages/LearningContentPage'
import { LearningDashboardPage } from '../pages/LearningDashboardPage'
import { LoginPage } from '../pages/LoginPage'
import { RegisterPage } from '../pages/RegisterPage'
import { UserProfilePage } from '../pages/UserProfilePage'
import { QaAssistantPage } from '../pages/QaAssistantPage'
import { QaAssistantChatPage } from '../pages/QaAssistantChatPage'

const RootLayout = () => {
  return (
    <div className="flex min-h-screen flex-col">
      <Header />
      <Outlet />
    </div>
  )
}

const ProtectedRoute = ({ children }: { children: ReactElement }) => {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated)
  const location = useLocation()

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />
  }

  return children
}

export const appRouter = createBrowserRouter([
  {
    path: '/',
    element: <RootLayout />,
    children: [
      {
        index: true,
        element: <LandingPage />,
      },
      {
        path: 'assistant',
        element: (
          <ProtectedRoute>
            <QaAssistantPage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'assistant/chat/:conversationId',
        element: (
          <ProtectedRoute>
            <QaAssistantChatPage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'about',
        element: <AboutPage />,
      },
      {
        path: 'login',
        element: <LoginPage />,
      },
      {
        path: 'register',
        element: <RegisterPage />,
      },
      {
        path: 'profile',
        element: (
          <ProtectedRoute>
            <UserProfilePage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'assessment/profile',
        element: (
          <ProtectedRoute>
            <AssessmentProfilePage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'assessment/estimate',
        element: (
          <ProtectedRoute>
            <AssessmentEstimatePage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'dashboard',
        element: (
          <ProtectedRoute>
            <LearningDashboardPage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'learning/create',
        element: (
          <ProtectedRoute>
            <LearningCreatePage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'learning/:id',
        element: (
          <ProtectedRoute>
            <LearningContentPage />
          </ProtectedRoute>
        ),
      },
    ],
  },
])

