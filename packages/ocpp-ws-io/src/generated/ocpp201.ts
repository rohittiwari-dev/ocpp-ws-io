// Auto-generated from ocpp2_0_1.json — DO NOT EDIT
/* eslint-disable */
import type { JsonValue } from "../types/json.js";

export declare namespace OCPP201 {
  // ═══ Shared Types ═══

  export type CustomDataType = {
    vendorId: string;
    [key: string]: JsonValue;
  };

  export type HashAlgorithmEnumType = "SHA256" | "SHA384" | "SHA512";

  export type IdTokenEnumType = "Central" | "eMAID" | "ISO14443" | "ISO15693" | "KeyCode" | "Local" | "MacAddress" | "NoAuthorization";

  export type AdditionalInfoType = {
    customData?: CustomDataType;
    additionalIdToken: string;
    type: string;
  };

  export type IdTokenType = {
    customData?: CustomDataType;
    additionalInfo?: AdditionalInfoType[];
    idToken: string;
    type: IdTokenEnumType;
  };

  export type OCSPRequestDataType = {
    customData?: CustomDataType;
    hashAlgorithm: HashAlgorithmEnumType;
    issuerNameHash: string;
    issuerKeyHash: string;
    serialNumber: string;
    responderURL: string;
  };

  export type AuthorizationStatusEnumType = "Accepted" | "Blocked" | "ConcurrentTx" | "Expired" | "Invalid" | "NoCredit" | "NotAllowedTypeEVSE" | "NotAtThisLocation" | "NotAtThisTime" | "Unknown";

  export type AuthorizeCertificateStatusEnumType = "Accepted" | "SignatureError" | "CertificateExpired" | "CertificateRevoked" | "NoCertificateAvailable" | "CertChainError" | "ContractCancelled";

  export type MessageFormatEnumType = "ASCII" | "HTML" | "URI" | "UTF8";

  export type IdTokenInfoType = {
    customData?: CustomDataType;
    status: AuthorizationStatusEnumType;
    cacheExpiryDateTime?: string;
    chargingPriority?: number;
    language1?: string;
    evseId?: number[];
    groupIdToken?: IdTokenType;
    language2?: string;
    personalMessage?: MessageContentType;
  };

  export type MessageContentType = {
    customData?: CustomDataType;
    format: MessageFormatEnumType;
    language?: string;
    content: string;
  };

  export type BootReasonEnumType = "ApplicationReset" | "FirmwareUpdate" | "LocalReset" | "PowerUp" | "RemoteReset" | "ScheduledReset" | "Triggered" | "Unknown" | "Watchdog";

  export type ChargingStationType = {
    customData?: CustomDataType;
    serialNumber?: string;
    model: string;
    modem?: ModemType;
    vendorName: string;
    firmwareVersion?: string;
  };

  export type ModemType = {
    customData?: CustomDataType;
    iccid?: string;
    imsi?: string;
  };

  export type RegistrationStatusEnumType = "Accepted" | "Pending" | "Rejected";

  export type StatusInfoType = {
    customData?: CustomDataType;
    reasonCode: string;
    additionalInfo?: string;
  };

  export type CancelReservationStatusEnumType = "Accepted" | "Rejected";

  export type CertificateSigningUseEnumType = "ChargingStationCertificate" | "V2GCertificate";

  export type CertificateSignedStatusEnumType = "Accepted" | "Rejected";

  export type OperationalStatusEnumType = "Inoperative" | "Operative";

  export type EVSEType = {
    customData?: CustomDataType;
    id: number;
    connectorId?: number;
  };

  export type ChangeAvailabilityStatusEnumType = "Accepted" | "Rejected" | "Scheduled";

  export type ClearCacheStatusEnumType = "Accepted" | "Rejected";

  export type ChargingProfilePurposeEnumType = "ChargingStationExternalConstraints" | "ChargingStationMaxProfile" | "TxDefaultProfile" | "TxProfile";

  export type ClearChargingProfileType = {
    customData?: CustomDataType;
    evseId?: number;
    chargingProfilePurpose?: ChargingProfilePurposeEnumType;
    stackLevel?: number;
  };

  export type ClearChargingProfileStatusEnumType = "Accepted" | "Unknown";

  export type ClearMessageStatusEnumType = "Accepted" | "Unknown";

  export type ChargingLimitSourceEnumType = "EMS" | "Other" | "SO" | "CSO";

  export type ClearMonitoringStatusEnumType = "Accepted" | "Rejected" | "NotFound";

  export type ClearMonitoringResultType = {
    customData?: CustomDataType;
    status: ClearMonitoringStatusEnumType;
    id: number;
    statusInfo?: StatusInfoType;
  };

  export type CertificateHashDataType = {
    customData?: CustomDataType;
    hashAlgorithm: HashAlgorithmEnumType;
    issuerNameHash: string;
    issuerKeyHash: string;
    serialNumber: string;
  };

  export type CustomerInformationStatusEnumType = "Accepted" | "Rejected" | "Invalid";

  export type DataTransferStatusEnumType = "Accepted" | "Rejected" | "UnknownMessageId" | "UnknownVendorId";

  export type DeleteCertificateStatusEnumType = "Accepted" | "Failed" | "NotFound";

  export type FirmwareStatusEnumType = "Downloaded" | "DownloadFailed" | "Downloading" | "DownloadScheduled" | "DownloadPaused" | "Idle" | "InstallationFailed" | "Installing" | "Installed" | "InstallRebooting" | "InstallScheduled" | "InstallVerificationFailed" | "InvalidSignature" | "SignatureVerified";

  export type CertificateActionEnumType = "Install" | "Update";

  export type Iso15118EVCertificateStatusEnumType = "Accepted" | "Failed";

  export type ReportBaseEnumType = "ConfigurationInventory" | "FullInventory" | "SummaryInventory";

  export type GenericDeviceModelStatusEnumType = "Accepted" | "Rejected" | "NotSupported" | "EmptyResultSet";

  export type GetCertificateStatusEnumType = "Accepted" | "Failed";

  export type ChargingProfileCriterionType = {
    customData?: CustomDataType;
    chargingProfilePurpose?: ChargingProfilePurposeEnumType;
    stackLevel?: number;
    chargingProfileId?: number[];
    chargingLimitSource?: ChargingLimitSourceEnumType[];
  };

  export type GetChargingProfileStatusEnumType = "Accepted" | "NoProfiles";

  export type ChargingRateUnitEnumType = "W" | "A";

  export type GenericStatusEnumType = "Accepted" | "Rejected";

  export type ChargingSchedulePeriodType = {
    customData?: CustomDataType;
    startPeriod: number;
    limit: number;
    numberPhases?: number;
    phaseToUse?: number;
  };

