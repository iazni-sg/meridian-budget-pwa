export function getCell(row: string[], index: number): string {
  return String(row[index] ?? '').trim();
}

export function isBlankRow(row: string[]): boolean {
  return row.every((cell) => String(cell ?? '').trim() === '');
}
