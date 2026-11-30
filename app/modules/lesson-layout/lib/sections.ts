export type LessonSection =
  | "video"
  | "content"
  | "empty"
  | "quiz"
  | "completion"
  | "notes"
  | "discussion";

export type LessonViewer = {
  hasVideo: boolean;
  hasContent: boolean;
  hasQuiz: boolean;
  signedIn: boolean;
  enrolled: boolean;
};

export function sectionsFor(viewer: LessonViewer): LessonSection[] {
  const learning = viewer.signedIn && viewer.enrolled;
  const shown: Record<LessonSection, boolean> = {
    video: viewer.hasVideo,
    content: viewer.hasContent,
    empty: !viewer.hasVideo && !viewer.hasContent,
    quiz: viewer.hasQuiz && learning,
    completion: learning,
    // Notes sit after the lesson so they read as a response to it, and
    // directly above the discussion so the learner's own words come first.
    notes: viewer.signedIn,
    discussion: true,
  };
  return SECTION_ORDER.filter((section) => shown[section]);
}

const SECTION_ORDER: LessonSection[] = [
  "video",
  "content",
  "empty",
  "quiz",
  "completion",
  "notes",
  "discussion",
];