  export type CompositeScheduleType = {
    customData?: CustomDataType;
    chargingSchedulePeriod: ChargingSchedulePeriodType[];
    evseId: number;
    duration: number;
    scheduleStart: string;
    chargingRateUnit: ChargingRateUnitEnumType;
  };

  export type MessagePriorityEnumType = "AlwaysFront" | "InFront" | "NormalCycle";

  export type MessageStateEnumType = "Charging" | "Faulted" | "Idle" | "Unavailable";

  export type GetDisplayMessagesStatusEnumType = "Accepted" | "Unknown";

  export type GetCertificateIdUseEnumType = "V2GRootCertificate" | "MORootCertificate" | "CSMSRootCertificate" | "V2GCertificateChain" | "ManufacturerRootCertificate";

  export type GetInstalledCertificateStatusEnumType = "Accepted" | "NotFound";

  export type CertificateHashDataChainType = {
    customData?: CustomDataType;
    certificateHashData: CertificateHashDataType;
    certificateType: GetCertificateIdUseEnumType;
    childCertificateHashData?: CertificateHashDataType[];
  };

  export type LogEnumType = "DiagnosticsLog" | "SecurityLog";

  export type LogParametersType = {
    customData?: CustomDataType;
    remoteLocation: string;
    oldestTimestamp?: string;
    latestTimestamp?: string;
  };

  export type LogStatusEnumType = "Accepted" | "Rejected" | "AcceptedCanceled";

  export type MonitoringCriterionEnumType = "ThresholdMonitoring" | "DeltaMonitoring" | "PeriodicMonitoring";

  export type ComponentType = {
    customData?: CustomDataType;
    evse?: EVSEType;
    name: string;
    instance?: string;
  };

  export type ComponentVariableType = {
    customData?: CustomDataType;
    component: ComponentType;
    variable?: VariableType;
  };

  export type VariableType = {
    customData?: CustomDataType;
    name: string;
    instance?: string;
  };

  export type ComponentCriterionEnumType = "Active" | "Available" | "Enabled" | "Problem";

  export type AttributeEnumType = "Actual" | "Target" | "MinSet" | "MaxSet";

  export type GetVariableDataType = {
    customData?: CustomDataType;
    attributeType?: AttributeEnumType;
    component: ComponentType;
    variable: VariableType;
  };

  export type GetVariableStatusEnumType = "Accepted" | "Rejected" | "UnknownComponent" | "UnknownVariable" | "NotSupportedAttributeType";

  export type GetVariableResultType = {
    customData?: CustomDataType;
    attributeStatusInfo?: StatusInfoType;
    attributeStatus: GetVariableStatusEnumType;
    attributeType?: AttributeEnumType;
    attributeValue?: string;
    component: ComponentType;
    variable: VariableType;
  };

  export type InstallCertificateUseEnumType = "V2GRootCertificate" | "MORootCertificate" | "CSMSRootCertificate" | "ManufacturerRootCertificate";

  export type InstallCertificateStatusEnumType = "Accepted" | "Rejected" | "Failed";

  export type UploadLogStatusEnumType = "BadMessage" | "Idle" | "NotSupportedOperation" | "PermissionDenied" | "Uploaded" | "UploadFailure" | "Uploading" | "AcceptedCanceled";

  export type LocationEnumType = "Body" | "Cable" | "EV" | "Inlet" | "Outlet";

  export type MeasurandEnumType = "Current.Export" | "Current.Import" | "Current.Offered" | "Energy.Active.Export.Register" | "Energy.Active.Import.Register" | "Energy.Reactive.Export.Register" | "Energy.Reactive.Import.Register" | "Energy.Active.Export.Interval" | "Energy.Active.Import.Interval" | "Energy.Active.Net" | "Energy.Reactive.Export.Interval" | "Energy.Reactive.Import.Interval" | "Energy.Reactive.Net" | "Energy.Apparent.Net" | "Energy.Apparent.Import" | "Energy.Apparent.Export" | "Frequency" | "Power.Active.Export" | "Power.Active.Import" | "Power.Factor" | "Power.Offered" | "Power.Reactive.Export" | "Power.Reactive.Import" | "SoC" | "Voltage";

  export type PhaseEnumType = "L1" | "L2" | "L3" | "N" | "L1-N" | "L2-N" | "L3-N" | "L1-L2" | "L2-L3" | "L3-L1";

  export type ReadingContextEnumType = "Interruption.Begin" | "Interruption.End" | "Other" | "Sample.Clock" | "Sample.Periodic" | "Transaction.Begin" | "Transaction.End" | "Trigger";

  export type MeterValueType = {
    customData?: CustomDataType;
    sampledValue: SampledValueType[];
    timestamp: string;
  };

  export type SampledValueType = {
    customData?: CustomDataType;
    value: number;
    context?: ReadingContextEnumType;
    measurand?: MeasurandEnumType;
    phase?: PhaseEnumType;
    location?: LocationEnumType;
    signedMeterValue?: SignedMeterValueType;
    unitOfMeasure?: UnitOfMeasureType;
  };

  export type SignedMeterValueType = {
    customData?: CustomDataType;
    signedMeterData: string;
    signingMethod: string;
    encodingMethod: string;
    publicKey: string;
  };

  export type UnitOfMeasureType = {
    customData?: CustomDataType;
    unit?: string;
    multiplier?: number;
  };

  export type CostKindEnumType = "CarbonDioxideEmission" | "RelativePricePercentage" | "RenewableGenerationPercentage";

  export type ChargingLimitType = {
    customData?: CustomDataType;
    chargingLimitSource: ChargingLimitSourceEnumType;
    isGridCritical?: boolean;
  };

  export type ChargingScheduleType = {
    customData?: CustomDataType;
    id: number;
    startSchedule?: string;
    duration?: number;
    chargingRateUnit: ChargingRateUnitEnumType;
    chargingSchedulePeriod: ChargingSchedulePeriodType[];
    minChargingRate?: number;
    salesTariff?: SalesTariffType;
  };

  export type ConsumptionCostType = {
    customData?: CustomDataType;
    startValue: number;
    cost: CostType[];
  };

  export type CostType = {
    customData?: CustomDataType;
    costKind: CostKindEnumType;
    amount: number;
    amountMultiplier?: number;
  };

  export type RelativeTimeIntervalType = {
    customData?: CustomDataType;
    start: number;
    duration?: number;
  };

  export type SalesTariffEntryType = {
    customData?: CustomDataType;
    relativeTimeInterval: RelativeTimeIntervalType;
    ePriceLevel?: number;
    consumptionCost?: ConsumptionCostType[];
  };

  export type SalesTariffType = {
    customData?: CustomDataType;
    id: number;
    salesTariffDescription?: string;
    numEPriceLevels?: number;
    salesTariffEntry: SalesTariffEntryType[];
  };

