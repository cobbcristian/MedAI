#import "MedaiHealthAuthExceptionCatcher.h"

BOOL MedaiHealthAuthRequestReadAuthorization(HKHealthStore *store,
                                             NSSet<HKObjectType *> *readTypes,
                                             void (^completion)(BOOL success, NSError *error),
                                             NSError **outError) {
  if (outError) {
    *outError = nil;
  }
  @try {
    [store requestAuthorizationToShareTypes:nil readTypes:readTypes completion:completion];
    return YES;
  } @catch (NSException *exception) {
    if (outError) {
      NSMutableDictionary *info = [(exception.userInfo ?: @{}) mutableCopy];
      if (exception.reason.length > 0) {
        info[NSLocalizedDescriptionKey] = exception.reason;
      }
      *outError = [NSError errorWithDomain:exception.name code:0 userInfo:info];
    }
    return NO;
  }
}
