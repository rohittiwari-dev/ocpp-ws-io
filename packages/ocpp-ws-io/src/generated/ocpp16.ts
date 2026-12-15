// Auto-generated from ocpp1_6.json — DO NOT EDIT
/* eslint-disable */

export declare namespace OCPP16 {
  // ═══ Shared Types ═══

  export type CertificateSignedStatusEnumType = "Accepted" | "Rejected";

  export type HashAlgorithmEnumType = "SHA256" | "SHA384" | "SHA512";

  export type CertificateHashDataType = {
    hashAlgorithm: HashAlgorithmEnumType;
    issuerNameHash: string;
    issuerKeyHash: string;
    serialNumber: string;
  };

  export type DeleteCertificateStatusEnumType = "Accepted" | "Failed" | "NotFound";

  export type MessageTriggerEnumType = "BootNotification" | "LogStatusNotification" | "FirmwareStatusNotification" | "Heartbeat" | "MeterValues" | "SignChargePointCertificate" | "StatusNotification";

  export type TriggerMessageStatusEnumType = "Accepted" | "Rejected" | "NotImplemented";

  export type CertificateUseEnumType = "CentralSystemRootCertificate" | "ManufacturerRootCertificate";

  export type GetInstalledCertificateStatusEnumType = "Accepted" | "NotFound";

  export type LogEnumType = "DiagnosticsLog" | "SecurityLog";

  export type LogParametersType = {
    remoteLocation: string;
    oldestTimestamp?: string;
    latestTimestamp?: string;
  };

  export type LogStatusEnumType = "Accepted" | "Rejected" | "AcceptedCanceled";

  export type InstallCertificateStatusEnumType = "Accepted" | "Failed" | "Rejected";

  export type UploadLogStatusEnumType = "BadMessage" | "Idle" | "NotSupportedOperation" | "PermissionDenied" | "Uploaded" | "UploadFailure" | "Uploading";

  export type GenericStatusEnumType = "Accepted" | "Rejected";

  export type FirmwareStatusEnumType = "Downloaded" | "DownloadFailed" | "Downloading" | "DownloadScheduled" | "DownloadPaused" | "Idle" | "InstallationFailed" | "Installing" | "Installed" | "InstallRebooting" | "InstallScheduled" | "InstallVerificationFailed" | "InvalidSignature" | "SignatureVerified";

  export type FirmwareType = {
    location: string;
    retrieveDateTime: string;
    installDateTime?: string;
    signingCertificate: string;
    signature: string;
  };

  export type UpdateFirmwareStatusEnumType = "Accepted" | "Rejected" | "AcceptedCanceled" | "InvalidCertificate" | "RevokedCertificate";

  export type AuthorizationStatus = "Accepted" | "Blocked" | "Expired" | "Invalid" | "ConcurrentTx";

  export type IdTagInfo = {
    expiryDate?: string;
    parentIdTag?: string;
    status: AuthorizationStatus;
  };

  export type RegistrationStatus = "Accepted" | "Pending" | "Rejected";

  export type CancelReservationStatus = "Accepted" | "Rejected";

  export type AvailabilityType = "Inoperative" | "Operative";

  export type AvailabilityStatus = "Accepted" | "Rejected" | "Scheduled";

  export type ConfigurationStatus = "Accepted" | "Rejected" | "RebootRequired" | "NotSupported";

  export type ClearCacheStatus = "Accepted" | "Rejected";

  export type ChargingProfilePurposeType = "ChargePointMaxProfile" | "TxDefaultProfile" | "TxProfile";

  export type ClearChargingProfileStatus = "Accepted" | "Unknown";

  export type DataTransferStatus = "Accepted" | "Rejected" | "UnknownMessageId" | "UnknownVendorId";

  export type DiagnosticsStatus = "Idle" | "Uploaded" | "UploadFailed" | "Uploading";

  export type FirmwareStatus = "Downloaded" | "DownloadFailed" | "Downloading" | "Idle" | "InstallationFailed" | "Installing" | "Installed";

  export type ChargingRateUnitType = "A" | "W";

  export type GetCompositeScheduleStatus = "Accepted" | "Rejected";

  export type ChargingSchedulePeriod = {
    startPeriod: number;
    limit: number;
    numberPhases?: number;
  };

  export type ChargingSchedule = {
    duration?: number;
    startSchedule?: string;
    chargingRateUnit: ChargingRateUnitType;
    chargingSchedulePeriod: ChargingSchedulePeriod[];
    minChargingRate?: number;
  };

  export type KeyValue = {
    key: string;
    readonly: boolean;
    value?: string;
  };

