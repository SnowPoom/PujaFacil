import { createConnection } from 'node:net';

export type ScanResult = 'clean' | 'infected' | 'unavailable';
export type DocumentScanner = (bytes: Buffer) => Promise<ScanResult>;

/** Use a local ClamAV socket. No filename or unencrypted network destination is sent. */
export function createDocumentScanner(socketPath?: string): DocumentScanner {
  return async (bytes) => {
    if (!socketPath) return 'unavailable';
    return new Promise<ScanResult>((resolve) => {
      const socket = createConnection({ path: socketPath });
      const finish = (result: ScanResult): void => {
        clearTimeout(deadline);
        socket.destroy();
        resolve(result);
      };
      const deadline = setTimeout(() => finish('unavailable'), 8000);
      let reply = '';
      socket.on('connect', () => {
        const size = Buffer.alloc(4);
        size.writeUInt32BE(bytes.length);
        socket.cork();
        socket.write('zINSTREAM\0');
        socket.write(size);
        socket.write(bytes);
        socket.write(Buffer.alloc(4));
        socket.uncork();
      });
      socket.setEncoding('utf8');
      socket.on('data', (chunk: string) => {
        reply += chunk;
        if (reply.length > 1024) {
          finish('unavailable');
        } else if (reply.endsWith('\0')) {
          const result = reply.slice(0, -1);
          finish(result === 'stream: OK' ? 'clean' : /^stream: .+ FOUND$/.test(result) ? 'infected' : 'unavailable');
        }
      });
      socket.on('error', () => finish('unavailable'));
      socket.on('close', () => finish('unavailable'));
    }).catch(() => 'unavailable' as const);
  };
}
