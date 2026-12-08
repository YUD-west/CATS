import { ValidationError } from '../utils/errors.js';

export function validate(schemas) {
  return (req, _res, next) => {
    const validated = {};
    const issues = [];

    for (const part of ['params', 'query', 'body']) {
      if (!schemas[part]) continue;
      const result = schemas[part].safeParse(req[part] ?? {});
      if (!result.success) {
        for (const issue of result.error.issues) {
          issues.push({
            location: part,
            field: issue.path.join('.') || part,
            message: issue.message
          });
        }
      } else {
        validated[part] = result.data;
      }
    }

    if (issues.length > 0) {
      return next(new ValidationError('Invalid request input', issues));
    }

    req.validated = validated;
    return next();
  };
}
