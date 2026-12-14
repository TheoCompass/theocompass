"use client";

/**
 * Last-resort boundary: catches failures in the root layout itself, where the
 * locale error boundary (and the site's stylesheet) may not have loaded. It
 * therefore renders its own document and uses inline styles only.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#f7f4ee",
          color: "#1b2a3a",
          fontFamily: "Georgia, 'Times New Roman', serif",
          padding: "24px",
          boxSizing: "border-box",
        }}
      >
        <main style={{ maxWidth: "36rem" }}>
          <p
            style={{
              fontSize: "12px",
              margin: "0 0 12px",
              opacity: 0.65,
            }}
          >
            Something went wrong
          </p>
          <h1 style={{ fontSize: "28px", lineHeight: 1.2, margin: "0 0 16px", fontWeight: 600 }}>
            We could not load TheoCompass
          </h1>
          <p style={{ fontSize: "16px", lineHeight: 1.6, margin: "0 0 24px", opacity: 0.8 }}>
            An unexpected error stopped the site from starting. Your saved quiz
            progress is still on this device, so trying again should pick up
            where you left off.
          </p>
          {error.digest ? (
            <p style={{ fontSize: "13px", margin: "0 0 24px", opacity: 0.65 }}>
              Error reference: {error.digest}
            </p>
          ) : null}
          <button
            type="button"
            onClick={() => reset()}
            style={{
              appearance: "none",
              border: "none",
              padding: "12px 20px",
              fontSize: "15px",
              fontWeight: 600,
              cursor: "pointer",
              background: "#1b2a3a",
              color: "#f7f4ee",
            }}
          >
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
