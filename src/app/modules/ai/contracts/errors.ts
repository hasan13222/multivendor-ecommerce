import { UI_CONTRACT_VERSION } from "./products";

export type TAiErrorCode = "timeout" | "limit_reached" | "unavailable";

/** Payload of the `data-error` part: the only error details the browser ever gets mid-stream. */
export type TAiErrorData = {
  v: typeof UI_CONTRACT_VERSION;
  code: TAiErrorCode;
  message: string;
  retryable: boolean;
};

const ERRORS: Record<TAiErrorCode, Omit<TAiErrorData, "v" | "code">> = {
  timeout: { message: "That took too long, so I stopped. Please try again.", retryable: true },
  limit_reached: { message: "That needed too many steps. Please try a simpler request.", retryable: false },
  unavailable: { message: "Eco AI is having trouble right now. Please try again in a moment.", retryable: true },
};

export const aiErrorData = (code: TAiErrorCode): TAiErrorData => ({
  v: UI_CONTRACT_VERSION,
  code,
  ...ERRORS[code],
});
