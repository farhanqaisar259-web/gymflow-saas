function validate(validator) {
  return (req, _res, next) => {
    try {
      req.validated = validator(req);
      next();
    } catch (error) {
      next(error);
    }
  };
}

module.exports = validate;
