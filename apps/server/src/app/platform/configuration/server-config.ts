import { Result, Schema } from 'effect';

const PortSchema = Schema.NumberFromString.pipe(
  Schema.check(Schema.isInt()),
  Schema.check(Schema.isBetween({ minimum: 1, maximum: 65_535 }))
);

const RequiredTextSchema = Schema.Trim.pipe(Schema.check(Schema.isNonEmpty()));

const HttpUrlSchema = RequiredTextSchema.pipe(
  Schema.check(
    Schema.makeFilter(
      (value) => {
        try {
          const url = new URL(value);
          return url.protocol === 'http:' || url.protocol === 'https:';
        } catch {
          return false;
        }
      },
      { message: 'Expected an absolute HTTP(S) URL.' }
    )
  )
);

const ServerConfigSchema = Schema.Struct({
  environment: RequiredTextSchema,
  host: RequiredTextSchema,
  port: PortSchema,
  version: RequiredTextSchema,
  supabaseUrl: HttpUrlSchema,
  supabaseAnonKey: RequiredTextSchema,
  supabaseSecretKey: RequiredTextSchema,
  readinessTimeoutMilliseconds: Schema.NumberFromString.pipe(
    Schema.check(Schema.isInt()),
    Schema.check(Schema.isBetween({ minimum: 100, maximum: 30_000 }))
  ),
  allowedOrigins: Schema.Array(HttpUrlSchema),
  telemetryEndpoint: Schema.NullOr(HttpUrlSchema),
  telemetryShutdownTimeoutMilliseconds: Schema.NumberFromString.pipe(
    Schema.check(Schema.isInt()),
    Schema.check(Schema.isBetween({ minimum: 100, maximum: 30_000 }))
  ),
});

/** Validated process configuration required by the active server runtime. */
export type ServerConfig = typeof ServerConfigSchema.Type;

/**
 * Reports invalid startup configuration before the server accepts traffic.
 *
 * The parse cause remains available for diagnostics, while the message avoids
 * copying environment values that may later contain sensitive data.
 */
export class InvalidServerConfigError extends Error {
  override readonly name = 'InvalidServerConfigError';

  constructor(override readonly cause: unknown) {
    super('The Omoikane server configuration is invalid.', { cause });
  }
}

const configuredValue = (value: string | undefined, fallback: string): string =>
  value?.trim() || fallback;

const configuredSupabaseSecretKey = (
  environment: NodeJS.ProcessEnv
): string | undefined =>
  environment['SUPABASE_SECRET_KEY']?.trim() ||
  environment['SUPABASE_SERVICE_ROLE_KEY']?.trim() ||
  undefined;

/**
 * Decodes the server-owned subset of the process environment.
 *
 * Unknown variables are ignored. Non-secret defaults make local startup
 * deterministic; a trusted Supabase key must be supplied explicitly. Empty
 * values are treated as absent, while malformed non-empty values fail startup.
 */
export const readServerConfig = (
  environment: NodeJS.ProcessEnv
): ServerConfig => {
  const decoded = Schema.decodeUnknownResult(ServerConfigSchema)({
    environment: configuredValue(environment['OMOIKANE_ENV'], 'local'),
    host: configuredValue(environment['OMOIKANE_SERVER_HOST'], '0.0.0.0'),
    port: configuredValue(environment['OMOIKANE_SERVER_PORT'], '3333'),
    version: configuredValue(
      environment['OMOIKANE_SERVER_VERSION'],
      'development'
    ),
    supabaseUrl: configuredValue(
      environment['SUPABASE_URL'],
      'http://127.0.0.1:54321'
    ),
    supabaseAnonKey: configuredValue(
      environment['SUPABASE_ANON_KEY'],
      'sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH'
    ),
    supabaseSecretKey: configuredSupabaseSecretKey(environment),
    readinessTimeoutMilliseconds: configuredValue(
      environment['OMOIKANE_READINESS_TIMEOUT_MS'],
      '2000'
    ),
    allowedOrigins: configuredValue(
      environment['OMOIKANE_ALLOWED_ORIGINS'],
      'http://localhost:4200'
    )
      .split(',')
      .map((origin) => origin.trim()),
    telemetryEndpoint:
      environment['OTEL_EXPORTER_OTLP_ENDPOINT']?.trim() || null,
    telemetryShutdownTimeoutMilliseconds: configuredValue(
      environment['OMOIKANE_TELEMETRY_SHUTDOWN_TIMEOUT_MS'],
      '3000'
    ),
  });

  if (Result.isFailure(decoded)) {
    throw new InvalidServerConfigError(decoded.failure);
  }

  return decoded.success;
};
