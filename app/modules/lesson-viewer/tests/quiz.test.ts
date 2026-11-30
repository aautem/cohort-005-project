import { describe, it, expect, beforeEach, vi } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb, seedBaseData, type TestDb } from "~/test/setup";
import * as schema from "~/db/schema";
import { QuestionType } from "~/db/schema";
import {
  computeResult,
  getQuizById,
  getQuizWithQuestions,
} from "../quiz.server";

// The module reads the shared connection, so each test swaps in a fresh
// in-memory database behind it.
let db: TestDb;
vi.mock("~/db", () => ({
  get db() {
    return db;
  },
}));

let userId: number;
let quizId: number;
let q1: { id: number; right: number; wrong: number };
let q2: { id: number; right: number; wrong: number };

// The module has no write path for quizzes (they come from the seed), so the
// fixtures insert rows directly, as the instructor analytics tests do.
function addQuestion(position: number, questionType: QuestionType) {
  const question = db
    .insert(schema.quizQuestions)
    .values({
      quizId,
      questionText: `Question ${position}`,
      questionType,
      position,
    })
    .returning()
    .get();
  const option = (optionText: string, isCorrect: boolean) =>
    db
      .insert(schema.quizOptions)
      .values({ questionId: question.id, optionText, isCorrect })
      .returning()
      .get().id;
  const wrong = option("Wrong", false);
  const right = option("Right", true);
  return { id: question.id, right, wrong };
}

beforeEach(() => {
  db = createTestDb();
  const base = seedBaseData(db);
  userId = base.user.id;
  const mod = db
    .insert(schema.modules)
    .values({ courseId: base.course.id, title: "Module", position: 1 })
    .returning()
    .get();
  const lesson = db
    .insert(schema.lessons)
    .values({ moduleId: mod.id, title: "Lesson", position: 1 })
    .returning()
    .get();
  quizId = db
    .insert(schema.quizzes)
    .values({ lessonId: lesson.id, title: "Quiz", passingScore: 0.7 })
    .returning()
    .get().id;
  // Inserted out of order to show questions come back by position.
  q2 = addQuestion(2, QuestionType.TrueFalse);
  q1 = addQuestion(1, QuestionType.MultipleChoice);
});

function savedAnswers(attemptId: number) {
  return db
    .select()
    .from(schema.quizAnswers)
    .where(eq(schema.quizAnswers.attemptId, attemptId))
    .all()
    .map((a) => [a.questionId, a.selectedOptionId]);
}

describe("getQuizWithQuestions", () => {
  it("returns the questions in position order, each with its own options", () => {
    const quiz = getQuizWithQuestions(quizId);
    expect(quiz?.questions.map((q) => q.id)).toEqual([q1.id, q2.id]);
    expect(quiz?.questions[0].options.map((o) => o.id)).toEqual([
      q1.wrong,
      q1.right,
    ]);
    expect(quiz?.questions[1].options.map((o) => o.id)).toEqual([
      q2.wrong,
      q2.right,
    ]);
  });

  it("returns null for a quiz that does not exist", () => {
    expect(getQuizWithQuestions(9999)).toBeNull();
  });

  it("returns a quiz with no questions", () => {
    db.delete(schema.quizOptions).run();
    db.delete(schema.quizQuestions).run();
    expect(getQuizWithQuestions(quizId)?.questions).toEqual([]);
  });
});

describe("getQuizById", () => {
  it("finds the quiz by its id", () => {
    expect(getQuizById(quizId)?.title).toBe("Quiz");
    expect(getQuizById(9999)).toBeUndefined();
  });
});

describe("computeResult", () => {
  it("scores every answer right as a pass and saves the attempt with its answers", () => {
    const result = computeResult(userId, quizId, {
      [q1.id]: q1.right,
      [q2.id]: q2.right,
    });

    expect(result).toEqual({
      attemptId: expect.any(Number),
      score: 1,
      passed: true,
      grade: "A",
      totalCorrect: 2,
      totalQuestions: 2,
      questionResults: [
        {
          questionId: q1.id,
          correct: true,
          selectedOptionId: q1.right,
          correctOptionId: q1.right,
        },
        {
          questionId: q2.id,
          correct: true,
          selectedOptionId: q2.right,
          correctOptionId: q2.right,
        },
      ],
    });
    const attempt = db.select().from(schema.quizAttempts).get();
    expect(attempt).toMatchObject({
      id: result.attemptId,
      userId,
      quizId,
      score: 1,
      passed: true,
    });
    expect(savedAnswers(result.attemptId)).toEqual([
      [q1.id, q1.right],
      [q2.id, q2.right],
    ]);
  });

  it("marks a wrong answer and an unanswered question as incorrect, saving only the answer given", () => {
    const result = computeResult(userId, quizId, { [q1.id]: q1.wrong });

    expect(result.score).toBe(0);
    expect(result.passed).toBe(false);
    expect(result.grade).toBe("F");
    expect(result.totalCorrect).toBe(0);
    expect(result.questionResults).toEqual([
      {
        questionId: q1.id,
        correct: false,
        selectedOptionId: q1.wrong,
        correctOptionId: q1.right,
      },
      {
        questionId: q2.id,
        correct: false,
        selectedOptionId: null,
        correctOptionId: null,
      },
    ]);
    expect(savedAnswers(result.attemptId)).toEqual([[q1.id, q1.wrong]]);
  });

  it("saves an attempt with no answers when nothing was answered", () => {
    const result = computeResult(userId, quizId, {});
    expect(result.score).toBe(0);
    expect(db.select().from(schema.quizAttempts).all()).toHaveLength(1);
    expect(savedAnswers(result.attemptId)).toEqual([]);
  });

  it("scores a quiz with no questions as zero", () => {
    db.delete(schema.quizOptions).run();
    db.delete(schema.quizQuestions).run();
    const result = computeResult(userId, quizId, {});
    expect(result.score).toBe(0);
    expect(result.totalQuestions).toBe(0);
  });

  it("needs more than 70% to pass", () => {
    const q3 = addQuestion(3, QuestionType.MultipleChoice);
    const result = computeResult(userId, quizId, {
      [q1.id]: q1.right,
      [q2.id]: q2.right,
      [q3.id]: q3.wrong,
    });
    expect(result.score).toBeCloseTo(2 / 3);
    expect(result.passed).toBe(false);
    expect(result.grade).toBe("D");
  });

  it("fails exactly 70%", () => {
    const answers: Record<number, number> = {
      [q1.id]: q1.right,
      [q2.id]: q2.right,
    };
    for (let position = 3; position <= 10; position++) {
      const q = addQuestion(position, QuestionType.MultipleChoice);
      answers[q.id] = position <= 7 ? q.right : q.wrong;
    }
    const result = computeResult(userId, quizId, answers);
    expect(result.score).toBe(0.7);
    expect(result.passed).toBe(false);
    expect(result.grade).toBe("C");
  });

  it("throws a 404 for a quiz that does not exist, saving nothing", () => {
    expect(() => computeResult(userId, 9999, {})).toThrow(
      expect.objectContaining({
        data: "Quiz not found",
        init: expect.objectContaining({ status: 404 }),
      })
    );
    expect(db.select().from(schema.quizAttempts).all()).toEqual([]);
  });
});
