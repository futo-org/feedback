export class LoggingRepository {
  debug(...details: unknown[]) {
    console.debug(...details);
  }

  warn(...details: unknown[]) {
    console.warn(...details);
  }

  error(...details: unknown[]) {
    console.error(...details);
  }
}
