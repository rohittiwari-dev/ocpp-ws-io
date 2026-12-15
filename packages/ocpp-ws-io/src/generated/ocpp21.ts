// Auto-generated from ocpp2_1.json — DO NOT EDIT
/* eslint-disable */
import type { JsonValue } from "../types/json.js";

export declare namespace OCPP21 {
  // ═══ Shared Types ═══

  export type PeriodicEventStreamParamsType = {
    interval?: number;
    values?: number;
    customData?: CustomDataType;
  };

  export type CustomDataType = {
    vendorId: string;
    [key: string]: JsonValue;
  };

  export type GenericStatusEnumType = "Accepted" | "Rejected";

  export type StatusInfoType = {
    reasonCode: string;
    additionalInfo?: string;
    customData?: CustomDataType;
  };

  export type HashAlgorithmEnumType = "SHA256" | "SHA384" | "SHA512";

  export type AdditionalInfoType = {
    additionalIdToken: string;
    type: string;
    customData?: CustomDataType;
  };

  export type IdTokenType = {
    additionalInfo?: AdditionalInfoType[];
    idToken: string;
    type: string;
    customData?: CustomDataType;
  };

  export type OCSPRequestDataType = {
    hashAlgorithm: HashAlgorithmEnumType;
    issuerNameHash: string;
    issuerKeyHash: string;
    serialNumber: string;
    responderURL: string;
    customData?: CustomDataType;
  };

  export type AuthorizationStatusEnumType = "Accepted" | "Blocked" | "ConcurrentTx" | "Expired" | "Invalid" | "NoCredit" | "NotAllowedTypeEVSE" | "NotAtThisLocation" | "NotAtThisTime" | "Unknown";

  export type AuthorizeCertificateStatusEnumType = "Accepted" | "SignatureError" | "CertificateExpired" | "CertificateRevoked" | "NoCertificateAvailable" | "CertChainError" | "ContractCancelled";

  export type DayOfWeekEnumType = "Monday" | "Tuesday" | "Wednesday" | "Thursday" | "Friday" | "Saturday" | "Sunday";

  export type EnergyTransferModeEnumType = "AC_single_phase" | "AC_two_phase" | "AC_three_phase" | "DC" | "AC_BPT" | "AC_BPT_DER" | "AC_DER" | "DC_BPT" | "DC_ACDP" | "DC_ACDP_BPT" | "WPT";

  export type EvseKindEnumType = "AC" | "DC";

  export type MessageFormatEnumType = "ASCII" | "HTML" | "URI" | "UTF8" | "QRCODE";

  export type IdTokenInfoType = {
    status: AuthorizationStatusEnumType;
    cacheExpiryDateTime?: string;
    chargingPriority?: number;
    groupIdToken?: IdTokenType;
    language1?: string;
    language2?: string;
    evseId?: number[];
    personalMessage?: MessageContentType;
    customData?: CustomDataType;
  };

  export type MessageContentType = {
    format: MessageFormatEnumType;
    language?: string;
    content: string;
    customData?: CustomDataType;
  };

  export type PriceType = {
    exclTax?: number;
    inclTax?: number;
    taxRates?: TaxRateType[];
    customData?: CustomDataType;
  };

  export type TariffConditionsFixedType = {
    startTimeOfDay?: string;
    endTimeOfDay?: string;
    dayOfWeek?: DayOfWeekEnumType[];
    validFromDate?: string;
    validToDate?: string;
    evseKind?: EvseKindEnumType;
    paymentBrand?: string;
    paymentRecognition?: string;
    customData?: CustomDataType;
  };

  export type TariffConditionsType = {
    startTimeOfDay?: string;
    endTimeOfDay?: string;
    dayOfWeek?: DayOfWeekEnumType[];
    validFromDate?: string;
    validToDate?: string;
    evseKind?: EvseKindEnumType;
    minEnergy?: number;
    maxEnergy?: number;
    minCurrent?: number;
    maxCurrent?: number;
    minPower?: number;
    maxPower?: number;
    minTime?: number;
    maxTime?: number;
    minChargingTime?: number;
    maxChargingTime?: number;
    minIdleTime?: number;
    maxIdleTime?: number;
    customData?: CustomDataType;
  };

  export type TariffEnergyPriceType = {
    priceKwh: number;
    conditions?: TariffConditionsType;
    customData?: CustomDataType;
  };

  export type TariffEnergyType = {
    prices: TariffEnergyPriceType[];
    taxRates?: TaxRateType[];
    customData?: CustomDataType;
  };

  export type TariffFixedPriceType = {
    conditions?: TariffConditionsFixedType;
    priceFixed: number;
    customData?: CustomDataType;
  };

  export type TariffFixedType = {
    prices: TariffFixedPriceType[];
    taxRates?: TaxRateType[];
    customData?: CustomDataType;
  };

  export type TariffTimePriceType = {
    priceMinute: number;
    conditions?: TariffConditionsType;
    customData?: CustomDataType;
  };

  export type TariffTimeType = {
    prices: TariffTimePriceType[];
    taxRates?: TaxRateType[];
    customData?: CustomDataType;
  };

  export type TariffType = {
    tariffId: string;
    description?: MessageContentType[];
    currency: string;
    energy?: TariffEnergyType;
    validFrom?: string;
    chargingTime?: TariffTimeType;
    idleTime?: TariffTimeType;
    fixedFee?: TariffFixedType;
    reservationTime?: TariffTimeType;
    reservationFixed?: TariffFixedType;
    minCost?: PriceType;
    maxCost?: PriceType;
    customData?: CustomDataType;
  };

  export type TaxRateType = {
    type: string;
    tax: number;
    stack?: number;
    customData?: CustomDataType;
  };

  export type BatterySwapEventEnumType = "BatteryIn" | "BatteryOut" | "BatteryOutTimeout";

  export type BatteryDataType = {
    evseId: number;
    serialNumber: string;
    soC: number;
    soH: number;
    productionDate?: string;
    vendorInfo?: string;
    customData?: CustomDataType;
  };

  export type BootReasonEnumType = "ApplicationReset" | "FirmwareUpdate" | "LocalReset" | "PowerUp" | "RemoteReset" | "ScheduledReset" | "Triggered" | "Unknown" | "Watchdog";

  export type ChargingStationType = {
    serialNumber?: string;
    model: string;
    modem?: ModemType;
    vendorName: string;
    firmwareVersion?: string;
    customData?: CustomDataType;
  };

  export type ModemType = {
    iccid?: string;
    imsi?: string;
    customData?: CustomDataType;
  };

  export type RegistrationStatusEnumType = "Accepted" | "Pending" | "Rejected";

  export type CancelReservationStatusEnumType = "Accepted" | "Rejected";

  export type CertificateSigningUseEnumType = "ChargingStationCertificate" | "V2GCertificate" | "V2G20Certificate";

  export type CertificateSignedStatusEnumType = "Accepted" | "Rejected";

  export type OperationalStatusEnumType = "Inoperative" | "Operative";

  export type EVSEType = {
    id: number;
    connectorId?: number;
    customData?: CustomDataType;
  };

  export type ChangeAvailabilityStatusEnumType = "Accepted" | "Rejected" | "Scheduled";

  export type TariffChangeStatusEnumType = "Accepted" | "Rejected" | "TooManyElements" | "ConditionNotSupported" | "TxNotFound" | "NoCurrencyChange";

  export type ClearCacheStatusEnumType = "Accepted" | "Rejected";

  export type ChargingProfilePurposeEnumType = "ChargingStationExternalConstraints" | "ChargingStationMaxProfile" | "TxDefaultProfile" | "TxProfile" | "PriorityCharging" | "LocalGeneration";

  export type ClearChargingProfileType = {
    evseId?: number;
    chargingProfilePurpose?: ChargingProfilePurposeEnumType;
    stackLevel?: number;
    customData?: CustomDataType;
  };

  export type ClearChargingProfileStatusEnumType = "Accepted" | "Unknown";

  export type DERControlEnumType = "EnterService" | "FreqDroop" | "FreqWatt" | "FixedPFAbsorb" | "FixedPFInject" | "FixedVar" | "Gradients" | "HFMustTrip" | "HFMayTrip" | "HVMustTrip" | "HVMomCess" | "HVMayTrip" | "LimitMaxDischarge" | "LFMustTrip" | "LVMustTrip" | "LVMomCess" | "LVMayTrip" | "PowerMonitoringMustTrip" | "VoltVar" | "VoltWatt" | "WattPF" | "WattVar";

  export type DERControlStatusEnumType = "Accepted" | "Rejected" | "NotSupported" | "NotFound";

  export type ClearMessageStatusEnumType = "Accepted" | "Unknown" | "Rejected";

  export type TariffClearStatusEnumType = "Accepted" | "Rejected" | "NoTariff";

  export type ClearTariffsResultType = {
    statusInfo?: StatusInfoType;
    tariffId?: string;
    status: TariffClearStatusEnumType;
    customData?: CustomDataType;
  };

  export type ClearMonitoringStatusEnumType = "Accepted" | "Rejected" | "NotFound";

  export type ClearMonitoringResultType = {
    status: ClearMonitoringStatusEnumType;
    id: number;
    statusInfo?: StatusInfoType;
    customData?: CustomDataType;
  };

  export type CertificateHashDataType = {
    hashAlgorithm: HashAlgorithmEnumType;
    issuerNameHash: string;
    issuerKeyHash: string;
    serialNumber: string;
    customData?: CustomDataType;
  };

  export type CustomerInformationStatusEnumType = "Accepted" | "Rejected" | "Invalid";

  export type DataTransferStatusEnumType = "Accepted" | "Rejected" | "UnknownMessageId" | "UnknownVendorId";

  export type DeleteCertificateStatusEnumType = "Accepted" | "Failed" | "NotFound";

  export type FirmwareStatusEnumType = "Downloaded" | "DownloadFailed" | "Downloading" | "DownloadScheduled" | "DownloadPaused" | "Idle" | "InstallationFailed" | "Installing" | "Installed" | "InstallRebooting" | "InstallScheduled" | "InstallVerificationFailed" | "InvalidSignature" | "SignatureVerified";

  export type CertificateActionEnumType = "Install" | "Update";

  export type Iso15118EVCertificateStatusEnumType = "Accepted" | "Failed";

  export type ReportBaseEnumType = "ConfigurationInventory" | "FullInventory" | "SummaryInventory";

  export type GenericDeviceModelStatusEnumType = "Accepted" | "Rejected" | "NotSupported" | "EmptyResultSet";

  export type CertificateStatusSourceEnumType = "CRL" | "OCSP";

  export type CertificateStatusRequestInfoType = {
    certificateHashData: CertificateHashDataType;
    source: CertificateStatusSourceEnumType;
    urls: string[];
    customData?: CustomDataType;
  };

  export type CertificateStatusEnumType = "Good" | "Revoked" | "Unknown" | "Failed";

  export type CertificateStatusType = {
    certificateHashData: CertificateHashDataType;
    source: CertificateStatusSourceEnumType;
    status: CertificateStatusEnumType;
    nextUpdate: string;
    customData?: CustomDataType;
  };

  export type GetCertificateStatusEnumType = "Accepted" | "Failed";

  export type ChargingProfileCriterionType = {
    chargingProfilePurpose?: ChargingProfilePurposeEnumType;
    stackLevel?: number;
    chargingProfileId?: number[];
    chargingLimitSource?: string[];
    customData?: CustomDataType;
  };

