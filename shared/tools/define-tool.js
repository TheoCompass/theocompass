export class ToolArgsError extends Error {
  constructor(violations) {
    super(`invalid arguments: ${violations.join('; ')}`);
    this.name = 'ToolArgsError';
    this.code = 'INVALID_ARGS';
    this.violations = violations;
  }
}
export function parameterSchemaSpecToJsonSchema(spec) {
  const properties = {};
  const required = [];
  for (const [name, node] of Object.entries(spec)) {
    const { required: isRequired, ...schema } = node;
    properties[name] = schema;
    if (isRequired === true) required.push(name);
  }
  return {
    type: 'object',
    properties,
    ...(required.length > 0 ? { required } : {}),
  };
}
export function valueSchemaSpecToJsonSchema(spec) {
  if (spec.type === 'object') {
    const { properties, required: _ignored, ...rest } = spec;
    const compiled = {};
    const required = [];
    for (const [name, node] of Object.entries(properties ?? {})) {
      const { required: isRequired, ...schema } = node;
      compiled[name] = valueSchemaSpecToJsonSchema(schema);
      if (isRequired === true) required.push(name);
    }
    return {
      ...rest,
      ...(properties === undefined ? {} : { properties: compiled }),
      ...(required.length > 0 ? { required } : {}),
    };
  }
  if (spec.type === 'array') {
    const { items, ...rest } = spec;
    return { ...rest, ...(items === undefined ? {} : { items: valueSchemaSpecToJsonSchema(items) }) };
  }
  return { ...spec };
}
export function validateJsonSchemaValue(schema, args) {
  const violations = [];
  if (args === null || typeof args !== 'object' || Array.isArray(args)) {
    return [`<root>: expected an object, got ${describe(args)}`];
  }
  const record = /** @type {Record<string, unknown>} */ (args);
  const properties = /** @type {Record<string, object>} */ (schema.properties ?? {});
  for (const name of Array.isArray(schema.required) ? schema.required : []) {
    if (!(name in record) || record[name] === undefined) violations.push(`${name}: is required`);
  }
  for (const [name, property] of Object.entries(properties)) {
    if (!(name in record) || record[name] === undefined) continue;
    const value = record[name];
    const expected = /** @type {{type?: string}} */ (property).type;
    if (expected === 'string' && typeof value !== 'string') {
      violations.push(`${name}: expected a string, got ${describe(value)}`);
    } else if (expected === 'number' && (typeof value !== 'number' || !Number.isFinite(value))) {
      violations.push(`${name}: expected a number, got ${describe(value)}`);
    } else if (expected === 'boolean' && typeof value !== 'boolean') {
      violations.push(`${name}: expected a boolean, got ${describe(value)}`);
    }
  }
  return violations;
}
function describe(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'an array';
  return typeof value;
}
export function defineTool(options) {
  const parameters = parameterSchemaSpecToJsonSchema(options.parameters ?? {});
  const outputSchema = valueSchemaSpecToJsonSchema(options.output.schema);
  const validate = (/** @type {unknown} */ args) => validateJsonSchemaValue(parameters, args);
  return {
    name: options.name,
    description: options.description,
    parameters,
    output: {
      schema: outputSchema,
      render: options.output.render ?? (() => []),
    },
    ...(options.timeoutMs === undefined ? {} : { timeoutMs: options.timeoutMs }),
    ...(options.isConcurrencySafe === undefined
      ? {}
      : { isConcurrencySafe: options.isConcurrencySafe }),
    async execute(/** @type {unknown} */ args, /** @type {unknown} */ exec) {
      const violations = validate(args);
      if (violations.length > 0) throw new ToolArgsError(violations);
      return options.execute(args, exec);
    },
  };
}
