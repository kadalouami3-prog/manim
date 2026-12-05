"use client";

/** Last-resort error screen (the root layout itself failed). Kept dependency-free. */
export default function GlobalError({ retry }: { error: Error; retry: () => void }) {
  return (
    <html lang="ar" dir="rtl">
      <body style={{ fontFamily: "system-ui, Tahoma, sans-serif", display: "grid", placeItems: "center", minHeight: "100dvh", margin: 0 }}>
        <div style={{ textAlign: "center", padding: 24 }}>
          <h1 style={{ fontSize: 22 }}>حدث خطأ — Une erreur est survenue</h1>
          <button
            onClick={() => retry()}
            style={{ marginTop: 16, padding: "10px 20px", borderRadius: 12, border: 0, background: "#2547b8", color: "#fff", fontSize: 16 }}
          >
            إعادة المحاولة — Réessayer
          </button>
        </div>
      </body>
    </html>
  );
}