  export type GetChargingProfileStatusEnumType = "Accepted" | "NoProfiles";

  export type ChargingRateUnitEnumType = "W" | "A";

  export type OperationModeEnumType = "Idle" | "ChargingOnly" | "CentralSetpoint" | "ExternalSetpoint" | "ExternalLimits" | "CentralFrequency" | "LocalFrequency" | "LocalLoadBalancing";

  export type ChargingSchedulePeriodType = {
    startPeriod: number;
    limit?: number;
    limit_L2?: number;
    limit_L3?: number;
    numberPhases?: number;
    phaseToUse?: number;
    dischargeLimit?: number;
    dischargeLimit_L2?: number;
    dischargeLimit_L3?: number;
    setpoint?: number;
    setpoint_L2?: number;
    setpoint_L3?: number;
    setpointReactive?: number;
    setpointReactive_L2?: number;
    setpointReactive_L3?: number;
    preconditioningRequest?: boolean;
    evseSleep?: boolean;
    v2xBaseline?: number;
    operationMode?: OperationModeEnumType;
    v2xFreqWattCurve?: V2XFreqWattPointType[];
    v2xSignalWattCurve?: V2XSignalWattPointType[];
    customData?: CustomDataType;
  };

  export type CompositeScheduleType = {
    evseId: number;
    duration: number;
    scheduleStart: string;
    chargingRateUnit: ChargingRateUnitEnumType;
    chargingSchedulePeriod: ChargingSchedulePeriodType[];
    customData?: CustomDataType;
  };

  export type V2XFreqWattPointType = {
    frequency: number;
    power: number;
    customData?: CustomDataType;
  };

  export type V2XSignalWattPointType = {
    signal: number;
    power: number;
    customData?: CustomDataType;
  };

  export type MessagePriorityEnumType = "AlwaysFront" | "InFront" | "NormalCycle";

  export type MessageStateEnumType = "Charging" | "Faulted" | "Idle" | "Unavailable" | "Suspended" | "Discharging";

  export type GetDisplayMessagesStatusEnumType = "Accepted" | "Unknown";

  export type GetCertificateIdUseEnumType = "V2GRootCertificate" | "MORootCertificate" | "CSMSRootCertificate" | "V2GCertificateChain" | "ManufacturerRootCertificate" | "OEMRootCertificate";

  export type GetInstalledCertificateStatusEnumType = "Accepted" | "NotFound";

  export type CertificateHashDataChainType = {
    certificateHashData: CertificateHashDataType;
    certificateType: GetCertificateIdUseEnumType;
    childCertificateHashData?: CertificateHashDataType[];
    customData?: CustomDataType;
  };

  export type LogEnumType = "DiagnosticsLog" | "SecurityLog" | "DataCollectorLog";

  export type LogParametersType = {
    remoteLocation: string;
    oldestTimestamp?: string;
    latestTimestamp?: string;
    customData?: CustomDataType;
  };

  export type LogStatusEnumType = "Accepted" | "Rejected" | "AcceptedCanceled";

  export type MonitoringCriterionEnumType = "ThresholdMonitoring" | "DeltaMonitoring" | "PeriodicMonitoring";

  export type ComponentType = {
    evse?: EVSEType;
    name: string;
    instance?: string;
    customData?: CustomDataType;
  };

  export type ComponentVariableType = {
    component: ComponentType;
    variable?: VariableType;
    customData?: CustomDataType;
  };

  export type VariableType = {
    name: string;
    instance?: string;
    customData?: CustomDataType;
  };

  export type ConstantStreamDataType = {
    id: number;
    params: PeriodicEventStreamParamsType;
    variableMonitoringId: number;
    customData?: CustomDataType;
  };

  export type ComponentCriterionEnumType = "Active" | "Available" | "Enabled" | "Problem";

  export type TariffGetStatusEnumType = "Accepted" | "Rejected" | "NoTariff";

  export type TariffKindEnumType = "DefaultTariff" | "DriverTariff";

  export type TariffAssignmentType = {
    tariffId: string;
    tariffKind: TariffKindEnumType;
    validFrom?: string;
    evseIds?: number[];
    idTokens?: string[];
    customData?: CustomDataType;
  };

  export type AttributeEnumType = "Actual" | "Target" | "MinSet" | "MaxSet";

  export type GetVariableDataType = {
    attributeType?: AttributeEnumType;
    component: ComponentType;
    variable: VariableType;
    customData?: CustomDataType;
  };

  export type GetVariableStatusEnumType = "Accepted" | "Rejected" | "UnknownComponent" | "UnknownVariable" | "NotSupportedAttributeType";

  export type GetVariableResultType = {
    attributeStatus: GetVariableStatusEnumType;
    attributeStatusInfo?: StatusInfoType;
    attributeType?: AttributeEnumType;
    attributeValue?: string;
    component: ComponentType;
    variable: VariableType;
    customData?: CustomDataType;
  };

  export type InstallCertificateUseEnumType = "V2GRootCertificate" | "MORootCertificate" | "ManufacturerRootCertificate" | "CSMSRootCertificate" | "OEMRootCertificate";

  export type InstallCertificateStatusEnumType = "Accepted" | "Rejected" | "Failed";

  export type UploadLogStatusEnumType = "BadMessage" | "Idle" | "NotSupportedOperation" | "PermissionDenied" | "Uploaded" | "UploadFailure" | "Uploading" | "AcceptedCanceled";

  export type LocationEnumType = "Body" | "Cable" | "EV" | "Inlet" | "Outlet" | "Upstream";

  export type MeasurandEnumType = "Current.Export" | "Current.Export.Offered" | "Current.Export.Minimum" | "Current.Import" | "Current.Import.Offered" | "Current.Import.Minimum" | "Current.Offered" | "Display.PresentSOC" | "Display.MinimumSOC" | "Display.TargetSOC" | "Display.MaximumSOC" | "Display.RemainingTimeToMinimumSOC" | "Display.RemainingTimeToTargetSOC" | "Display.RemainingTimeToMaximumSOC" | "Display.ChargingComplete" | "Display.BatteryEnergyCapacity" | "Display.InletHot" | "Energy.Active.Export.Interval" | "Energy.Active.Export.Register" | "Energy.Active.Import.Interval" | "Energy.Active.Import.Register" | "Energy.Active.Import.CableLoss" | "Energy.Active.Import.LocalGeneration.Register" | "Energy.Active.Net" | "Energy.Active.Setpoint.Interval" | "Energy.Apparent.Export" | "Energy.Apparent.Import" | "Energy.Apparent.Net" | "Energy.Reactive.Export.Interval" | "Energy.Reactive.Export.Register" | "Energy.Reactive.Import.Interval" | "Energy.Reactive.Import.Register" | "Energy.Reactive.Net" | "EnergyRequest.Target" | "EnergyRequest.Minimum" | "EnergyRequest.Maximum" | "EnergyRequest.Minimum.V2X" | "EnergyRequest.Maximum.V2X" | "EnergyRequest.Bulk" | "Frequency" | "Power.Active.Export" | "Power.Active.Import" | "Power.Active.Setpoint" | "Power.Active.Residual" | "Power.Export.Minimum" | "Power.Export.Offered" | "Power.Factor" | "Power.Import.Offered" | "Power.Import.Minimum" | "Power.Offered" | "Power.Reactive.Export" | "Power.Reactive.Import" | "SoC" | "Voltage" | "Voltage.Minimum" | "Voltage.Maximum";

  export type PhaseEnumType = "L1" | "L2" | "L3" | "N" | "L1-N" | "L2-N" | "L3-N" | "L1-L2" | "L2-L3" | "L3-L1";

  export type ReadingContextEnumType = "Interruption.Begin" | "Interruption.End" | "Other" | "Sample.Clock" | "Sample.Periodic" | "Transaction.Begin" | "Transaction.End" | "Trigger";

  export type MeterValueType = {
    sampledValue: SampledValueType[];
    timestamp: string;
    customData?: CustomDataType;
  };

  export type SampledValueType = {
    value: number;
    measurand?: MeasurandEnumType;
    context?: ReadingContextEnumType;
    phase?: PhaseEnumType;
    location?: LocationEnumType;
    signedMeterValue?: SignedMeterValueType;
    unitOfMeasure?: UnitOfMeasureType;
    customData?: CustomDataType;
  };

  export type SignedMeterValueType = {
    signedMeterData: string;
    signingMethod?: string;
    encodingMethod: string;
    publicKey?: string;
    customData?: CustomDataType;
  };

  export type UnitOfMeasureType = {
    unit?: string;
    multiplier?: number;
    customData?: CustomDataType;
  };

  export type NotifyAllowedEnergyTransferStatusEnumType = "Accepted" | "Rejected";

  export type CostKindEnumType = "CarbonDioxideEmission" | "RelativePricePercentage" | "RenewableGenerationPercentage";

  export type AbsolutePriceScheduleType = {
    timeAnchor: string;
    priceScheduleID: number;
    priceScheduleDescription?: string;
    currency: string;
    language: string;
    priceAlgorithm: string;
    minimumCost?: RationalNumberType;
    maximumCost?: RationalNumberType;
    priceRuleStacks: PriceRuleStackType[];
    taxRules?: TaxRuleType[];
    overstayRuleList?: OverstayRuleListType;
    additionalSelectedServices?: AdditionalSelectedServicesType[];
    customData?: CustomDataType;
  };

  export type AdditionalSelectedServicesType = {
    serviceFee: RationalNumberType;
    serviceName: string;
    customData?: CustomDataType;
  };

  export type ChargingLimitType = {
    chargingLimitSource: string;
    isLocalGeneration?: boolean;
    isGridCritical?: boolean;
    customData?: CustomDataType;
  };

  export type ChargingScheduleType = {
    id: number;
    limitAtSoC?: LimitAtSoCType;
    startSchedule?: string;
    duration?: number;
    chargingRateUnit: ChargingRateUnitEnumType;
    minChargingRate?: number;
    powerTolerance?: number;
    signatureId?: number;
    digestValue?: string;
    useLocalTime?: boolean;
    chargingSchedulePeriod: ChargingSchedulePeriodType[];
    randomizedDelay?: number;
    salesTariff?: SalesTariffType;
    absolutePriceSchedule?: AbsolutePriceScheduleType;
    priceLevelSchedule?: PriceLevelScheduleType;
    customData?: CustomDataType;
  };

  export type ConsumptionCostType = {
    startValue: number;
    cost: CostType[];
    customData?: CustomDataType;
  };

  export type CostType = {
    costKind: CostKindEnumType;
    amount: number;
    amountMultiplier?: number;
    customData?: CustomDataType;
  };

  export type LimitAtSoCType = {
    soc: number;
    limit: number;
    customData?: CustomDataType;
  };

  export type OverstayRuleListType = {
    overstayPowerThreshold?: RationalNumberType;
    overstayRule: OverstayRuleType[];
    overstayTimeThreshold?: number;
    customData?: CustomDataType;
  };

  export type OverstayRuleType = {
    overstayFee: RationalNumberType;
    overstayRuleDescription?: string;
    startTime: number;
    overstayFeePeriod: number;
    customData?: CustomDataType;
  };

