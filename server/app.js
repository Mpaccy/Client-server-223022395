import express from "express";
import cors from "cors";
import mongoose from "mongoose";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { authenticate, createToken, publicUser, register, requireAuth } from "./auth.js";
import { Attempt, Question, Quiz } from "./models.js";
import { gradeSubmission, publicQuestion } from "./quizLogic.js";

export const app = express();
app.use(cors());
app.use(express.json({ limit: "100kb" }));

const isId = (id) => mongoose.isValidObjectId(id);
const asyncRoute = (handler) => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
const cleanQuiz = (quiz) => ({
  id: String(quiz._id ?? quiz.id),
  title: quiz.title,
  duration_min: quiz.duration_min,
  created_by: quiz.created_by,
});
const validateQuiz = (body) =>
  typeof body.title === "string" && body.title.trim().length > 0 &&
  Number.isInteger(body.duration_min) && body.duration_min > 0;
const validateQuestion = (body) =>
  typeof body.text === "string" && body.text.trim().length > 0 &&
  Array.isArray(body.options) && body.options.length >= 2 &&
  body.options.every((option) => typeof option === "string" && option.trim().length > 0) &&
  typeof body.answer === "string" && body.options.includes(body.answer);

app.get("/api/health", (req, res) => res.json({ status: "ok" }));

app.post("/api/auth/signup", asyncRoute(async (req, res) => {
  const { name, email, password, role } = req.body ?? {};
  if (
    typeof name !== "string" || !name.trim() ||
    typeof email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    typeof password !== "string" || password.length < 8 ||
    !["teacher", "student"].includes(role)
  ) {
    return res.status(400).json({ error: "Enter a name, valid email, password (8+ characters), and role." });
  }
  try {
    const user = await register({ name: name.trim(), email, password, role });
    return res.status(201).json({ token: createToken(user), user: publicUser(user) });
  } catch (error) {
    if (error.code === 11000) return res.status(400).json({ error: "An account with that email already exists." });
    throw error;
  }
}));

app.post("/api/auth/login", asyncRoute(async (req, res) => {
  const { email, password } = req.body ?? {};
  if (typeof email !== "string" || typeof password !== "string") {
    return res.status(400).json({ error: "Enter your email and password." });
  }
  const user = await authenticate(email, password);
  if (!user) return res.status(401).json({ error: "Email or password is incorrect." });
  res.json({ token: createToken(user), user: publicUser(user) });
}));

app.get("/api/auth/me", requireAuth(), (req, res) => res.json({ user: publicUser(req.user) }));

app.get("/api/quizzes", asyncRoute(async (req, res) => {
  const quizzes = await Quiz.find().sort({ createdAt: -1 }).lean();
  res.json({ quizzes: quizzes.map(cleanQuiz) });
}));

app.post("/api/quizzes", requireAuth(["teacher"]), asyncRoute(async (req, res) => {
  if (!validateQuiz(req.body ?? {})) {
    return res.status(400).json({ error: "A title and positive whole-number duration are required." });
  }
  const quiz = await Quiz.create({
    title: req.body.title.trim(),
    duration_min: req.body.duration_min,
    created_by: req.user.id,
  });
  res.status(201).json({ quiz: cleanQuiz(quiz) });
}));

app.get("/api/quizzes/:quizId", asyncRoute(async (req, res) => {
  if (!isId(req.params.quizId)) return res.status(404).json({ error: "Quiz not found." });
  const quiz = await Quiz.findById(req.params.quizId).lean();
  if (!quiz) return res.status(404).json({ error: "Quiz not found." });
  const questions = await Question.find({ quiz_id: quiz._id }).select("-answer").sort({ createdAt: 1 }).lean();
  res.json({ quiz: cleanQuiz(quiz), questions: questions.map(publicQuestion) });
}));

app.get("/api/quizzes/:quizId/questions", asyncRoute(async (req, res) => {
  if (!isId(req.params.quizId)) return res.status(404).json({ error: "Quiz not found." });
  const quiz = await Quiz.findById(req.params.quizId);
  if (!quiz) return res.status(404).json({ error: "Quiz not found." });
  const questions = await Question.find({ quiz_id: quiz.id }).select("-answer").sort({ createdAt: 1 }).lean();
  res.json({ questions: questions.map(publicQuestion) });
}));

