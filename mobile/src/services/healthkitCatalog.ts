import { Platform } from 'react-native';
import {
  CATEGORY_MIN_IOS,
  QUANTITY_MIN_IOS,
  QUANTITY_UNITS,
} from './healthkitCatalog.generated';

export interface HealthTypeSkip {
  id: string;
  reason: string;
}

export interface ReadableTypePlan {
  /** Identifiers passed together into one HealthKit read-authorization request. */
  toRead: string[];
  skipped: HealthTypeSkip[];
  /** Vision prescriptions use Apple's per-object prompt and cannot share the main sheet. */
  perObjectVision: boolean;
  /** Medications use Apple's per-object prompt on iOS 26 and cannot share the main sheet. */
  perObjectMedications: boolean;
}

const SAMPLE_MIN_IOS: Record<string, string> = {
  HKWorkoutTypeIdentifier: '8.0',
  HKCorrelationTypeIdentifierBloodPressure: '8.0',
  HKCorrelationTypeIdentifierFood: '8.0',
  HKActivitySummaryTypeIdentifier: '9.3',
  HKWorkoutRouteTypeIdentifier: '11.0',
  HKDataTypeIdentifierHeartbeatSeries: '13.0',
  HKAudiogramSampleType: '13.0',
  HKElectrocardiogramType: '14.0',
  HKStateOfMindTypeIdentifier: '18.0',
};

const CHARACTERISTIC_MIN_IOS: Record<string, string> = {
  HKCharacteristicTypeIdentifierDateOfBirth: '8.0',
  HKCharacteristicTypeIdentifierBiologicalSex: '8.0',
  HKCharacteristicTypeIdentifierBloodType: '8.0',
  HKCharacteristicTypeIdentifierFitzpatrickSkinType: '9.0',
  HKCharacteristicTypeIdentifierWheelchairUse: '10.0',
  HKCharacteristicTypeIdentifierActivityMoveMode: '14.0',
};

const CLINICAL_MIN_IOS: Record<string, string> = {
  HKClinicalTypeIdentifierAllergyRecord: '12.0',
  HKClinicalTypeIdentifierConditionRecord: '12.0',
  HKClinicalTypeIdentifierImmunizationRecord: '12.0',
  HKClinicalTypeIdentifierLabResultRecord: '12.0',
  HKClinicalTypeIdentifierMedicationRecord: '12.0',
  HKClinicalTypeIdentifierProcedureRecord: '12.0',
  HKClinicalTypeIdentifierVitalSignRecord: '12.0',
  HKClinicalTypeIdentifierCoverageRecord: '14.0',
  HKClinicalTypeIdentifierClinicalNoteRecord: '16.4',
};

const UNIT_OVERRIDE: Record<string, string> = {
  HKQuantityTypeIdentifierHeartRate: 'count/min',
  HKQuantityTypeIdentifierRestingHeartRate: 'count/min',
  HKQuantityTypeIdentifierWalkingHeartRateAverage: 'count/min',
  HKQuantityTypeIdentifierHeartRateRecoveryOneMinute: 'count/min',
  HKQuantityTypeIdentifierRespiratoryRate: 'count/min',
  HKQuantityTypeIdentifierUVExposure: 'count',
};

// Audio exposure and physical effort are discrete. A cumulative sum on them
// makes HealthKit raise NSInvalidArgumentException, which JavaScript cannot catch.
const CUMULATIVE_MARKERS = [
  'Dietary',
  'Distance',
  'EnergyBurned',
  'StepCount',
  'FlightsClimbed',
  'ExerciseTime',
  'StandTime',
  'MoveTime',
  'SwimmingStrokeCount',
  'PushCount',
  'InhalerUsage',
  'AlcoholicBeverages',
  'NumberOfTimesFallen',
  'TimeInDaylight',
  'SleepingBreathingDisturbances',
  'UVExposure',
  'InsulinDelivery',
  'NikeFuel',
];

const LEGACY_AUDIO_EXPOSURE = 'HKCategoryTypeIdentifierAudioExposureEvent';
const ENVIRONMENTAL_AUDIO_EXPOSURE = 'HKCategoryTypeIdentifierEnvironmentalAudioExposureEvent';

export function currentIosVersion(): string {
  if (Platform.OS !== 'ios') return '0';
  const version = Platform.Version;
  return typeof version === 'string' ? version : String(version);
}

