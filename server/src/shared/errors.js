class AppError extends Error {
  constructor({ status = 500, code = "INTERNAL_ERROR", message, fields }) {
    super(message);
    this.name = this.constructor.name;
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

class ValidationError extends AppError {
  constructor(fields, message = "The request contains invalid fields.") {
    super({ status: 422, code: "VALIDATION_ERROR", message, fields });
  }
}

class AuthenticationError extends AppError {
  constructor(message = "Authentication is required.") {
    super({ status: 401, code: "UNAUTHENTICATED", message });
  }
}

class AuthorizationError extends AppError {
  constructor(message = "You do not have permission to perform this action.") {
    super({ status: 403, code: "FORBIDDEN", message });
  }
}

class NotFoundError extends AppError {
  constructor(message = "The requested resource was not found.") {
    super({ status: 404, code: "NOT_FOUND", message });
  }
}

class ConflictError extends AppError {
  constructor(message) {
    super({ status: 409, code: "CONFLICT", message });
  }
}

module.exports = {
  AppError,
  ValidationError,
  AuthenticationError,
  AuthorizationError,
  NotFoundError,
  ConflictError,
};
