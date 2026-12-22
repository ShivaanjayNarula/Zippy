/**
 * TURN relay check against a running `docker compose up` stack (ROADMAP 4.4). Skipped unless TURN_E2E=1:
 *   TURN_E2E=1 PW_CLIENT_PORT=<client> PW_SERVER_PORT=<server> npx playwright test --project=e2e turn.spec.ts
 */
import { expect, test, type Browser } from "@playwright/test";
import { randomFile } from "../tests/support/files";
import { pair, SharePage } from "../tests/support/sharePage";
import { clearSavedFiles, sha256OfSavedFile, stubSavePicker } from "../tests/support/savePicker";

test.skip(process.env.TURN_E2E !== "1", "needs a running compose stack: set TURN_E2E=1");

type Seen = { configs: RTCConfiguration[]; candidates: string[] };
declare global {
  interface Window {
    __ice: Seen;
  }
}

// Records what the app hands to RTCPeerConnection. With `relay` set, direct paths are blocked and only that TURN transport is left.
function watchIce(relay: string | null) {
  const Native = window.RTCPeerConnection;
  window.__ice = { configs: [], candidates: [] };
  window.RTCPeerConnection = class extends Native {
    constructor(config: RTCConfiguration = {}) {
      window.__ice.configs.push(config);
      super(
        relay
          ? {
              ...config,
              iceTransportPolicy: "relay",
              iceServers: config.iceServers?.map((s) => ({ ...s, urls: [s.urls].flat().filter((u) => u.endsWith(`transport=${relay}`)) })).filter((s) => s.urls.length > 0),
            }
          : config,
      );
      this.addEventListener("icecandidate", (e) => e.candidate?.candidate && window.__ice.candidates.push(e.candidate.type ?? ""));
    }
  };
}

async function transfer(browser: Browser, baseURL: string, relay: "udp" | "tcp" | null) {
  const contexts = await Promise.all([0, 1].map(() => browser.newContext({ baseURL })));
  try {
    const [a, b] = await Promise.all(
      contexts.map(async (context) => {
        await stubSavePicker(context, "save");
        await context.addInitScript(watchIce, relay);
        const share = new SharePage(await context.newPage());
        await share.open();
        return share;
      }),
    );
    await pair(a, b);
    const file = await randomFile(10);
    await a.chooseFile(file.path);
    await a.startUpload();
    await b.waitForOffer(file.name);
    await b.acceptFile();
    await b.waitUntilReceived(file.name);
    expect(await sha256OfSavedFile(b.page, file.name)).toEqual({ sha256: file.sha256, bytes: file.bytes });
    const seen = await Promise.all([a, b].map((s) => s.page.evaluate(() => window.__ice)));
    await clearSavedFiles(b.page);
    return seen;
  } finally {
    await Promise.all(contexts.map((c) => c.close()));
  }
}

test("a file arrives intact over the app's own connection", async ({ browser, baseURL }) => {
  await transfer(browser, baseURL!, null);
});

for (const transport of ["udp", "tcp"] as const) {
  test(`with direct paths blocked a file arrives intact through TURN over ${transport}`, async ({ browser, baseURL }) => {
    for (const { configs, candidates } of await transfer(browser, baseURL!, transport)) {
      const turn = configs[0].iceServers!.find((s) => s.credential)!;
      expect(turn.username).toMatch(/^\d+:zippy$/);
      expect(Number(turn.username!.split(":")[0]) - Date.now() / 1000).toBeGreaterThan(3600);
      // TCP TURN shows the selected local candidate as prflx in getStats, so the proof is what was gathered.
      expect(candidates.length).toBeGreaterThan(0);
      expect(candidates.filter((type) => type !== "relay")).toEqual([]);
    }
  });

  test(`a wrong credential gets no relay candidate over ${transport}`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL });
    try {
      await context.addInitScript(watchIce, null);
      const [a, b] = await Promise.all([context.newPage(), context.newPage()].map(async (p) => new SharePage(await p)));
      await Promise.all([a.open(), b.open()]);
      await pair(a, b);
      const config = await a.page.evaluate(() => window.__ice.configs[0]);
      const gather = (wrong: boolean) =>
        a.page.evaluate(
          async ({ servers, transport, wrong }) => {
            const iceServers = servers
              .filter((s) => s.credential)
              .map((s) => ({ ...s, urls: [s.urls].flat().filter((u) => u.endsWith(`transport=${transport}`)), credential: wrong ? "wrong" : s.credential }));
            const pc = new RTCPeerConnection({ iceServers, iceTransportPolicy: "relay" });
            const types: string[] = [];
            const errors: number[] = [];
            pc.addEventListener("icecandidateerror", (e) => errors.push((e as RTCPeerConnectionIceErrorEvent).errorCode));
            const done = new Promise<void>((r) => pc.addEventListener("icegatheringstatechange", () => pc.iceGatheringState === "complete" && r()));
            pc.addEventListener("icecandidate", (e) => e.candidate?.candidate && types.push(e.candidate.type ?? ""));
            pc.createDataChannel("probe");
            await pc.setLocalDescription();
            await done;
            pc.close();
            return { types, errors };
          },
          { servers: config.iceServers!, transport, wrong },
        );
      expect((await gather(false)).types).toContain("relay");
      const bad = await gather(true);
      expect(bad.types).toEqual([]);
      expect(bad.errors).toContain(401);
    } finally {
      await context.close();
    }
  });
}
