"use client";

import { Button } from "@/components/ui/button";
import { CATEGORIES, CATEGORY_LABELS, type Category } from "@/lib/toolOptions";

type Props = {
  value: Category | undefined; // undefined = all
  onChange: (category: Category | undefined) => void;
};

export function CategoryFilter({ value, onChange }: Props) {
  return (
    <div role="group" aria-label="Filter by category" className="flex flex-wrap gap-2">
      {[undefined, ...CATEGORIES].map((category) => (
        <Button
          key={category ?? "all"}
          variant={category === value ? "default" : "outline"}
          aria-pressed={category === value}
          onClick={() => onChange(category)}
          className="rounded-full px-3"
        >
          {category ? CATEGORY_LABELS[category] : "All"}
        </Button>
      ))}
    </div>
  );
}
