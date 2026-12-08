# Quizroom

A React + Express + MongoDB quiz app. Express owns authentication, roles, quiz data, answer keys, marking, and analytics; React never receives correct answers. MongoDB's unique `(student_id, quiz_id)` index makes the one-attempt rule safe when duplicate submissions arrive concurrently.

## Run locally

1. Install Node.js and MongoDB, then run `npm install`.
2. Copy `.env.example` to `.env` and set a long random `JWT_SECRET`.
3. Start MongoDB, then seed demo data with `node server/seed.js`.
4. Run `npm run dev`. The React app is at `http://localhost:5173` and the API is at `http://localhost:4000`.
5. Run the tests with `npm test`; create a production frontend bundle with `npm run build`.

For a single-process production deployment, build the frontend and start Express with `NODE_ENV=production`; Express then serves the built React app and API from the same origin.

Seeded sign-ins: `teacher@example.com` / `teacher123` and `student@example.com` / `student123`. The demo signup flow supports both roles; a production deployment should restrict teacher account creation to an invitation or administrator approval.

## Student submission contract (agreed before implementation)

`POST /api/quizzes/:quizId/attempts`, with `Authorization: Bearer <access-token>`:

```json
{
  "answers": [
    { "question_id": "question-id", "selected_option": "Mars" },
    { "question_id": "another-question-id", "selected_option": "" }
  ]
}
```

An empty option means the student left that question blank, including when the timer submits automatically. The server validates the quiz and options, compares each answer to its private answer key, stores one attempt, and returns only:

```json
{ "attempt": { "id": "attempt-id", "quiz_id": "quiz-id", "score": 50 } }
```

## Mock-first change log

- **Mock first:** the list, quiz details, create flow, and empty/loading/error layouts were built around the quiz and question shapes before connecting them to HTTP.
- **Switched to live data:** the list loads `GET /api/quizzes`; create submits `POST /api/quizzes` and `POST /api/quizzes/:quizId/questions`; details load `GET /api/quizzes/:quizId`; student submission posts to the contract above; teachers load `GET /api/quizzes/:quizId/analytics`; attempt history loads `GET /api/attempts`.
- **Security boundary:** the client only receives question text and options. Answer keys and marking stay in Express; access tokens carry identity and role, which the API checks against the persisted user before protected actions.

## API

- `POST /api/auth/signup`, `POST /api/auth/login`, `GET /api/auth/me`
- `GET /api/quizzes`, `POST /api/quizzes`, `GET /api/quizzes/:quizId`, `PATCH /api/quizzes/:quizId`, `DELETE /api/quizzes/:quizId`
- `GET /api/quizzes/:quizId/questions`, `POST /api/quizzes/:quizId/questions`, `PATCH /api/questions/:questionId`, `DELETE /api/questions/:questionId`
- `POST /api/quizzes/:quizId/attempts`, `GET /api/attempts`, `GET /api/quizzes/:quizId/attempts` (teacher only)
- `GET /api/quizzes/:quizId/analytics` (teacher only)

Invalid input returns `400`, missing records return `404`, unauthenticated requests return `401`, and role violations return `403`.
