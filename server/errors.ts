import type { ApiErrorCode } from '../shared/types';
export class ApiError extends Error {
  constructor(public code: ApiErrorCode, public status: number, message: string) { super(message); }
}