app.patch("/api/quizzes/:quizId", requireAuth(["teacher"]), asyncRoute(async (req, res) => {
  if (!isId(req.params.quizId)) return res.status(404).json({ error: "Quiz not found." });
  if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
    return res.status(400).json({ error: "Provide a title or duration to update." });
  }
  const updates = {};
  if ("title" in req.body) {
    if (typeof req.body.title !== "string" || !req.body.title.trim()) {
      return res.status(400).json({ error: "Title cannot be empty." });
    }
    updates.title = req.body.title.trim();
  }
  if ("duration_min" in req.body) {
    if (!Number.isInteger(req.body.duration_min) || req.body.duration_min < 1) {
      return res.status(400).json({ error: "Duration must be a positive whole number." });
    }
    updates.duration_min = req.body.duration_min;
  }
  if (!Object.keys(updates).length) return res.status(400).json({ error: "Provide a title or duration to update." });
  const quiz = await Quiz.findOneAndUpdate(
    { _id: req.params.quizId, created_by: req.user.id },
    updates,
    { new: true, runValidators: true },
  );
  if (!quiz) return res.status(404).json({ error: "Quiz not found." });
  res.json({ quiz: cleanQuiz(quiz) });
}));

app.delete("/api/quizzes/:quizId", requireAuth(["teacher"]), asyncRoute(async (req, res) => {
  if (!isId(req.params.quizId)) return res.status(404).json({ error: "Quiz not found." });
  const quiz = await Quiz.findOneAndDelete({ _id: req.params.quizId, created_by: req.user.id });
  if (!quiz) return res.status(404).json({ error: "Quiz not found." });
  await Promise.all([
    Question.deleteMany({ quiz_id: quiz._id }),
    Attempt.deleteMany({ quiz_id: quiz._id }),
  ]);
  res.status(204).end();
}));

app.post("/api/quizzes/:quizId/questions", requireAuth(["teacher"]), asyncRoute(async (req, res) => {
  if (!isId(req.params.quizId)) return res.status(404).json({ error: "Quiz not found." });
  const quiz = await Quiz.findOne({ _id: req.params.quizId, created_by: req.user.id });
  if (!quiz) return res.status(404).json({ error: "Quiz not found." });
  if (!validateQuestion(req.body ?? {})) {
    return res.status(400).json({ error: "Provide question text, at least two options, and an answer matching one option." });
  }
  const question = await Question.create({
    quiz_id: quiz.id,
    text: req.body.text.trim(),
    options: req.body.options.map((option) => option.trim()),
    answer: req.body.answer,
  });
  res.status(201).json({ question: publicQuestion(question) });
}));

app.patch("/api/questions/:questionId", requireAuth(["teacher"]), asyncRoute(async (req, res) => {
  if (!isId(req.params.questionId)) return res.status(404).json({ error: "Question not found." });
  if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
    return res.status(400).json({ error: "Provide valid question details." });
  }
  const question = await Question.findById(req.params.questionId).select("+answer");
  if (!question) return res.status(404).json({ error: "Question not found." });
  const quiz = await Quiz.findOne({ _id: question.quiz_id, created_by: req.user.id });
  if (!quiz) return res.status(404).json({ error: "Question not found." });
  const update = { text: req.body.text ?? question.text, options: req.body.options ?? question.options, answer: req.body.answer ?? question.answer };
  if (!validateQuestion(update)) return res.status(400).json({ error: "Provide valid text, at least two options, and an answer matching one option." });
  question.set({ text: update.text.trim(), options: update.options.map((option) => option.trim()), answer: update.answer });
  await question.save();
  res.json({ question: publicQuestion(question) });
}));

app.delete("/api/questions/:questionId", requireAuth(["teacher"]), asyncRoute(async (req, res) => {
  if (!isId(req.params.questionId)) return res.status(404).json({ error: "Question not found." });
  const question = await Question.findById(req.params.questionId);
  if (!question) return res.status(404).json({ error: "Question not found." });
  const quiz = await Quiz.findOne({ _id: question.quiz_id, created_by: req.user.id });
  if (!quiz) return res.status(404).json({ error: "Question not found." });
  await question.deleteOne();
  res.status(204).end();
}));

