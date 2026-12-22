import { ChevronDown } from 'lucide-react';
import type { ComponentProps } from 'react';

type SelectProps = Omit<
  ComponentProps<'select'>,
  'className' | 'multiple' | 'size'
>;

export function Select(props: SelectProps) {
  return (
    <span className="select-control">
      <select {...props} className="input" />
      <ChevronDown className="select-chevron" size={16} aria-hidden />
    </span>
  );
}
