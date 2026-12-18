export const extensions = ['pdf', 'docx', 'jpg', 'jpeg', 'png', 'webp', 'txt', 'md', 'csv', 'json'];
export const MAX_CHAT_FILES = 10;
export const MAX_CHAT_FILE_BYTES = 25 * 1024 * 1024; // 25 MiB per file
export const MAX_CHAT_TOTAL_BYTES = 50 * 1024 * 1024; // 50 MiB total per message

export type Attachment = { id: string; name: string; size: number };

export function validateSelection(files: { name: string; size: number }[]) {
  if (files.length > MAX_CHAT_FILES) {
    throw Error(`Można przesłać maksymalnie ${MAX_CHAT_FILES} plików w jednej wiadomości.`);
  }
  let totalBytes = 0;
  for (const f of files) {
    if (
      !Number.isFinite(f.size) ||
      f.size <= 0 ||
      f.size > MAX_CHAT_FILE_BYTES ||
      !/^[^/\\\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]{1,140}$/.test(f.name) ||
      !f.name.includes('.') ||
      !extensions.includes(f.name.split('.').pop()!.toLowerCase())
    ) {
      throw Error(
        `Pusty, zbyt duży (maks. 25 MiB) lub nieobsługiwany plik. Obsługiwane formaty: ${extensions.join(', ')}`,
      );
    }
    totalBytes += f.size;
    if (totalBytes > MAX_CHAT_TOTAL_BYTES) {
      throw Error('Łączny rozmiar załączników w jednej wiadomości nie może przekraczać 50 MiB.');
    }
  }
}
