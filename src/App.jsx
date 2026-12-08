import { useCallback, useEffect, useRef, useState } from "react";

const request = async (path, { token, ...options } = {}) => {
  const response = await fetch(path, {
    ...options,
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  });
  if (response.status === 204) return null;
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Request failed. Please try again.");
  return data;
};

function AuthForm({ onAuth }) {
  const [mode, setMode] = useState("login");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const form = new FormData(event.currentTarget);
    const payload = Object.fromEntries(form.entries());
    try {
      const result = await request(`/api/auth/${mode === "login" ? "login" : "signup"}`, {
        method: "POST",
        body: JSON.stringify(payload),
      });
      onAuth(result);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="auth-panel">
      <p className="eyebrow">YOUR NEXT CHAPTER</p>
      <h1>{mode === "login" ? "Welcome back." : "Make a little progress."}</h1>
      <p className="muted">A calm space to create quizzes, test your knowledge, and see what sticks.</p>
      <form className="stack-form" onSubmit={submit}>
        {mode === "signup" && (
          <label>Name<input name="name" autoComplete="name" required /></label>
        )}
        <label>Email<input name="email" type="email" autoComplete="email" required /></label>
        <label>Password<input name="password" type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} minLength="8" required /></label>
        {mode === "signup" && (
          <label>I'm joining as
            <select name="role" defaultValue="student">
              <option value="student">Student</option>
              <option value="teacher">Teacher</option>
            </select>
          </label>
        )}
        {error && <p className="error-message" role="alert">{error}</p>}
        <button className="button primary wide" disabled={busy}>{busy ? "One moment…" : mode === "login" ? "Log in" : "Create account"}</button>
      </form>
      <button className="text-button" onClick={() => { setMode(mode === "login" ? "signup" : "login"); setError(""); }}>
        {mode === "login" ? "New here? Create an account" : "Already have an account? Log in"}
      </button>
      <p className="demo-hint">Demo accounts: teacher@example.com / teacher123 · student@example.com / student123</p>
    </section>
  );
}

function QuizList({ quizzes, loading, error, role, onSelect, onCreate }) {
  return (
    <>
      <div className="section-heading">
        <div><p className="eyebrow">YOUR LEARNING SPACE</p><h1>Find your next quiz.</h1></div>
        {role === "teacher" && <button className="button primary" onClick={onCreate}>＋ Create a quiz</button>}
      </div>
      {loading ? <div className="state-card">Gathering your quizzes…</div>
        : error ? <div className="state-card error-message" role="alert">{error}</div>
          : quizzes.length === 0 ? <div className="state-card"><span className="state-icon">✳</span><h2>A fresh start.</h2><p>No quizzes here yet. Check back soon.</p></div>
            : <div className="quiz-grid">{quizzes.map((quiz, index) => (
              <button className={`quiz-card tone-${index % 3}`} key={quiz.id} onClick={() => onSelect(quiz)}>
                <span className="card-kicker">{role === "teacher" ? "YOUR QUIZ" : "READY WHEN YOU ARE"}</span>
                <span className="quiz-title">{quiz.title}</span>
                <span className="card-bottom"><span>{quiz.duration_min} min</span><span className="arrow">↗</span></span>
              </button>
            ))}</div>}
    </>
  );
}

