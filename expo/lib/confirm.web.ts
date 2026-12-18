export interface ConfirmOptions {
  title: string;
  message?: string;
  confirmLabel: string;
  destructive?: boolean;
}

/** The browser's own dialog stands in for the system alert. */
export function confirm({ title, message }: ConfirmOptions): Promise<boolean> {
  return Promise.resolve(window.confirm(message ? `${title}\n\n${message}` : title));
}

export function notify(title: string, message?: string) {
  window.alert(message ? `${title}\n\n${message}` : title);
}