  export type MessageInfoType = {
    customData?: CustomDataType;
    display?: ComponentType;
    id: number;
    priority: MessagePriorityEnumType;
    state?: MessageStateEnumType;
    startDateTime?: string;
    endDateTime?: string;
    transactionId?: string;
    message: MessageContentType;
  };

  export type EnergyTransferModeEnumType = "DC" | "AC_single_phase" | "AC_two_phase" | "AC_three_phase";

  export type ACChargingParametersType = {
    customData?: CustomDataType;
    energyAmount: number;
    evMinCurrent: number;
    evMaxCurrent: number;
    evMaxVoltage: number;
  };

  export type ChargingNeedsType = {
    customData?: CustomDataType;
    acChargingParameters?: ACChargingParametersType;
    dcChargingParameters?: DCChargingParametersType;
    requestedEnergyTransfer: EnergyTransferModeEnumType;
    departureTime?: string;
  };

  export type DCChargingParametersType = {
    customData?: CustomDataType;
    evMaxCurrent: number;
    evMaxVoltage: number;
    energyAmount?: number;
    evMaxPower?: number;
    stateOfCharge?: number;
    evEnergyCapacity?: number;
    fullSoC?: number;
    bulkSoC?: number;
  };

  export type NotifyEVChargingNeedsStatusEnumType = "Accepted" | "Rejected" | "Processing";

  export type EventNotificationEnumType = "HardWiredNotification" | "HardWiredMonitor" | "PreconfiguredMonitor" | "CustomMonitor";

  export type EventTriggerEnumType = "Alerting" | "Delta" | "Periodic";

  export type EventDataType = {
    customData?: CustomDataType;
    eventId: number;
    timestamp: string;
    trigger: EventTriggerEnumType;
    cause?: number;
    actualValue: string;
    techCode?: string;
    techInfo?: string;
    cleared?: boolean;
    transactionId?: string;
    component: ComponentType;
    variableMonitoringId?: number;
    eventNotificationType: EventNotificationEnumType;
    variable: VariableType;
  };

  export type MonitorEnumType = "UpperThreshold" | "LowerThreshold" | "Delta" | "Periodic" | "PeriodicClockAligned";

  export type MonitoringDataType = {
    customData?: CustomDataType;
    component: ComponentType;
    variable: VariableType;
    variableMonitoring: VariableMonitoringType[];
  };

  export type VariableMonitoringType = {
    customData?: CustomDataType;
    id: number;
    transaction: boolean;
    value: number;
    type: MonitorEnumType;
    severity: number;
  };

  export type DataEnumType = "string" | "decimal" | "integer" | "dateTime" | "boolean" | "OptionList" | "SequenceList" | "MemberList";

  export type MutabilityEnumType = "ReadOnly" | "WriteOnly" | "ReadWrite";

  export type ReportDataType = {
    customData?: CustomDataType;
    component: ComponentType;
    variable: VariableType;
    variableAttribute: VariableAttributeType[];
    variableCharacteristics?: VariableCharacteristicsType;
  };

  export type VariableAttributeType = {
    customData?: CustomDataType;
    type?: AttributeEnumType;
    value?: string;
    mutability?: MutabilityEnumType;
    persistent?: boolean;
    constant?: boolean;
  };

  export type VariableCharacteristicsType = {
    customData?: CustomDataType;
    unit?: string;
    dataType: DataEnumType;
    minLimit?: number;
    maxLimit?: number;
    valuesList?: string;
    supportsMonitoring: boolean;
  };

  export type PublishFirmwareStatusEnumType = "Idle" | "DownloadScheduled" | "Downloading" | "Downloaded" | "Published" | "DownloadFailed" | "DownloadPaused" | "InvalidChecksum" | "ChecksumVerified" | "PublishFailed";

  export type ChargingProfileKindEnumType = "Absolute" | "Recurring" | "Relative";

  export type RecurrencyKindEnumType = "Daily" | "Weekly";

  export type ChargingProfileType = {
    customData?: CustomDataType;
    id: number;
    stackLevel: number;
    chargingProfilePurpose: ChargingProfilePurposeEnumType;
    chargingProfileKind: ChargingProfileKindEnumType;
    recurrencyKind?: RecurrencyKindEnumType;
    validFrom?: string;
    validTo?: string;
    chargingSchedule: ChargingScheduleType[];
    transactionId?: string;
  };

  export type RequestStartStopStatusEnumType = "Accepted" | "Rejected";

  export type ReservationUpdateStatusEnumType = "Expired" | "Removed";

  export type ConnectorEnumType = "cCCS1" | "cCCS2" | "cG105" | "cTesla" | "cType1" | "cType2" | "s309-1P-16A" | "s309-1P-32A" | "s309-3P-16A" | "s309-3P-32A" | "sBS1361" | "sCEE-7-7" | "sType2" | "sType3" | "Other1PhMax16A" | "Other1PhOver16A" | "Other3Ph" | "Pan" | "wInductive" | "wResonant" | "Undetermined" | "Unknown";

  export type ReserveNowStatusEnumType = "Accepted" | "Faulted" | "Occupied" | "Rejected" | "Unavailable";

  export type ResetEnumType = "Immediate" | "OnIdle";

  export type ResetStatusEnumType = "Accepted" | "Rejected" | "Scheduled";

  export type UpdateEnumType = "Differential" | "Full";

  export type AuthorizationData = {
    customData?: CustomDataType;
    idToken: IdTokenType;
    idTokenInfo?: IdTokenInfoType;
  };

  export type SendLocalListStatusEnumType = "Accepted" | "Failed" | "VersionMismatch";

  export type ChargingProfileStatusEnumType = "Accepted" | "Rejected";

  export type DisplayMessageStatusEnumType = "Accepted" | "NotSupportedMessageFormat" | "Rejected" | "NotSupportedPriority" | "NotSupportedState" | "UnknownTransaction";

  export type MonitoringBaseEnumType = "All" | "FactoryDefault" | "HardWiredOnly";

  export type APNAuthenticationEnumType = "CHAP" | "NONE" | "PAP" | "AUTO";

  export type OCPPInterfaceEnumType = "Wired0" | "Wired1" | "Wired2" | "Wired3" | "Wireless0" | "Wireless1" | "Wireless2" | "Wireless3";

  export type OCPPTransportEnumType = "JSON" | "SOAP";

  export type OCPPVersionEnumType = "OCPP12" | "OCPP15" | "OCPP16" | "OCPP20";

  export type VPNEnumType = "IKEv2" | "IPSec" | "L2TP" | "PPTP";

  export type APNType = {
    customData?: CustomDataType;
    apn: string;
    apnUserName?: string;
    apnPassword?: string;
    simPin?: number;
    preferredNetwork?: string;
    useOnlyPreferredNetwork?: boolean;
    apnAuthentication: APNAuthenticationEnumType;
  };