  export type PriceLevelScheduleEntryType = {
    duration: number;
    priceLevel: number;
    customData?: CustomDataType;
  };

  export type PriceLevelScheduleType = {
    priceLevelScheduleEntries: PriceLevelScheduleEntryType[];
    timeAnchor: string;
    priceScheduleId: number;
    priceScheduleDescription?: string;
    numberOfPriceLevels: number;
    customData?: CustomDataType;
  };

  export type PriceRuleStackType = {
    duration: number;
    priceRule: PriceRuleType[];
    customData?: CustomDataType;
  };

  export type PriceRuleType = {
    parkingFeePeriod?: number;
    carbonDioxideEmission?: number;
    renewableGenerationPercentage?: number;
    energyFee: RationalNumberType;
    parkingFee?: RationalNumberType;
    powerRangeStart: RationalNumberType;
    customData?: CustomDataType;
  };

  export type RationalNumberType = {
    exponent: number;
    value: number;
    customData?: CustomDataType;
  };

  export type RelativeTimeIntervalType = {
    start: number;
    duration?: number;
    customData?: CustomDataType;
  };

  export type SalesTariffEntryType = {
    relativeTimeInterval: RelativeTimeIntervalType;
    ePriceLevel?: number;
    consumptionCost?: ConsumptionCostType[];
    customData?: CustomDataType;
  };

  export type SalesTariffType = {
    id: number;
    salesTariffDescription?: string;
    numEPriceLevels?: number;
    salesTariffEntry: SalesTariffEntryType[];
    customData?: CustomDataType;
  };

  export type TaxRuleType = {
    taxRuleID: number;
    taxRuleName?: string;
    taxIncludedInPrice?: boolean;
    appliesToEnergyFee: boolean;
    appliesToParkingFee: boolean;
    appliesToOverstayFee: boolean;
    appliesToMinimumMaximumCost: boolean;
    taxRate: RationalNumberType;
    customData?: CustomDataType;
  };

  export type GridEventFaultEnumType = "CurrentImbalance" | "LocalEmergency" | "LowInputPower" | "OverCurrent" | "OverFrequency" | "OverVoltage" | "PhaseRotation" | "RemoteEmergency" | "UnderFrequency" | "UnderVoltage" | "VoltageImbalance";

  export type MessageInfoType = {
    display?: ComponentType;
    id: number;
    priority: MessagePriorityEnumType;
    state?: MessageStateEnumType;
    startDateTime?: string;
    endDateTime?: string;
    transactionId?: string;
    message: MessageContentType;
    messageExtra?: MessageContentType[];
    customData?: CustomDataType;
  };

  export type ControlModeEnumType = "ScheduledControl" | "DynamicControl";

  export type IslandingDetectionEnumType = "NoAntiIslandingSupport" | "RoCoF" | "UVP_OVP" | "UFP_OFP" | "VoltageVectorShift" | "ZeroCrossingDetection" | "OtherPassive" | "ImpedanceMeasurement" | "ImpedanceAtFrequency" | "SlipModeFrequencyShift" | "SandiaFrequencyShift" | "SandiaVoltageShift" | "FrequencyJump" | "RCLQFactor" | "OtherActive";

  export type MobilityNeedsModeEnumType = "EVCC" | "EVCC_SECC";

  export type ACChargingParametersType = {
    energyAmount: number;
    evMinCurrent: number;
    evMaxCurrent: number;
    evMaxVoltage: number;
    customData?: CustomDataType;
  };

  export type ChargingNeedsType = {
    acChargingParameters?: ACChargingParametersType;
    derChargingParameters?: DERChargingParametersType;
    evEnergyOffer?: EVEnergyOfferType;
    requestedEnergyTransfer: EnergyTransferModeEnumType;
    dcChargingParameters?: DCChargingParametersType;
    v2xChargingParameters?: V2XChargingParametersType;
    availableEnergyTransfer?: EnergyTransferModeEnumType[];
    controlMode?: ControlModeEnumType;
    mobilityNeedsMode?: MobilityNeedsModeEnumType;
    departureTime?: string;
    customData?: CustomDataType;
  };

  export type DCChargingParametersType = {
    evMaxCurrent: number;
    evMaxVoltage: number;
    evMaxPower?: number;
    evEnergyCapacity?: number;
    energyAmount?: number;
    stateOfCharge?: number;
    fullSoC?: number;
    bulkSoC?: number;
    customData?: CustomDataType;
  };

  export type DERChargingParametersType = {
    evSupportedDERControl?: DERControlEnumType[];
    evOverExcitedMaxDischargePower?: number;
    evOverExcitedPowerFactor?: number;
    evUnderExcitedMaxDischargePower?: number;
    evUnderExcitedPowerFactor?: number;
    maxApparentPower?: number;
    maxChargeApparentPower?: number;
    maxChargeApparentPower_L2?: number;
    maxChargeApparentPower_L3?: number;
    maxDischargeApparentPower?: number;
    maxDischargeApparentPower_L2?: number;
    maxDischargeApparentPower_L3?: number;
    maxChargeReactivePower?: number;
    maxChargeReactivePower_L2?: number;
    maxChargeReactivePower_L3?: number;
    minChargeReactivePower?: number;
    minChargeReactivePower_L2?: number;
    minChargeReactivePower_L3?: number;
    maxDischargeReactivePower?: number;
    maxDischargeReactivePower_L2?: number;
    maxDischargeReactivePower_L3?: number;
    minDischargeReactivePower?: number;
    minDischargeReactivePower_L2?: number;
    minDischargeReactivePower_L3?: number;
    nominalVoltage?: number;
    nominalVoltageOffset?: number;
    maxNominalVoltage?: number;
    minNominalVoltage?: number;
    evInverterManufacturer?: string;
    evInverterModel?: string;
    evInverterSerialNumber?: string;
    evInverterSwVersion?: string;
    evInverterHwVersion?: string;
    evIslandingDetectionMethod?: IslandingDetectionEnumType[];
    evIslandingTripTime?: number;
    evMaximumLevel1DCInjection?: number;
    evDurationLevel1DCInjection?: number;
    evMaximumLevel2DCInjection?: number;
    evDurationLevel2DCInjection?: number;
    evReactiveSusceptance?: number;
    evSessionTotalDischargeEnergyAvailable?: number;
    customData?: CustomDataType;
  };

  export type EVAbsolutePriceScheduleEntryType = {
    duration: number;
    evPriceRule: EVPriceRuleType[];
    customData?: CustomDataType;
  };

  export type EVAbsolutePriceScheduleType = {
    timeAnchor: string;
    currency: string;
    evAbsolutePriceScheduleEntries: EVAbsolutePriceScheduleEntryType[];
    priceAlgorithm: string;
    customData?: CustomDataType;
  };

  export type EVEnergyOfferType = {
    evAbsolutePriceSchedule?: EVAbsolutePriceScheduleType;
    evPowerSchedule: EVPowerScheduleType;
    customData?: CustomDataType;
  };

  export type EVPowerScheduleEntryType = {
    duration: number;
    power: number;
    customData?: CustomDataType;
  };

  export type EVPowerScheduleType = {
    evPowerScheduleEntries: EVPowerScheduleEntryType[];
    timeAnchor: string;
    customData?: CustomDataType;
  };

  export type EVPriceRuleType = {
    energyFee: number;
    powerRangeStart: number;
    customData?: CustomDataType;
  };

  export type V2XChargingParametersType = {
    minChargePower?: number;
    minChargePower_L2?: number;
    minChargePower_L3?: number;
    maxChargePower?: number;
    maxChargePower_L2?: number;
    maxChargePower_L3?: number;
    minDischargePower?: number;
    minDischargePower_L2?: number;
    minDischargePower_L3?: number;
    maxDischargePower?: number;
    maxDischargePower_L2?: number;
    maxDischargePower_L3?: number;
    minChargeCurrent?: number;
    maxChargeCurrent?: number;
    minDischargeCurrent?: number;
    maxDischargeCurrent?: number;
    minVoltage?: number;
    maxVoltage?: number;
    evTargetEnergyRequest?: number;
    evMinEnergyRequest?: number;
    evMaxEnergyRequest?: number;
    evMinV2XEnergyRequest?: number;
    evMaxV2XEnergyRequest?: number;
    targetSoC?: number;
    customData?: CustomDataType;
  };

  export type NotifyEVChargingNeedsStatusEnumType = "Accepted" | "Rejected" | "Processing" | "NoChargingProfile";

  export type EventNotificationEnumType = "HardWiredNotification" | "HardWiredMonitor" | "PreconfiguredMonitor" | "CustomMonitor";

  export type EventTriggerEnumType = "Alerting" | "Delta" | "Periodic";

  export type EventDataType = {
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
    severity?: number;
    customData?: CustomDataType;
  };

  export type MonitorEnumType = "UpperThreshold" | "LowerThreshold" | "Delta" | "Periodic" | "PeriodicClockAligned" | "TargetDelta" | "TargetDeltaRelative";

  export type MonitoringDataType = {
    component: ComponentType;
    variable: VariableType;
    variableMonitoring: VariableMonitoringType[];
    customData?: CustomDataType;
  };

  export type VariableMonitoringType = {
    id: number;
    transaction: boolean;
    value: number;
    type: MonitorEnumType;
    severity: number;
    eventNotificationType: EventNotificationEnumType;
    customData?: CustomDataType;
  };

  export type DataEnumType = "string" | "decimal" | "integer" | "dateTime" | "boolean" | "OptionList" | "SequenceList" | "MemberList";

  export type MutabilityEnumType = "ReadOnly" | "WriteOnly" | "ReadWrite";

  export type ReportDataType = {
    component: ComponentType;
    variable: VariableType;
    variableAttribute: VariableAttributeType[];
    variableCharacteristics?: VariableCharacteristicsType;
    customData?: CustomDataType;
  };

  export type VariableAttributeType = {
    type?: AttributeEnumType;
    value?: string;
    mutability?: MutabilityEnumType;
    persistent?: boolean;
    constant?: boolean;
    customData?: CustomDataType;
  };

  export type VariableCharacteristicsType = {
    unit?: string;
    dataType: DataEnumType;
    minLimit?: number;
    maxLimit?: number;
    maxElements?: number;
    valuesList?: string;
    supportsMonitoring: boolean;
    customData?: CustomDataType;
  };

  export type PaymentStatusEnumType = "Settled" | "Canceled" | "Rejected" | "Failed";

  export type AddressType = {
    name: string;
    address1: string;
    address2?: string;
    city: string;
    postalCode?: string;
    country: string;
    customData?: CustomDataType;
  };

  export type PublishFirmwareStatusEnumType = "Idle" | "DownloadScheduled" | "Downloading" | "Downloaded" | "Published" | "DownloadFailed" | "DownloadPaused" | "InvalidChecksum" | "ChecksumVerified" | "PublishFailed";

  export type ChargingProfileStatusEnumType = "Accepted" | "Rejected";

  export type ChargingScheduleUpdateType = {
    limit?: number;
    limit_L2?: number;
    limit_L3?: number;
    dischargeLimit?: number;
    dischargeLimit_L2?: number;
    dischargeLimit_L3?: number;
    setpoint?: number;
    setpoint_L2?: number;
    setpoint_L3?: number;
    setpointReactive?: number;
    setpointReactive_L2?: number;
    setpointReactive_L3?: number;
    customData?: CustomDataType;
  };

