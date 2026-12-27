import { errorMessage } from '@/lib/backend-unavailable';

/** A call that threw, in the shape the SDK answers a refusal: success=false with an error. */
export interface ThrownCall {
  success: false;
  data?: undefined;
  error: { message: string; status?: undefined; code?: undefined };
}

/**
 * settled answers with the call's own answer, or, when the call throws (a
 * lost connection), with a failed answer that carries the reason. The SDK
 * reports a refusal as success=false and does not throw; a caller that
 * handles that answer then handles a thrown call the same way.
 */
export function settled<T>(call: Promise<T>): Promise<T | ThrownCall> {
  return call.catch(
    (err: unknown): ThrownCall => ({ success: false, error: { message: errorMessage(err, 'request failed') } }),
  );
}
