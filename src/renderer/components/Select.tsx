import './styles/Select.css';

import { faChevronDown } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import React, { useEffect, useRef, useState } from 'react';

type Value = any | null;

interface Option {
  label: string;
  value: Value;
}

interface SelectProps {
  options: Option[];
  selectedValue?: Value;
  onChange?: (value: Value) => void;
  className?: string;
  width?: number | string;
  zIndex?: number;
  selectedIndex?: number;
  /** name read by screen readers when there is no visible label */
  ariaLabel?: string;
}

export const Select: React.FC<SelectProps> = ({
  options,
  selectedValue,
  onChange,
  className = '',
  width,
  zIndex = 1,
  selectedIndex = -1,
  ariaLabel,
}) => {
  const [isOpen, setIsOpen] = useState<boolean>(false);
  const selectRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const selectedOption =
    selectedIndex === -1
      ? options.find((option) => option.value === selectedValue)
      : options[selectedIndex];

  const close = (focusTrigger = false) => {
    setIsOpen(false);
    if (focusTrigger) triggerRef.current?.focus();
  };

  const handleSelect = (option: Option) => {
    onChange?.(option.value);
    close(true);
  };

  useEffect(() => {
    if (!isOpen) return undefined;
    // open on the chosen option, so the keyboard starts from it
    const items = listRef.current?.querySelectorAll<HTMLButtonElement>('.option');
    const current = listRef.current?.querySelector<HTMLButtonElement>('.option.active');
    (current ?? items?.[0])?.focus({ preventScroll: false });

    const handleClickOutside = (event: MouseEvent) => {
      if (!selectRef.current?.contains(event.target as Node)) close();
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  const handleListKeyDown = (event: React.KeyboardEvent) => {
    const items = Array.from(
      listRef.current?.querySelectorAll<HTMLButtonElement>('.option') ?? [],
    );
    const index = items.indexOf(document.activeElement as HTMLButtonElement);
    const focusAt = (i: number) =>
      items[(i + items.length) % items.length]?.focus();

    if (event.key === 'ArrowDown') focusAt(index + 1);
    else if (event.key === 'ArrowUp') focusAt(index - 1);
    else if (event.key === 'Home') focusAt(0);
    else if (event.key === 'End') focusAt(items.length - 1);
    else if (event.key === 'Escape') close(true);
    else if (event.key === 'Tab') close();
    else return;
    if (event.key !== 'Tab') event.preventDefault();
    // Enter must not also reach forms around it (search runs on Enter)
    event.stopPropagation();
  };

  return (
    <div
      ref={selectRef}
      className={`custom-select unselectable ${className} ${
        isOpen ? 'open-radius' : ''
      }`}
      style={{ minWidth: width, zIndex: isOpen ? Math.max(zIndex, 50) : zIndex }}
    >
      <button
        ref={triggerRef}
        type="button"
        className="label"
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-label={
          ariaLabel ? `${ariaLabel}: ${selectedOption?.label ?? ''}` : undefined
        }
        onClick={() => setIsOpen(!isOpen)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' && !isOpen) {
            event.preventDefault();
            setIsOpen(true);
          }
        }}
      >
        <span className="value">{selectedOption?.label ?? ''}</span>
        <span className={`chevron ${isOpen ? 'down' : ''}`} aria-hidden="true">
          <FontAwesomeIcon className="i" icon={faChevronDown} />
        </span>
      </button>
      {isOpen && (
        <div
          ref={listRef}
          className="options-group"
          role="listbox"
          aria-label={ariaLabel}
          onKeyDown={handleListKeyDown}
        >
          {options.map((option, index) => {
            const active = option === selectedOption;
            return (
              <button
                type="button"
                role="option"
                aria-selected={active}
                key={index}
                className={`option ${active ? 'active' : ''}`}
                onClick={() => handleSelect(option)}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default Select;
