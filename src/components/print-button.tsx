"use client";

declare global {
  interface Window {
    /** Android ilovasi (WebView) beradigan ko'prik */
    KarvonboshiApp?: { print(title: string): void; changeServer(): void };
  }
}

export function PrintButton() {
  const print = () => {
    // Android WebView'da window.print() ishlamaydi — ilova tizim chop etish oynasini ochadi
    if (window.KarvonboshiApp) window.KarvonboshiApp.print(document.title);
    else window.print();
  };
  return <button type="button" className="btn-secondary print:hidden" onClick={print}>Chop etish</button>;
}