  export type ChargingProfileKindEnumType = "Absolute" | "Recurring" | "Relative" | "Dynamic";

  export type RecurrencyKindEnumType = "Daily" | "Weekly";

  export type ChargingProfileType = {
    id: number;
    stackLevel: number;
    chargingProfilePurpose: ChargingProfilePurposeEnumType;
    chargingProfileKind: ChargingProfileKindEnumType;
    recurrencyKind?: RecurrencyKindEnumType;
    validFrom?: string;
    validTo?: string;
    transactionId?: string;
    maxOfflineDuration?: number;
    chargingSchedule: ChargingScheduleType[];
    invalidAfterOfflineDuration?: boolean;
    dynUpdateInterval?: number;
    dynUpdateTime?: string;
    priceScheduleSignature?: string;
    customData?: CustomDataType;
  };

  export type DERUnitEnumType = "Not_Applicable" | "PctMaxW" | "PctMaxVar" | "PctWAvail" | "PctVarAvail" | "PctEffectiveV";

  export type PowerDuringCessationEnumType = "Active" | "Reactive";

  export type DERCurveGetType = {
    curve: DERCurveType;
    id: string;
    curveType: DERControlEnumType;
    isDefault: boolean;
    isSuperseded: boolean;
    customData?: CustomDataType;
  };

  export type DERCurvePointsType = {
    x: number;
    y: number;
    customData?: CustomDataType;
  };

  export type DERCurveType = {
    curveData: DERCurvePointsType[];
    hysteresis?: HysteresisType;
    priority: number;
    reactivePowerParams?: ReactivePowerParamsType;
    voltageParams?: VoltageParamsType;
    yUnit: DERUnitEnumType;
    responseTime?: number;
    startTime?: string;
    duration?: number;
    customData?: CustomDataType;
  };

  export type EnterServiceGetType = {
    enterService: EnterServiceType;
    id: string;
    customData?: CustomDataType;
  };

  export type EnterServiceType = {
    priority: number;
    highVoltage: number;
    lowVoltage: number;
    highFreq: number;
    lowFreq: number;
    delay?: number;
    randomDelay?: number;
    rampRate?: number;
    customData?: CustomDataType;
  };

  export type FixedPFGetType = {
    fixedPF: FixedPFType;
    id: string;
    isDefault: boolean;
    isSuperseded: boolean;
    customData?: CustomDataType;
  };

  export type FixedPFType = {
    priority: number;
    displacement: number;
    excitation: boolean;
    startTime?: string;
    duration?: number;
    customData?: CustomDataType;
  };

  export type FixedVarGetType = {
    fixedVar: FixedVarType;
    id: string;
    isDefault: boolean;
    isSuperseded: boolean;
    customData?: CustomDataType;
  };

  export type FixedVarType = {
    priority: number;
    setpoint: number;
    unit: DERUnitEnumType;
    startTime?: string;
    duration?: number;
    customData?: CustomDataType;
  };

  export type FreqDroopGetType = {
    freqDroop: FreqDroopType;
    id: string;
    isDefault: boolean;
    isSuperseded: boolean;
    customData?: CustomDataType;
  };

  export type FreqDroopType = {
    priority: number;
    overFreq: number;
    underFreq: number;
    overDroop: number;
    underDroop: number;
    responseTime: number;
    startTime?: string;
    duration?: number;
    customData?: CustomDataType;
  };

  export type GradientGetType = {
    gradient: GradientType;
    id: string;
    customData?: CustomDataType;
  };

  export type GradientType = {
    priority: number;
    gradient: number;
    softGradient: number;
    customData?: CustomDataType;
  };

  export type HysteresisType = {
    hysteresisHigh?: number;
    hysteresisLow?: number;
    hysteresisDelay?: number;
    hysteresisGradient?: number;
    customData?: CustomDataType;
  };

  export type LimitMaxDischargeGetType = {
    id: string;
    isDefault: boolean;
    isSuperseded: boolean;
    limitMaxDischarge: LimitMaxDischargeType;
    customData?: CustomDataType;
  };

  export type LimitMaxDischargeType = {
    priority: number;
    pctMaxDischargePower?: number;
    powerMonitoringMustTrip?: DERCurveType;
    startTime?: string;
    duration?: number;
    customData?: CustomDataType;
  };

  export type ReactivePowerParamsType = {
    vRef?: number;
    autonomousVRefEnable?: boolean;
    autonomousVRefTimeConstant?: number;
    customData?: CustomDataType;
  };

  export type VoltageParamsType = {
    hv10MinMeanValue?: number;
    hv10MinMeanTripDelay?: number;
    powerDuringCessation?: PowerDuringCessationEnumType;
    customData?: CustomDataType;
  };

  export type RequestStartStopStatusEnumType = "Accepted" | "Rejected";

  export type ReservationUpdateStatusEnumType = "Expired" | "Removed" | "NoTransaction";

  export type ReserveNowStatusEnumType = "Accepted" | "Faulted" | "Occupied" | "Rejected" | "Unavailable";

  export type ResetEnumType = "Immediate" | "OnIdle" | "ImmediateAndResume";

  export type ResetStatusEnumType = "Accepted" | "Rejected" | "Scheduled";

  export type UpdateEnumType = "Differential" | "Full";

  export type AuthorizationData = {
    idToken: IdTokenType;
    idTokenInfo?: IdTokenInfoType;
    customData?: CustomDataType;
  };

  export type SendLocalListStatusEnumType = "Accepted" | "Failed" | "VersionMismatch";

  export type TariffSetStatusEnumType = "Accepted" | "Rejected" | "TooManyElements" | "ConditionNotSupported" | "DuplicateTariffId";

  export type DisplayMessageStatusEnumType = "Accepted" | "NotSupportedMessageFormat" | "Rejected" | "NotSupportedPriority" | "NotSupportedState" | "UnknownTransaction" | "LanguageNotSupported";

  export type MonitoringBaseEnumType = "All" | "FactoryDefault" | "HardWiredOnly";

  export type APNAuthenticationEnumType = "PAP" | "CHAP" | "NONE" | "AUTO";

  export type OCPPInterfaceEnumType = "Wired0" | "Wired1" | "Wired2" | "Wired3" | "Wireless0" | "Wireless1" | "Wireless2" | "Wireless3" | "Any";

  export type OCPPTransportEnumType = "SOAP" | "JSON";

  export type OCPPVersionEnumType = "OCPP12" | "OCPP15" | "OCPP16" | "OCPP20" | "OCPP201" | "OCPP21";

  export type VPNEnumType = "IKEv2" | "IPSec" | "L2TP" | "PPTP";

  export type APNType = {
    apn: string;
    apnUserName?: string;
    apnPassword?: string;
    simPin?: number;
    preferredNetwork?: string;
    useOnlyPreferredNetwork?: boolean;
    apnAuthentication: APNAuthenticationEnumType;
    customData?: CustomDataType;
  };

  export type NetworkConnectionProfileType = {
    apn?: APNType;
    ocppVersion?: OCPPVersionEnumType;
    ocppInterface: OCPPInterfaceEnumType;
    ocppTransport: OCPPTransportEnumType;
    messageTimeout: number;
    ocppCsmsUrl: string;
    securityProfile: number;
    identity?: string;
    basicAuthPassword?: string;
    vpn?: VPNType;
    customData?: CustomDataType;
  };

  export type VPNType = {
    server: string;
    user: string;
    group?: string;
    password: string;
    key: string;
    type: VPNEnumType;
    customData?: CustomDataType;
  };

  export type SetNetworkProfileStatusEnumType = "Accepted" | "Rejected" | "Failed";

  export type SetMonitoringDataType = {
    id?: number;
    periodicEventStream?: PeriodicEventStreamParamsType;
    transaction?: boolean;
    value: number;
    type: MonitorEnumType;
    severity: number;
    component: ComponentType;
    variable: VariableType;
    customData?: CustomDataType;
  };

  export type SetMonitoringStatusEnumType = "Accepted" | "UnknownComponent" | "UnknownVariable" | "UnsupportedMonitorType" | "Rejected" | "Duplicate";

  export type SetMonitoringResultType = {
    id?: number;
    statusInfo?: StatusInfoType;
    status: SetMonitoringStatusEnumType;
    type: MonitorEnumType;
    component: ComponentType;
    variable: VariableType;
    severity: number;
    customData?: CustomDataType;
  };

  export type SetVariableDataType = {
    attributeType?: AttributeEnumType;
    attributeValue: string;
    component: ComponentType;
    variable: VariableType;
    customData?: CustomDataType;
  };

  export type SetVariableStatusEnumType = "Accepted" | "Rejected" | "UnknownComponent" | "UnknownVariable" | "NotSupportedAttributeType" | "RebootRequired";

  export type SetVariableResultType = {
    attributeType?: AttributeEnumType;
    attributeStatus: SetVariableStatusEnumType;
    attributeStatusInfo?: StatusInfoType;
    component: ComponentType;
    variable: VariableType;
    customData?: CustomDataType;
  };

  export type ConnectorStatusEnumType = "Available" | "Occupied" | "Reserved" | "Unavailable" | "Faulted";

  export type ChargingStateEnumType = "EVConnected" | "Charging" | "SuspendedEV" | "SuspendedEVSE" | "Idle";

  export type CostDimensionEnumType = "Energy" | "MaxCurrent" | "MinCurrent" | "MaxPower" | "MinPower" | "IdleTIme" | "ChargingTime";

  export type PreconditioningStatusEnumType = "Unknown" | "Ready" | "NotReady" | "Preconditioning";

  export type ReasonEnumType = "DeAuthorized" | "EmergencyStop" | "EnergyLimitReached" | "EVDisconnected" | "GroundFault" | "ImmediateReset" | "MasterPass" | "Local" | "LocalOutOfCredit" | "Other" | "OvercurrentFault" | "PowerLoss" | "PowerQuality" | "Reboot" | "Remote" | "SOCLimitReached" | "StoppedByEV" | "TimeLimitReached" | "Timeout" | "ReqEnergyTransferRejected";

  export type TariffCostEnumType = "NormalCost" | "MinCost" | "MaxCost";

  export type TransactionEventEnumType = "Ended" | "Started" | "Updated";

  export type TriggerReasonEnumType = "AbnormalCondition" | "Authorized" | "CablePluggedIn" | "ChargingRateChanged" | "ChargingStateChanged" | "CostLimitReached" | "Deauthorized" | "EnergyLimitReached" | "EVCommunicationLost" | "EVConnectTimeout" | "EVDeparted" | "EVDetected" | "LimitSet" | "MeterValueClock" | "MeterValuePeriodic" | "OperationModeChanged" | "RemoteStart" | "RemoteStop" | "ResetCommand" | "RunningCost" | "SignedDataReceived" | "SoCLimitReached" | "StopAuthorized" | "TariffChanged" | "TariffNotAccepted" | "TimeLimitReached" | "Trigger" | "TxResumed" | "UnlockCommand";

  export type ChargingPeriodType = {
    dimensions?: CostDimensionType[];
    tariffId?: string;
    startPeriod: string;
    customData?: CustomDataType;
  };

  export type CostDetailsType = {
    chargingPeriods?: ChargingPeriodType[];
    totalCost: TotalCostType;
    totalUsage: TotalUsageType;
    failureToCalculate?: boolean;
    failureReason?: string;
    customData?: CustomDataType;
  };

