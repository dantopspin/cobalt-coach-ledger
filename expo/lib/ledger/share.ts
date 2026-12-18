// Sharing through the system share sheet. The web build (share.web.ts) saves or copies instead.

import { File, Paths } from "expo-file-system";
import { Platform, Share } from "react-native";

export type ShareOutcome = "shared" | "dismissed" | "copied" | "saved";

export async function shareText(message: string, title: string): Promise<ShareOutcome> {
  const result = await Share.share({ message, title }, { subject: title });
  return result.action === Share.dismissedAction ? "dismissed" : "shared";
}

/** Writes the text to a file in the cache and offers it to the share sheet, so it can go to Files, Mail or AirDrop. */
export async function shareFile(name: string, content: string, _mime: string): Promise<ShareOutcome> {
  const file = new File(Paths.cache, name);
  if (file.exists) file.delete();
  file.create();
  file.write(content);
  // Android's share sheet takes text only through this API, so the file's content goes as the message there.
  const result = await Share.share(Platform.OS === "ios" ? { url: file.uri, title: name } : { message: content, title: name }, { subject: name });
  return result.action === Share.dismissedAction ? "dismissed" : "shared";
}
