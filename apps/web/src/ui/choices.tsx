import styles from './controls.module.css'

interface Props<T extends string | number> {
  legend: string
  name: string
  value: T
  options: readonly { value: T; label: string }[]
  onChange(value: T): void
}

/** One choice out of a few, all visible. Real radio buttons, so the arrow keys work. */
export function Choices<T extends string | number>({
  legend,
  name,
  value,
  options,
  onChange,
}: Props<T>) {
  return (
    <fieldset>
      <legend>{legend}</legend>
      <div className={styles.choices}>
        {options.map((option) => (
          <label key={option.value} className={styles.choice}>
            <input
              type="radio"
              name={name}
              checked={option.value === value}
              onChange={() => onChange(option.value)}
            />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  )
}