  export type CostDimensionType = {
    type: CostDimensionEnumType;
    volume: number;
    customData?: CustomDataType;
  };

  export type TotalCostType = {
    currency: string;
    typeOfCost: TariffCostEnumType;
    fixed?: PriceType;
    energy?: PriceType;
    chargingTime?: PriceType;
    idleTime?: PriceType;
    reservationTime?: PriceType;
    reservationFixed?: PriceType;
    total: TotalPriceType;
    customData?: CustomDataType;
  };

  export type TotalPriceType = {
    exclTax?: number;
    inclTax?: number;
    customData?: CustomDataType;
  };

  export type TotalUsageType = {
    energy: number;
    chargingTime: number;
    idleTime: number;
    reservationTime?: number;
    customData?: CustomDataType;
  };

  export type TransactionLimitType = {
    maxCost?: number;
    maxEnergy?: number;
    maxTime?: number;
    maxSoC?: number;
    customData?: CustomDataType;
  };

  export type TransactionType = {
    transactionId: string;
    chargingState?: ChargingStateEnumType;
    timeSpentCharging?: number;
    stoppedReason?: ReasonEnumType;
    remoteStartId?: number;
    operationMode?: OperationModeEnumType;
    tariffId?: string;
    transactionLimit?: TransactionLimitType;
    customData?: CustomDataType;
  };

  export type MessageTriggerEnumType = "BootNotification" | "LogStatusNotification" | "FirmwareStatusNotification" | "Heartbeat" | "MeterValues" | "SignChargingStationCertificate" | "SignV2GCertificate" | "SignV2G20Certificate" | "StatusNotification" | "TransactionEvent" | "SignCombinedCertificate" | "PublishFirmwareStatusNotification" | "CustomTrigger";

  export type TriggerMessageStatusEnumType = "Accepted" | "Rejected" | "NotImplemented";

  export type UnlockStatusEnumType = "Unlocked" | "UnlockFailed" | "OngoingAuthorizedTransaction" | "UnknownConnector";

  export type UnpublishFirmwareStatusEnumType = "DownloadOngoing" | "NoFirmware" | "Unpublished";

  export type FirmwareType = {
    location: string;
    retrieveDateTime: string;
    installDateTime?: string;
    signingCertificate?: string;
    signature?: string;
    customData?: CustomDataType;
  };

  export type UpdateFirmwareStatusEnumType = "Accepted" | "Rejected" | "AcceptedCanceled" | "InvalidCertificate" | "RevokedCertificate";

  export type PriorityChargingStatusEnumType = "Accepted" | "Rejected" | "NoProfile";

  export type StreamDataElementType = {
    t: number;
    v: string;
    customData?: CustomDataType;
  };

  // ═══ Method Types ═══

  export type AdjustPeriodicEventStreamRequest = {
    id: number;
    params: PeriodicEventStreamParamsType;
    customData?: CustomDataType;
  };

  export type AdjustPeriodicEventStreamResponse = {
    status: GenericStatusEnumType;
    statusInfo?: StatusInfoType;
    customData?: CustomDataType;
  };

  export type AFRRSignalRequest = {
    timestamp: string;
    signal: number;
    customData?: CustomDataType;
  };

  export type AFRRSignalResponse = {
    status: GenericStatusEnumType;
    statusInfo?: StatusInfoType;
    customData?: CustomDataType;
  };

  export type AuthorizeRequest = {
    idToken: IdTokenType;
    certificate?: string;
    iso15118CertificateHashData?: OCSPRequestDataType[];
    customData?: CustomDataType;
  };

  export type AuthorizeResponse = {
    idTokenInfo: IdTokenInfoType;
    certificateStatus?: AuthorizeCertificateStatusEnumType;
    allowedEnergyTransfer?: EnergyTransferModeEnumType[];
    tariff?: TariffType;
    customData?: CustomDataType;
  };

  export type BatterySwapRequest = {
    batteryData: BatteryDataType[];
    eventType: BatterySwapEventEnumType;
    idToken: IdTokenType;
    requestId: number;
    customData?: CustomDataType;
  };

  export type BatterySwapResponse = {
    customData?: CustomDataType;
  };

  export type BootNotificationRequest = {
    chargingStation: ChargingStationType;
    reason: BootReasonEnumType;
    customData?: CustomDataType;
  };

  export type BootNotificationResponse = {
    currentTime: string;
    interval: number;
    status: RegistrationStatusEnumType;
    statusInfo?: StatusInfoType;
    customData?: CustomDataType;
  };

  export type CancelReservationRequest = {
    reservationId: number;
    customData?: CustomDataType;
  };

  export type CancelReservationResponse = {
    status: CancelReservationStatusEnumType;
    statusInfo?: StatusInfoType;
    customData?: CustomDataType;
  };

  export type CertificateSignedRequest = {
    certificateChain: string;
    certificateType?: CertificateSigningUseEnumType;
    requestId?: number;
    customData?: CustomDataType;
  };

  export type CertificateSignedResponse = {
    status: CertificateSignedStatusEnumType;
    statusInfo?: StatusInfoType;
    customData?: CustomDataType;
  };

  export type ChangeAvailabilityRequest = {
    evse?: EVSEType;
    operationalStatus: OperationalStatusEnumType;
    customData?: CustomDataType;
  };

  export type ChangeAvailabilityResponse = {
    status: ChangeAvailabilityStatusEnumType;
    statusInfo?: StatusInfoType;
    customData?: CustomDataType;
  };

  export type ChangeTransactionTariffRequest = {
    tariff: TariffType;
    transactionId: string;
    customData?: CustomDataType;
  };

  export type ChangeTransactionTariffResponse = {
    status: TariffChangeStatusEnumType;
    statusInfo?: StatusInfoType;
    customData?: CustomDataType;
  };

  export type ClearCacheRequest = {
    customData?: CustomDataType;
  };

  export type ClearCacheResponse = {
    status: ClearCacheStatusEnumType;
    statusInfo?: StatusInfoType;
    customData?: CustomDataType;
  };

  export type ClearChargingProfileRequest = {
    chargingProfileId?: number;
    chargingProfileCriteria?: ClearChargingProfileType;
    customData?: CustomDataType;
  };

  export type ClearChargingProfileResponse = {
    status: ClearChargingProfileStatusEnumType;
    statusInfo?: StatusInfoType;
    customData?: CustomDataType;
  };

  export type ClearDERControlRequest = {
    isDefault: boolean;
    controlType?: DERControlEnumType;
    controlId?: string;
    customData?: CustomDataType;
  };

  export type ClearDERControlResponse = {
    status: DERControlStatusEnumType;
    statusInfo?: StatusInfoType;
    customData?: CustomDataType;
  };

  export type ClearDisplayMessageRequest = {
    id: number;
    customData?: CustomDataType;
  };

  export type ClearDisplayMessageResponse = {
    status: ClearMessageStatusEnumType;
    statusInfo?: StatusInfoType;
    customData?: CustomDataType;
  };

  export type ClearedChargingLimitRequest = {
    chargingLimitSource: string;
    evseId?: number;
    customData?: CustomDataType;
  };

  export type ClearedChargingLimitResponse = {
    customData?: CustomDataType;
  };

  export type ClearTariffsRequest = {
    tariffIds?: string[];
    evseId?: number;
    customData?: CustomDataType;
  };

  export type ClearTariffsResponse = {
    clearTariffsResult: ClearTariffsResultType[];
    customData?: CustomDataType;
  };

  export type ClearVariableMonitoringRequest = {
    id: number[];
    customData?: CustomDataType;
  };

  export type ClearVariableMonitoringResponse = {
    clearMonitoringResult: ClearMonitoringResultType[];
    customData?: CustomDataType;
  };

  export type ClosePeriodicEventStreamRequest = {
    id: number;
    customData?: CustomDataType;
  };

  export type ClosePeriodicEventStreamResponse = {
    customData?: CustomDataType;
  };

  export type CostUpdatedRequest = {
    totalCost: number;
    transactionId: string;
    customData?: CustomDataType;
  };

  export type CostUpdatedResponse = {
    customData?: CustomDataType;
  };

  export type CustomerInformationRequest = {
    customerCertificate?: CertificateHashDataType;
    idToken?: IdTokenType;
    requestId: number;
    report: boolean;
    clear: boolean;
    customerIdentifier?: string;
    customData?: CustomDataType;
  };

  export type CustomerInformationResponse = {
    status: CustomerInformationStatusEnumType;
    statusInfo?: StatusInfoType;
    customData?: CustomDataType;
  };

  export type DataTransferRequest = {
    messageId?: string;
    data?: JsonValue;
    vendorId: string;
    customData?: CustomDataType;
  };

  export type DataTransferResponse = {
    status: DataTransferStatusEnumType;
    statusInfo?: StatusInfoType;
    data?: JsonValue;
    customData?: CustomDataType;
  };

  export type DeleteCertificateRequest = {
    certificateHashData: CertificateHashDataType;
    customData?: CustomDataType;
  };

  export type DeleteCertificateResponse = {
    status: DeleteCertificateStatusEnumType;
    statusInfo?: StatusInfoType;
    customData?: CustomDataType;
  };

  export type FirmwareStatusNotificationRequest = {
    status: FirmwareStatusEnumType;
    requestId?: number;
    statusInfo?: StatusInfoType;
    customData?: CustomDataType;
  };

  export type FirmwareStatusNotificationResponse = {
    customData?: CustomDataType;
  };

  export type Get15118EVCertificateRequest = {
    iso15118SchemaVersion: string;
    action: CertificateActionEnumType;
    exiRequest: string;
    maximumContractCertificateChains?: number;
    prioritizedEMAIDs?: string[];
    customData?: CustomDataType;
  };

  export type Get15118EVCertificateResponse = {
    status: Iso15118EVCertificateStatusEnumType;
    statusInfo?: StatusInfoType;
    exiResponse: string;
    remainingContracts?: number;
    customData?: CustomDataType;
  };

  export type GetBaseReportRequest = {
    requestId: number;
    reportBase: ReportBaseEnumType;
    customData?: CustomDataType;
  };

  export type GetBaseReportResponse = {
    status: GenericDeviceModelStatusEnumType;
    statusInfo?: StatusInfoType;
    customData?: CustomDataType;
  };

  export type GetCertificateChainStatusRequest = {
    certificateStatusRequests: CertificateStatusRequestInfoType[];
    customData?: CustomDataType;
  };

  export type GetCertificateChainStatusResponse = {
    certificateStatus: CertificateStatusType[];
    customData?: CustomDataType;
  };

  export type GetCertificateStatusRequest = {
    ocspRequestData: OCSPRequestDataType;
    customData?: CustomDataType;
  };

  export type GetCertificateStatusResponse = {
    status: GetCertificateStatusEnumType;
    statusInfo?: StatusInfoType;
    ocspResult?: string;
    customData?: CustomDataType;
  };

  export type GetChargingProfilesRequest = {
    requestId: number;
    evseId?: number;
    chargingProfile: ChargingProfileCriterionType;
    customData?: CustomDataType;
  };

  export type GetChargingProfilesResponse = {
    status: GetChargingProfileStatusEnumType;
    statusInfo?: StatusInfoType;
    customData?: CustomDataType;
  };

