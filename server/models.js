import mongoose from "mongoose";

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    password_hash: { type: String, required: true },
    role: { type: String, enum: ["teacher", "student"], required: true },
  },
  { timestamps: true },
);

const quizSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    duration_min: { type: Number, required: true, min: 1 },
    created_by: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true },
);

const questionSchema = new mongoose.Schema(
  {
    quiz_id: { type: mongoose.Schema.Types.ObjectId, ref: "Quiz", required: true, index: true },
    text: { type: String, required: true, trim: true },
    options: { type: [String], required: true, validate: (items) => items.length >= 2 },
    answer: { type: String, required: true, select: false },
  },
  { timestamps: true },
);

const attemptSchema = new mongoose.Schema(
  {
    student_id: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    quiz_id: { type: mongoose.Schema.Types.ObjectId, ref: "Quiz", required: true },
    score: { type: Number, required: true, min: 0, max: 100 },
    responses: [
      {
        question_id: { type: mongoose.Schema.Types.ObjectId, required: true },
        selected_option: { type: String, required: true },
        is_correct: { type: Boolean, required: true },
      },
    ],
  },
  { timestamps: true },
);
attemptSchema.index({ student_id: 1, quiz_id: 1 }, { unique: true });

export const User = mongoose.models.User || mongoose.model("User", userSchema);
export const Quiz = mongoose.models.Quiz || mongoose.model("Quiz", quizSchema);
export const Question = mongoose.models.Question || mongoose.model("Question", questionSchema);
export const Attempt = mongoose.models.Attempt || mongoose.model("Attempt", attemptSchema);
