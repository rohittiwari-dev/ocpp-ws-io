/** One problem a payload has against its OCPP schema, from `Validator.check()`. */
export interface ValidationIssue {
  /**
   * JSON Pointer to the field, such as `"/csChargingProfiles/chargingSchedule/chargingSchedulePeriod/0/limit"`.
   * For a missing required field or a field the schema does not allow, it
   * names that field. `""` is the whole payload.
   */
  path: string;
  /** The JSON Schema keyword that failed: `"required"`, `"type"`, `"enum"`, `"maxLength"` and so on. */
  keyword: string;
  /** What is wrong, such as `"must be integer"`. */
  message: string;
  /**
   * The OCPP-J error code a CALLERROR for this problem carries, spelled as the
   * validator's version spells it: `"FormationViolation"` in 1.6,
   * `"FormatViolation"` in 2.0.1 and 2.1.
   */
  errorCode: string;
}
