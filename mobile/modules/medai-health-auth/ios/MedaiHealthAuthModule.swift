import ExpoModulesCore
import HealthKit

public class MedaiHealthAuthModule: Module {
  private let healthStore = HKHealthStore()

  public func definition() -> ModuleDefinition {
    Name("MedaiHealthAuth")

    AsyncFunction("requestReadAccess") { (identifiers: [String]) async throws -> String in
      let payload = await self.authorize(identifiers)
      let data = try JSONSerialization.data(withJSONObject: payload, options: [])
      return String(data: data, encoding: .utf8) ?? "{\"granted\":false,\"requested\":[],\"skipped\":[]}"
    }
  }

  private func authorize(_ identifiers: [String]) async -> [String: Any] {
    guard HKHealthStore.isHealthDataAvailable() else {
      return [
        "granted": false,
        "requested": [],
        "skipped": identifiers.map { ["id": $0, "reason": "health_data_unavailable"] },
        "error": "health_data_unavailable",
      ]
    }

    var resolved = resolve(identifiers)
    do {
      let granted = try await request(resolved.types)
      return result(granted: granted, resolved: resolved, error: nil)
    } catch {
      let clinicalIds = Set(resolved.requested.filter { $0.hasPrefix("HKClinicalTypeIdentifier") })
      if !clinicalIds.isEmpty {
        for id in clinicalIds {
          resolved.requested.removeAll { $0 == id }
          resolved.skipped.append(["id": id, "reason": "clinical_records_rejected_by_healthkit"])
        }
        resolved.types = Set(resolved.types.filter { !$0.identifier.hasPrefix("HKClinicalTypeIdentifier") })
        do {
          let granted = try await request(resolved.types)
          return result(granted: granted, resolved: resolved, error: nil)
        } catch {
          return result(granted: false, resolved: resolved, error: shortError(error))
        }
      }
      return result(granted: false, resolved: resolved, error: shortError(error))
    }
  }

  private func request(_ types: Set<HKObjectType>) async throws -> Bool {
    if types.isEmpty {
      throw NSError(
        domain: "MedaiHealthAuth",
        code: 1,
        userInfo: [NSLocalizedDescriptionKey: "No HealthKit types are available on this iOS version."]
      )
    }
    return try await withCheckedThrowingContinuation { continuation in
      healthStore.requestAuthorization(toShare: nil, read: types) { success, error in
        if let error {
          continuation.resume(throwing: error)
        } else {
          continuation.resume(returning: success)
        }
      }
    }
  }

  private func result(granted: Bool, resolved: Resolved, error: String?) -> [String: Any] {
    var payload: [String: Any] = [
      "granted": granted,
      "requested": resolved.requested,
      "skipped": resolved.skipped,
    ]
    if let error {
      payload["error"] = error
    }
    return payload
  }

  private func shortError(_ error: Error) -> String {
    let message = error.localizedDescription
    if message.count <= 180 { return message }
    return String(message.prefix(180))
  }

  private func resolve(_ identifiers: [String]) -> Resolved {
    var resolved = Resolved()
    let recordsSupported: Bool = {
      if #available(iOS 12.0, *) {
        return healthStore.supportsHealthRecords()
      }
      return false
    }()

    for id in identifiers {
      if id.hasPrefix("HKClinicalTypeIdentifier") && !recordsSupported {
        resolved.skipped.append(["id": id, "reason": "health_records_not_supported_on_this_device"])
        continue
      }
      guard let objectType = objectType(for: id) else {
        resolved.skipped.append(["id": id, "reason": "unavailable_on_this_ios"])
        continue
      }
      let key = objectType.identifier
      if resolved.seen.contains(key) {
        resolved.skipped.append(["id": id, "reason": "duplicate_of_\(key)"])
        continue
      }
      resolved.seen.insert(key)
      resolved.types.insert(objectType)
      resolved.requested.append(id)
    }
    return resolved
  }

  /// Returns nil when this OS / SDK does not know the identifier, which keeps older systems from crashing.
  private func objectType(for id: String) -> HKObjectType? {
    switch id {
    case "HKWorkoutTypeIdentifier":
      return HKObjectType.workoutType()
    case "HKActivitySummaryTypeIdentifier":
      return HKObjectType.activitySummaryType()
    case "HKWorkoutRouteTypeIdentifier":
      return HKObjectType.seriesType(forIdentifier: HKWorkoutRouteTypeIdentifier)
    case "HKDataTypeIdentifierHeartbeatSeries":
      return HKObjectType.seriesType(forIdentifier: HKDataTypeIdentifierHeartbeatSeries)
    case "HKAudiogramSampleType":
      if #available(iOS 13.0, *) {
        return HKObjectType.audiogramSampleType()
      }
      return nil
    case "HKElectrocardiogramType":
      if #available(iOS 14.0, *) {
        return HKObjectType.electrocardiogramType()
      }
      return nil
    case "HKStateOfMindTypeIdentifier":
      if #available(iOS 18.0, *) {
        return HKObjectType.stateOfMindType()
      }
      return nil
    default:
      break
    }

    if id.hasPrefix("HKQuantityTypeIdentifier") {
      return HKObjectType.quantityType(forIdentifier: HKQuantityTypeIdentifier(rawValue: id))
    }
    if id.hasPrefix("HKCategoryTypeIdentifier") {
      let raw = id == "HKCategoryTypeIdentifierEnvironmentalAudioExposureEvent"
        ? "HKCategoryTypeIdentifierAudioExposureEvent"
        : id
      return HKObjectType.categoryType(forIdentifier: HKCategoryTypeIdentifier(rawValue: raw))
    }
    if id.hasPrefix("HKCorrelationTypeIdentifier") {
      return HKObjectType.correlationType(forIdentifier: HKCorrelationTypeIdentifier(rawValue: id))
    }
    if id.hasPrefix("HKCharacteristicTypeIdentifier") {
      return HKObjectType.characteristicType(forIdentifier: HKCharacteristicTypeIdentifier(rawValue: id))
    }
    if id.hasPrefix("HKClinicalTypeIdentifier") {
      if #available(iOS 12.0, *) {
        return HKObjectType.clinicalType(forIdentifier: HKClinicalTypeIdentifier(rawValue: id))
      }
      return nil
    }
    return nil
  }
}

private struct Resolved {
  var types = Set<HKObjectType>()
  var requested: [String] = []
  var skipped: [[String: String]] = []
  var seen = Set<String>()
}
