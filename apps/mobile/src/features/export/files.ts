import { Directory, File, Paths } from "expo-file-system";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";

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

export async function createPdf(html: string, name: string): Promise<string> {
  clearExports();
  const printed = await Print.printToFileAsync({ html, width: 595, height: 842, margins: { top: 51, bottom: 51, left: 45, right: 45 } }); // iPhone ignores the @page margins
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