  export type ReadingContext = "Interruption.Begin" | "Interruption.End" | "Sample.Clock" | "Sample.Periodic" | "Transaction.Begin" | "Transaction.End" | "Trigger" | "Other";

  export type ValueFormat = "Raw" | "SignedData";

  export type Measurand = "Energy.Active.Export.Register" | "Energy.Active.Import.Register" | "Energy.Reactive.Export.Register" | "Energy.Reactive.Import.Register" | "Energy.Active.Export.Interval" | "Energy.Active.Import.Interval" | "Energy.Reactive.Export.Interval" | "Energy.Reactive.Import.Interval" | "Power.Active.Export" | "Power.Active.Import" | "Power.Offered" | "Power.Reactive.Export" | "Power.Reactive.Import" | "Power.Factor" | "Current.Import" | "Current.Export" | "Current.Offered" | "Voltage" | "Frequency" | "Temperature" | "SoC" | "RPM";

  export type Phase = "L1" | "L2" | "L3" | "N" | "L1-N" | "L2-N" | "L3-N" | "L1-L2" | "L2-L3" | "L3-L1";

  export type Location = "Cable" | "EV" | "Inlet" | "Outlet" | "Body";

  export type UnitOfMeasure = "Wh" | "kWh" | "varh" | "kvarh" | "W" | "kW" | "VA" | "kVA" | "var" | "kvar" | "A" | "V" | "K" | "Celcius" | "Celsius" | "Fahrenheit" | "Percent";

  export type SampledValue = {
    value: string;
    context?: ReadingContext;
    format?: ValueFormat;
    measurand?: Measurand;
    phase?: Phase;
    location?: Location;
    unit?: UnitOfMeasure;
  };

  export type MeterValue = {
    timestamp: string;
    sampledValue: SampledValue[];
  };

  export type ChargingProfileKindType = "Absolute" | "Recurring" | "Relative";

  export type RecurrencyKindType = "Daily" | "Weekly";

  export type ChargingProfile = {
    chargingProfileId: number;
    transactionId?: number;
    stackLevel: number;
    chargingProfilePurpose: ChargingProfilePurposeType;
    chargingProfileKind: ChargingProfileKindType;
    recurrencyKind?: RecurrencyKindType;
    validFrom?: string;
    validTo?: string;
    chargingSchedule: ChargingSchedule;
  };

  export type RemoteStartStopStatus = "Accepted" | "Rejected";

  export type ReservationStatus = "Accepted" | "Faulted" | "Occupied" | "Rejected" | "Unavailable";

  export type ResetType = "Hard" | "Soft";

  export type ResetStatus = "Accepted" | "Rejected";

  export type AuthorizationData = {
    idTag: string;
    idTagInfo?: IdTagInfo;
  };

  export type UpdateType = "Differential" | "Full";

  export type UpdateStatus = "Accepted" | "Failed" | "NotSupported" | "VersionMismatch";

  export type ChargingProfileStatus = "Accepted" | "Rejected" | "NotSupported";

  export type ChargePointErrorCode = "ConnectorLockFailure" | "EVCommunicationError" | "GroundFailure" | "HighTemperature" | "InternalError" | "LocalListConflict" | "NoError" | "OtherError" | "OverCurrentFailure" | "PowerMeterFailure" | "PowerSwitchFailure" | "ReaderFailure" | "ResetFailure" | "UnderVoltage" | "OverVoltage" | "WeakSignal";

  export type ChargePointStatus = "Available" | "Preparing" | "Charging" | "SuspendedEVSE" | "SuspendedEV" | "Finishing" | "Reserved" | "Unavailable" | "Faulted";

  export type Reason = "EmergencyStop" | "EVDisconnected" | "HardReset" | "Local" | "Other" | "PowerLoss" | "Reboot" | "Remote" | "SoftReset" | "UnlockCommand" | "DeAuthorized";

  export type MessageTrigger = "BootNotification" | "DiagnosticsStatusNotification" | "FirmwareStatusNotification" | "Heartbeat" | "MeterValues" | "StatusNotification";

  export type TriggerMessageStatus = "Accepted" | "Rejected" | "NotImplemented";

  export type UnlockStatus = "Unlocked" | "UnlockFailed" | "NotSupported";

  // ═══ Method Types ═══

  export type AuthorizeRequest = {
    idTag: string;
  };

  export type AuthorizeResponse = {
    idTagInfo: IdTagInfo;
  };