  export type NetworkConnectionProfileType = {
    customData?: CustomDataType;
    apn?: APNType;
    ocppVersion: OCPPVersionEnumType;
    ocppTransport: OCPPTransportEnumType;
    ocppCsmsUrl: string;
    messageTimeout: number;
    securityProfile: number;
    ocppInterface: OCPPInterfaceEnumType;
    vpn?: VPNType;
  };

  export type VPNType = {
    customData?: CustomDataType;
    server: string;
    user: string;
    group?: string;
    password: string;
    key: string;
    type: VPNEnumType;
  };

  export type SetNetworkProfileStatusEnumType = "Accepted" | "Rejected" | "Failed";

  export type SetMonitoringDataType = {
    customData?: CustomDataType;
    id?: number;
    transaction?: boolean;
    value: number;
    type: MonitorEnumType;
    severity: number;
    component: ComponentType;
    variable: VariableType;
  };

  export type SetMonitoringStatusEnumType = "Accepted" | "UnknownComponent" | "UnknownVariable" | "UnsupportedMonitorType" | "Rejected" | "Duplicate";

  export type SetMonitoringResultType = {
    customData?: CustomDataType;
    id?: number;
    statusInfo?: StatusInfoType;
    status: SetMonitoringStatusEnumType;
    type: MonitorEnumType;
    component: ComponentType;
    variable: VariableType;
    severity: number;
  };

  export type SetVariableDataType = {
    customData?: CustomDataType;
    attributeType?: AttributeEnumType;
    attributeValue: string;
    component: ComponentType;
    variable: VariableType;
  };

  export type SetVariableStatusEnumType = "Accepted" | "Rejected" | "UnknownComponent" | "UnknownVariable" | "NotSupportedAttributeType" | "RebootRequired";

  export type SetVariableResultType = {
    customData?: CustomDataType;
    attributeType?: AttributeEnumType;
    attributeStatus: SetVariableStatusEnumType;
    attributeStatusInfo?: StatusInfoType;
    component: ComponentType;
    variable: VariableType;
  };

  export type ConnectorStatusEnumType = "Available" | "Occupied" | "Reserved" | "Unavailable" | "Faulted";

  export type ChargingStateEnumType = "Charging" | "EVConnected" | "SuspendedEV" | "SuspendedEVSE" | "Idle";

  export type ReasonEnumType = "DeAuthorized" | "EmergencyStop" | "EnergyLimitReached" | "EVDisconnected" | "GroundFault" | "ImmediateReset" | "Local" | "LocalOutOfCredit" | "MasterPass" | "Other" | "OvercurrentFault" | "PowerLoss" | "PowerQuality" | "Reboot" | "Remote" | "SOCLimitReached" | "StoppedByEV" | "TimeLimitReached" | "Timeout";

  export type TransactionEventEnumType = "Ended" | "Started" | "Updated";

  export type TriggerReasonEnumType = "Authorized" | "CablePluggedIn" | "ChargingRateChanged" | "ChargingStateChanged" | "Deauthorized" | "EnergyLimitReached" | "EVCommunicationLost" | "EVConnectTimeout" | "MeterValueClock" | "MeterValuePeriodic" | "TimeLimitReached" | "Trigger" | "UnlockCommand" | "StopAuthorized" | "EVDeparted" | "EVDetected" | "RemoteStop" | "RemoteStart" | "AbnormalCondition" | "SignedDataReceived" | "ResetCommand";

  export type TransactionType = {
    customData?: CustomDataType;
    transactionId: string;
    chargingState?: ChargingStateEnumType;
    timeSpentCharging?: number;
    stoppedReason?: ReasonEnumType;
    remoteStartId?: number;
  };

  export type MessageTriggerEnumType = "BootNotification" | "LogStatusNotification" | "FirmwareStatusNotification" | "Heartbeat" | "MeterValues" | "SignChargingStationCertificate" | "SignV2GCertificate" | "StatusNotification" | "TransactionEvent" | "SignCombinedCertificate" | "PublishFirmwareStatusNotification";

  export type TriggerMessageStatusEnumType = "Accepted" | "Rejected" | "NotImplemented";

  export type UnlockStatusEnumType = "Unlocked" | "UnlockFailed" | "OngoingAuthorizedTransaction" | "UnknownConnector";

  export type UnpublishFirmwareStatusEnumType = "DownloadOngoing" | "NoFirmware" | "Unpublished";

  export type FirmwareType = {
    customData?: CustomDataType;
    location: string;
    retrieveDateTime: string;
    installDateTime?: string;
    signingCertificate?: string;
    signature?: string;
  };

  export type UpdateFirmwareStatusEnumType = "Accepted" | "Rejected" | "AcceptedCanceled" | "InvalidCertificate" | "RevokedCertificate";

  // ═══ Method Types ═══

  export type AuthorizeRequest = {
    customData?: CustomDataType;
    idToken: IdTokenType;
    certificate?: string;
    iso15118CertificateHashData?: OCSPRequestDataType[];
  };

  export type AuthorizeResponse = {
    customData?: CustomDataType;
    idTokenInfo: IdTokenInfoType;
    certificateStatus?: AuthorizeCertificateStatusEnumType;
  };

  export type BootNotificationRequest = {
    customData?: CustomDataType;
    chargingStation: ChargingStationType;
    reason: BootReasonEnumType;
  };

  export type BootNotificationResponse = {
    customData?: CustomDataType;
    currentTime: string;
    interval: number;
    status: RegistrationStatusEnumType;
    statusInfo?: StatusInfoType;
  };

  export type CancelReservationRequest = {
    customData?: CustomDataType;
    reservationId: number;
  };

  export type CancelReservationResponse = {
    customData?: CustomDataType;
    status: CancelReservationStatusEnumType;
    statusInfo?: StatusInfoType;
  };

  export type CertificateSignedRequest = {
    customData?: CustomDataType;
    certificateChain: string;
    certificateType?: CertificateSigningUseEnumType;
  };

  export type CertificateSignedResponse = {
    customData?: CustomDataType;
    status: CertificateSignedStatusEnumType;
    statusInfo?: StatusInfoType;
  };

  export type ChangeAvailabilityRequest = {
    customData?: CustomDataType;
    evse?: EVSEType;
    operationalStatus: OperationalStatusEnumType;
  };

  export type ChangeAvailabilityResponse = {
    customData?: CustomDataType;
    status: ChangeAvailabilityStatusEnumType;
    statusInfo?: StatusInfoType;
  };

  export type ClearCacheRequest = {
    customData?: CustomDataType;
  };

  export type ClearCacheResponse = {
    customData?: CustomDataType;
    status: ClearCacheStatusEnumType;
    statusInfo?: StatusInfoType;
  };

  export type ClearChargingProfileRequest = {
    customData?: CustomDataType;
    chargingProfileId?: number;
    chargingProfileCriteria?: ClearChargingProfileType;
  };

