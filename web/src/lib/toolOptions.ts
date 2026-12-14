import type { Doc } from "../../convex/_generated/dataModel";

export type Category = Doc<"tools">["category"];
export type Condition = Doc<"tools">["condition"];

// The only category and condition lists in the UI. Because the keys come from the Convex schema,
// the build fails if the schema gains or loses a value and this file isn't updated.
export const CATEGORY_LABELS: Record<Category, string> = {
  power_tools: "Power tools",
  hand_tools: "Hand tools",
  garden: "Garden",
  ladders: "Ladders",
  cleaning: "Cleaning",
  camping: "Camping",
  other: "Other",
};

export const CONDITION_LABELS: Record<Condition, string> = {
  new: "New",
  good: "Good",
  fair: "Fair",
  worn: "Worn",
};

export const CATEGORIES = Object.keys(CATEGORY_LABELS) as Category[];
