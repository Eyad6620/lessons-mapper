export async function parseApiJson<T>(
  response: Response,
  fallbackError: string
): Promise<T> {
  const rawText = await response.text();
  let parsed: unknown = null;

  if (rawText.trim().length > 0) {
    try {
      parsed = JSON.parse(rawText);
    } catch {
      if (!response.ok) {
        throw new Error(fallbackError);
      }
      throw new Error(fallbackError);
    }
  }

  if (!response.ok) {
    const errMessage =
      parsed &&
      typeof parsed === 'object' &&
      'error' in parsed &&
      typeof (parsed as { error?: unknown }).error === 'string' &&
      (parsed as { error: string }).error.trim()
        ? (parsed as { error: string }).error.trim()
        : fallbackError;
    throw new Error(errMessage);
  }

  if (parsed === null || typeof parsed !== 'object') {
    throw new Error(fallbackError);
  }

  return parsed as T;
}
