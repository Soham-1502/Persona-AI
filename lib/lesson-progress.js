import LessonProgress from "@/models/LessonProgress";

/** Notes that a video was watched or its quiz was done. The first time counts; later ones keep it. */
export async function saveLesson(userId, videoId, { playlistId, field }) {
  const update = () =>
    LessonProgress.updateOne(
      { userId, videoId },
      { $min: { [field]: new Date() }, ...(playlistId && { $set: { playlistId } }) },
      { upsert: true },
    );
  try {
    await update();
  } catch (error) {
    if (error.code !== 11000) throw error; // two first saves at the same moment
    await update();
  }
}