  export type GetCompositeScheduleRequest = {
    duration: number;
    chargingRateUnit?: ChargingRateUnitEnumType;
    evseId: number;
    customData?: CustomDataType;
  };

  export type GetCompositeScheduleResponse = {
    status: GenericStatusEnumType;
    statusInfo?: StatusInfoType;
    schedule?: CompositeScheduleType;
    customData?: CustomDataType;
  };

  export type GetDERControlRequest = {
    requestId: number;
    isDefault?: boolean;
    controlType?: DERControlEnumType;
    controlId?: string;
    customData?: CustomDataType;
  };

  export type GetDERControlResponse = {
    status: DERControlStatusEnumType;
    statusInfo?: StatusInfoType;
    customData?: CustomDataType;
  };

  export type GetDisplayMessagesRequest = {
    id?: number[];
    requestId: number;
    priority?: MessagePriorityEnumType;
    state?: MessageStateEnumType;
    customData?: CustomDataType;
  };

  export type GetDisplayMessagesResponse = {
    status: GetDisplayMessagesStatusEnumType;
    statusInfo?: StatusInfoType;
    customData?: CustomDataType;
  };

  export type GetInstalledCertificateIdsRequest = {
    certificateType?: GetCertificateIdUseEnumType[];
    customData?: CustomDataType;
  };

  export type GetInstalledCertificateIdsResponse = {
    status: GetInstalledCertificateStatusEnumType;
    statusInfo?: StatusInfoType;
    certificateHashDataChain?: CertificateHashDataChainType[];
    customData?: CustomDataType;
  };

  export type GetLocalListVersionRequest = {
    customData?: CustomDataType;
  };

  export type GetLocalListVersionResponse = {
    versionNumber: number;
    customData?: CustomDataType;
  };

  export type GetLogRequest = {
    log: LogParametersType;
    logType: LogEnumType;
    requestId: number;
    retries?: number;
    retryInterval?: number;
    customData?: CustomDataType;
  };

  export type GetLogResponse = {
    status: LogStatusEnumType;
    statusInfo?: StatusInfoType;
    filename?: string;
    customData?: CustomDataType;
  };

  export type GetMonitoringReportRequest = {
    componentVariable?: ComponentVariableType[];
    requestId: number;
    monitoringCriteria?: MonitoringCriterionEnumType[];
    customData?: CustomDataType;
  };

  export type GetMonitoringReportResponse = {
    status: GenericDeviceModelStatusEnumType;
    statusInfo?: StatusInfoType;
    customData?: CustomDataType;
  };

  export type GetPeriodicEventStreamRequest = {
    customData?: CustomDataType;
  };

  export type GetPeriodicEventStreamResponse = {
    constantStreamData?: ConstantStreamDataType[];
    customData?: CustomDataType;
  };

  export type GetReportRequest = {
    componentVariable?: ComponentVariableType[];
    requestId: number;
    componentCriteria?: ComponentCriterionEnumType[];
    customData?: CustomDataType;
  };

  export type GetReportResponse = {
    status: GenericDeviceModelStatusEnumType;
    statusInfo?: StatusInfoType;
    customData?: CustomDataType;
  };

  export type GetTariffsRequest = {
    evseId: number;
    customData?: CustomDataType;
  };

  export type GetTariffsResponse = {
    status: TariffGetStatusEnumType;
    statusInfo?: StatusInfoType;
    tariffAssignments?: TariffAssignmentType[];
    customData?: CustomDataType;
  };

  export type GetTransactionStatusRequest = {
    transactionId?: string;
    customData?: CustomDataType;
  };

  export type GetTransactionStatusResponse = {
    ongoingIndicator?: boolean;
    messagesInQueue: boolean;
    customData?: CustomDataType;
  };

  export type GetVariablesRequest = {
    getVariableData: GetVariableDataType[];
    customData?: CustomDataType;
  };

  export type GetVariablesResponse = {
    getVariableResult: GetVariableResultType[];
    customData?: CustomDataType;
  };

  export type HeartbeatRequest = {
    customData?: CustomDataType;
  };

  export type HeartbeatResponse = {
    currentTime: string;
    customData?: CustomDataType;
  };

  export type InstallCertificateRequest = {
    certificateType: InstallCertificateUseEnumType;
    certificate: string;
    customData?: CustomDataType;
  };

  export type InstallCertificateResponse = {
    status: InstallCertificateStatusEnumType;
    statusInfo?: StatusInfoType;
    customData?: CustomDataType;
  };

  export type LogStatusNotificationRequest = {
    status: UploadLogStatusEnumType;
    requestId?: number;
    statusInfo?: StatusInfoType;
    customData?: CustomDataType;
  };

  export type LogStatusNotificationResponse = {
    customData?: CustomDataType;
  };

  export type MeterValuesRequest = {
    evseId: number;
    meterValue: MeterValueType[];
    customData?: CustomDataType;
  };

  export type MeterValuesResponse = {
    customData?: CustomDataType;
  };

  export type NotifyAllowedEnergyTransferRequest = {
    transactionId: string;
    allowedEnergyTransfer: EnergyTransferModeEnumType[];
    customData?: CustomDataType;
  };

  export type NotifyAllowedEnergyTransferResponse = {
    status: NotifyAllowedEnergyTransferStatusEnumType;
    statusInfo?: StatusInfoType;
    customData?: CustomDataType;
  };

  export type NotifyChargingLimitRequest = {
    chargingSchedule?: ChargingScheduleType[];
    evseId?: number;
    chargingLimit: ChargingLimitType;
    customData?: CustomDataType;
  };

  export type NotifyChargingLimitResponse = {
    customData?: CustomDataType;
  };

  export type NotifyCustomerInformationRequest = {
    data: string;
    tbc?: boolean;
    seqNo: number;
    generatedAt: string;
    requestId: number;
    customData?: CustomDataType;
  };

  export type NotifyCustomerInformationResponse = {
    customData?: CustomDataType;
  };

  export type NotifyDERAlarmRequest = {
    controlType: DERControlEnumType;
    gridEventFault?: GridEventFaultEnumType;
    alarmEnded?: boolean;
    timestamp: string;
    extraInfo?: string;
    customData?: CustomDataType;
  };

  export type NotifyDERAlarmResponse = {
    customData?: CustomDataType;
  };

  export type NotifyDERStartStopRequest = {
    controlId: string;
    started: boolean;
    timestamp: string;
    supersededIds?: string[];
    customData?: CustomDataType;
  };

  export type NotifyDERStartStopResponse = {
    customData?: CustomDataType;
  };

  export type NotifyDisplayMessagesRequest = {
    messageInfo?: MessageInfoType[];
    requestId: number;
    tbc?: boolean;
    customData?: CustomDataType;
  };

  export type NotifyDisplayMessagesResponse = {
    customData?: CustomDataType;
  };

  export type NotifyEVChargingNeedsRequest = {
    evseId: number;
    maxScheduleTuples?: number;
    chargingNeeds: ChargingNeedsType;
    timestamp?: string;
    customData?: CustomDataType;
  };

  export type NotifyEVChargingNeedsResponse = {
    status: NotifyEVChargingNeedsStatusEnumType;
    statusInfo?: StatusInfoType;
    customData?: CustomDataType;
  };

  export type NotifyEVChargingScheduleRequest = {
    timeBase: string;
    chargingSchedule: ChargingScheduleType;
    evseId: number;
    selectedChargingScheduleId?: number;
    powerToleranceAcceptance?: boolean;
    customData?: CustomDataType;
  };

  export type NotifyEVChargingScheduleResponse = {
    status: GenericStatusEnumType;
    statusInfo?: StatusInfoType;
    customData?: CustomDataType;
  };

  export type NotifyEventRequest = {
    generatedAt: string;
    tbc?: boolean;
    seqNo: number;
    eventData: EventDataType[];
    customData?: CustomDataType;
  };

  export type NotifyEventResponse = {
    customData?: CustomDataType;
  };

  export type NotifyMonitoringReportRequest = {
    monitor?: MonitoringDataType[];
    requestId: number;
    tbc?: boolean;
    seqNo: number;
    generatedAt: string;
    customData?: CustomDataType;
  };

  export type NotifyMonitoringReportResponse = {
    customData?: CustomDataType;
  };

  export type NotifyPriorityChargingRequest = {
    transactionId: string;
    activated: boolean;
    customData?: CustomDataType;
  };

  export type NotifyPriorityChargingResponse = {
    customData?: CustomDataType;
  };

  export type NotifyReportRequest = {
    requestId: number;
    generatedAt: string;
    reportData?: ReportDataType[];
    tbc?: boolean;
    seqNo: number;
    customData?: CustomDataType;
  };

  export type NotifyReportResponse = {
    customData?: CustomDataType;
  };

  export type NotifySettlementRequest = {
    transactionId?: string;
    pspRef: string;
    status: PaymentStatusEnumType;
    statusInfo?: string;
    settlementAmount: number;
    settlementTime: string;
    receiptId?: string;
    receiptUrl?: string;
    vatCompany?: AddressType;
    vatNumber?: string;
    customData?: CustomDataType;
  };

  export type NotifySettlementResponse = {
    receiptUrl?: string;
    receiptId?: string;
    customData?: CustomDataType;
  };

  export type NotifyWebPaymentStartedRequest = {
    evseId: number;
    timeout: number;
    customData?: CustomDataType;
  };

  export type NotifyWebPaymentStartedResponse = {
    customData?: CustomDataType;
  };

  export type OpenPeriodicEventStreamRequest = {
    constantStreamData: ConstantStreamDataType;
    customData?: CustomDataType;
  };

  export type OpenPeriodicEventStreamResponse = {
    status: GenericStatusEnumType;
    statusInfo?: StatusInfoType;
    customData?: CustomDataType;
  };

  export type PublishFirmwareRequest = {
    location: string;
    retries?: number;
    checksum: string;
    requestId: number;
    retryInterval?: number;
    customData?: CustomDataType;
  };

  export type PublishFirmwareResponse = {
    status: GenericStatusEnumType;
    statusInfo?: StatusInfoType;
    customData?: CustomDataType;
  };

  export type PublishFirmwareStatusNotificationRequest = {
    status: PublishFirmwareStatusEnumType;
    location?: string[];
    requestId?: number;
    statusInfo?: StatusInfoType;
    customData?: CustomDataType;
  };

  export type PublishFirmwareStatusNotificationResponse = {
    customData?: CustomDataType;
  };

  export type PullDynamicScheduleUpdateRequest = {
    chargingProfileId: number;
    customData?: CustomDataType;
  };

  export type PullDynamicScheduleUpdateResponse = {
    scheduleUpdate?: ChargingScheduleUpdateType;
    status: ChargingProfileStatusEnumType;
    statusInfo?: StatusInfoType;
    customData?: CustomDataType;
  };

  export type ReportChargingProfilesRequest = {
    requestId: number;
    chargingLimitSource: string;
    chargingProfile: ChargingProfileType[];
    tbc?: boolean;
    evseId: number;
    customData?: CustomDataType;
  };

  export type ReportChargingProfilesResponse = {
    customData?: CustomDataType;
  };

