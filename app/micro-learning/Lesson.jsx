import Link from "next/link";
import { Check } from "lucide-react";
import { clockTime } from "@/lib/duration";
import styles from "./lesson.module.css";

/** One lesson in a course's list. `state` is "new", "watched" or "done". */
export default function Lesson({ video, index, playlistId, state, next, playing, id }) {
  const length = clockTime(video.contentDetails?.duration);
  const picture = video.snippet.thumbnails?.medium?.url || video.snippet.thumbnails?.default?.url;
  return (
    <Link
      href={`/micro-learning/video/${video.id}?list=${playlistId}`}
      id={id}
      className={styles.lesson}
      data-next={next || playing || undefined}
      aria-current={playing ? "true" : undefined}
    >
      <span className={styles.number}>{index + 1}</span>
      {picture ? <img src={picture} alt="" loading="lazy" /> : <span className={styles.blank} />}
      <span className={styles.what}>
        <strong>{video.snippet.title}</strong>
        <small>{length}</small>
      </span>
      <span className={styles.state}>
        {playing ? "Playing" : next ? "Next" : state === "watched" ? "Watched" : null}
        {state === "done" && !playing && (
          <>
            <Check size={18} aria-hidden="true" />
            <span className="sr-only">Done</span>
          </>
        )}
      </span>
    </Link>
  );
}