  export type ClearChargingProfileResponse = {
    customData?: CustomDataType;
    status: ClearChargingProfileStatusEnumType;
    statusInfo?: StatusInfoType;
  };

  export type ClearDisplayMessageRequest = {
    customData?: CustomDataType;
    id: number;
  };

  export type ClearDisplayMessageResponse = {
    customData?: CustomDataType;
    status: ClearMessageStatusEnumType;
    statusInfo?: StatusInfoType;
  };

  export type ClearedChargingLimitRequest = {
    customData?: CustomDataType;
    chargingLimitSource: ChargingLimitSourceEnumType;
    evseId?: number;
  };

  export type ClearedChargingLimitResponse = {
    customData?: CustomDataType;
  };

  export type ClearVariableMonitoringRequest = {
    customData?: CustomDataType;
    id: number[];
  };

  export type ClearVariableMonitoringResponse = {
    customData?: CustomDataType;
    clearMonitoringResult: ClearMonitoringResultType[];
  };

  export type CostUpdatedRequest = {
    customData?: CustomDataType;
    totalCost: number;
    transactionId: string;
  };

  export type CostUpdatedResponse = {
    customData?: CustomDataType;
  };

  export type CustomerInformationRequest = {
    customData?: CustomDataType;
    customerCertificate?: CertificateHashDataType;
    idToken?: IdTokenType;
    requestId: number;
    report: boolean;
    clear: boolean;
    customerIdentifier?: string;
  };

  export type CustomerInformationResponse = {
    customData?: CustomDataType;
    status: CustomerInformationStatusEnumType;
    statusInfo?: StatusInfoType;
  };

  export type DataTransferRequest = {
    customData?: CustomDataType;
    messageId?: string;
    data?: JsonValue;
    vendorId: string;
  };

  export type DataTransferResponse = {
    customData?: CustomDataType;
    status: DataTransferStatusEnumType;
    statusInfo?: StatusInfoType;
    data?: JsonValue;
  };

  export type DeleteCertificateRequest = {
    customData?: CustomDataType;
    certificateHashData: CertificateHashDataType;
  };

  export type DeleteCertificateResponse = {
    customData?: CustomDataType;
    status: DeleteCertificateStatusEnumType;
    statusInfo?: StatusInfoType;
  };

  export type FirmwareStatusNotificationRequest = {
    customData?: CustomDataType;
    status: FirmwareStatusEnumType;
    requestId?: number;
  };

  export type FirmwareStatusNotificationResponse = {
    customData?: CustomDataType;
  };

  export type Get15118EVCertificateRequest = {
    customData?: CustomDataType;
    iso15118SchemaVersion: string;
    action: CertificateActionEnumType;
    exiRequest: string;
  };

  export type Get15118EVCertificateResponse = {
    customData?: CustomDataType;
    status: Iso15118EVCertificateStatusEnumType;
    statusInfo?: StatusInfoType;
    exiResponse: string;
  };

  export type GetBaseReportRequest = {
    customData?: CustomDataType;
    requestId: number;
    reportBase: ReportBaseEnumType;
  };

  export type GetBaseReportResponse = {
    customData?: CustomDataType;
    status: GenericDeviceModelStatusEnumType;
    statusInfo?: StatusInfoType;
  };

  export type GetCertificateStatusRequest = {
    customData?: CustomDataType;
    ocspRequestData: OCSPRequestDataType;
  };

  export type GetCertificateStatusResponse = {
    customData?: CustomDataType;
    status: GetCertificateStatusEnumType;
    statusInfo?: StatusInfoType;
    ocspResult?: string;
  };

  export type GetChargingProfilesRequest = {
    customData?: CustomDataType;
    requestId: number;
    evseId?: number;
    chargingProfile: ChargingProfileCriterionType;
  };

  export type GetChargingProfilesResponse = {
    customData?: CustomDataType;
    status: GetChargingProfileStatusEnumType;
    statusInfo?: StatusInfoType;
  };

  export type GetCompositeScheduleRequest = {
    customData?: CustomDataType;
    duration: number;
    chargingRateUnit?: ChargingRateUnitEnumType;
    evseId: number;
  };

  export type GetCompositeScheduleResponse = {
    customData?: CustomDataType;
    status: GenericStatusEnumType;
    statusInfo?: StatusInfoType;
    schedule?: CompositeScheduleType;
  };

  export type GetDisplayMessagesRequest = {
    customData?: CustomDataType;
    id?: number[];
    requestId: number;
    priority?: MessagePriorityEnumType;
    state?: MessageStateEnumType;
  };

  export type GetDisplayMessagesResponse = {
    customData?: CustomDataType;
    status: GetDisplayMessagesStatusEnumType;
    statusInfo?: StatusInfoType;
  };

  export type GetInstalledCertificateIdsRequest = {
    customData?: CustomDataType;
    certificateType?: GetCertificateIdUseEnumType[];
  };

  export type GetInstalledCertificateIdsResponse = {
    customData?: CustomDataType;
    status: GetInstalledCertificateStatusEnumType;
    statusInfo?: StatusInfoType;
    certificateHashDataChain?: CertificateHashDataChainType[];
  };

  export type GetLocalListVersionRequest = {
    customData?: CustomDataType;
  };

  export type GetLocalListVersionResponse = {
    customData?: CustomDataType;
    versionNumber: number;
  };

  export type GetLogRequest = {
    customData?: CustomDataType;
    log: LogParametersType;
    logType: LogEnumType;
    requestId: number;
    retries?: number;
    retryInterval?: number;
  };

  export type GetLogResponse = {
    customData?: CustomDataType;
    status: LogStatusEnumType;
    statusInfo?: StatusInfoType;
    filename?: string;
  };

  export type GetMonitoringReportRequest = {
    customData?: CustomDataType;
    componentVariable?: ComponentVariableType[];
    requestId: number;
    monitoringCriteria?: MonitoringCriterionEnumType[];
  };

  export type GetMonitoringReportResponse = {
    customData?: CustomDataType;
    status: GenericDeviceModelStatusEnumType;
    statusInfo?: StatusInfoType;
  };

  export type GetReportRequest = {
    customData?: CustomDataType;
    componentVariable?: ComponentVariableType[];
    requestId: number;
    componentCriteria?: ComponentCriterionEnumType[];
  };

  export type GetReportResponse = {
    customData?: CustomDataType;
    status: GenericDeviceModelStatusEnumType;
    statusInfo?: StatusInfoType;
  };

  export type GetTransactionStatusRequest = {
    customData?: CustomDataType;
    transactionId?: string;
  };

  export type GetTransactionStatusResponse = {
    customData?: CustomDataType;
    ongoingIndicator?: boolean;
    messagesInQueue: boolean;
  };

  export type GetVariablesRequest = {
    customData?: CustomDataType;
    getVariableData: GetVariableDataType[];
  };

