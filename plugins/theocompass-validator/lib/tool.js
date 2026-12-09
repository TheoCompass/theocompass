/**
 * Local mirror of the harness `defineTool` contract, used only when the
 * running host cannot resolve `@deepseek-ai/dsh-tools` from a linked plugin
 * (the shipped module is loaded through the host's own resolution root, which
 * a plugin installed by symlink does not share).
 *
 * The definition shape, the author-facing parameter DSL (a property map with
 * `required: true`), the output value-schema DSL (per-property `required`),
 * argument validation, and the `ToolArgsError` failure mode are all kept
 * identical to the shipped helper, so swapping the two is transparent to the
 * rest of the plugin.
 *
 * @module theocompass-validator/tool
 */

/** Invalid model-generated tool arguments. */
export class ToolArgsError extends Error {
  /**
   * @param {string[]} violations Path-qualified problems.
   */
  constructor(violations) {
    super(`invalid arguments: ${violations.join('; ')}`);
    this.name = 'ToolArgsError';
    this.code = 'INVALID_ARGS';
    this.violations = violations;
  }
}

/**
 * Compile an author-facing parameter property map into raw JSON Schema.
 * @param {Record<string, {required?: boolean} & Record<string, unknown>>} spec Property map.
 * @returns {{type: 'object', properties: Record<string, object>, required?: string[]}} Schema.
 */
export function parameterSchemaSpecToJsonSchema(spec) {
  /** @type {Record<string, object>} */
  const properties = {};
  /** @type {string[]} */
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

/**
 * Compile an author-facing value schema into raw JSON Schema.
 * @param {object} spec Value schema node (author DSL).
 * @returns {object} Raw JSON Schema subset.
 */
export function valueSchemaSpecToJsonSchema(spec) {
  if (spec.type === 'object') {
    const { properties, required: _ignored, ...rest } = spec;
    /** @type {Record<string, object>} */
    const compiled = {};
    /** @type {string[]} */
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

/**
 * Validate arguments against a raw JSON Schema subset.
 * @param {object} schema Parameter schema.
 * @param {unknown} args Candidate arguments.
 * @returns {string[]} Violations (empty means valid).
 */
export function validateJsonSchemaValue(schema, args) {
  /** @type {string[]} */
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

/**
 * Describe a value for an error message.
 * @param {unknown} value Candidate.
 * @returns {string} Short description.
 */
function describe(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'an array';
  return typeof value;
}

/**
 * Define a typed tool whose execute receives validated arguments.
 *
 * @param {object} options
 * @param {string} options.name Tool name.
 * @param {string} options.description Model-facing description.
 * @param {Record<string, object>} options.parameters Author-facing parameter map.
 * @param {{schema: object, render?: (args: object, value: object) => unknown[]}} options.output
 *   Output value schema plus optional renderer.
 * @param {number} [options.timeoutMs] Optional timeout.
 * @param {boolean} [options.isConcurrencySafe] Optional concurrency flag.
 * @param {(args: any, exec: any) => Promise<object> | object} options.execute Implementation.
 * @returns {object} A registry-ready tool definition.
 */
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
