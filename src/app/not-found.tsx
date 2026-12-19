import Link from "next/link";

export default function NotFound() {
  return (
    <div className="card mx-auto mt-10 max-w-lg text-center">
      <h1 className="mb-2">Sahifa topilmadi</h1>
      <p className="muted mb-4">Siz qidirgan ma'lumot mavjud emas yoki unga ruxsatingiz yo'q.</p>
      <Link className="btn-primary" href="/">Bosh sahifaga</Link>
    </div>
  );
}
