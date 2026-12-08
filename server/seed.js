import "dotenv/config";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import { Attempt, Question, Quiz, User } from "./models.js";

if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI must be configured");

await mongoose.connect(process.env.MONGODB_URI);
const existingRecords = await Promise.all([
  User.countDocuments(),
  Quiz.countDocuments(),
  Question.countDocuments(),
  Attempt.countDocuments(),
]);
if (existingRecords.some((count) => count > 0)) {
  await mongoose.disconnect();
  throw new Error("Refusing to overwrite existing data. Seed an empty database only.");
}

const [teacher, student] = await User.create([
  { name: "Taylor Teacher", email: "teacher@example.com", role: "teacher", password_hash: await bcrypt.hash("teacher123", 10) },
  { name: "Sam Student", email: "student@example.com", role: "student", password_hash: await bcrypt.hash("student123", 10) },
]);

const [science, history] = await Quiz.create([
  { title: "Science essentials", duration_min: 15, created_by: teacher.id },
  { title: "A little history", duration_min: 10, created_by: teacher.id },
]);

const questions = await Question.create([
  { quiz_id: science.id, text: "Which planet is known as the Red Planet?", options: ["Venus", "Mars", "Jupiter", "Mercury"], answer: "Mars" },
  { quiz_id: science.id, text: "What gas do plants absorb?", options: ["Oxygen", "Nitrogen", "Carbon dioxide", "Hydrogen"], answer: "Carbon dioxide" },
  { quiz_id: science.id, text: "What is H₂O commonly called?", options: ["Salt", "Water", "Oxygen", "Hydrogen"], answer: "Water" },
  { quiz_id: science.id, text: "Which force keeps us on the ground?", options: ["Friction", "Magnetism", "Gravity", "Tension"], answer: "Gravity" },
  { quiz_id: history.id, text: "Which ancient civilization built the pyramids at Giza?", options: ["Roman", "Egyptian", "Greek", "Mayan"], answer: "Egyptian" },
  { quiz_id: history.id, text: "The Renaissance began in which country?", options: ["France", "Italy", "Spain", "England"], answer: "Italy" },
]);

await Attempt.create({
  student_id: student.id,
  quiz_id: science.id,
  score: 75,
  responses: questions.slice(0, 4).map((question, index) => ({
    question_id: question.id,
    selected_option: index === 1 ? "Oxygen" : question.answer,
    is_correct: index !== 1,
  })),
});

console.log("Seeded 2 users, 2 quizzes, 6 questions, and 1 attempt.");
await mongoose.disconnect();
