import { lazy, Suspense } from 'react'
import { Route, Routes } from 'react-router-dom'
import './App.css'

import AppLayout from './layouts/AppLayout.jsx'
import AuthPage from './pages/AuthPage.jsx'
import DashboardPage from './pages/DashboardPage.jsx'
import LandingPage from './pages/LandingPage.jsx'
import ModulePlaceholderPage from './pages/ModulePlaceholderPage.jsx'
import NotFoundPage from './pages/NotFoundPage.jsx'
import ProtectedRoute from './components/ProtectedRoute.jsx'
import ApiConnectionTest from './components/ApiConnectionTest.jsx'

const OnboardingPage = lazy(() => import('./pages/OnboardingPage.jsx'))
const AIMemoryPage = lazy(
  () => import('./features/personalization/pages/AIMemoryPage.jsx'),
)
const ResumeStudioPage = lazy(
  () => import('./features/resumes/pages/ResumeStudioPage.jsx'),
)
const ResumeEditorPage = lazy(
  () => import('./features/resumes/pages/ResumeEditorPage.jsx'),
)
const AIResumeAssistantPage = lazy(
  () => import('./features/resumes/pages/AIResumeAssistantPage.jsx'),
)
const JobsPage = lazy(() => import('./features/jobs/pages/JobsPage.jsx'))
const JobDetailPage = lazy(() => import('./features/jobs/pages/JobDetailPage.jsx'))
const ApplicationsPage = lazy(
  () => import('./features/applications/ApplicationsPage.jsx'),
)
const CareerCoachPage = lazy(
  () => import('./features/coach/CareerCoachPage.jsx'),
)

function App() {
  return (
    <>
      <div className="container pt-3">
        <ApiConnectionTest />
      </div>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/login" element={<AuthPage mode="login" />} />
        <Route path="/register" element={<AuthPage mode="register" />} />
        <Route element={<ProtectedRoute />}>
          <Route element={<AppLayout />}>
          <Route path="dashboard" element={<DashboardPage />} />
          <Route
            path="ai-memory"
            element={
              <Suspense
                fallback={
                  <div className="memory-loading" role="status">
                    <span className="spinner-border spinner-border-sm" aria-hidden="true" />
                    Loading your AI memory…
                  </div>
                }
              >
                <AIMemoryPage />
              </Suspense>
            }
          />
          <Route
            path="onboarding"
            element={
              <Suspense
                fallback={
                  <div className="onboarding-loading" role="status">
                    <span className="spinner-border spinner-border-sm" aria-hidden="true" />
                    Loading your profile…
                  </div>
                }
              >
                <OnboardingPage />
              </Suspense>
            }
          />
          <Route
            path="resume-studio"
            element={
              <Suspense
                fallback={
                  <div className="resume-loading" role="status">
                    <span className="spinner-border spinner-border-sm" aria-hidden="true" />
                    Loading your resumes…
                  </div>
                }
              >
                <ResumeStudioPage />
              </Suspense>
            }
          />
          <Route
            path="resume-studio/:resumeId/edit"
            element={
              <Suspense
                fallback={
                  <div className="resume-loading" role="status">
                    <span className="spinner-border spinner-border-sm" aria-hidden="true" />
                    Loading resume editor…
                  </div>
                }
              >
                <ResumeEditorPage />
              </Suspense>
            }
          />
          <Route
            path="ai-resume-assistant"
            element={
              <Suspense fallback={<div className="resume-loading">Loading AI resume assistant…</div>}>
                <AIResumeAssistantPage />
              </Suspense>
            }
          />
          <Route
            path="jobs"
            element={
              <Suspense fallback={<div className="resume-loading">Loading jobs…</div>}>
                <JobsPage />
              </Suspense>
            }
          />
          <Route
            path="jobs/:jobId"
            element={
              <Suspense fallback={<div className="resume-loading">Loading job details…</div>}>
                <JobDetailPage />
              </Suspense>
            }
          />
          <Route
            path="applications"
            element={
              <Suspense fallback={<div className="resume-loading">Loading applications…</div>}>
                <ApplicationsPage />
              </Suspense>
            }
          />
          <Route
            path="career-coach"
            element={
              <Suspense fallback={<div className="resume-loading">Loading career coach…</div>}>
                <CareerCoachPage />
              </Suspense>
            }
          />
          <Route
            path="ats-analyzer"
            element={
              <ModulePlaceholderPage
                title="ATS Analyzer"
                description="Review resume compatibility when the analyzer is implemented."
                icon="bi-clipboard-check"
              />
            }
          />
          <Route
            path="analytics"
            element={
              <ModulePlaceholderPage
                title="Analytics"
                description="View your job-search insights when analytics is implemented."
                icon="bi-graph-up"
              />
            }
          />
          <Route
            path="settings"
            element={
              <ModulePlaceholderPage
                title="Settings"
                description="Manage your preferences when settings are implemented."
                icon="bi-gear"
              />
            }
          />
          </Route>
        </Route>
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </>
  )
}

export default App