  export type BootNotificationRequest = {
    chargePointVendor: string;
    chargePointModel: string;
    chargePointSerialNumber?: string;
    chargeBoxSerialNumber?: string;
    firmwareVersion?: string;
    iccid?: string;
    imsi?: string;
    meterType?: string;
    meterSerialNumber?: string;
  };

  export type BootNotificationResponse = {
    status: RegistrationStatus;
    currentTime: string;
    interval: number;
  };

  export type CancelReservationRequest = {
    reservationId: number;
  };

  export type CancelReservationResponse = {
    status: CancelReservationStatus;
  };

  export type CertificateSignedRequest = {
    certificateChain: string;
  };

  export type CertificateSignedResponse = {
    status: CertificateSignedStatusEnumType;
  };

  export type ChangeAvailabilityRequest = {
    connectorId: number;
    type: AvailabilityType;
  };

  export type ChangeAvailabilityResponse = {
    status: AvailabilityStatus;
  };

  export type ChangeConfigurationRequest = {
    key: string;
    value: string;
  };

  export type ChangeConfigurationResponse = {
    status: ConfigurationStatus;
  };

  export type ClearCacheRequest = Record<string, never>;

  export type ClearCacheResponse = {
    status: ClearCacheStatus;
  };

  export type ClearChargingProfileRequest = {
    id?: number;
    connectorId?: number;
    chargingProfilePurpose?: ChargingProfilePurposeType;
    stackLevel?: number;
  };

  export type ClearChargingProfileResponse = {
    status: ClearChargingProfileStatus;
  };

  export type DataTransferRequest = {
    vendorId: string;
    messageId?: string;
    data?: string;
  };

  export type DataTransferResponse = {
    status: DataTransferStatus;
    data?: string;
  };

  export type DeleteCertificateRequest = {
    certificateHashData: CertificateHashDataType;
  };

  export type DeleteCertificateResponse = {
    status: DeleteCertificateStatusEnumType;
  };

  export type DiagnosticsStatusNotificationRequest = {
    status: DiagnosticsStatus;
  };

  export type DiagnosticsStatusNotificationResponse = Record<string, never>;

  export type ExtendedTriggerMessageRequest = {
    requestedMessage: MessageTriggerEnumType;
    connectorId?: number;
  };

  export type ExtendedTriggerMessageResponse = {
    status: TriggerMessageStatusEnumType;
  };

  export type FirmwareStatusNotificationRequest = {
    status: FirmwareStatus;
  };

  export type FirmwareStatusNotificationResponse = Record<string, never>;

  export type GetCompositeScheduleRequest = {
    connectorId: number;
    duration: number;
    chargingRateUnit?: ChargingRateUnitType;
  };

  export type GetCompositeScheduleResponse = {
    status: GetCompositeScheduleStatus;
    connectorId?: number;
    scheduleStart?: string;
    chargingSchedule?: ChargingSchedule;
  };

  export type GetConfigurationRequest = {
    key?: string[];
  };

  export type GetConfigurationResponse = {
    configurationKey?: KeyValue[];
    unknownKey?: string[];
  };

  export type GetDiagnosticsRequest = {
    location: string;
    retries?: number;
    retryInterval?: number;
    startTime?: string;
    stopTime?: string;
  };

  export type GetDiagnosticsResponse = {
    fileName?: string;
  };

  export type GetInstalledCertificateIdsRequest = {
    certificateType: CertificateUseEnumType;
  };

  export type GetInstalledCertificateIdsResponse = {
    certificateHashData?: CertificateHashDataType[];
    status: GetInstalledCertificateStatusEnumType;
  };

  export type GetLocalListVersionRequest = Record<string, never>;

  export type GetLocalListVersionResponse = {
    listVersion: number;
  };

  export type GetLogRequest = {
    log: LogParametersType;
    logType: LogEnumType;
    requestId: number;
    retries?: number;
    retryInterval?: number;
  };

  export type GetLogResponse = {
    status: LogStatusEnumType;
    filename?: string;
  };

  export type HeartbeatRequest = Record<string, never>;

  export type HeartbeatResponse = {
    currentTime: string;
  };

  export type InstallCertificateRequest = {
    certificateType: CertificateUseEnumType;
    certificate: string;
  };

  export type InstallCertificateResponse = {
    status: InstallCertificateStatusEnumType;
  };

  export type LogStatusNotificationRequest = {
    status: UploadLogStatusEnumType;
    requestId?: number;
  };

  export type LogStatusNotificationResponse = Record<string, never>;

  export type MeterValuesRequest = {
    connectorId: number;
    transactionId?: number;
    meterValue: MeterValue[];
  };