export function iosAtLeast(current: string, minimum: string): boolean {
  const parse = (value: string) => value.split('.').map((part) => Number.parseInt(part, 10) || 0);
  const left = parse(current);
  const right = parse(minimum);
  const length = Math.max(left.length, right.length);
  for (let index = 0; index < length; index += 1) {
    const a = left[index] ?? 0;
    const b = right[index] ?? 0;
    if (a > b) return true;
    if (a < b) return false;
  }
  return true;
}

function consider(
  id: string,
  minimum: string,
  iosVersion: string,
  toRead: string[],
  skipped: HealthTypeSkip[],
): void {
  if (iosAtLeast(iosVersion, minimum)) {
    toRead.push(id);
    return;
  }
  skipped.push({ id, reason: `requires_ios_${minimum}` });
}

/**
 * Every HealthKit type this app knows how to request, filtered to the running iOS version.
 * Quantity and category identifiers come from the library's availability maps.
 * Sample, characteristic, and clinical identifiers are the remaining readable families.
 */
export function readPlanForIos(iosVersion: string): ReadableTypePlan {
  const toRead: string[] = [];
  const skipped: HealthTypeSkip[] = [];

  for (const [id, minimum] of Object.entries(CHARACTERISTIC_MIN_IOS)) {
    consider(id, minimum, iosVersion, toRead, skipped);
  }
  for (const [id, minimum] of Object.entries(QUANTITY_MIN_IOS)) {
    consider(id, minimum, iosVersion, toRead, skipped);
  }
  for (const [id, minimum] of Object.entries(CATEGORY_MIN_IOS)) {
    const fullId = id.startsWith('HK') ? id : `HKCategoryTypeIdentifier${id}`;
    if (fullId === LEGACY_AUDIO_EXPOSURE && iosAtLeast(iosVersion, '14.0')) {
      skipped.push({
        id: fullId,
        reason: `renamed_to_${ENVIRONMENTAL_AUDIO_EXPOSURE}`,
      });
      continue;
    }
    consider(fullId, minimum, iosVersion, toRead, skipped);
  }
  for (const [id, minimum] of Object.entries(SAMPLE_MIN_IOS)) {
    consider(id, minimum, iosVersion, toRead, skipped);
  }
  for (const [id, minimum] of Object.entries(CLINICAL_MIN_IOS)) {
    consider(id, minimum, iosVersion, toRead, skipped);
  }

  const perObjectVision = iosAtLeast(iosVersion, '16.0');
  const perObjectMedications = iosAtLeast(iosVersion, '26.0');
  if (!perObjectVision) {
    skipped.push({
      id: 'HKVisionPrescriptionTypeIdentifier',
      reason: 'requires_ios_16_per_object_authorization',
    });
  }
  if (!perObjectMedications) {
    skipped.push({
      id: 'HKUserAnnotatedMedicationTypeIdentifier',
      reason: 'requires_ios_26_per_object_authorization',
    });
    skipped.push({
      id: 'HKMedicationDoseEventType',
      reason: 'requires_ios_26_per_object_authorization',
    });
  }

  return { toRead, skipped, perObjectVision, perObjectMedications };
}

export function unitForQuantity(id: string): string | null {
  const override = UNIT_OVERRIDE[id];
  if (override) return override;
  if (!Object.prototype.hasOwnProperty.call(QUANTITY_UNITS, id)) return null;
  const unit = QUANTITY_UNITS[id as keyof typeof QUANTITY_UNITS];
  return unit ?? null;
}

export function isCumulativeQuantity(id: string): boolean {
  return CUMULATIVE_MARKERS.some((marker) => id.includes(marker));
}

export function isQuantityIdentifier(id: string): boolean {
  return Object.prototype.hasOwnProperty.call(QUANTITY_MIN_IOS, id);
}

export function isCategoryIdentifier(id: string): boolean {
  const short = id.startsWith('HKCategoryTypeIdentifier')
    ? id.slice('HKCategoryTypeIdentifier'.length)
    : id;
  return (
    Object.prototype.hasOwnProperty.call(CATEGORY_MIN_IOS, id) ||
    Object.prototype.hasOwnProperty.call(CATEGORY_MIN_IOS, short)
  );
}
