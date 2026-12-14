"use client";

import { useMutation } from "convex/react";
import { useState, type FormEvent } from "react";
import { FormField } from "@/components/FormField";
import { OptionSelect } from "@/components/OptionSelect";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { usePendingAction } from "@/hooks/usePendingAction";
import { validationError } from "@/lib/errors";
import { CATEGORY_LABELS, CONDITION_LABELS, type Category, type Condition } from "@/lib/toolOptions";
import { api } from "../../convex/_generated/api";
import type { Doc } from "../../convex/_generated/dataModel";
import { TEXT_LIMITS } from "../../convex/lib/limits";
import { toolDescription, toolName } from "../../convex/lib/validate";

/** Creates a tool, or edits `tool` when given. */
export function ToolForm({ tool, onDone }: { tool?: Doc<"tools">; onDone: () => void }) {
  const createTool = useMutation(api.tools.create);
  const updateTool = useMutation(api.tools.update);
  const { pending, run } = usePendingAction();
  const [name, setName] = useState(tool?.name ?? "");
  const [category, setCategory] = useState<Category | null>(tool?.category ?? null);
  const [condition, setCondition] = useState<Condition>(tool?.condition ?? "good");
  const [description, setDescription] = useState(tool?.description ?? "");
  const [attempted, setAttempted] = useState(false); // errors appear after the first submit, then update live

  const errors = {
    name: validationError(() => toolName(name)),
    category: category ? undefined : "Category is required.",
    description: validationError(() => toolDescription(description)),
  };

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setAttempted(true);
    if (!category || errors.name || errors.description) return;

    const fields = { name, category, condition, description };
    const saved = tool
      ? await run(() => updateTool({ toolId: tool._id, ...fields }), "Your changes are saved")
      : await run(() => createTool(fields), "Your tool is listed");
    if (saved) onDone();
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="flex min-w-0 flex-col gap-4">
      <FormField id="tool-name" label="Name" error={attempted ? errors.name : undefined}>
        {(control) => (
          <Input {...control} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Cordless drill" />
        )}
      </FormField>

      <div className="grid gap-4 sm:grid-cols-2">
        <FormField id="tool-category" label="Category" error={attempted ? errors.category : undefined}>
          {(control) => (
            <OptionSelect
              control={control}
              options={CATEGORY_LABELS}
              value={category}
              onChange={setCategory}
              placeholder="Choose one"
            />
          )}
        </FormField>
        <FormField id="tool-condition" label="Condition">
          {(control) => (
            <OptionSelect control={control} options={CONDITION_LABELS} value={condition} onChange={setCondition} />
          )}
        </FormField>
      </div>

      <FormField
        id="tool-description"
        label="Description (optional)"
        error={attempted ? errors.description : undefined}
        count={{ used: description.trim().length, max: TEXT_LIMITS.description.max }}
      >
        {(control) => (
          <Textarea
            {...control}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="What’s included? Anything to know before using it?"
          />
        )}
      </FormField>

      <Button type="submit" size="lg" disabled={pending}>
        {pending ? "Saving…" : tool ? "Save changes" : "List tool"}
      </Button>
    </form>
  );
}