  export type GetVariablesResponse = {
    customData?: CustomDataType;
    getVariableResult: GetVariableResultType[];
  };

  export type HeartbeatRequest = {
    customData?: CustomDataType;
  };

  export type HeartbeatResponse = {
    customData?: CustomDataType;
    currentTime: string;
  };

  export type InstallCertificateRequest = {
    customData?: CustomDataType;
    certificateType: InstallCertificateUseEnumType;
    certificate: string;
  };

  export type InstallCertificateResponse = {
    customData?: CustomDataType;
    status: InstallCertificateStatusEnumType;
    statusInfo?: StatusInfoType;
  };

  export type LogStatusNotificationRequest = {
    customData?: CustomDataType;
    status: UploadLogStatusEnumType;
    requestId?: number;
  };

  export type LogStatusNotificationResponse = {
    customData?: CustomDataType;
  };

  export type MeterValuesRequest = {
    customData?: CustomDataType;
    evseId: number;
    meterValue: MeterValueType[];
  };

  export type MeterValuesResponse = {
    customData?: CustomDataType;
  };

  export type NotifyChargingLimitRequest = {
    customData?: CustomDataType;
    chargingSchedule?: ChargingScheduleType[];
    evseId?: number;
    chargingLimit: ChargingLimitType;
  };

  export type NotifyChargingLimitResponse = {
    customData?: CustomDataType;
  };

  export type NotifyCustomerInformationRequest = {
    customData?: CustomDataType;
    data: string;
    tbc?: boolean;
    seqNo: number;
    generatedAt: string;
    requestId: number;
  };

  export type NotifyCustomerInformationResponse = {
    customData?: CustomDataType;
  };

  export type NotifyDisplayMessagesRequest = {
    customData?: CustomDataType;
    messageInfo?: MessageInfoType[];
    requestId: number;
    tbc?: boolean;
  };

  export type NotifyDisplayMessagesResponse = {
    customData?: CustomDataType;
  };

  export type NotifyEVChargingNeedsRequest = {
    customData?: CustomDataType;
    maxScheduleTuples?: number;
    chargingNeeds: ChargingNeedsType;
    evseId: number;
  };

  export type NotifyEVChargingNeedsResponse = {
    customData?: CustomDataType;
    status: NotifyEVChargingNeedsStatusEnumType;
    statusInfo?: StatusInfoType;
  };

  export type NotifyEVChargingScheduleRequest = {
    customData?: CustomDataType;
    timeBase: string;
    chargingSchedule: ChargingScheduleType;
    evseId: number;
  };

  export type NotifyEVChargingScheduleResponse = {
    customData?: CustomDataType;
    status: GenericStatusEnumType;
    statusInfo?: StatusInfoType;
  };

  export type NotifyEventRequest = {
    customData?: CustomDataType;
    generatedAt: string;
    tbc?: boolean;
    seqNo: number;
    eventData: EventDataType[];
  };

  export type NotifyEventResponse = {
    customData?: CustomDataType;
  };

  export type NotifyMonitoringReportRequest = {
    customData?: CustomDataType;
    monitor?: MonitoringDataType[];
    requestId: number;
    tbc?: boolean;
    seqNo: number;
    generatedAt: string;
  };

  export type NotifyMonitoringReportResponse = {
    customData?: CustomDataType;
  };

  export type NotifyReportRequest = {
    customData?: CustomDataType;
    requestId: number;
    generatedAt: string;
    reportData?: ReportDataType[];
    tbc?: boolean;
    seqNo: number;
  };

  export type NotifyReportResponse = {
    customData?: CustomDataType;
  };

  export type PublishFirmwareRequest = {
    customData?: CustomDataType;
    location: string;
    retries?: number;
    checksum: string;
    requestId: number;
    retryInterval?: number;
  };

  export type PublishFirmwareResponse = {
    customData?: CustomDataType;
    status: GenericStatusEnumType;
    statusInfo?: StatusInfoType;
  };

  export type PublishFirmwareStatusNotificationRequest = {
    customData?: CustomDataType;
    status: PublishFirmwareStatusEnumType;
    location?: string[];
    requestId?: number;
  };

  export type PublishFirmwareStatusNotificationResponse = {
    customData?: CustomDataType;
  };

  export type ReportChargingProfilesRequest = {
    customData?: CustomDataType;
    requestId: number;
    chargingLimitSource: ChargingLimitSourceEnumType;
    chargingProfile: ChargingProfileType[];
    tbc?: boolean;
    evseId: number;
  };

  export type ReportChargingProfilesResponse = {
    customData?: CustomDataType;
  };

  export type RequestStartTransactionRequest = {
    customData?: CustomDataType;
    evseId?: number;
    groupIdToken?: IdTokenType;
    idToken: IdTokenType;
    remoteStartId: number;
    chargingProfile?: ChargingProfileType;
  };

  export type RequestStartTransactionResponse = {
    customData?: CustomDataType;
    status: RequestStartStopStatusEnumType;
    statusInfo?: StatusInfoType;
    transactionId?: string;
  };

  export type RequestStopTransactionRequest = {
    customData?: CustomDataType;
    transactionId: string;
  };

  export type RequestStopTransactionResponse = {
    customData?: CustomDataType;
    status: RequestStartStopStatusEnumType;
    statusInfo?: StatusInfoType;
  };

  export type ReservationStatusUpdateRequest = {
    customData?: CustomDataType;
    reservationId: number;
    reservationUpdateStatus: ReservationUpdateStatusEnumType;
  };

  export type ReservationStatusUpdateResponse = {
    customData?: CustomDataType;
  };

  export type ReserveNowRequest = {
    customData?: CustomDataType;
    id: number;
    expiryDateTime: string;
    connectorType?: ConnectorEnumType;
    idToken: IdTokenType;
    evseId?: number;
    groupIdToken?: IdTokenType;
  };

  export type ReserveNowResponse = {
    customData?: CustomDataType;
    status: ReserveNowStatusEnumType;
    statusInfo?: StatusInfoType;
  };

  export type ResetRequest = {
    customData?: CustomDataType;
    type: ResetEnumType;
    evseId?: number;
  };

  export type ResetResponse = {
    customData?: CustomDataType;
    status: ResetStatusEnumType;
    statusInfo?: StatusInfoType;
  };

  export type SecurityEventNotificationRequest = {
    customData?: CustomDataType;
    type: string;
    timestamp: string;
    techInfo?: string;
  };

  export type SecurityEventNotificationResponse = {
    customData?: CustomDataType;
  };

  export type SendLocalListRequest = {
    customData?: CustomDataType;
    localAuthorizationList?: AuthorizationData[];
    versionNumber: number;
    updateType: UpdateEnumType;
  };

  export type SendLocalListResponse = {
    customData?: CustomDataType;
    status: SendLocalListStatusEnumType;
    statusInfo?: StatusInfoType;
  };

