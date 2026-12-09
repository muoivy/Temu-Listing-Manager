import type { Issue, Step } from './types';
export class AppError extends Error {
  constructor(public code: string, message: string, public detail?: string, public retryable = true) { super(message); this.name = 'AppError'; }
}
export function toIssue(error: unknown, step?: Step): Issue {
  if (error instanceof AppError) return {code:error.code,message:error.message,detail:error.detail,retryable:error.retryable,step};
  if (error && typeof error === 'object' && 'code' in error && 'message' in error) return {...error as Issue,step:step ?? (error as Issue).step};
  return {code:'UNEXPECTED_ERROR',message:error instanceof Error ? error.message : String(error),retryable:true,step};
}
