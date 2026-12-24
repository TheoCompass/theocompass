import type { EmailMessage } from "cloudflare:email";
export interface Env {
  DB: D1Database;
  THEOCOMPASS_CACHE: KVNamespace;
  ADMIN_CODE?: string;
  DEV_TOOLS_CODE?: string;
  FLAG_EMAIL?: FlagMailer;
  FLAG_EMAIL_FROM?: string;
  FLAG_EMAIL_TO?: string;
  FLAG_WEBHOOK_URL?: string;
}
export type FlagMailer = { send(message: EmailMessage): Promise<unknown> };
export interface UserResponse {
  questionId: string;
  answerId: string;
  answerIds?: string[];
  certainty: number;
  tolerance: number;
  isSilence: boolean;
  silenceType?: "apathetic" | "hostile";
}
