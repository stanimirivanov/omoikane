import { Schema, SchemaTransformation } from 'effect';

/** UTC RFC 3339 timestamps accepted by the analysis HTTP endpoints. */
export const analysisTimestampPattern =
  /^\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])[Tt](?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:[Zz]|\+00:00)$/;

const utcTimestampText = Schema.String.check(
  Schema.isPattern(analysisTimestampPattern),
  Schema.makeFilter(
    (text) => {
      // Date.parse normalizes February 30 and other impossible day/month pairs.
      const milliseconds = Date.parse(text);
      return (
        Number.isFinite(milliseconds) &&
        new Date(milliseconds).toISOString().slice(0, 10) === text.slice(0, 10)
      );
    },
    { message: 'Expected a valid UTC calendar date.' }
  )
);

/** Domain Date with a strict UTC string representation when used in JSON. */
export const AnalysisTimestampSchema = Schema.Date.annotate({
  toCodecJson: () =>
    Schema.link<Date>()(utcTimestampText, SchemaTransformation.dateFromString),
});
