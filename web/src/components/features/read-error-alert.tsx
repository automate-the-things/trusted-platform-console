'use client';

/**
 * A failed read, said as a failure: the server's message and a Retry
 * button. A page shows it in place of its rows when it has none, and above
 * the rows it already read when a later read fails, so a refused or lost
 * read is never mistaken for an empty answer.
 */

import { AlertCircle, RefreshCw } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { errorMessage } from '@/lib/backend-unavailable';

export interface ReadErrorAlertProps {
  testId: string;
  title: string;
  error: unknown;
  fallback: string;
  onRetry: () => void;
}

export function ReadErrorAlert({ testId, title, error, fallback, onRetry }: ReadErrorAlertProps) {
  return (
    <Alert variant="destructive" data-testid={testId}>
      <AlertCircle className="h-4 w-4" />
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription>
        <span data-testid={`${testId}-message`}>{errorMessage(error, fallback)}</span>
        <Button variant="outline" size="sm" className="ml-4" onClick={onRetry}>
          <RefreshCw className="mr-2 h-4 w-4" />
          Retry
        </Button>
      </AlertDescription>
    </Alert>
  );
}
