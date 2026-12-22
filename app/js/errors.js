// An expected error, identified by a code. The interface turns the code into a message in the user's language.
export class AppError extends Error {
  constructor(code, ...details) {
    super([code, ...details].join(' '));
    this.code = code;
    this.details = details;
  }
}
