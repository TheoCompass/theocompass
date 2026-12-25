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
  BROADCAST_EMAIL?: BroadcastMailer;
  BROADCAST_FROM?: string;
  BROADCAST_REPLY_TO?: string;
  MAIL_UNSUBSCRIBE_SECRET?: string;
}
export type FlagMailer = { send(message: EmailMessage): Promise<unknown> };
export type BroadcastMailer = {
  send(message: {
    from: string;
    to: string | string[];
    subject: string;
    replyTo?: string;
    headers?: Record<string, string>;
    text?: string;
    html?: string;
  }): Promise<{ messageId: string }>;
};
export interface UserResponse {
  questionId: string;
  answerId: string;
  answerIds?: string[];
  certainty: number;
  tolerance: number;
  isSilence: boolean;
  silenceType?: "apathetic" | "hostile";
}
