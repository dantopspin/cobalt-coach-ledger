// Browser stand-in for the share sheet: the browser's own share where it exists, otherwise copy or download.

export type ShareOutcome = "shared" | "dismissed" | "copied" | "saved";

export async function shareText(message: string, title: string): Promise<ShareOutcome> {
  if (typeof navigator.share === "function") {
    try {
      await navigator.share({ text: message, title });
      return "shared";
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return "dismissed";
    }
  }
  await navigator.clipboard.writeText(message);
  return "copied";
}

export async function shareFile(name: string, content: string, mime: string): Promise<ShareOutcome> {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return "saved";
}
