"use client";

import type { ControlProps } from "@/components/FormField";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type Props<T extends string> = {
  control: ControlProps;
  options: Record<T, string>; // value -> label
  value: T | null;
  onChange: (value: T) => void;
  placeholder?: string;
};

export function OptionSelect<T extends string>({ control, options, value, onChange, placeholder }: Props<T>) {
  return (
    <Select<T> items={options} value={value} onValueChange={(next) => next && onChange(next)}>
      <SelectTrigger {...control} className="w-full">
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {(Object.keys(options) as T[]).map((option) => (
          <SelectItem key={option} value={option}>
            {options[option]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