  export type MeterValuesResponse = Record<string, never>;

  export type RemoteStartTransactionRequest = {
    connectorId?: number;
    idTag: string;
    chargingProfile?: ChargingProfile;
  };

  export type RemoteStartTransactionResponse = {
    status: RemoteStartStopStatus;
  };

  export type RemoteStopTransactionRequest = {
    transactionId: number;
  };

  export type RemoteStopTransactionResponse = {
    status: RemoteStartStopStatus;
  };

  export type ReserveNowRequest = {
    connectorId: number;
    expiryDate: string;
    idTag: string;
    parentIdTag?: string;
    reservationId: number;
  };

  export type ReserveNowResponse = {
    status: ReservationStatus;
  };

  export type ResetRequest = {
    type: ResetType;
  };

  export type ResetResponse = {
    status: ResetStatus;
  };

  export type SecurityEventNotificationRequest = {
    type: string;
    timestamp: string;
    techInfo?: string;
  };

  export type SecurityEventNotificationResponse = Record<string, never>;

  export type SendLocalListRequest = {
    listVersion: number;
    localAuthorizationList?: AuthorizationData[];
    updateType: UpdateType;
  };

  export type SendLocalListResponse = {
    status: UpdateStatus;
  };

  export type SetChargingProfileRequest = {
    connectorId: number;
    csChargingProfiles: ChargingProfile;
  };

  export type SetChargingProfileResponse = {
    status: ChargingProfileStatus;
  };

  export type SignCertificateRequest = {
    csr: string;
  };

  export type SignCertificateResponse = {
    status: GenericStatusEnumType;
  };

  export type SignedFirmwareStatusNotificationRequest = {
    status: FirmwareStatusEnumType;
    requestId?: number;
  };

  export type SignedFirmwareStatusNotificationResponse = Record<string, never>;

  export type SignedUpdateFirmwareRequest = {
    retries?: number;
    retryInterval?: number;
    requestId: number;
    firmware: FirmwareType;
  };

  export type SignedUpdateFirmwareResponse = {
    status: UpdateFirmwareStatusEnumType;
  };

  export type StartTransactionRequest = {
    connectorId: number;
    idTag: string;
    meterStart: number;
    reservationId?: number;
    timestamp: string;
  };

  export type StartTransactionResponse = {
    idTagInfo: IdTagInfo;
    transactionId: number;
  };

  export type StatusNotificationRequest = {
    connectorId: number;
    errorCode: ChargePointErrorCode;
    info?: string;
    status: ChargePointStatus;
    timestamp?: string;
    vendorId?: string;
    vendorErrorCode?: string;
  };

  export type StatusNotificationResponse = Record<string, never>;

  export type StopTransactionRequest = {
    idTag?: string;
    meterStop: number;
    timestamp: string;
    transactionId: number;
    reason?: Reason;
    transactionData?: MeterValue[];
  };

  export type StopTransactionResponse = {
    idTagInfo?: IdTagInfo;
  };

  export type TriggerMessageRequest = {
    requestedMessage: MessageTrigger;
    connectorId?: number;
  };

  export type TriggerMessageResponse = {
    status: TriggerMessageStatus;
  };

  export type UnlockConnectorRequest = {
    connectorId: number;
  };

  export type UnlockConnectorResponse = {
    status: UnlockStatus;
  };

  export type UpdateFirmwareRequest = {
    location: string;
    retries?: number;
    retrieveDate: string;
    retryInterval?: number;
  };

  export type UpdateFirmwareResponse = Record<string, never>;

  export type OCPP16Methods = OCPP16MethodsMap;
  export type OCPP16SendMethods = OCPP16SendMethodsMap;
}

type OCPP16MethodsMap = OCPP16Methods;
type OCPP16SendMethodsMap = OCPP16SendMethods;

// ═══ Method Map ═══