  export type ReportDERControlRequest = {
    curve?: DERCurveGetType[];
    enterService?: EnterServiceGetType[];
    fixedPFAbsorb?: FixedPFGetType[];
    fixedPFInject?: FixedPFGetType[];
    fixedVar?: FixedVarGetType[];
    freqDroop?: FreqDroopGetType[];
    gradient?: GradientGetType[];
    limitMaxDischarge?: LimitMaxDischargeGetType[];
    requestId: number;
    tbc?: boolean;
    customData?: CustomDataType;
  };

  export type ReportDERControlResponse = {
    customData?: CustomDataType;
  };

  export type RequestBatterySwapRequest = {
    idToken: IdTokenType;
    requestId: number;
    customData?: CustomDataType;
  };

  export type RequestBatterySwapResponse = {
    status: GenericStatusEnumType;
    statusInfo?: StatusInfoType;
    customData?: CustomDataType;
  };

  export type RequestStartTransactionRequest = {
    evseId?: number;
    groupIdToken?: IdTokenType;
    idToken: IdTokenType;
    remoteStartId: number;
    chargingProfile?: ChargingProfileType;
    customData?: CustomDataType;
  };

  export type RequestStartTransactionResponse = {
    status: RequestStartStopStatusEnumType;
    statusInfo?: StatusInfoType;
    transactionId?: string;
    customData?: CustomDataType;
  };

  export type RequestStopTransactionRequest = {
    transactionId: string;
    customData?: CustomDataType;
  };

  export type RequestStopTransactionResponse = {
    status: RequestStartStopStatusEnumType;
    statusInfo?: StatusInfoType;
    customData?: CustomDataType;
  };

  export type ReservationStatusUpdateRequest = {
    reservationId: number;
    reservationUpdateStatus: ReservationUpdateStatusEnumType;
    customData?: CustomDataType;
  };

  export type ReservationStatusUpdateResponse = {
    customData?: CustomDataType;
  };

  export type ReserveNowRequest = {
    id: number;
    expiryDateTime: string;
    connectorType?: string;
    idToken: IdTokenType;
    evseId?: number;
    groupIdToken?: IdTokenType;
    customData?: CustomDataType;
  };

  export type ReserveNowResponse = {
    status: ReserveNowStatusEnumType;
    statusInfo?: StatusInfoType;
    customData?: CustomDataType;
  };

  export type ResetRequest = {
    type: ResetEnumType;
    evseId?: number;
    customData?: CustomDataType;
  };

  export type ResetResponse = {
    status: ResetStatusEnumType;
    statusInfo?: StatusInfoType;
    customData?: CustomDataType;
  };

  export type SecurityEventNotificationRequest = {
    type: string;
    timestamp: string;
    techInfo?: string;
    customData?: CustomDataType;
  };

  export type SecurityEventNotificationResponse = {
    customData?: CustomDataType;
  };

  export type SendLocalListRequest = {
    localAuthorizationList?: AuthorizationData[];
    versionNumber: number;
    updateType: UpdateEnumType;
    customData?: CustomDataType;
  };

  export type SendLocalListResponse = {
    status: SendLocalListStatusEnumType;
    statusInfo?: StatusInfoType;
    customData?: CustomDataType;
  };

  export type SetChargingProfileRequest = {
    evseId: number;
    chargingProfile: ChargingProfileType;
    customData?: CustomDataType;
  };

  export type SetChargingProfileResponse = {
    status: ChargingProfileStatusEnumType;
    statusInfo?: StatusInfoType;
    customData?: CustomDataType;
  };

  export type SetDefaultTariffRequest = {
    evseId: number;
    tariff: TariffType;
    customData?: CustomDataType;
  };

  export type SetDefaultTariffResponse = {
    status: TariffSetStatusEnumType;
    statusInfo?: StatusInfoType;
    customData?: CustomDataType;
  };

  export type SetDERControlRequest = {
    isDefault: boolean;
    controlId: string;
    controlType: DERControlEnumType;
    curve?: DERCurveType;
    enterService?: EnterServiceType;
    fixedPFAbsorb?: FixedPFType;
    fixedPFInject?: FixedPFType;
    fixedVar?: FixedVarType;
    freqDroop?: FreqDroopType;
    gradient?: GradientType;
    limitMaxDischarge?: LimitMaxDischargeType;
    customData?: CustomDataType;
  };

  export type SetDERControlResponse = {
    status: DERControlStatusEnumType;
    statusInfo?: StatusInfoType;
    supersededIds?: string[];
    customData?: CustomDataType;
  };

  export type SetDisplayMessageRequest = {
    message: MessageInfoType;
    customData?: CustomDataType;
  };

  export type SetDisplayMessageResponse = {
    status: DisplayMessageStatusEnumType;
    statusInfo?: StatusInfoType;
    customData?: CustomDataType;
  };

  export type SetMonitoringBaseRequest = {
    monitoringBase: MonitoringBaseEnumType;
    customData?: CustomDataType;
  };

  export type SetMonitoringBaseResponse = {
    status: GenericDeviceModelStatusEnumType;
    statusInfo?: StatusInfoType;
    customData?: CustomDataType;
  };

  export type SetMonitoringLevelRequest = {
    severity: number;
    customData?: CustomDataType;
  };

  export type SetMonitoringLevelResponse = {
    status: GenericStatusEnumType;
    statusInfo?: StatusInfoType;
    customData?: CustomDataType;
  };

  export type SetNetworkProfileRequest = {
    configurationSlot: number;
    connectionData: NetworkConnectionProfileType;
    customData?: CustomDataType;
  };

  export type SetNetworkProfileResponse = {
    status: SetNetworkProfileStatusEnumType;
    statusInfo?: StatusInfoType;
    customData?: CustomDataType;
  };

  export type SetVariableMonitoringRequest = {
    setMonitoringData: SetMonitoringDataType[];
    customData?: CustomDataType;
  };

  export type SetVariableMonitoringResponse = {
    setMonitoringResult: SetMonitoringResultType[];
    customData?: CustomDataType;
  };

  export type SetVariablesRequest = {
    setVariableData: SetVariableDataType[];
    customData?: CustomDataType;
  };

  export type SetVariablesResponse = {
    setVariableResult: SetVariableResultType[];
    customData?: CustomDataType;
  };

  export type SignCertificateRequest = {
    csr: string;
    certificateType?: CertificateSigningUseEnumType;
    hashRootCertificate?: CertificateHashDataType;
    requestId?: number;
    customData?: CustomDataType;
  };

  export type SignCertificateResponse = {
    status: GenericStatusEnumType;
    statusInfo?: StatusInfoType;
    customData?: CustomDataType;
  };

  export type StatusNotificationRequest = {
    timestamp: string;
    connectorStatus: ConnectorStatusEnumType;
    evseId: number;
    connectorId: number;
    customData?: CustomDataType;
  };

  export type StatusNotificationResponse = {
    customData?: CustomDataType;
  };

  export type TransactionEventRequest = {
    costDetails?: CostDetailsType;
    eventType: TransactionEventEnumType;
    meterValue?: MeterValueType[];
    timestamp: string;
    triggerReason: TriggerReasonEnumType;
    seqNo: number;
    offline?: boolean;
    numberOfPhasesUsed?: number;
    cableMaxCurrent?: number;
    reservationId?: number;
    preconditioningStatus?: PreconditioningStatusEnumType;
    evseSleep?: boolean;
    transactionInfo: TransactionType;
    evse?: EVSEType;
    idToken?: IdTokenType;
    customData?: CustomDataType;
  };

  export type TransactionEventResponse = {
    totalCost?: number;
    chargingPriority?: number;
    idTokenInfo?: IdTokenInfoType;
    transactionLimit?: TransactionLimitType;
    updatedPersonalMessage?: MessageContentType;
    updatedPersonalMessageExtra?: MessageContentType[];
    customData?: CustomDataType;
  };

  export type TriggerMessageRequest = {
    evse?: EVSEType;
    requestedMessage: MessageTriggerEnumType;
    customTrigger?: string;
    customData?: CustomDataType;
  };

  export type TriggerMessageResponse = {
    status: TriggerMessageStatusEnumType;
    statusInfo?: StatusInfoType;
    customData?: CustomDataType;
  };

  export type UnlockConnectorRequest = {
    evseId: number;
    connectorId: number;
    customData?: CustomDataType;
  };

  export type UnlockConnectorResponse = {
    status: UnlockStatusEnumType;
    statusInfo?: StatusInfoType;
    customData?: CustomDataType;
  };

  export type UnpublishFirmwareRequest = {
    checksum: string;
    customData?: CustomDataType;
  };

  export type UnpublishFirmwareResponse = {
    status: UnpublishFirmwareStatusEnumType;
    customData?: CustomDataType;
  };

  export type UpdateDynamicScheduleRequest = {
    chargingProfileId: number;
    scheduleUpdate: ChargingScheduleUpdateType;
    customData?: CustomDataType;
  };

  export type UpdateDynamicScheduleResponse = {
    status: ChargingProfileStatusEnumType;
    statusInfo?: StatusInfoType;
    customData?: CustomDataType;
  };

  export type UpdateFirmwareRequest = {
    retries?: number;
    retryInterval?: number;
    requestId: number;
    firmware: FirmwareType;
    customData?: CustomDataType;
  };

  export type UpdateFirmwareResponse = {
    status: UpdateFirmwareStatusEnumType;
    statusInfo?: StatusInfoType;
    customData?: CustomDataType;
  };

  export type UsePriorityChargingRequest = {
    transactionId: string;
    activate: boolean;
    customData?: CustomDataType;
  };

  export type UsePriorityChargingResponse = {
    status: PriorityChargingStatusEnumType;
    statusInfo?: StatusInfoType;
    customData?: CustomDataType;
  };

  export type VatNumberValidationRequest = {
    vatNumber: string;
    evseId?: number;
    customData?: CustomDataType;
  };

  export type VatNumberValidationResponse = {
    company?: AddressType;
    statusInfo?: StatusInfoType;
    vatNumber: string;
    evseId?: number;
    status: GenericStatusEnumType;
    customData?: CustomDataType;
  };

  export type NotifyPeriodicEventStream = {
    data: StreamDataElementType[];
    id: number;
    pending: number;
    basetime: string;
    customData?: CustomDataType;
  };

  export type OCPP21Methods = OCPP21MethodsMap;
  export type OCPP21SendMethods = OCPP21SendMethodsMap;
}

type OCPP21MethodsMap = OCPP21Methods;
type OCPP21SendMethodsMap = OCPP21SendMethods;

// ═══ Method Map ═══

