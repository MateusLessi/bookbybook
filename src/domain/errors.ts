export class DomainError extends Error {
  constructor(
    readonly code: 'unsupported-format' | 'empty-file' | 'storage-full' | 'duplicate' | 'file-missing',
    message: string,
  ) {
    super(message);
    this.name = 'DomainError';
  }
}
