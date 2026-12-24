export class ApiConfigError extends Error {
  constructor(variable = "NEXT_PUBLIC_API_URL") {
    super(`${variable} is not set. Add it to the frontend environment before loading data.`);
    this.name = "ApiConfigError";
  }
}
export function getApiUrl(): string {
  const configured = process.env.NEXT_PUBLIC_API_URL?.trim();
  if (!configured) {
    throw new ApiConfigError();
  }
  return configured.replace(/\/+$/, "");
}
