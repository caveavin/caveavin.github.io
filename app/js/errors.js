// An expected error, identified by a code. The interface turns the code into a message in the user's language.
export class AppError extends Error {
  /**
   * @param {string} code
   * @param {...(string | number)} details
   */
  constructor(code, ...details) {
    super([code, ...details].join(' '));
    this.code = code;
    this.details = details;
  }
}

/**
 * The code of an expected error, or null for any other error.
 * @param {unknown} error
 */
export const codeOf = (error) => (error instanceof AppError ? error.code : null);
