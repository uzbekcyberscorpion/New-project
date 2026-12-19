export function ProductFields({ p }: { p?: { sku: string; name: string; unit: string; barcode: string | null; retailPrice: string; wholesalePrice: string; minStock: string } }) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <div className="field sm:col-span-2">
        <label>Nomi</label>
        <input name="name" className="input" required maxLength={200} defaultValue={p?.name} />
      </div>
      <div className="field">
        <label>Artikul (kod)</label>
        <input name="sku" className="input" required maxLength={64} defaultValue={p?.sku} />
      </div>
      <div className="field">
        <label>Shtrix-kod</label>
        <input name="barcode" className="input" maxLength={64} defaultValue={p?.barcode ?? ""} />
      </div>
      <div className="field">
        <label>O'lchov birligi</label>
        <input name="unit" className="input" maxLength={20} defaultValue={p?.unit ?? "dona"} />
      </div>
      <div className="field">
        <label>Chakana narx</label>
        <input name="retailPrice" className="input" inputMode="decimal" defaultValue={p?.retailPrice ?? "0"} />
      </div>
      <div className="field">
        <label>Ulgurji narx</label>
        <input name="wholesalePrice" className="input" inputMode="decimal" defaultValue={p?.wholesalePrice ?? "0"} />
      </div>
      <div className="field">
        <label>Minimal qoldiq (ogohlantirish)</label>
        <input name="minStock" className="input" inputMode="decimal" defaultValue={p?.minStock ?? "0"} />
      </div>
    </div>
  );
}
