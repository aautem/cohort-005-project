import {
  sectionsFor,
  type LessonSection,
  type LessonViewer,
} from "./lib/sections";

export type { LessonSection, LessonViewer };

/**
 * The sections of the course lesson page, in the order they appear, for
 * one viewer. The route renders exactly this list.
 */
export function lessonSections(viewer: LessonViewer): LessonSection[] {
  return sectionsFor(viewer);
}