export interface OCPP16Methods {
  Authorize: { request: OCPP16.AuthorizeRequest; response: OCPP16.AuthorizeResponse };
  BootNotification: { request: OCPP16.BootNotificationRequest; response: OCPP16.BootNotificationResponse };
  CancelReservation: { request: OCPP16.CancelReservationRequest; response: OCPP16.CancelReservationResponse };
  CertificateSigned: { request: OCPP16.CertificateSignedRequest; response: OCPP16.CertificateSignedResponse };
  ChangeAvailability: { request: OCPP16.ChangeAvailabilityRequest; response: OCPP16.ChangeAvailabilityResponse };
  ChangeConfiguration: { request: OCPP16.ChangeConfigurationRequest; response: OCPP16.ChangeConfigurationResponse };
  ClearCache: { request: OCPP16.ClearCacheRequest; response: OCPP16.ClearCacheResponse };
  ClearChargingProfile: { request: OCPP16.ClearChargingProfileRequest; response: OCPP16.ClearChargingProfileResponse };
  DataTransfer: { request: OCPP16.DataTransferRequest; response: OCPP16.DataTransferResponse };
  DeleteCertificate: { request: OCPP16.DeleteCertificateRequest; response: OCPP16.DeleteCertificateResponse };
  DiagnosticsStatusNotification: { request: OCPP16.DiagnosticsStatusNotificationRequest; response: OCPP16.DiagnosticsStatusNotificationResponse };
  ExtendedTriggerMessage: { request: OCPP16.ExtendedTriggerMessageRequest; response: OCPP16.ExtendedTriggerMessageResponse };
  FirmwareStatusNotification: { request: OCPP16.FirmwareStatusNotificationRequest; response: OCPP16.FirmwareStatusNotificationResponse };
  GetCompositeSchedule: { request: OCPP16.GetCompositeScheduleRequest; response: OCPP16.GetCompositeScheduleResponse };
  GetConfiguration: { request: OCPP16.GetConfigurationRequest; response: OCPP16.GetConfigurationResponse };
  GetDiagnostics: { request: OCPP16.GetDiagnosticsRequest; response: OCPP16.GetDiagnosticsResponse };
  GetInstalledCertificateIds: { request: OCPP16.GetInstalledCertificateIdsRequest; response: OCPP16.GetInstalledCertificateIdsResponse };
  GetLocalListVersion: { request: OCPP16.GetLocalListVersionRequest; response: OCPP16.GetLocalListVersionResponse };
  GetLog: { request: OCPP16.GetLogRequest; response: OCPP16.GetLogResponse };
  Heartbeat: { request: OCPP16.HeartbeatRequest; response: OCPP16.HeartbeatResponse };
  InstallCertificate: { request: OCPP16.InstallCertificateRequest; response: OCPP16.InstallCertificateResponse };
  LogStatusNotification: { request: OCPP16.LogStatusNotificationRequest; response: OCPP16.LogStatusNotificationResponse };
  MeterValues: { request: OCPP16.MeterValuesRequest; response: OCPP16.MeterValuesResponse };
  RemoteStartTransaction: { request: OCPP16.RemoteStartTransactionRequest; response: OCPP16.RemoteStartTransactionResponse };
  RemoteStopTransaction: { request: OCPP16.RemoteStopTransactionRequest; response: OCPP16.RemoteStopTransactionResponse };
  ReserveNow: { request: OCPP16.ReserveNowRequest; response: OCPP16.ReserveNowResponse };
  Reset: { request: OCPP16.ResetRequest; response: OCPP16.ResetResponse };
  SecurityEventNotification: { request: OCPP16.SecurityEventNotificationRequest; response: OCPP16.SecurityEventNotificationResponse };
  SendLocalList: { request: OCPP16.SendLocalListRequest; response: OCPP16.SendLocalListResponse };
  SetChargingProfile: { request: OCPP16.SetChargingProfileRequest; response: OCPP16.SetChargingProfileResponse };
  SignCertificate: { request: OCPP16.SignCertificateRequest; response: OCPP16.SignCertificateResponse };
  SignedFirmwareStatusNotification: { request: OCPP16.SignedFirmwareStatusNotificationRequest; response: OCPP16.SignedFirmwareStatusNotificationResponse };
  SignedUpdateFirmware: { request: OCPP16.SignedUpdateFirmwareRequest; response: OCPP16.SignedUpdateFirmwareResponse };
  StartTransaction: { request: OCPP16.StartTransactionRequest; response: OCPP16.StartTransactionResponse };
  StatusNotification: { request: OCPP16.StatusNotificationRequest; response: OCPP16.StatusNotificationResponse };
  StopTransaction: { request: OCPP16.StopTransactionRequest; response: OCPP16.StopTransactionResponse };
  TriggerMessage: { request: OCPP16.TriggerMessageRequest; response: OCPP16.TriggerMessageResponse };
  UnlockConnector: { request: OCPP16.UnlockConnectorRequest; response: OCPP16.UnlockConnectorResponse };
  UpdateFirmware: { request: OCPP16.UpdateFirmwareRequest; response: OCPP16.UpdateFirmwareResponse };
}

// ═══ SEND Message Map (unconfirmed, no response) ═══

export type OCPP16SendMethods = Record<never, never>;
