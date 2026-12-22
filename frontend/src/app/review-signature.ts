// Recheck the live account on both sides of the wallet prompt.
export async function reviewedSignature<T>(
  summary: string,
  check: () => Promise<void>,
  sign: () => Promise<T>,
): Promise<T> {
  if (!window.confirm(summary))
    throw Error("Signature cancelled. Nothing submitted.");
  await check();
  const signed = await sign();
  await check();
  return signed;
}
