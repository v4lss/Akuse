interface SelectProps {
  options: { label: string; value: any }[];
  selectedValue?: any;
  onChange: (value: any) => void;
  /** name read by screen readers when there is no visible label */
  ariaLabel?: string;
  className?: string;
}

/** the browser's own list, drawn like the rest (styles/components.css) */
const Select: React.FC<SelectProps> = ({
  options,
  selectedValue,
  onChange,
  ariaLabel,
  className = '',
}) => (
  <select
    className={`select ${className}`}
    aria-label={ariaLabel}
    // values can be anything: the options go by their position
    value={options.findIndex(({ value }) => value === selectedValue)}
    onChange={(event) => onChange(options[Number(event.target.value)].value)}
  >
    {options.map(({ label }, index) => (
      <option key={label} value={index}>
        {label}
      </option>
    ))}
  </select>
);

export default Select;
