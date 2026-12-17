import { useEffect, useState } from 'react'

import './coach.css'
import PageHeader from '../../components/ui/PageHeader.jsx'
import { getResumes } from '../../services/resumes.js'
import { isDemoAIResponse } from '../../services/aiMode.js'
import {
  askCareerCoach,
  completeInterview,
  generateApplicationAnswer,
  generateInterviewQuestions,
  generateLearningRoadmap,
  getCoachOverview,
  getInterviewHistory,
  getLearningRoadmaps,
  startMockInterview,
  submitInterviewAnswer,
  updateLearningProgress,
} from './coachService.js'

function CareerCoachPage() {
  const [overview, setOverview] = useState(null)
  const [resumes, setResumes] = useState([])
  const [roadmaps, setRoadmaps] = useState([])
  const [history, setHistory] = useState([])
  const [questionSet, setQuestionSet] = useState(null)
  const [session, setSession] = useState(null)
  const [evaluation, setEvaluation] = useState(null)
  const [tab, setTab] = useState('guidance')
  const [question, setQuestion] = useState('')
  const [guidance, setGuidance] = useState('')
  const [answer, setAnswer] = useState('')
  const [targetRole, setTargetRole] = useState('')
  const [company, setCompany] = useState('')
  const [interviewType, setInterviewType] = useState('technical')
  const [difficulty, setDifficulty] = useState('intermediate')
  const [applicationQuestion, setApplicationQuestion] = useState('')
  const [applicationAnswer, setApplicationAnswer] = useState(null)
  const [resumeId, setResumeId] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [demoMode, setDemoMode] = useState(false)

  useEffect(() => {
    let active = true
    Promise.all([
      getCoachOverview(),
      getResumes(),
      getInterviewHistory(),
      getLearningRoadmaps(),
    ]).then(([coachOverview, savedResumes, sessions, savedRoadmaps]) => {
      if (!active) return
      setOverview(coachOverview)
      setResumes(savedResumes)
      setHistory(sessions)
      setRoadmaps(savedRoadmaps)
      if (savedResumes[0]) setResumeId(String(savedResumes[0].id))
    }).catch((requestError) => {
      if (active) setError(requestError.message)
    }).finally(() => {
      if (active) setLoading(false)
    })
    return () => {
      active = false
    }
  }, [])

  async function handleGuidance(event) {
    event.preventDefault()
    if (!question.trim()) return
    setBusy('guidance')
    setError('')
    try {
      const result = await askCareerCoach(question, resumeId)
      setGuidance(result.answer)
      setDemoMode(isDemoAIResponse(result))
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message)
    } finally {
      setBusy('')
    }
  }

  async function handleGenerateQuestions(event) {
    event.preventDefault()
    setBusy('questions')
    setError('')
    try {
      const result = await generateInterviewQuestions({
        target_role: targetRole,
        company,
        interview_type: interviewType,
        difficulty,
        ...(resumeId ? { resume_id: Number(resumeId) } : {}),
      })
      setQuestionSet(result)
      setDemoMode(isDemoAIResponse(result))
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message)
    } finally {
      setBusy('')
    }
  }

  async function handleStartInterview() {
    if (!questionSet) return
    setBusy('interview')
    setError('')
    try {
      const result = await startMockInterview(questionSet.id)
      setSession(result)
      setDemoMode(isDemoAIResponse(result))
      setEvaluation(null)
      setAnswer('')
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message)
    } finally {
      setBusy('')
    }
  }

  async function handleSubmitAnswer(event) {
    event.preventDefault()
    if (!session || !answer.trim()) return
    setBusy('answer')
    setError('')
    try {
      const result = await submitInterviewAnswer(session.id, answer)
      setEvaluation(result.response)
      setSession(result.session)
      setDemoMode(isDemoAIResponse(result))
      setAnswer('')
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message)
    } finally {
      setBusy('')
    }
  }

  async function handleCompleteInterview() {
    if (!session) return
    setBusy('complete')
    try {
      const result = await completeInterview(session.id)
      setSession(result)
      setDemoMode(isDemoAIResponse(result))
      if (isDemoAIResponse(result)) {
        setNotice('Sample interview complete. No score or history was saved.')
      } else {
        setNotice('Mock interview completed.')
        setHistory(await getInterviewHistory())
      }
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message)
    } finally {
      setBusy('')
    }
  }

  async function handleRoadmap(event) {
    event.preventDefault()
    if (!targetRole.trim()) return
    setBusy('roadmap')
    try {
      const roadmap = await generateLearningRoadmap(targetRole)
      setDemoMode(isDemoAIResponse(roadmap))
      setRoadmaps((current) => [roadmap, ...current])
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message)
    } finally {
      setBusy('')
    }
  }

  async function handleProgress(roadmap, index, status) {
    if (isDemoAIResponse(roadmap)) return
    try {
      const updated = await updateLearningProgress(roadmap.id, index, status)
      setRoadmaps((current) => current.map((item) => item.id === updated.id ? updated : item))
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message)
    }
  }

  async function handleApplicationAnswer(event) {
    event.preventDefault()
    if (!applicationQuestion.trim()) return
    setBusy('application-answer')
    try {
      const result = await generateApplicationAnswer(applicationQuestion, resumeId)
      setApplicationAnswer(result)
      setDemoMode(isDemoAIResponse(result))
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message)
    } finally {
      setBusy('')
    }
  }

  const currentQuestion =
    session?.status === 'in_progress'
      ? questionSet?.questions?.[session.current_question_index]
      : null

  return (
    <div className="coach-page">
      <PageHeader
        eyebrow="Career development"
        title="AI Career Coach"
        description="Prepare for interviews and follow a verified, personalized learning plan."
      />

      {error && <div className="alert alert-danger" role="alert">{error}</div>}
      {notice && <div className="alert alert-success" role="status">{notice}</div>}
      {demoMode && (
        <div className="alert alert-warning" role="note">
          <strong>Demo sample mode.</strong> Generated examples are fictional, are not based on
          your profile or answers, and are not saved as career or interview progress.
        </div>
      )}

      {loading ? (
        <div className="workspace-panel resume-loading" role="status">Loading career coaching…</div>
      ) : (
        <>
          <div className="coach-tabs" role="tablist">
            {[
              ['guidance', 'Guidance'],
              ['interview', 'Interview prep'],
              ['roadmap', 'Learning roadmap'],
              ['application', 'Application answers'],
            ].map(([key, label]) => (
              <button
                key={key}
                className={`btn btn-${tab === key ? 'primary' : 'outline-primary'} btn-sm`}
                onClick={() => setTab(key)}
                type="button"
              >
                {label}
              </button>
            ))}
          </div>

          <div className="coach-layout">
            <main>
              {tab === 'guidance' && (
                <section className="coach-panel">
                  <h2>Ask for career guidance</h2>
                  <form className="coach-chat" onSubmit={handleGuidance}>
                    <textarea className="form-control" value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="What should I learn next for my target role?" />
                    <select className="form-select" value={resumeId} onChange={(event) => setResumeId(event.target.value)}>
                      <option value="">Use approved profile context</option>
                      {resumes.map((resume) => <option key={resume.id} value={resume.id}>{resume.title}</option>)}
                    </select>
                    <button className="btn btn-primary" disabled={busy === 'guidance'} type="submit">
                      {busy === 'guidance' ? 'Thinking…' : 'Ask coach'}
                    </button>
                  </form>
                  {guidance && <div className="alert alert-light border mt-3">{guidance}</div>}
                </section>
              )}

              {tab === 'interview' && (
                <section className="coach-panel">
                  <h2>Interview preparation</h2>
                  <form onSubmit={handleGenerateQuestions} className="row g-3">
                    <div className="col-12 col-md-6">
                      <label className="form-label" htmlFor="coach-target-role">Target role</label>
                      <input className="form-control" id="coach-target-role" value={targetRole} onChange={(event) => setTargetRole(event.target.value)} required />
                    </div>
                    <div className="col-12 col-md-6">
                      <label className="form-label" htmlFor="coach-company">Company</label>
                      <input className="form-control" id="coach-company" value={company} onChange={(event) => setCompany(event.target.value)} />
                    </div>
                    <div className="col-12 col-md-6">
                      <label className="form-label" htmlFor="coach-interview-type">Interview type</label>
                      <select className="form-select" id="coach-interview-type" value={interviewType} onChange={(event) => setInterviewType(event.target.value)}>
                        <option value="technical">Technical</option>
                        <option value="hr">HR</option>
                        <option value="behavioral">Behavioral</option>
                        <option value="project">Project</option>
                        <option value="role_specific">Role-specific</option>
                        <option value="fresher">Fresher</option>
                      </select>
                    </div>
                    <div className="col-12 col-md-6">
                      <label className="form-label" htmlFor="coach-difficulty">Difficulty</label>
                      <select className="form-select" id="coach-difficulty" value={difficulty} onChange={(event) => setDifficulty(event.target.value)}>
                        <option value="beginner">Beginner</option>
                        <option value="intermediate">Intermediate</option>
                        <option value="advanced">Advanced</option>
                      </select>
                    </div>
                    <div className="col-12">
                      <button className="btn btn-primary" disabled={busy === 'questions'} type="submit">
                        {busy === 'questions' ? 'Generating…' : 'Generate questions'}
                      </button>
                    </div>
                  </form>

                  {questionSet && (
                    <div className="mt-4">
                      <div className="d-flex justify-content-between align-items-center">
                        <h3 className="h5">Question set</h3>
                        <button className="btn btn-primary btn-sm" onClick={handleStartInterview} type="button">Start mock interview</button>
                      </div>
                      {questionSet.questions.map((item, index) => (
                        <div className="coach-interview-question mt-2" key={`${item.question}-${index}`}>
                          <strong>{index + 1}. {item.question}</strong>
                          <small className="d-block text-muted">{item.category} · {item.difficulty}</small>
                        </div>
                      ))}
                    </div>
                  )}

                  {session?.status === 'in_progress' && currentQuestion && (
                    <form className="coach-chat mt-4" onSubmit={handleSubmitAnswer}>
                      <h3 className="h5">Question {session.current_question_index + 1}</h3>
                      <p>{currentQuestion.question}</p>
                      <textarea className="form-control" value={answer} onChange={(event) => setAnswer(event.target.value)} />
                      <button className="btn btn-primary" disabled={busy === 'answer'} type="submit">
                        {busy === 'answer' ? 'Evaluating…' : 'Submit answer'}
                      </button>
                    </form>
                  )}

                  {evaluation && (
                    <div className="coach-evaluation mt-3">
                      <strong>Advisory score: {evaluation.score}/100</strong>
                      <div>Strengths: {evaluation.evaluation.strengths.join(', ') || 'None identified'}</div>
                      <div>Weaknesses: {evaluation.evaluation.weaknesses.join(', ') || 'None identified'}</div>
                      <div>Missing points: {evaluation.evaluation.missing_points.join(', ') || 'None identified'}</div>
                      {evaluation.evaluation.improved_example_answer && (
                        <div>Example structure: {evaluation.evaluation.improved_example_answer}</div>
                      )}
                    </div>
                  )}

                  {session?.status === 'in_progress' && (
                    <button className="btn btn-outline-secondary btn-sm mt-3" onClick={handleCompleteInterview} type="button">
                      Complete interview
                    </button>
                  )}
                </section>
              )}

              {tab === 'roadmap' && (
                <section className="coach-panel">
                  <h2>Learning roadmap</h2>
                  <form className="d-flex gap-2 mb-3" onSubmit={handleRoadmap}>
                    <input className="form-control" value={targetRole} onChange={(event) => setTargetRole(event.target.value)} placeholder="Target role" />
                    <button className="btn btn-primary" disabled={busy === 'roadmap'} type="submit">Generate</button>
                  </form>
                  {roadmaps.map((roadmap) => (
                    <div className="coach-roadmap-item" key={roadmap.id}>
                      <h3>{roadmap.title}</h3>
                      {roadmap.items.map((item, index) => (
                        <div className="border-top py-2" key={`${item.topic}-${index}`}>
                          <strong>{item.topic}</strong>
                          <p>{item.why}</p>
                          <select
                            className="form-select form-select-sm"
                            disabled={isDemoAIResponse(roadmap)}
                            value={item.status}
                            onChange={(event) => handleProgress(roadmap, index, event.target.value)}
                          >
                            <option value="not_started">Not started</option>
                            <option value="started">Started</option>
                            <option value="completed">Completed</option>
                          </select>
                        </div>
                      ))}
                    </div>
                  ))}
                </section>
              )}

              {tab === 'application' && (
                <section className="coach-panel">
                  <h2>Application question assistance</h2>
                  <form className="coach-chat" onSubmit={handleApplicationAnswer}>
                    <input className="form-control" value={applicationQuestion} onChange={(event) => setApplicationQuestion(event.target.value)} placeholder="Why are you interested in this role?" />
                    <button className="btn btn-primary" disabled={busy === 'application-answer'} type="submit">Generate reviewed answer</button>
                  </form>
                  {applicationAnswer && (
                    <div className="alert alert-light border mt-3">
                      <p>{applicationAnswer.suggested_answer}</p>
                      {applicationAnswer.missing_information?.length > 0 && (
                        <small>Missing information: {applicationAnswer.missing_information.join(', ')}</small>
                      )}
                    </div>
                  )}
                </section>
              )}
            </main>

            <aside>
              <section className="coach-panel">
                <h2>Career overview</h2>
                <div className="coach-metrics">
                  <div className="coach-metric"><span>Profile values</span><strong>{overview?.profile_values ?? 0}</strong></div>
                  <div className="coach-metric"><span>Skills</span><strong>{overview?.skills?.length ?? 0}</strong></div>
                  <div className="coach-metric"><span>Mock interviews</span><strong>{history.length}</strong></div>
                </div>
              </section>

              {history.length > 0 && (
                <section className="coach-panel mt-3">
                  <h2>Recent interviews</h2>
                  {history.slice(0, 5).map((item) => (
                    <div className="border-top py-2" key={item.id}>
                      <strong>{item.question_set}</strong>
                      <small className="d-block text-muted">
                        {item.status} · {item.overall_score == null ? 'No score yet' : `${item.overall_score}/100`}
                      </small>
                    </div>
                  ))}
                </section>
              )}
            </aside>
          </div>
        </>
      )}
    </div>
  )
}

export default CareerCoachPage
