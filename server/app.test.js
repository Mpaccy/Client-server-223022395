import { test } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import request from "supertest";
import { app } from "./app.js";
import { createToken } from "./auth.js";
import { Attempt, Question, Quiz, User } from "./models.js";

process.env.JWT_SECRET = "test-secret-with-enough-entropy";

const teacherId = new mongoose.Types.ObjectId();
const studentId = new mongoose.Types.ObjectId();
const quizId = new mongoose.Types.ObjectId();
const questionIds = [new mongoose.Types.ObjectId(), new mongoose.Types.ObjectId()];
const teacher = { _id: teacherId, id: teacherId.toString(), name: "Test Teacher", email: "teacher@test.local", role: "teacher" };
const student = { _id: studentId, id: studentId.toString(), name: "Test Student", email: "student@test.local", role: "student" };
const quiz = { _id: quizId, id: quizId.toString(), title: "Test quiz", duration_min: 5, created_by: teacherId };
const questions = [
  { _id: questionIds[0], quiz_id: quizId, text: "Two plus two?", options: ["3", "4", "5"], answer: "4" },
  { _id: questionIds[1], quiz_id: quizId, text: "Capital of France?", options: ["Rome", "Paris", "Lima"], answer: "Paris" },
];
const teacherToken = createToken(teacher);
const studentToken = createToken(student);
const auth = (token = studentToken) => ({ Authorization: `Bearer ${token}` });
const query = (value) => ({
  select() { return this; },
  sort() { return this; },
  populate() { return this; },
  lean() { return Promise.resolve(value); },
  then(resolve, reject) { return Promise.resolve(value).then(resolve, reject); },
});

function mockAuth(t) {
  t.mock.method(User, "findById", async (id) => {
    if (id === teacher.id) return teacher;
    if (id === student.id) return student;
    return null;
  });
}

test("validates access tokens and returns persisted user role without secrets", async (t) => {
  mockAuth(t);
  const response = await request(app).get("/api/auth/me").set(auth(teacherToken)).expect(200);
  assert.equal(response.body.user.role, "teacher");
  assert.equal("password_hash" in response.body.user, false);
});

test("returns 400 for malformed signup input and 401 for a protected request without a token", async () => {
  await request(app).post("/api/auth/signup").send({ email: "bad", password: "x", role: "admin" }).expect(400);
  await request(app).post("/api/quizzes").send({ title: "No auth", duration_min: 2 }).expect(401);
});

test("only teachers can create quizzes and invalid quiz data returns 400", async (t) => {
  mockAuth(t);
  await request(app).post("/api/quizzes").set(auth(studentToken))
    .send({ title: "Not allowed", duration_min: 2 }).expect(403);
  await request(app).post("/api/quizzes").set(auth(teacherToken))
    .send({ title: "", duration_min: 0 }).expect(400);
  t.mock.method(Quiz, "create", async (details) => ({ ...quiz, ...details }));
  const result = await request(app).post("/api/quizzes").set(auth(teacherToken))
    .send({ title: "A new quiz", duration_min: 8 }).expect(201);
  assert.equal(result.body.quiz.title, "A new quiz");
});

test("quiz and question GET responses expose options but never answer keys", async (t) => {
  t.mock.method(Quiz, "findById", () => query(quiz));
  t.mock.method(Question, "find", () => query(questions));
  const detail = await request(app).get(`/api/quizzes/${quiz.id}`).expect(200);
  const questionList = await request(app).get(`/api/quizzes/${quiz.id}/questions`).expect(200);
  assert.deepEqual(detail.body.questions[0].options, ["3", "4", "5"]);
  assert.equal(JSON.stringify(detail.body).includes("answer"), false);
  assert.equal(JSON.stringify(questionList.body).includes("answer"), false);
});