function CreateQuiz({ token, onCancel, onCreated }) {
  const [drafts, setDrafts] = useState([{ text: "", options: ["", "", "", ""], answer: 0 }]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  function updateQuestion(index, patch) {
    setDrafts((current) => current.map((item, i) => i === index ? { ...item, ...patch } : item));
  }
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const form = new FormData(event.currentTarget);
    try {
      const { quiz } = await request("/api/quizzes", {
        token, method: "POST",
        body: JSON.stringify({ title: form.get("title"), duration_min: Number(form.get("duration_min")) }),
      });
      for (const draft of drafts) {
        const options = draft.options.map((option) => option.trim());
        await request(`/api/quizzes/${quiz.id}/questions`, {
          token, method: "POST",
          body: JSON.stringify({ text: draft.text, options, answer: options[draft.answer] }),
        });
      }
      onCreated(quiz);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="form-page">
      <button className="text-button back-button" onClick={onCancel}>← Back to quizzes</button>
      <p className="eyebrow">TEACHER STUDIO</p><h1>Make a quiz.</h1>
      <form className="stack-form create-form" onSubmit={submit}>
        <label>Quiz title<input name="title" placeholder="e.g. The curious cosmos" required /></label>
        <label>Time limit in minutes<input name="duration_min" type="number" min="1" defaultValue="10" required /></label>
        <div className="divider" />
        <div className="question-builder-head"><h2>Questions</h2><button type="button" className="text-button" onClick={() => setDrafts((items) => [...items, { text: "", options: ["", "", "", ""], answer: 0 }])}>＋ Add question</button></div>
        {drafts.map((draft, index) => (
          <div className="draft-question" key={index}>
            <div className="draft-title"><span>QUESTION {String(index + 1).padStart(2, "0")}</span>{drafts.length > 1 && <button type="button" className="remove-button" onClick={() => setDrafts((items) => items.filter((_, i) => i !== index))}>Remove</button>}</div>
            <label>Question<input value={draft.text} onChange={(event) => updateQuestion(index, { text: event.target.value })} required /></label>
            <div className="option-fields">{draft.options.map((option, optionIndex) => (
              <label key={optionIndex}>Option {optionIndex + 1}
                <input value={option} onChange={(event) => updateQuestion(index, { options: draft.options.map((old, i) => i === optionIndex ? event.target.value : old) })} required />
              </label>
            ))}</div>
            <label>Correct answer
              <select value={draft.answer} onChange={(event) => updateQuestion(index, { answer: Number(event.target.value) })}>
                {draft.options.map((option, i) => <option value={i} key={i}>Option {i + 1}{option ? ` — ${option}` : ""}</option>)}
              </select>
            </label>
          </div>
        ))}
        {error && <p className="error-message" role="alert">{error}</p>}
        <button className="button primary" disabled={busy}>{busy ? "Saving quiz…" : "Publish quiz"}</button>
      </form>
    </section>
  );
}

function QuizDetail({ quiz, token, role, onBack }) {
  const [data, setData] = useState(null);
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState({});
  const [seconds, setSeconds] = useState(quiz.duration_min * 60);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState(null);
  const submittedRef = useRef(false);

  useEffect(() => {
    let active = true;
    Promise.all([
      request(`/api/quizzes/${quiz.id}`, { token }),
      role === "teacher" ? request(`/api/quizzes/${quiz.id}/analytics`, { token }) : Promise.resolve(null),
    ]).then(([quizData, analyticsData]) => {
      if (active) { setData(quizData); setAnalytics(analyticsData?.analytics ?? null); }
    }).catch((requestError) => { if (active) setError(requestError.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [quiz.id, role, token]);

  const submit = useCallback(async (automatic = false) => {
    if (submittedRef.current || !data?.questions?.length) return;
    submittedRef.current = true;
    setSubmitting(true);
    setError("");
    try {
      const response = await request(`/api/quizzes/${quiz.id}/attempts`, {
        token, method: "POST",
        body: JSON.stringify({
          answers: data.questions.map((question) => ({
            question_id: question.id,
            selected_option: selected[question.id] ?? "",
          })),
        }),
      });
      setResult({ ...response.attempt, automatic });
    } catch (requestError) {
      submittedRef.current = false;
      setError(requestError.message);
    } finally {
      setSubmitting(false);
    }
  }, [data, quiz.id, selected, token]);

  useEffect(() => {
    if (role !== "student" || !data?.questions?.length || result) return undefined;
    if (seconds <= 0) { submit(true); return undefined; }
    const timer = window.setTimeout(() => setSeconds((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [data, result, role, seconds, submit]);

  const formattedTime = `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
  if (loading) return <div className="state-card">Opening your quiz…</div>;
  if (error && !data) return <div className="state-card error-message">{error}</div>;
  if (!data) return null;
  return (
    <section className="detail-page">
      <button className="text-button back-button" onClick={onBack}>← All quizzes</button>
      <div className="detail-heading">
        <div><p className="eyebrow">{role === "teacher" ? "TEACHER VIEW" : "TAKE YOUR TIME (WELL, ALMOST)"}</p><h1>{data.quiz.title}</h1><p className="muted">{data.questions.length} questions · {data.quiz.duration_min} minutes</p></div>
        {role === "student" && !result && <div className={`timer ${seconds < 60 ? "timer-warning" : ""}`} aria-live="polite"><span>TIME LEFT</span><strong>{formattedTime}</strong></div>}
      </div>
      {error && <p className="error-message" role="alert">{error}</p>}
      {role === "teacher" ? (
        <div className="analytics-list">
          <h2>Question insights</h2>
          {data.questions.map((question) => {
            const stat = analytics?.find((item) => item.question_id === question.id);
            return <article className="analytics-row" key={question.id}><span>{question.text}</span><strong>{stat?.average_score == null ? "No responses" : `${stat.average_score}% average`}</strong><small>{stat?.response_count ?? 0} responses</small></article>;
          })}
        </div>
      ) : result ? (
        <div className="result-card"><span className="state-icon">✳</span><p className="eyebrow">SUBMITTED{result.automatic ? " ON TIME" : ""}</p><h2>{result.score}%</h2><p>Your answers have been recorded. Correct answers stay behind the scenes.</p></div>
      ) : data.questions.length === 0 ? (
        <div className="state-card">This quiz is still being prepared. There are no questions yet.</div>
      ) : (
        <form className="questions-list" onSubmit={(event) => { event.preventDefault(); submit(false); }}>
          {data.questions.map((question, index) => (
            <fieldset className="question-card" key={question.id}>
              <legend><span>QUESTION {String(index + 1).padStart(2, "0")}</span><strong>{question.text}</strong></legend>
              <div className="answer-options">{question.options.map((option) => (
                <label className={`answer-option ${selected[question.id] === option ? "chosen" : ""}`} key={option}>
                  <input type="radio" name={question.id} value={option} checked={selected[question.id] === option} onChange={() => setSelected((answers) => ({ ...answers, [question.id]: option }))} />
                  <span>{option}</span>
                </label>
              ))}</div>
            </fieldset>
          ))}
          <button className="button primary" disabled={submitting}>{submitting ? "Submitting…" : "Submit answers"}</button>
        </form>
      )}
    </section>
  );
}

export default function App() {
  const [session, setSession] = useState(() => {
    try { return JSON.parse(localStorage.getItem("quizroom-session")); } catch { return null; }
  });
  const [quizzes, setQuizzes] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [page, setPage] = useState("list");
  const [selectedQuiz, setSelectedQuiz] = useState(null);
  const [attempts, setAttempts] = useState([]);

  const loadQuizzes = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { quizzes: items } = await request("/api/quizzes");
      setQuizzes(items);
    } catch (requestError) { setError(requestError.message); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { if (session?.token) loadQuizzes(); }, [session, loadQuizzes]);

  async function onAuth(value) {
    localStorage.setItem("quizroom-session", JSON.stringify(value));
    setSession(value);
  }
  function signOut() {
    localStorage.removeItem("quizroom-session");
    setSession(null);
    setSelectedQuiz(null);
    setPage("list");
  }
  async function showAttempts() {
    setPage("attempts");
    setError("");
    try {
      const { attempts: items } = await request("/api/attempts", { token: session.token });
      setAttempts(items);
    } catch (requestError) { setError(requestError.message); }
  }
  if (!session?.token || !session?.user) return <main className="auth-layout"><header className="brand"><span className="brand-mark">q.</span> quizroom</header><AuthForm onAuth={onAuth} /><footer>Small steps add up.</footer></main>;

  return (
    <main className="app-shell">
      <header className="topbar">
        <button className="brand" onClick={() => { setPage("list"); setSelectedQuiz(null); }}><span className="brand-mark">q.</span> quizroom</button>
        <div className="account"><span className="avatar">{session.user.name.slice(0, 1).toUpperCase()}</span><span className="account-name">{session.user.name}<small>{session.user.role}</small></span><button className="text-button" onClick={signOut}>Log out</button></div>
      </header>
      <div className="content">
        {selectedQuiz ? <QuizDetail quiz={selectedQuiz} token={session.token} role={session.user.role} onBack={() => setSelectedQuiz(null)} />
          : page === "create" ? <CreateQuiz token={session.token} onCancel={() => setPage("list")} onCreated={(quiz) => { setQuizzes((items) => [quiz, ...items]); setPage("list"); }} />
            : page === "attempts" ? <section><button className="text-button back-button" onClick={() => setPage("list")}>← All quizzes</button><p className="eyebrow">YOUR PROGRESS</p><h1>Past attempts.</h1>{error ? <p className="error-message">{error}</p> : attempts.length ? <div className="attempt-list">{attempts.map((attempt) => <article className="analytics-row" key={attempt.id}><span>{attempt.quiz?.title ?? "Quiz"}</span><strong>{attempt.score}%</strong></article>)}</div> : <div className="state-card">No attempts yet. Your first one is waiting.</div>}</section>
              : <><div className="welcome-strip"><span>Good to see you, {session.user.name.split(" ")[0]}.</span><span>Make today a little more curious <b>✳</b></span></div><QuizList quizzes={quizzes} loading={loading} error={error} role={session.user.role} onSelect={(quiz) => { setSelectedQuiz(quiz); setPage("list"); }} onCreate={() => setPage("create")} />{session.user.role === "student" && <button className="text-button progress-link" onClick={showAttempts}>View your past attempts →</button>}</>}
      </div>
      <footer className="app-footer">QUIZROOM <span>·</span> A LITTLE LEARNING, EVERY DAY</footer>
    </main>
  );
}
