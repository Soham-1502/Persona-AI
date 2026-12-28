import { Check, Minus, X } from "lucide-react";
import styles from "./quiz.module.css";

const shape = (height) => `M 0 34 C 30 34 33 ${34 - height} 50 ${34 - height} C 67 ${34 - height} 70 34 100 34`;
const echo = (height) => `M 0 34 C 30 34 33 ${34 + height * 0.3} 50 ${34 + height * 0.3} C 67 ${34 + height * 0.3} 70 34 100 34`;
const ICONS = { right: Check, wrong: X, skipped: Minus };

/**
 * The quiz as a voice line: one peak for each question. `states` are "answered", "skipped",
 * "right", "wrong" or "new". With `onChoose`, the questions up to `reached` can be opened.
 */
export default function QuestionLine({ states, current, reached, onChoose }) {
  return (
    <ol className={styles.line} aria-label="Questions">
      {states.map((state, i) => {
        // Heights differ a little, as in speech
        const height = 17 + 11 * Math.abs(Math.sin(i * 2.1 + 0.7));
        const Icon = ICONS[state];
        const label = `Question ${i + 1}, ${state === "new" ? "not answered" : state}`;
        const drawing = (
          <>
            <svg viewBox="0 0 100 48" preserveAspectRatio="none" aria-hidden="true">
              <path d={shape(height)} />
              <path d={echo(height)} className={styles.echo} />
            </svg>
            {Icon && !onChoose && <Icon size={14} aria-hidden="true" />}
          </>
        );
        return (
          <li key={i} data-state={state} data-current={i === current || undefined}>
            {onChoose ? (
              <button type="button" aria-label={label} aria-current={i === current ? "step" : undefined} disabled={i > reached} onClick={() => onChoose(i)}>
                {drawing}
              </button>
            ) : (
              <span>
                {drawing}
                <span className="sr-only">{label}</span>
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}
