import styles from "./question.module.css";

/**
 * A question's answers as wide rows. `options` are [value, words] pairs.
 * With `right`, the answers are shown as checked and can't be changed.
 */
export default function Question({ name, label, options, value, right, onChoose }) {
  const checked = right !== undefined;
  return (
    <fieldset className={styles.answers} disabled={checked}>
      <legend className="sr-only">{label}</legend>
      {options.map(([key, words], i) => {
        const verdict = checked && key === right ? "Right answer" : checked && key === value ? "Your answer, wrong" : null;
        return (
          <label key={key} className={styles.answer} data-right={(checked && key === right) || undefined} data-wrong={(checked && key === value && key !== right) || undefined}>
            <input type="radio" name={name} checked={value === key} onChange={() => onChoose(key)} />
            <span className={styles.letter} aria-hidden="true">{String.fromCharCode(65 + i)}</span>
            <span className={styles.words}>{words}</span>
            {verdict && <span className={styles.verdict}>{verdict}</span>}
          </label>
        );
      })}
    </fieldset>
  );
}
