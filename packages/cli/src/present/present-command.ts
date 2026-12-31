/** `eligian present`: the options, and what the terminal shows. */
import chalk from 'chalk';
import { renderUnicodeCompact } from 'uqr';
import { networkAddresses } from './address.js';
import { PresentError, readBundle } from './bundle.js';
import { startPresentServer } from './present-server.js';

export async function runPresent(input: string, options: Record<string, unknown>): Promise<void> {
  const time = () => new Date().toTimeString().slice(0, 8);
  const port = Number(options.port);
  if (!Number.isInteger(port) || port < 0 || port > 65534) {
    throw new PresentError(`--port must be a port number (got "${options.port}")`);
  }
  const audience = typeof options.audience === 'string' ? options.audience : undefined;
  const speaker = options.speaker === true;
  if (!audience && !speaker) {
    throw new PresentError(
      'say what the phones get: --audience <bundle> for the room, --speaker for your own phone'
    );
  }
  const addresses = networkAddresses();
  const host = typeof options.host === 'string' ? options.host : addresses[0];
  if (!host) {
    throw new PresentError(
      'this computer is on no network: connect it to the one the phones are on, or give its address with --host'
    );
  }
  if (!/^[a-z0-9.-]+$/i.test(host)) {
    throw new PresentError(`--host must be an IPv4 address or a name (got "${host}")`);
  }

  const server = await startPresentServer({
    stage: await readBundle(input),
    ...(audience ? { audience: await readBundle(audience) } : {}),
    speaker,
    port,
    host,
    log: line => console.log(chalk.gray(`[${time()}] `) + line),
  });

  const { stageUrl, joinUrl, audienceUrl, speakerUrl } = server;
  console.log(`${chalk.green('eligian present')} ${input} (Ctrl+C to stop)`);
  console.log(`  big screen (this computer): ${chalk.cyan(stageUrl)}`);
  if (joinUrl) console.log(`  QR code for the big screen: ${chalk.cyan(joinUrl)}`);
  if (audienceUrl) {
    console.log(`  phones in the room:         ${chalk.cyan(audienceUrl)}`);
    console.log(renderUnicodeCompact(audienceUrl));
  }
  if (speakerUrl) {
    console.log(`  your own phone, keep it to yourself: ${chalk.cyan(speakerUrl)}`);
    console.log(renderUnicodeCompact(speakerUrl));
  }
  const others = addresses.filter(address => address !== host);
  if (options.host === undefined && others.length > 0) {
    console.log(
      `  The phones have to be on the same network. If they cannot reach it, try --host ${others.join(' or --host ')}`
    );
  }

  const stop = () => void server.close().then(() => process.exit(0));
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}
