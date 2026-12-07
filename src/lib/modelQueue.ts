let tail: Promise<void> = Promise.resolve();

/** Run model loads one at a time. A failure does not block the queue. */
export function enqueueModel<T>(task: () => Promise<T>): Promise<T> {
  const run = tail.then(task, task);
  tail = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}
