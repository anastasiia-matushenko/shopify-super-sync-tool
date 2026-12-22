'use client';

import { useState } from 'react';
import Select, { type MultiValue } from 'react-select';
import './multi-select-form.css';

export interface SelectOption {
  value: string;
  label: string;
}

export function MultiSelectForm({
  action,
  name,
  label,
  placeholder,
  description,
  submitLabel,
  options,
  selected,
}: {
  action: (data: FormData) => Promise<void>;
  name: string;
  label: string;
  placeholder: string;
  description: string;
  submitLabel: string;
  options: SelectOption[];
  selected: SelectOption[];
}) {
  const [values, setValues] = useState<MultiValue<SelectOption>>(selected);
  const inputId = `navkolo-picker-${name}`;

  return (
    <form action={action} className="stack">
      <div className="input-label max-w-2xl">
        <label htmlFor={inputId}>{label}</label>
        <Select<SelectOption, true>
          inputId={inputId}
          instanceId={inputId}
          aria-describedby={`${inputId}-description`}
          name={name}
          placeholder={placeholder}
          options={options}
          value={values}
          onChange={setValues}
          isMulti
          isClearable
          closeMenuOnSelect={false}
          unstyled
          classNamePrefix="navkolo-picker"
        />
      </div>
      <p id={`${inputId}-description`} className="subtle">
        {description}
      </p>
      <div>
        <button
          className="btn btn-primary"
          type="submit"
          disabled={!values.length}
        >
          {submitLabel}
        </button>
      </div>
    </form>
  );
}
