/** Where phones can reach this computer, and the secret part of the address they get. */
import { randomInt } from 'node:crypto';
import { type NetworkInterfaceInfo, networkInterfaces } from 'node:os';

/** Without the ones that look alike: somebody may have to type it from the screen */
const LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789';

/** 31^8 is 8.5e11: nobody finds it by trying */
export const secretCode = (): string =>
  Array.from({ length: 8 }, () => LETTERS[randomInt(LETTERS.length)]).join('');

/** Of virtual machines, containers and tunnels: no phone is on those */
const VIRTUAL = /^(docker|br-|veth|virbr|vboxnet|vmnet|utun|tun|tap|tailscale|zt|wg)|vEthernet/i;
const PRIVATE = /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/;

/** The IPv4 addresses of this computer, the likeliest one for a room full of phones first. */
export function networkAddresses(
  interfaces: Readonly<
    Record<string, readonly NetworkInterfaceInfo[] | undefined>
  > = networkInterfaces()
): string[] {
  const rank = (name: string, address: string) =>
    (VIRTUAL.test(name) ? 2 : 0) + (PRIVATE.test(address) ? 0 : 1);
  return Object.entries(interfaces)
    .flatMap(([name, addresses = []]) =>
      addresses
        .filter(({ family, internal }) => family === 'IPv4' && !internal)
        // What a computer gives itself when no network answers
        .filter(({ address }) => !address.startsWith('169.254.'))
        .map(({ address }) => ({ address, rank: rank(name, address) }))
    )
    .sort((a, b) => a.rank - b.rank)
    .map(({ address }) => address);
}
