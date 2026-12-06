// Raw Node listening boundary used by NodeHttpServer.
import type * as NodeNet from "node:net";

/** sd_listen_fds starts at descriptor 3 and targets exactly one process. */
export function activatedSocket(env: NodeJS.ProcessEnv, pid: number): number | undefined {
  if (env.LISTEN_PID !== String(pid) || env.LISTEN_FDS === undefined || env.LISTEN_FDS === "0") {
    return undefined;
  }
  if (env.LISTEN_FDS !== "1") throw new Error("T3 socket activation requires one TCP listener");
  delete env.LISTEN_PID;
  delete env.LISTEN_FDS;
  delete env.LISTEN_FDNAMES;
  return 3;
}

export function validateActivatedAddress(server: NodeNet.Server, host: string, port: number): void {
  // Run before the HTTP layer completes startup or installs request handlers.
  server.once("listening", () => {
    const actual = server.address();
    if (!actual || typeof actual === "string" || actual.address !== host || actual.port !== port) {
      server.close();
      server.emit(
        "error",
        new Error("Activated TCP listener does not match the configured host and port"),
      );
    }
  });
}
