import { ApiError } from '../http.js';

export const string = (maxLength, extra = {}) => ({ type: 'string', minLength: 1, maxLength, ...extra });
export const integer = (minimum, maximum) => ({ type: 'integer', minimum, maximum });
export const array = (items, maxItems, minItems = 0) => ({ type: 'array', items, maxItems, minItems });
export const object = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false });
export const enumeration = values => ({ type: 'string', enum: values });
export const paidConfirmation = { type: 'boolean', const: true,
  description: 'Set true only after a person explicitly authorizes a potentially billable DataForSEO call.' };

export function validate(schema, value, path = 'arguments') {
  const fail = () => { throw new ApiError(400, 'INVALID_TOOL_ARGUMENTS', 'Invalid tool parameter: ' + path); };
  if (Object.hasOwn(schema, 'const') && value !== schema.const) fail();
  if (schema.enum && !schema.enum.includes(value)) fail();
  switch (schema.type) {
    case 'string':
      if (typeof value !== 'string' || !value.trim() || value.length < (schema.minLength ?? 1) ||
          value.length > (schema.maxLength ?? 100) || (schema.pattern && !new RegExp(schema.pattern, 'u').test(value))) fail();
      break;
    case 'integer':
      if (!Number.isSafeInteger(value) || value < schema.minimum || value > schema.maximum) fail();
      break;
    case 'boolean':
      if (typeof value !== 'boolean') fail();
      break;
    case 'array':
      if (!Array.isArray(value) || value.length < schema.minItems || value.length > schema.maxItems) fail();
      value.forEach((entry, index) => validate(schema.items, entry, path + '[' + index + ']'));
      break;
    case 'object':
      if (!value || typeof value !== 'object' || Array.isArray(value)) fail();
      if (schema.required.some(key => !Object.hasOwn(value, key))) fail();
      for (const [key, field] of Object.entries(value)) {
        if (!Object.hasOwn(schema.properties, key)) fail();
        validate(schema.properties[key], field, path + '.' + key);
      }
      break;
    default: fail();
  }
}
