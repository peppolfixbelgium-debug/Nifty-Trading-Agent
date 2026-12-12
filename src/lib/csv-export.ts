export type CsvValue = string | number | boolean | null | undefined;
export function toCsv(headers: readonly string[], rows: readonly (readonly CsvValue[])[]): string {
  const escape = (value: CsvValue) => {
    let text = value === null || value === undefined ? "" : String(value);
    // Neutralise spreadsheet formula injection from free-text fields.
    if (/^[=+\-@\t\r]/.test(text)) text = "'" + text;
    return `"${text.replaceAll('"', '""')}"`;
  };
  return [headers.map(escape).join(","), ...rows.map(row => row.map(escape).join(","))].join("\r\n") + "\r\n";
}
export function downloadCsvFile(filename: string, csv: string) {
  const href = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8;" }));
  const anchor = document.createElement("a");
  anchor.href = href; anchor.download = filename; anchor.click();
  URL.revokeObjectURL(href);
}
export const csvFilename = (kind: string, date = new Date()) => `nifty-intelligence-${kind}-${date.toISOString().slice(0, 10)}.csv`;
