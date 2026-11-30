import { describe, it, expect } from "vitest";
import { lessonSections, type LessonViewer } from "../index";

const enrolledStudent: LessonViewer = {
  hasVideo: true,
  hasContent: true,
  hasQuiz: true,
  signedIn: true,
  enrolled: true,
};

describe("lessonSections", () => {
  it("puts notes after the lesson content and directly above the discussion", () => {
    expect(lessonSections(enrolledStudent)).toEqual([
      "video",
      "content",
      "quiz",
      "completion",
      "notes",
      "discussion",
    ]);
  });

  it("shows notes but no quiz or completion to a signed-in visitor who is not enrolled", () => {
    expect(lessonSections({ ...enrolledStudent, enrolled: false })).toEqual([
      "video",
      "content",
      "notes",
      "discussion",
    ]);
  });

  it("hides notes, quiz and completion from a signed-out visitor", () => {
    expect(
      lessonSections({ ...enrolledStudent, signedIn: false, enrolled: false })
    ).toEqual(["video", "content", "discussion"]);
  });

  it("hides quiz and completion from an enrolled visitor who is not signed in", () => {
    expect(lessonSections({ ...enrolledStudent, signedIn: false })).toEqual([
      "video",
      "content",
      "discussion",
    ]);
  });

  it("leaves out the quiz when the lesson has none", () => {
    expect(
      lessonSections({ ...enrolledStudent, hasQuiz: false })
    ).not.toContain("quiz");
  });

  it("shows the empty state only when there is neither video nor content", () => {
    const bare = { ...enrolledStudent, hasVideo: false, hasContent: false };
    expect(lessonSections(bare)).toEqual([
      "empty",
      "quiz",
      "completion",
      "notes",
      "discussion",
    ]);
    expect(lessonSections({ ...bare, hasVideo: true })).toEqual([
      "video",
      "quiz",
      "completion",
      "notes",
      "discussion",
    ]);
    expect(lessonSections({ ...bare, hasContent: true })).toEqual([
      "content",
      "quiz",
      "completion",
      "notes",
      "discussion",
    ]);
  });
});
