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

    let resolved = resolve(identifiers)
    if resolved.types.isEmpty {
      return result(
        granted: false,
        resolved: resolved,
        error: "No HealthKit types are available on this iOS version."
      )
    }

    if let granted = await requestOrNil(resolved.types) {
      return result(granted: granted, resolved: resolved, error: nil)
    }

    let withoutClinical = without(
      resolved,
      matching: { $0.hasPrefix("HKClinicalTypeIdentifier") },
      reason: "clinical_records_rejected_by_healthkit"
    )
    if withoutClinical.requested != resolved.requested, let granted = await requestOrNil(withoutClinical.types) {
      return result(granted: granted, resolved: withoutClinical, error: nil)
    }

    let core = without(
      withoutClinical,
      matching: { id in
        id == "HKWorkoutRouteTypeIdentifier"
          || id == "HKDataTypeIdentifierHeartbeatSeries"
          || id == "HKAudiogramSampleType"
      },
      reason: "authorization_exception"
    )
    if core.requested != withoutClinical.requested, let granted = await requestOrNil(core.types) {
      return result(granted: granted, resolved: core, error: nil)
    }

    let failed = core.types.isEmpty ? withoutClinical : core
    return result(
      granted: false,
      resolved: failed,
      error: "HealthKit could not open the access sheet. Try again from the Health app."
    )
  }

  /// HealthKit can raise and still invoke the completion. Resume at most once.
  private final class ResumeOnce<T>: @unchecked Sendable {
    private let lock = NSLock()
    private var continuation: CheckedContinuation<T, Error>?

    init(_ continuation: CheckedContinuation<T, Error>) {
      self.continuation = continuation
    }

    private func take() -> CheckedContinuation<T, Error>? {
      lock.lock()
      defer { lock.unlock() }
      let taken = continuation
      continuation = nil
      return taken
    }

    func resume(returning value: T) {
      take()?.resume(returning: value)
    }

    func resume(throwing error: Error) {
      take()?.resume(throwing: error)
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
      let once = ResumeOnce(continuation)
      var caught: NSError?
      // Declared in MedaiHealthAuthExceptionCatcher.h, imported by this pod's umbrella.
      let started = MedaiHealthAuthRequestReadAuthorization(self.healthStore, types, { success, error in
        if let error {
          once.resume(throwing: error)
        } else {
          once.resume(returning: success)
        }
      }, &caught)
      if !started {
        once.resume(
          throwing: caught
            ?? NSError(
              domain: "MedaiHealthAuth",
              code: 2,
              userInfo: [NSLocalizedDescriptionKey: "HealthKit raised an exception while requesting access."]
            )
        )
      }
    }
  }

  private func requestOrNil(_ types: Set<HKObjectType>) async -> Bool? {
    if types.isEmpty { return nil }
    do {
      return try await request(types)
    } catch {
      return nil
    }
  }

  private func without(_ resolved: Resolved, matching: (String) -> Bool, reason: String) -> Resolved {
    let dropped = resolved.requested.filter(matching)
    guard !dropped.isEmpty else { return resolved }
    let kept = resolved.requested.filter { !matching($0) }
    var next = resolve(kept)
    for id in dropped {
      next.skipped.append(["id": id, "reason": reason])
    }
    next.skipped.append(contentsOf: resolved.skipped)
    return next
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
