import {
  DEFAULT_FEEDBACK_TICKET_FRAMEWORK,
  type StepvokeProvider,
  type FeedbackTicketFramework,
} from "@stepvoke/shared";

export function inferFeedbackFrameworkFromAgentProvider(
  _provider: StepvokeProvider | null | undefined,
): FeedbackTicketFramework {
  return DEFAULT_FEEDBACK_TICKET_FRAMEWORK;
}
