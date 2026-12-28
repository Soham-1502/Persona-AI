// What the quiz keeps on the server, so that a refresh or another day goes on where it was.

export const quizState = ({ answers, skipped, currentIndex, maxReached, videoId, playlistId, videoTitle }) => ({
  stage: "quiz",
  selectedAnswers: answers,
  skipped: [...skipped],
  currentIndex,
  maxReached,
  videoId,
  playlistId,
  videoTitle,
});

/** The quiz saved for this video (or for any video, when none is asked for), or null. */
export function restoreQuiz(session, videoId) {
  const state = session?.quizState ?? {};
  if (!session?.questions?.length || (videoId && state.videoId && state.videoId !== videoId)) return null;
  const currentIndex = state.currentIndex || 0;
  return {
    questions: session.questions,
    answers: state.selectedAnswers || {},
    skipped: new Set(state.skipped || []),
    currentIndex,
    // Never less than where the user is: every question seen stays open
    maxReached: Math.max(state.maxReached || 0, currentIndex),
    sessionId: session.sessionId,
    videoId: state.videoId || videoId,
    playlistId: state.playlistId || null,
  };
}
