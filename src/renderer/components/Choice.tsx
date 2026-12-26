import { useId } from 'react';

interface ChoiceProps<T> {
  /** what is being chosen, for screen readers */
  label: string;
  options: { label: React.ReactNode; value: T }[];
  value: T;
  onChange: (value: T) => void;
}

/** one of a few options, all of them in sight */
const Choice = <T extends string>({
  label,
  options,
  value,
  onChange,
}: ChoiceProps<T>) => {
  const name = useId();
  return (
    <fieldset className="choice">
      <legend className="hidden-text">{label}</legend>
      {options.map((option) => (
        <label key={option.value}>
          <input
            type="radio"
            name={name}
            checked={option.value === value}
            onChange={() => onChange(option.value)}
          />
          {option.label}
        </label>
      ))}
    </fieldset>
  );
};

export default Choice;
