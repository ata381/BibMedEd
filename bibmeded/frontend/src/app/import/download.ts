export function downloadBlob(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function download(name: string, type: string, content: string) {
  downloadBlob(name, new Blob([content], { type: type + ";charset=utf-8" }));
}
