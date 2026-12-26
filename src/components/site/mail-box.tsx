import type { ReactNode, Ref } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/** The two things an email from us is part of, each in three steps. */
const JOURNEYS = {
  signup: ["Create account", "Confirm email", "Start"],
  reset: ["Ask for a link", "Open the email", "New password"],
} as const;

export type MailSteps = { journey: keyof typeof JOURNEYS; /** The step being done, from 0; 3 when all are. */ at: number };

/**
 * The box on a `MailPage`: the emails' blue striped header with an icon, a
 * title and how far along this is, and the words and buttons under it. A
 * `problem` has a red header and no steps.
 */
export function MailBox({ icon: Icon, title, steps, problem = false, titleRef, children }: { icon: LucideIcon; title: string; steps?: MailSteps; problem?: boolean; titleRef?: Ref<HTMLHeadingElement>; children: ReactNode }) {
  return <div className={cn("mail-box", problem && "is-problem")}>
    <div className="mail-head">
      <div className="mail-title"><span><Icon aria-hidden="true" /></span><h1 ref={titleRef} tabIndex={titleRef ? -1 : undefined}>{title}</h1></div>
      {steps && <ol aria-label="Steps" className="mail-steps">{JOURNEYS[steps.journey].map((name, index) => <li key={name} data-step={index < steps.at ? "done" : index === steps.at ? "now" : undefined} aria-current={index === steps.at ? "step" : undefined}>{name}</li>)}</ol>}
    </div>
    <div className="mail-body">{children}</div>
  </div>;
}