export interface OCPP21Methods {
  AdjustPeriodicEventStream: { request: OCPP21.AdjustPeriodicEventStreamRequest; response: OCPP21.AdjustPeriodicEventStreamResponse };
  AFRRSignal: { request: OCPP21.AFRRSignalRequest; response: OCPP21.AFRRSignalResponse };
  Authorize: { request: OCPP21.AuthorizeRequest; response: OCPP21.AuthorizeResponse };
  BatterySwap: { request: OCPP21.BatterySwapRequest; response: OCPP21.BatterySwapResponse };
  BootNotification: { request: OCPP21.BootNotificationRequest; response: OCPP21.BootNotificationResponse };
  CancelReservation: { request: OCPP21.CancelReservationRequest; response: OCPP21.CancelReservationResponse };
  CertificateSigned: { request: OCPP21.CertificateSignedRequest; response: OCPP21.CertificateSignedResponse };
  ChangeAvailability: { request: OCPP21.ChangeAvailabilityRequest; response: OCPP21.ChangeAvailabilityResponse };
  ChangeTransactionTariff: { request: OCPP21.ChangeTransactionTariffRequest; response: OCPP21.ChangeTransactionTariffResponse };
  ClearCache: { request: OCPP21.ClearCacheRequest; response: OCPP21.ClearCacheResponse };
  ClearChargingProfile: { request: OCPP21.ClearChargingProfileRequest; response: OCPP21.ClearChargingProfileResponse };
  ClearDERControl: { request: OCPP21.ClearDERControlRequest; response: OCPP21.ClearDERControlResponse };
  ClearDisplayMessage: { request: OCPP21.ClearDisplayMessageRequest; response: OCPP21.ClearDisplayMessageResponse };
  ClearedChargingLimit: { request: OCPP21.ClearedChargingLimitRequest; response: OCPP21.ClearedChargingLimitResponse };
  ClearTariffs: { request: OCPP21.ClearTariffsRequest; response: OCPP21.ClearTariffsResponse };
  ClearVariableMonitoring: { request: OCPP21.ClearVariableMonitoringRequest; response: OCPP21.ClearVariableMonitoringResponse };
  ClosePeriodicEventStream: { request: OCPP21.ClosePeriodicEventStreamRequest; response: OCPP21.ClosePeriodicEventStreamResponse };
  CostUpdated: { request: OCPP21.CostUpdatedRequest; response: OCPP21.CostUpdatedResponse };
  CustomerInformation: { request: OCPP21.CustomerInformationRequest; response: OCPP21.CustomerInformationResponse };
  DataTransfer: { request: OCPP21.DataTransferRequest; response: OCPP21.DataTransferResponse };
  DeleteCertificate: { request: OCPP21.DeleteCertificateRequest; response: OCPP21.DeleteCertificateResponse };
  FirmwareStatusNotification: { request: OCPP21.FirmwareStatusNotificationRequest; response: OCPP21.FirmwareStatusNotificationResponse };
  Get15118EVCertificate: { request: OCPP21.Get15118EVCertificateRequest; response: OCPP21.Get15118EVCertificateResponse };
  GetBaseReport: { request: OCPP21.GetBaseReportRequest; response: OCPP21.GetBaseReportResponse };
  GetCertificateChainStatus: { request: OCPP21.GetCertificateChainStatusRequest; response: OCPP21.GetCertificateChainStatusResponse };
  GetCertificateStatus: { request: OCPP21.GetCertificateStatusRequest; response: OCPP21.GetCertificateStatusResponse };
  GetChargingProfiles: { request: OCPP21.GetChargingProfilesRequest; response: OCPP21.GetChargingProfilesResponse };
  GetCompositeSchedule: { request: OCPP21.GetCompositeScheduleRequest; response: OCPP21.GetCompositeScheduleResponse };
  GetDERControl: { request: OCPP21.GetDERControlRequest; response: OCPP21.GetDERControlResponse };
  GetDisplayMessages: { request: OCPP21.GetDisplayMessagesRequest; response: OCPP21.GetDisplayMessagesResponse };
  GetInstalledCertificateIds: { request: OCPP21.GetInstalledCertificateIdsRequest; response: OCPP21.GetInstalledCertificateIdsResponse };
  GetLocalListVersion: { request: OCPP21.GetLocalListVersionRequest; response: OCPP21.GetLocalListVersionResponse };
  GetLog: { request: OCPP21.GetLogRequest; response: OCPP21.GetLogResponse };
  GetMonitoringReport: { request: OCPP21.GetMonitoringReportRequest; response: OCPP21.GetMonitoringReportResponse };
  GetPeriodicEventStream: { request: OCPP21.GetPeriodicEventStreamRequest; response: OCPP21.GetPeriodicEventStreamResponse };
  GetReport: { request: OCPP21.GetReportRequest; response: OCPP21.GetReportResponse };
  GetTariffs: { request: OCPP21.GetTariffsRequest; response: OCPP21.GetTariffsResponse };
  GetTransactionStatus: { request: OCPP21.GetTransactionStatusRequest; response: OCPP21.GetTransactionStatusResponse };
  GetVariables: { request: OCPP21.GetVariablesRequest; response: OCPP21.GetVariablesResponse };
  Heartbeat: { request: OCPP21.HeartbeatRequest; response: OCPP21.HeartbeatResponse };
  InstallCertificate: { request: OCPP21.InstallCertificateRequest; response: OCPP21.InstallCertificateResponse };
  LogStatusNotification: { request: OCPP21.LogStatusNotificationRequest; response: OCPP21.LogStatusNotificationResponse };
  MeterValues: { request: OCPP21.MeterValuesRequest; response: OCPP21.MeterValuesResponse };
  NotifyAllowedEnergyTransfer: { request: OCPP21.NotifyAllowedEnergyTransferRequest; response: OCPP21.NotifyAllowedEnergyTransferResponse };
  NotifyChargingLimit: { request: OCPP21.NotifyChargingLimitRequest; response: OCPP21.NotifyChargingLimitResponse };
  NotifyCustomerInformation: { request: OCPP21.NotifyCustomerInformationRequest; response: OCPP21.NotifyCustomerInformationResponse };
  NotifyDERAlarm: { request: OCPP21.NotifyDERAlarmRequest; response: OCPP21.NotifyDERAlarmResponse };
  NotifyDERStartStop: { request: OCPP21.NotifyDERStartStopRequest; response: OCPP21.NotifyDERStartStopResponse };
  NotifyDisplayMessages: { request: OCPP21.NotifyDisplayMessagesRequest; response: OCPP21.NotifyDisplayMessagesResponse };
  NotifyEVChargingNeeds: { request: OCPP21.NotifyEVChargingNeedsRequest; response: OCPP21.NotifyEVChargingNeedsResponse };
  NotifyEVChargingSchedule: { request: OCPP21.NotifyEVChargingScheduleRequest; response: OCPP21.NotifyEVChargingScheduleResponse };
  NotifyEvent: { request: OCPP21.NotifyEventRequest; response: OCPP21.NotifyEventResponse };
  NotifyMonitoringReport: { request: OCPP21.NotifyMonitoringReportRequest; response: OCPP21.NotifyMonitoringReportResponse };
  NotifyPriorityCharging: { request: OCPP21.NotifyPriorityChargingRequest; response: OCPP21.NotifyPriorityChargingResponse };
  NotifyReport: { request: OCPP21.NotifyReportRequest; response: OCPP21.NotifyReportResponse };
  NotifySettlement: { request: OCPP21.NotifySettlementRequest; response: OCPP21.NotifySettlementResponse };
  NotifyWebPaymentStarted: { request: OCPP21.NotifyWebPaymentStartedRequest; response: OCPP21.NotifyWebPaymentStartedResponse };
  OpenPeriodicEventStream: { request: OCPP21.OpenPeriodicEventStreamRequest; response: OCPP21.OpenPeriodicEventStreamResponse };
  PublishFirmware: { request: OCPP21.PublishFirmwareRequest; response: OCPP21.PublishFirmwareResponse };
  PublishFirmwareStatusNotification: { request: OCPP21.PublishFirmwareStatusNotificationRequest; response: OCPP21.PublishFirmwareStatusNotificationResponse };
  PullDynamicScheduleUpdate: { request: OCPP21.PullDynamicScheduleUpdateRequest; response: OCPP21.PullDynamicScheduleUpdateResponse };
  ReportChargingProfiles: { request: OCPP21.ReportChargingProfilesRequest; response: OCPP21.ReportChargingProfilesResponse };
  ReportDERControl: { request: OCPP21.ReportDERControlRequest; response: OCPP21.ReportDERControlResponse };
  RequestBatterySwap: { request: OCPP21.RequestBatterySwapRequest; response: OCPP21.RequestBatterySwapResponse };
  RequestStartTransaction: { request: OCPP21.RequestStartTransactionRequest; response: OCPP21.RequestStartTransactionResponse };
  RequestStopTransaction: { request: OCPP21.RequestStopTransactionRequest; response: OCPP21.RequestStopTransactionResponse };
  ReservationStatusUpdate: { request: OCPP21.ReservationStatusUpdateRequest; response: OCPP21.ReservationStatusUpdateResponse };
  ReserveNow: { request: OCPP21.ReserveNowRequest; response: OCPP21.ReserveNowResponse };
  Reset: { request: OCPP21.ResetRequest; response: OCPP21.ResetResponse };
  SecurityEventNotification: { request: OCPP21.SecurityEventNotificationRequest; response: OCPP21.SecurityEventNotificationResponse };
  SendLocalList: { request: OCPP21.SendLocalListRequest; response: OCPP21.SendLocalListResponse };
  SetChargingProfile: { request: OCPP21.SetChargingProfileRequest; response: OCPP21.SetChargingProfileResponse };
  SetDefaultTariff: { request: OCPP21.SetDefaultTariffRequest; response: OCPP21.SetDefaultTariffResponse };
  SetDERControl: { request: OCPP21.SetDERControlRequest; response: OCPP21.SetDERControlResponse };
  SetDisplayMessage: { request: OCPP21.SetDisplayMessageRequest; response: OCPP21.SetDisplayMessageResponse };
  SetMonitoringBase: { request: OCPP21.SetMonitoringBaseRequest; response: OCPP21.SetMonitoringBaseResponse };
  SetMonitoringLevel: { request: OCPP21.SetMonitoringLevelRequest; response: OCPP21.SetMonitoringLevelResponse };
  SetNetworkProfile: { request: OCPP21.SetNetworkProfileRequest; response: OCPP21.SetNetworkProfileResponse };
  SetVariableMonitoring: { request: OCPP21.SetVariableMonitoringRequest; response: OCPP21.SetVariableMonitoringResponse };
  SetVariables: { request: OCPP21.SetVariablesRequest; response: OCPP21.SetVariablesResponse };
  SignCertificate: { request: OCPP21.SignCertificateRequest; response: OCPP21.SignCertificateResponse };
  StatusNotification: { request: OCPP21.StatusNotificationRequest; response: OCPP21.StatusNotificationResponse };
  TransactionEvent: { request: OCPP21.TransactionEventRequest; response: OCPP21.TransactionEventResponse };
  TriggerMessage: { request: OCPP21.TriggerMessageRequest; response: OCPP21.TriggerMessageResponse };
  UnlockConnector: { request: OCPP21.UnlockConnectorRequest; response: OCPP21.UnlockConnectorResponse };
  UnpublishFirmware: { request: OCPP21.UnpublishFirmwareRequest; response: OCPP21.UnpublishFirmwareResponse };
  UpdateDynamicSchedule: { request: OCPP21.UpdateDynamicScheduleRequest; response: OCPP21.UpdateDynamicScheduleResponse };
  UpdateFirmware: { request: OCPP21.UpdateFirmwareRequest; response: OCPP21.UpdateFirmwareResponse };
  UsePriorityCharging: { request: OCPP21.UsePriorityChargingRequest; response: OCPP21.UsePriorityChargingResponse };
  VatNumberValidation: { request: OCPP21.VatNumberValidationRequest; response: OCPP21.VatNumberValidationResponse };
}

// ═══ SEND Message Map (unconfirmed, no response) ═══

export interface OCPP21SendMethods {
  NotifyPeriodicEventStream: { request: OCPP21.NotifyPeriodicEventStream };
}