  export type SetChargingProfileRequest = {
    customData?: CustomDataType;
    evseId: number;
    chargingProfile: ChargingProfileType;
  };

  export type SetChargingProfileResponse = {
    customData?: CustomDataType;
    status: ChargingProfileStatusEnumType;
    statusInfo?: StatusInfoType;
  };

  export type SetDisplayMessageRequest = {
    customData?: CustomDataType;
    message: MessageInfoType;
  };

  export type SetDisplayMessageResponse = {
    customData?: CustomDataType;
    status: DisplayMessageStatusEnumType;
    statusInfo?: StatusInfoType;
  };

  export type SetMonitoringBaseRequest = {
    customData?: CustomDataType;
    monitoringBase: MonitoringBaseEnumType;
  };

  export type SetMonitoringBaseResponse = {
    customData?: CustomDataType;
    status: GenericDeviceModelStatusEnumType;
    statusInfo?: StatusInfoType;
  };

  export type SetMonitoringLevelRequest = {
    customData?: CustomDataType;
    severity: number;
  };

  export type SetMonitoringLevelResponse = {
    customData?: CustomDataType;
    status: GenericStatusEnumType;
    statusInfo?: StatusInfoType;
  };

  export type SetNetworkProfileRequest = {
    customData?: CustomDataType;
    configurationSlot: number;
    connectionData: NetworkConnectionProfileType;
  };

  export type SetNetworkProfileResponse = {
    customData?: CustomDataType;
    status: SetNetworkProfileStatusEnumType;
    statusInfo?: StatusInfoType;
  };

  export type SetVariableMonitoringRequest = {
    customData?: CustomDataType;
    setMonitoringData: SetMonitoringDataType[];
  };

  export type SetVariableMonitoringResponse = {
    customData?: CustomDataType;
    setMonitoringResult: SetMonitoringResultType[];
  };

  export type SetVariablesRequest = {
    customData?: CustomDataType;
    setVariableData: SetVariableDataType[];
  };

  export type SetVariablesResponse = {
    customData?: CustomDataType;
    setVariableResult: SetVariableResultType[];
  };

  export type SignCertificateRequest = {
    customData?: CustomDataType;
    csr: string;
    certificateType?: CertificateSigningUseEnumType;
  };

  export type SignCertificateResponse = {
    customData?: CustomDataType;
    status: GenericStatusEnumType;
    statusInfo?: StatusInfoType;
  };

  export type StatusNotificationRequest = {
    customData?: CustomDataType;
    timestamp: string;
    connectorStatus: ConnectorStatusEnumType;
    evseId: number;
    connectorId: number;
  };

  export type StatusNotificationResponse = {
    customData?: CustomDataType;
  };

  export type TransactionEventRequest = {
    customData?: CustomDataType;
    eventType: TransactionEventEnumType;
    meterValue?: MeterValueType[];
    timestamp: string;
    triggerReason: TriggerReasonEnumType;
    seqNo: number;
    offline?: boolean;
    numberOfPhasesUsed?: number;
    cableMaxCurrent?: number;
    reservationId?: number;
    transactionInfo: TransactionType;
    evse?: EVSEType;
    idToken?: IdTokenType;
  };

  export type TransactionEventResponse = {
    customData?: CustomDataType;
    totalCost?: number;
    chargingPriority?: number;
    idTokenInfo?: IdTokenInfoType;
    updatedPersonalMessage?: MessageContentType;
  };

  export type TriggerMessageRequest = {
    customData?: CustomDataType;
    evse?: EVSEType;
    requestedMessage: MessageTriggerEnumType;
  };

  export type TriggerMessageResponse = {
    customData?: CustomDataType;
    status: TriggerMessageStatusEnumType;
    statusInfo?: StatusInfoType;
  };

  export type UnlockConnectorRequest = {
    customData?: CustomDataType;
    evseId: number;
    connectorId: number;
  };

  export type UnlockConnectorResponse = {
    customData?: CustomDataType;
    status: UnlockStatusEnumType;
    statusInfo?: StatusInfoType;
  };

  export type UnpublishFirmwareRequest = {
    customData?: CustomDataType;
    checksum: string;
  };

  export type UnpublishFirmwareResponse = {
    customData?: CustomDataType;
    status: UnpublishFirmwareStatusEnumType;
  };

  export type UpdateFirmwareRequest = {
    customData?: CustomDataType;
    retries?: number;
    retryInterval?: number;
    requestId: number;
    firmware: FirmwareType;
  };

  export type UpdateFirmwareResponse = {
    customData?: CustomDataType;
    status: UpdateFirmwareStatusEnumType;
    statusInfo?: StatusInfoType;
  };

  export type OCPP201Methods = OCPP201MethodsMap;
  export type OCPP201SendMethods = OCPP201SendMethodsMap;
}

type OCPP201MethodsMap = OCPP201Methods;
type OCPP201SendMethodsMap = OCPP201SendMethods;

// ═══ Method Map ═══

