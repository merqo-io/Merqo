"use client";
import { useActionState, useEffect, useRef } from "react";
import { AsyncSubmitButton } from "@merqo/ui";
import { toast } from "sonner";
import { addTeamMemberAction } from "./actions";
import { ADD_TEAM_IDLE } from "./state";
import { Input } from "@merqo/ui/primitives";

export function AddTeamForm() {
  const [state, action, pending] = useActionState(
    addTeamMemberAction,
    ADD_TEAM_IDLE,
  );
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.status === "success") {
      toast.success(state.message ?? "Added to the team.");
      formRef.current?.reset();
    } else if (state.status === "error") {
      toast.error(
        state.message ?? "Could not add that team member. Try again.",
      );
    }
  }, [state]);

  return (
    <div>
      <form
        ref={formRef}
        action={action}
        className="flex flex-col gap-2 sm:flex-row"
      >
        <label htmlFor="team-email" className="sr-only">
          Team member email
        </label>
        <Input
          id="team-email"
          name="email"
          type="email"
          required
          autoComplete="off"
          placeholder="person@merqo.io"
          className="sm:max-w-xs"
        />
        <AsyncSubmitButton pending={pending} pendingChildren="Adding…">
          Add member
        </AsyncSubmitButton>
      </form>
      {state.status !== "idle" && (
        <p
          role="status"
          className={
            state.status === "success"
              ? "mt-2 text-sm text-primary"
              : "mt-2 text-sm text-destructive"
          }
        >
          {state.message}
        </p>
      )}
    </div>
  );
}
