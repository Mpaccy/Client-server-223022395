import mongoose from "mongoose";

export function publicQuestion(question) {
  return {
    id: String(question._id ?? question.id),
    quiz_id: question.quiz_id,
    text: question.text,
    options: question.options,
  };
}

export function gradeSubmission(questions, answers) {
  if (!Array.isArray(answers) || answers.length !== questions.length) {
    return { error: "Submit one answer for every question." };
  }
  const answerById = new Map();
  for (const item of answers) {
    if (
      !item ||
      !mongoose.isValidObjectId(item.question_id) ||
      typeof item.selected_option !== "string" ||
      answerById.has(item.question_id)
    ) {
      return { error: "Answers must have unique question IDs and selected options." };
    }
    answerById.set(item.question_id, item.selected_option);
  }
  const questionIds = new Set(questions.map((question) => question._id.toString()));
  if (Array.from(answerById.keys()).some((id) => !questionIds.has(id))) {
    return { error: "An answer does not belong to this quiz." };
  }
  for (const question of questions) {
    const selected = answerById.get(question._id.toString());
    if (typeof selected !== "string" || (selected !== "" && !question.options.includes(selected))) {
      return { error: "Choose one of the listed options for every question." };
    }
  }
  const responses = questions.map((question) => ({
    question_id: question._id,
    selected_option: answerById.get(question._id.toString()),
    is_correct: question.answer === answerById.get(question._id.toString()),
  }));
  return {
    responses,
    score: Math.round((responses.filter((response) => response.is_correct).length / questions.length) * 100),
  };
}