app.post("/api/quizzes/:quizId/attempts", requireAuth(["student"]), asyncRoute(async (req, res) => {
  if (!isId(req.params.quizId)) return res.status(404).json({ error: "Quiz not found." });
  const quiz = await Quiz.findById(req.params.quizId);
  if (!quiz) return res.status(404).json({ error: "Quiz not found." });
  const questions = await Question.find({ quiz_id: quiz.id }).select("+answer").lean();
  if (questions.length === 0) return res.status(400).json({ error: "This quiz has no questions yet." });
  const graded = gradeSubmission(questions, req.body?.answers);
  if ("error" in graded) return res.status(400).json({ error: graded.error });
  try {
    const attempt = await Attempt.create({
      student_id: req.user.id,
      quiz_id: quiz.id,
      score: graded.score,
      responses: graded.responses,
    });
    return res.status(201).json({ attempt: { id: attempt.id, quiz_id: quiz.id, score: attempt.score } });
  } catch (error) {
    if (error.code === 11000) return res.status(400).json({ error: "You have already submitted this quiz." });
    throw error;
  }
}));

app.get("/api/attempts", requireAuth(["student"]), asyncRoute(async (req, res) => {
  const attempts = await Attempt.find({ student_id: req.user.id }).populate("quiz_id", "title").sort({ createdAt: -1 }).lean();
  res.json({
    attempts: attempts.map((attempt) => ({
      id: attempt._id,
      quiz: attempt.quiz_id ? { id: attempt.quiz_id._id, title: attempt.quiz_id.title } : null,
      score: attempt.score,
      submitted_at: attempt.createdAt,
    })),
  });
}));

app.get("/api/quizzes/:quizId/attempts", requireAuth(["teacher"]), asyncRoute(async (req, res) => {
  if (!isId(req.params.quizId)) return res.status(404).json({ error: "Quiz not found." });
  const quiz = await Quiz.findOne({ _id: req.params.quizId, created_by: req.user.id });
  if (!quiz) return res.status(404).json({ error: "Quiz not found." });
  const attempts = await Attempt.find({ quiz_id: quiz.id }).sort({ createdAt: -1 }).lean();
  res.json({
    attempts: attempts.map((attempt) => ({
      id: attempt._id,
      student_id: attempt.student_id,
      score: attempt.score,
      submitted_at: attempt.createdAt,
    })),
  });
}));

app.get("/api/quizzes/:quizId/analytics", requireAuth(["teacher"]), asyncRoute(async (req, res) => {
  if (!isId(req.params.quizId)) return res.status(404).json({ error: "Quiz not found." });
  const quiz = await Quiz.findOne({ _id: req.params.quizId, created_by: req.user.id });
  if (!quiz) return res.status(404).json({ error: "Quiz not found." });
  const questions = await Question.find({ quiz_id: quiz.id }).select("-answer").lean();
  const attempts = await Attempt.find({ quiz_id: quiz.id }).lean();
  const analytics = questions.map((question) => {
    const responses = attempts.flatMap((attempt) => attempt.responses)
      .filter((response) => response.question_id.toString() === question._id.toString());
    const average_score = responses.length
      ? Math.round((responses.filter((response) => response.is_correct).length / responses.length) * 100)
      : null;
    return { question_id: question._id, text: question.text, average_score, response_count: responses.length };
  });
  res.json({ analytics });
}));

app.use("/api", (req, res) => res.status(404).json({ error: "Route not found." }));
if (process.env.NODE_ENV === "production") {
  const clientDist = fileURLToPath(new URL("../dist", import.meta.url));
  app.use(express.static(clientDist));
  app.get("*", (req, res, next) => {
    res.sendFile(path.join(clientDist, "index.html"), (error) => {
      if (error) next(error);
    });
  });
}
app.use((req, res) => res.status(404).json({ error: "Route not found." }));
app.use((error, req, res, next) => {
  if (error instanceof SyntaxError && "body" in error) {
    return res.status(400).json({ error: "Request body must be valid JSON." });
  }
  if (error.name === "ValidationError" || error.name === "CastError") {
    return res.status(400).json({ error: "The submitted data is invalid." });
  }
  console.error(error);
  res.status(500).json({ error: "Something went wrong. Please try again." });
});
