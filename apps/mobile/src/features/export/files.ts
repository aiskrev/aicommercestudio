import { Directory, File, Paths } from "expo-file-system";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { Platform } from "react-native";

const folder = () => new Directory(Paths.cache, "export");

/** Temporary PDFs hold project data, so they are removed at start, before a new one and when the screen closes. */
export function clearExports(): void {
  for (const directory of [folder(), new Directory(Paths.cache, "Print")]) {
    try {
      if (directory.exists) directory.delete();
    } catch {
      // The next start tries again; a leftover cache file must not stop the app.
    }
  }
}

/**
 * The system draws the PDF in a hidden browser and on rare occasions never answers; without a limit the button would stay busy for good.
 * Usually 5 to 8 seconds. iPhone gets longer: its first PDF starts a separate system process, which took 63 seconds on a slow simulator.
 */
export const PDF_TIMEOUT_MS = Platform.OS === "ios" ? 90_000 : 30_000;

async function print(html: string): Promise<{ uri: string }> {
  const printing = Print.printToFileAsync({ html, width: 595, height: 842, margins: { top: 51, bottom: 51, left: 45, right: 45 } }); // iPhone ignores the @page margins
  let late = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      late = true;
      reject(new Error("PDF timeout"));
    }, PDF_TIMEOUT_MS);
  });
  // A file that arrives after the limit holds project data and nobody will share it.
  void printing.then((file) => (late ? remove(file.uri) : undefined), () => undefined);
  try {
    return await Promise.race([printing, limit]);
  } finally {
    clearTimeout(timer);
  }
}

function remove(uri: string): void {
  try {
    new File(uri).delete();
  } catch {
    // clearExports removes it at the next start.
  }
}

export async function createPdf(html: string, name: string): Promise<string> {
  clearExports();
  const printed = await print(html);
  const directory = folder();
  directory.create({ intermediates: true, idempotent: true });
  const file = new File(directory, name);
  await new File(printed.uri).move(file);
  return file.uri;
}

export async function sharePdf(uri: string, title: string): Promise<boolean> {
  if (!(await Sharing.isAvailableAsync())) return false;
  await Sharing.shareAsync(uri, { mimeType: "application/pdf", UTI: "com.adobe.pdf", dialogTitle: title });
  return true;
}