test("server marks submissions and returns score only, with history available to the student", async (t) => {
  mockAuth(t);
  t.mock.method(Quiz, "findById", async () => quiz);
  t.mock.method(Question, "find", () => query(questions));
  t.mock.method(Attempt, "create", async (record) => ({ id: "attempt-id", score: record.score }));
  const response = await request(app).post(`/api/quizzes/${quiz.id}/attempts`).set(auth())
    .send({ answers: [
      { question_id: questionIds[0].toString(), selected_option: "4", is_correct: false },
      { question_id: questionIds[1].toString(), selected_option: "", is_correct: true },
    ] }).expect(201);
  assert.equal(response.body.attempt.score, 50);
  assert.equal(JSON.stringify(response.body).includes("is_correct"), false);
  t.mock.method(Attempt, "find", () => query([]));
  const history = await request(app).get("/api/attempts").set(auth()).expect(200);
  assert.deepEqual(history.body.attempts, []);
});

test("rejects incomplete, foreign, or invalid answers and returns 404 for a missing quiz", async (t) => {
  mockAuth(t);
  let missing = true;
  t.mock.method(Quiz, "findById", () => query(missing ? null : quiz));
  await request(app).get(`/api/quizzes/${new mongoose.Types.ObjectId()}`).expect(404);
  missing = false;
  t.mock.method(Question, "find", () => query(questions));
  const answers = questionIds.map((question_id) => ({ question_id: question_id.toString(), selected_option: "not an option" }));
  await request(app).post(`/api/quizzes/${quiz.id}/attempts`).set(auth()).send({ answers }).expect(400);
  await request(app).post(`/api/quizzes/${quiz.id}/attempts`).set(auth())
    .send({ answers: [{ question_id: questionIds[0].toString(), selected_option: "4" }] }).expect(400);
  answers[0].question_id = new mongoose.Types.ObjectId().toString();
  await request(app).post(`/api/quizzes/${quiz.id}/attempts`).set(auth()).send({ answers }).expect(400);
});

test("concurrent duplicate submissions return one success and the schema has a unique attempt key", async (t) => {
  mockAuth(t);
  t.mock.method(Quiz, "findById", async () => quiz);
  t.mock.method(Question, "find", () => query(questions));
  let inserted = false;
  t.mock.method(Attempt, "create", async (record) => {
    if (inserted) {
      const error = new Error("duplicate attempt");
      error.code = 11000;
      throw error;
    }
    inserted = true;
    return { id: "attempt-id", score: record.score };
  });
  const body = { answers: [
    { question_id: questionIds[0].toString(), selected_option: "4" },
    { question_id: questionIds[1].toString(), selected_option: "Paris" },
  ] };
  const results = await Promise.all([
    request(app).post(`/api/quizzes/${quiz.id}/attempts`).set(auth()).send(body),
    request(app).post(`/api/quizzes/${quiz.id}/attempts`).set(auth()).send(body),
  ]);
  assert.deepEqual(results.map((result) => result.status).sort(), [201, 400]);
  const uniqueAttemptIndex = Attempt.schema.indexes().some(([keys, options]) =>
    keys.student_id === 1 && keys.quiz_id === 1 && options.unique === true);
  assert.equal(uniqueAttemptIndex, true);
});

test("teacher analytics reports average correctness by question and blocks students", async (t) => {
  mockAuth(t);
  t.mock.method(Quiz, "findOne", async () => quiz);
  t.mock.method(Question, "find", () => query(questions));
  t.mock.method(Attempt, "find", () => query([{
    responses: [
      { question_id: questionIds[0], is_correct: true },
      { question_id: questionIds[1], is_correct: false },
    ],
  }]));
  const response = await request(app).get(`/api/quizzes/${quiz.id}/analytics`).set(auth(teacherToken)).expect(200);
  assert.deepEqual(response.body.analytics.map((item) => item.average_score), [100, 0]);
  await request(app).get(`/api/quizzes/${quiz.id}/analytics`).set(auth(studentToken)).expect(403);
});
