#import <Foundation/Foundation.h>
#import <HealthKit/HealthKit.h>

/// Calls `requestAuthorizationToShareTypes:readTypes:completion:` from
/// Objective-C. On iOS 26 HealthKit can raise a synchronous NSException, and
/// that exception traps if it unwinds through a Swift frame. The @try has to
/// sit in this function, with no Swift between it and HealthKit.
/// Returns NO and fills outError when HealthKit raises. The completion can
/// still run after a raise, so the caller must resume its continuation once.
BOOL MedaiHealthAuthRequestReadAuthorization(HKHealthStore * _Nonnull store,
                                             NSSet<HKObjectType *> * _Nonnull readTypes,
                                             void (^_Nonnull completion)(BOOL success, NSError * _Nullable error),
                                             NSError * _Nullable * _Nullable outError);
