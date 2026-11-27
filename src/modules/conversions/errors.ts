export class ConversionServiceError extends Error {
  code: string;
  statusCode: number;

  constructor(message: string, code: string, statusCode: number = 400) {
    super(message);
    this.name = "ConversionServiceError";
    this.code = code;
    this.statusCode = statusCode;
  }
}
