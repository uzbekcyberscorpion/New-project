"use client";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="card mx-auto mt-10 max-w-lg text-center">
      <h1 className="mb-2">Xatolik yuz berdi</h1>
      <p className="muted mb-4">{error.message && !error.digest ? error.message : "Sahifani yuklashda muammo bo'ldi. Qayta urinib ko'ring."}</p>
      <button className="btn-primary" onClick={reset}>Qayta urinish</button>
    </div>
  );
}
