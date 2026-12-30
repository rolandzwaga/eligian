/**
 * End the process with `code` after stdout and stderr have handed on what was written to them: a
 * write to a pipe is asynchronous, and `process.exit` drops what is still queued.
 */
export async function exitWhenWritten(code: number): Promise<never> {
  await Promise.all(
    [process.stdout, process.stderr].map(
      stream =>
        new Promise<void>(resolve => {
          // A reader that went away (`| head`) has read enough
          stream.once('error', () => resolve());
          stream.write('', () => resolve());
        })
    )
  );
  process.exit(code);
}