export interface OCPP201Methods {
  Authorize: { request: OCPP201.AuthorizeRequest; response: OCPP201.AuthorizeResponse };
  BootNotification: { request: OCPP201.BootNotificationRequest; response: OCPP201.BootNotificationResponse };
  CancelReservation: { request: OCPP201.CancelReservationRequest; response: OCPP201.CancelReservationResponse };
  CertificateSigned: { request: OCPP201.CertificateSignedRequest; response: OCPP201.CertificateSignedResponse };
  ChangeAvailability: { request: OCPP201.ChangeAvailabilityRequest; response: OCPP201.ChangeAvailabilityResponse };
  ClearCache: { request: OCPP201.ClearCacheRequest; response: OCPP201.ClearCacheResponse };
  ClearChargingProfile: { request: OCPP201.ClearChargingProfileRequest; response: OCPP201.ClearChargingProfileResponse };
  ClearDisplayMessage: { request: OCPP201.ClearDisplayMessageRequest; response: OCPP201.ClearDisplayMessageResponse };
  ClearedChargingLimit: { request: OCPP201.ClearedChargingLimitRequest; response: OCPP201.ClearedChargingLimitResponse };
  ClearVariableMonitoring: { request: OCPP201.ClearVariableMonitoringRequest; response: OCPP201.ClearVariableMonitoringResponse };
  CostUpdated: { request: OCPP201.CostUpdatedRequest; response: OCPP201.CostUpdatedResponse };
  CustomerInformation: { request: OCPP201.CustomerInformationRequest; response: OCPP201.CustomerInformationResponse };
  DataTransfer: { request: OCPP201.DataTransferRequest; response: OCPP201.DataTransferResponse };
  DeleteCertificate: { request: OCPP201.DeleteCertificateRequest; response: OCPP201.DeleteCertificateResponse };
  FirmwareStatusNotification: { request: OCPP201.FirmwareStatusNotificationRequest; response: OCPP201.FirmwareStatusNotificationResponse };
  Get15118EVCertificate: { request: OCPP201.Get15118EVCertificateRequest; response: OCPP201.Get15118EVCertificateResponse };
  GetBaseReport: { request: OCPP201.GetBaseReportRequest; response: OCPP201.GetBaseReportResponse };
  GetCertificateStatus: { request: OCPP201.GetCertificateStatusRequest; response: OCPP201.GetCertificateStatusResponse };
  GetChargingProfiles: { request: OCPP201.GetChargingProfilesRequest; response: OCPP201.GetChargingProfilesResponse };
  GetCompositeSchedule: { request: OCPP201.GetCompositeScheduleRequest; response: OCPP201.GetCompositeScheduleResponse };
  GetDisplayMessages: { request: OCPP201.GetDisplayMessagesRequest; response: OCPP201.GetDisplayMessagesResponse };
  GetInstalledCertificateIds: { request: OCPP201.GetInstalledCertificateIdsRequest; response: OCPP201.GetInstalledCertificateIdsResponse };
  GetLocalListVersion: { request: OCPP201.GetLocalListVersionRequest; response: OCPP201.GetLocalListVersionResponse };
  GetLog: { request: OCPP201.GetLogRequest; response: OCPP201.GetLogResponse };
  GetMonitoringReport: { request: OCPP201.GetMonitoringReportRequest; response: OCPP201.GetMonitoringReportResponse };
  GetReport: { request: OCPP201.GetReportRequest; response: OCPP201.GetReportResponse };
  GetTransactionStatus: { request: OCPP201.GetTransactionStatusRequest; response: OCPP201.GetTransactionStatusResponse };
  GetVariables: { request: OCPP201.GetVariablesRequest; response: OCPP201.GetVariablesResponse };
  Heartbeat: { request: OCPP201.HeartbeatRequest; response: OCPP201.HeartbeatResponse };
  InstallCertificate: { request: OCPP201.InstallCertificateRequest; response: OCPP201.InstallCertificateResponse };
  LogStatusNotification: { request: OCPP201.LogStatusNotificationRequest; response: OCPP201.LogStatusNotificationResponse };
  MeterValues: { request: OCPP201.MeterValuesRequest; response: OCPP201.MeterValuesResponse };
  NotifyChargingLimit: { request: OCPP201.NotifyChargingLimitRequest; response: OCPP201.NotifyChargingLimitResponse };
  NotifyCustomerInformation: { request: OCPP201.NotifyCustomerInformationRequest; response: OCPP201.NotifyCustomerInformationResponse };
  NotifyDisplayMessages: { request: OCPP201.NotifyDisplayMessagesRequest; response: OCPP201.NotifyDisplayMessagesResponse };
  NotifyEVChargingNeeds: { request: OCPP201.NotifyEVChargingNeedsRequest; response: OCPP201.NotifyEVChargingNeedsResponse };
  NotifyEVChargingSchedule: { request: OCPP201.NotifyEVChargingScheduleRequest; response: OCPP201.NotifyEVChargingScheduleResponse };
  NotifyEvent: { request: OCPP201.NotifyEventRequest; response: OCPP201.NotifyEventResponse };
  NotifyMonitoringReport: { request: OCPP201.NotifyMonitoringReportRequest; response: OCPP201.NotifyMonitoringReportResponse };
  NotifyReport: { request: OCPP201.NotifyReportRequest; response: OCPP201.NotifyReportResponse };
  PublishFirmware: { request: OCPP201.PublishFirmwareRequest; response: OCPP201.PublishFirmwareResponse };
  PublishFirmwareStatusNotification: { request: OCPP201.PublishFirmwareStatusNotificationRequest; response: OCPP201.PublishFirmwareStatusNotificationResponse };
  ReportChargingProfiles: { request: OCPP201.ReportChargingProfilesRequest; response: OCPP201.ReportChargingProfilesResponse };
  RequestStartTransaction: { request: OCPP201.RequestStartTransactionRequest; response: OCPP201.RequestStartTransactionResponse };
  RequestStopTransaction: { request: OCPP201.RequestStopTransactionRequest; response: OCPP201.RequestStopTransactionResponse };
  ReservationStatusUpdate: { request: OCPP201.ReservationStatusUpdateRequest; response: OCPP201.ReservationStatusUpdateResponse };
  ReserveNow: { request: OCPP201.ReserveNowRequest; response: OCPP201.ReserveNowResponse };
  Reset: { request: OCPP201.ResetRequest; response: OCPP201.ResetResponse };
  SecurityEventNotification: { request: OCPP201.SecurityEventNotificationRequest; response: OCPP201.SecurityEventNotificationResponse };
  SendLocalList: { request: OCPP201.SendLocalListRequest; response: OCPP201.SendLocalListResponse };
  SetChargingProfile: { request: OCPP201.SetChargingProfileRequest; response: OCPP201.SetChargingProfileResponse };
  SetDisplayMessage: { request: OCPP201.SetDisplayMessageRequest; response: OCPP201.SetDisplayMessageResponse };
  SetMonitoringBase: { request: OCPP201.SetMonitoringBaseRequest; response: OCPP201.SetMonitoringBaseResponse };
  SetMonitoringLevel: { request: OCPP201.SetMonitoringLevelRequest; response: OCPP201.SetMonitoringLevelResponse };
  SetNetworkProfile: { request: OCPP201.SetNetworkProfileRequest; response: OCPP201.SetNetworkProfileResponse };
  SetVariableMonitoring: { request: OCPP201.SetVariableMonitoringRequest; response: OCPP201.SetVariableMonitoringResponse };
  SetVariables: { request: OCPP201.SetVariablesRequest; response: OCPP201.SetVariablesResponse };
  SignCertificate: { request: OCPP201.SignCertificateRequest; response: OCPP201.SignCertificateResponse };
  StatusNotification: { request: OCPP201.StatusNotificationRequest; response: OCPP201.StatusNotificationResponse };
  TransactionEvent: { request: OCPP201.TransactionEventRequest; response: OCPP201.TransactionEventResponse };
  TriggerMessage: { request: OCPP201.TriggerMessageRequest; response: OCPP201.TriggerMessageResponse };
  UnlockConnector: { request: OCPP201.UnlockConnectorRequest; response: OCPP201.UnlockConnectorResponse };
  UnpublishFirmware: { request: OCPP201.UnpublishFirmwareRequest; response: OCPP201.UnpublishFirmwareResponse };
  UpdateFirmware: { request: OCPP201.UpdateFirmwareRequest; response: OCPP201.UpdateFirmwareResponse };
}

// ═══ SEND Message Map (unconfirmed, no response) ═══

export type OCPP201SendMethods = Record<never, never>;
