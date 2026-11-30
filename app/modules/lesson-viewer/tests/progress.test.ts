import { describe, it, expect, beforeEach, vi } from "vitest";
import { createTestDb, seedBaseData, type TestDb } from "~/test/setup";
import * as schema from "~/db/schema";
import { LessonProgressStatus } from "~/db/schema";
import {
  getLessonProgress,
  markLessonComplete,
  markLessonInProgress,
} from "../progress.server";

// The module reads the shared connection, so each test swaps in a fresh
// in-memory database behind it.
let db: TestDb;
vi.mock("~/db", () => ({
  get db() {
    return db;
  },
}));

const NOW = new Date("2026-10-06T12:00:00.000Z");

let userId: number;
let lessonId: number;

beforeEach(() => {
  db = createTestDb();
  const base = seedBaseData(db);
  userId = base.user.id;
  // The module has no write path for lessons; they come from the course
  // editor, so the fixture inserts them directly.
  const mod = db
    .insert(schema.modules)
    .values({ courseId: base.course.id, title: "Module", position: 1 })
    .returning()
    .get();
  lessonId = db
    .insert(schema.lessons)
    .values({ moduleId: mod.id, title: "Lesson", position: 1 })
    .returning()
    .get().id;
});

describe("markLessonComplete", () => {
  it("records a lesson never opened as completed at the given time", () => {
    markLessonComplete(userId, lessonId, NOW);
    expect(getLessonProgress(userId, lessonId)).toMatchObject({
      status: LessonProgressStatus.Completed,
      completedAt: NOW.toISOString(),
    });
  });

  it("completes a lesson in progress at the given time, keeping one record", () => {
    markLessonInProgress(userId, lessonId);
    markLessonComplete(userId, lessonId, NOW);
    expect(getLessonProgress(userId, lessonId)).toMatchObject({
      status: LessonProgressStatus.Completed,
      completedAt: NOW.toISOString(),
    });
    expect(db.select().from(schema.lessonProgress).all()).toHaveLength(1);
  });
});
