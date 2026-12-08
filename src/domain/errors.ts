export type DomainErrorCode =
  | 'unsupported-format'
  | 'empty-file'
  | 'storage-full'
  | 'duplicate'
  | 'file-missing'
  | 'insufficient-space'
  | 'invalid-title'
  | 'unsupported-image'
  | 'unsupported-text'
  | 'drm-protected';

export class DomainError extends Error {
  constructor(
    readonly code: DomainErrorCode,
    message: string,
    /** The file the error refers to, when there is one (for UI messages). */
    readonly fileName?: string,
  ) {
    super(message);
    this.name = 'DomainError';
  }
}
