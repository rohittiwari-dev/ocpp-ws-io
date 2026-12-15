/**
 * The versions this CSMS speaks: one list every module types itself from.
 * @see https://ocpp-ws-io.rohittiwari.me/docs/ocpp-ws-io/type-safety#types-follow-your-protocols
 */
export const CSMS_PROTOCOLS = ["ocpp2.1", "ocpp2.0.1", "ocpp1.6"] as const;
export type CsmsProtocol = (typeof CSMS_PROTOCOLS)[number];
